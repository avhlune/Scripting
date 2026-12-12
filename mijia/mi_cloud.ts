// ============================================================
// 米家小组件 · 小米云客户端
// 登录（网页登录抓 passToken / 账号密码）+ 静默续期 + RC4 加密请求
// 算法对照 micloud(miutils.py) 与 homebridge-miot(MiCloud.js)：
//   signed_nonce = b64(sha256(b64dec(ssecurity) + b64dec(nonce)))
//   rc4_hash__   = b64(sha1("POST&<path>&data=<json>&<signed_nonce>"))
//   各字段用 RC4(signed_nonce, 丢弃前1024字节) 加密后再算 signature
// 凭据只存 Keychain，不保存密码；日志不输出任何 token / cookie 值。
// ============================================================

import { fetch } from "scripting"
import {
  b64Decode, b64Encode, bytesToHex, md5, randomBytes, randomString,
  rc4Crypt, sha1, sha256, utf8Decode, utf8Encode,
} from "./crypto"

const SID = "xiaomiio"
const ACCOUNT = "https://account.xiaomi.com"
const STS_CALLBACK = "https://sts.api.io.mi.com/sts"

export const KC_SERVICE_TOKEN = "mj_service_token"
export const KC_SSECURITY = "mj_ssecurity"
export const KC_USER_ID = "mj_user_id"
export const KC_AGENT_ID = "mj_agent_id"
export const KC_CLIENT_ID = "mj_client_id"
export const ST_COUNTRY = "mj_country"

export interface MiAuth {
  serviceToken: string
  ssecurity: string
  userId: string
  agentId: string
  clientId: string
  country: string
}

export class MiCloudError extends Error {
  code: number
  tokenExpired: boolean
  constructor(message: string, code = 0, tokenExpired = false) {
    super(message)
    this.code = code
    this.tokenExpired = tokenExpired
  }
}

// ── 凭据存取 ──

export function getCountry(): string {
  try {
    return String(Storage.get<string>(ST_COUNTRY) || "cn").trim().toLowerCase() || "cn"
  } catch {
    return "cn"
  }
}

export function setCountry(c: string) {
  Storage.set(ST_COUNTRY, (c || "cn").trim().toLowerCase())
}

export function getAuth(): MiAuth | null {
  try {
    if (!Keychain.contains(KC_SERVICE_TOKEN) || !Keychain.contains(KC_SSECURITY) || !Keychain.contains(KC_USER_ID)) return null
    const serviceToken = Keychain.get(KC_SERVICE_TOKEN) || ""
    const ssecurity = Keychain.get(KC_SSECURITY) || ""
    const userId = Keychain.get(KC_USER_ID) || ""
    if (!serviceToken || !ssecurity || !userId) return null
    const agentId = (Keychain.contains(KC_AGENT_ID) && Keychain.get(KC_AGENT_ID)) || randomString(13, "ABCDEF")
    const clientId = (Keychain.contains(KC_CLIENT_ID) && Keychain.get(KC_CLIENT_ID)) || randomString(6, "abcdefghijklmnopqrstuvwxyz")
    return { serviceToken, ssecurity, userId, agentId, clientId, country: getCountry() }
  } catch {
    return null
  }
}

/** 有可用 serviceToken，或有 passToken 可静默续期 */
export function hasAuth(): boolean {
  return getAuth() !== null || hasPassToken()
}

export function saveAuth(a: { serviceToken: string; ssecurity: string; userId: string; agentId?: string; clientId?: string }) {
  const opt = { accessibility: "first_unlock_this_device" as const }
  Keychain.set(KC_SERVICE_TOKEN, a.serviceToken, opt)
  Keychain.set(KC_SSECURITY, a.ssecurity, opt)
  Keychain.set(KC_USER_ID, String(a.userId), opt)
  Keychain.set(KC_AGENT_ID, a.agentId || randomString(13, "ABCDEF"), opt)
  Keychain.set(KC_CLIENT_ID, a.clientId || randomString(6, "abcdefghijklmnopqrstuvwxyz"), opt)
}

/** 清除全部凭据（含 passToken / deviceId）；WebView cookie 由设置页另行清理 */
export function clearAuth() {
  for (const k of [KC_SERVICE_TOKEN, KC_SSECURITY, KC_USER_ID, KC_AGENT_ID, KC_CLIENT_ID, KC_PASS_TOKEN, KC_DEVICE_ID]) {
    try { Keychain.remove(k) } catch {}
  }
  try { Storage.remove(ST_RENEW_LOCK, { shared: true }) } catch {}
}

// ── 基础工具 ──

function userAgent(agentId: string): string {
  return `Android-7.1.1-1.0.0-ONEPLUS A3010-136-${agentId} APP/com.xiaomi.mihome APPV/10.5.201`
}

function apiBase(country: string): string {
  const c = (country || "cn").trim().toLowerCase()
  return `https://${c === "cn" ? "" : c + "."}api.io.mi.com/app`
}

export function formEncode(obj: Record<string, string>): string {
  return Object.keys(obj)
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(obj[k])}`)
    .join("&")
}

/** 小米账号接口返回 &&&START&&&{json} 前缀，个别接口是 JSONP */
export function parseXiaomiJson(text: string): any {
  let s = (text || "").trim()
  if (s.indexOf("&&&START&&&") === 0) s = s.slice(11)
  const jsonp = s.match(/^[^(]+\(([\s\S]*)\);?$/)
  if (jsonp) s = jsonp[1]
  return JSON.parse(s)
}

/** 带硬超时的 fetch */
async function fetchT(url: string, opts: any, ms: number): Promise<any> {
  let timer: any = null
  const merged = { ...opts, timeout: Math.max(1, Math.ceil(ms / 1000)) }
  try {
    return await Promise.race([
      fetch(url, merged),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms)
      }),
    ])
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

/** 从 Scripting fetch 响应里取全部 Set-Cookie 的 name=value 对 */
function pickSetCookies(res: any): string[] {
  const parts: string[] = []
  try {
    const h: any = res?.headers || {}
    const map = h.map || {}
    const raw = map["set-cookie"] || map["Set-Cookie"] || h.setCookieList || ""
    const list = Array.isArray(raw) ? raw : [String(raw || "")]
    for (const item of list) {
      for (const seg of String(item).split(/,(?=\s*[^;,=\s]+=)/)) {
        const pair = seg.split(";")[0].trim()
        if (pair && pair.includes("=") && !parts.includes(pair)) parts.push(pair)
      }
    }
  } catch {}
  return parts
}

function headerOf(res: any, name: string): string {
  const h: any = res?.headers || {}
  const map = h.map || {}
  return String(map[name] || map[name.toLowerCase()] || h[name] || "")
}

function cookieHeader(jar: Record<string, string>, extra: string[] = []): string {
  const parts = ["sdkVersion=accountsdk-18.8.15"]
  for (const k of Object.keys(jar)) parts.push(`${k}=${jar[k]}`)
  for (const p of extra) parts.push(p)
  return parts.join("; ")
}

function storeCookies(jar: Record<string, string>, res: any) {
  for (const pair of pickSetCookies(res)) {
    const idx = pair.indexOf("=")
    if (idx > 0) jar[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
  }
}

// ── 签名与加解密（与 micloud 一致）──

/** nonce = 8 随机字节 + 4 字节大端分钟数 */
export function genNonce(nowMs?: number): string {
  const millis = nowMs ?? Date.now()
  const minutes = Math.floor(millis / 60000)
  const b = randomBytes(8)
  b.push((minutes >>> 24) & 255, (minutes >>> 16) & 255, (minutes >>> 8) & 255, minutes & 255)
  return b64Encode(b)
}

export function signedNonce(ssecurity: string, nonce: string): string {
  return b64Encode(sha256(b64Decode(ssecurity).concat(b64Decode(nonce))))
}

/** url 里 "com" 之后、去掉 /app 前缀的路径 */
export function apiPathOf(url: string): string {
  const idx = url.indexOf("com")
  const tail = idx >= 0 ? url.slice(idx + 3) : url
  return tail.replace("/app/", "/")
}

/** RC4 请求签名：POST&path&k1=v1&...&signed_nonce → SHA1 → base64（键排序） */
export function genEncSignature(url: string, method: string, sNonce: string, params: Record<string, string>): string {
  const arr = [method.toUpperCase(), apiPathOf(url)]
  for (const k of Object.keys(params).sort()) arr.push(`${k}=${params[k]}`)
  arr.push(sNonce)
  return b64Encode(sha1(utf8Encode(arr.join("&"))))
}

export function encryptRc4(password: string, payload: string): string {
  return b64Encode(rc4Crypt(b64Decode(password), utf8Encode(payload), 1024))
}

export function decryptRc4(password: string, payload: string): string {
  return utf8Decode(rc4Crypt(b64Decode(password), b64Decode(payload), 1024))
}

/** 组装加密请求体：data → rc4_hash__ → 全部 RC4 → signature + ssecurity + _nonce */
export function generateEncParams(
  url: string, method: string, sNonce: string, nonce: string,
  params: Record<string, string>, ssecurity: string,
): Record<string, string> {
  const p: Record<string, string> = { ...params }
  p["rc4_hash__"] = genEncSignature(url, method, sNonce, p)
  for (const k of Object.keys(p)) p[k] = encryptRc4(sNonce, p[k])
  p["signature"] = genEncSignature(url, method, sNonce, p)
  p["ssecurity"] = ssecurity
  p["_nonce"] = nonce
  return p
}

// ── 登录 ──

export interface PasswordLoginResult {
  ok: boolean
  /** 需要验证码 / 身份验证（改用网页登录） */
  needVerify?: boolean
  notificationUrl?: string
  error?: string
}

/** 账号密码登录：serviceLogin → serviceLoginAuth2 → location 换 serviceToken */
export async function loginWithPassword(username: string, password: string): Promise<PasswordLoginResult> {
  const agentId = randomString(13, "ABCDEF")
  const clientId = randomString(6, "abcdefghijklmnopqrstuvwxyz")
  const ua = userAgent(agentId)
  const jar: Record<string, string> = { deviceId: clientId }

  try {
    // step 1
    const r1 = await fetchT(`${ACCOUNT}/pass/serviceLogin?sid=${SID}&_json=true`, {
      method: "GET",
      headers: { "User-Agent": ua, Cookie: cookieHeader(jar) },
      handleRedirect: async () => null,
    }, 10000)
    storeCookies(jar, r1)
    const d1 = parseXiaomiJson(await r1.text())
    let location = ""
    let ssecurity = ""
    let userId = ""

    if (d1.location && d1.ssecurity) {
      // 已有有效会话
      location = d1.location
      ssecurity = d1.ssecurity
      userId = String(d1.userId || "")
    } else {
      const sign = d1._sign || ""
      // step 2
      const r2 = await fetchT(`${ACCOUNT}/pass/serviceLoginAuth2`, {
        method: "POST",
        headers: {
          "User-Agent": ua,
          "Content-Type": "application/x-www-form-urlencoded",
          Cookie: cookieHeader(jar),
        },
        body: formEncode({
          sid: SID,
          hash: bytesToHex(md5(utf8Encode(password))).toUpperCase(),
          callback: STS_CALLBACK,
          qs: "%3Fsid%3Dxiaomiio%26_json%3Dtrue",
          user: username,
          _json: "true",
          ...(sign ? { _sign: sign } : {}),
        }),
        handleRedirect: async () => null,
      }, 12000)
      storeCookies(jar, r2)
      const d2 = parseXiaomiJson(await r2.text())
      if ((d2.notificationUrl || d2.captchaUrl) && !d2.ssecurity) {
        return { ok: false, needVerify: true, notificationUrl: d2.notificationUrl || d2.captchaUrl }
      }
      if (!d2.ssecurity || !d2.location) {
        const desc = d2.desc || d2.description || ""
        if (d2.code === 70016) return { ok: false, error: "账号或密码错误" }
        return { ok: false, error: desc || `登录失败（code ${d2.code ?? "?"}）` }
      }
      location = d2.location
      ssecurity = d2.ssecurity
      userId = String(d2.userId || "")
      if (d2.cUserId) jar.cUserId = String(d2.cUserId)
      if (d2.passToken) jar.passToken = String(d2.passToken)
      if (userId) jar.userId = userId
    }

    // step 3：跟随 location 换 serviceToken
    const serviceToken = await followForServiceToken(location, ua, jar)
    if (!serviceToken) return { ok: false, error: "未能获取 serviceToken，请改用网页登录" }
    saveAuth({ serviceToken, ssecurity, userId, agentId, clientId })
    const pt = usableCookieValue(jar.passToken)
    if (pt && userId) savePassCredential({ passToken: pt, userId, deviceId: clientId })
    return { ok: true }
  } catch (e: any) {
    return { ok: false, error: `网络错误：${e?.message || e}` }
  }
}

/** 极简相对 URL 解析（JSC 无 URL 全局对象） */
function resolveUrl(base: string, ref: string): string {
  if (/^https?:\/\//i.test(ref)) return ref
  const m = base.match(/^(https?:\/\/[^/]+)(\/.*)?$/i)
  const origin = m ? m[1] : ""
  const path = (m && m[2]) || "/"
  if (ref.startsWith("//")) return (m ? m[1].split(":")[0] : "https") + ":" + ref
  if (ref.startsWith("/")) return origin + ref
  return origin + path.replace(/\/[^/]*$/, "/") + ref
}

/** GET location（最多跟 5 跳重定向），收集 serviceToken cookie */
async function followForServiceToken(location: string, ua: string, jar: Record<string, string>): Promise<string> {
  let url = location
  for (let i = 0; i < 6; i++) {
    const res = await fetchT(url, {
      method: "GET",
      headers: { "User-Agent": ua, Cookie: cookieHeader(jar) },
      handleRedirect: async () => null,
    }, 10000)
    storeCookies(jar, res)
    if (jar.serviceToken) return jar.serviceToken
    const st = Number(res?.status ?? 0)
    const loc = headerOf(res, "location")
    if (st >= 300 && st < 400 && loc) {
      url = resolveUrl(url, loc)
      continue
    }
    break
  }
  return jar.serviceToken || ""
}

// ── passToken：网页登录结果 + 静默续期 ──
// 网页登录（WebViewController）拿到 account.xiaomi.com 的 passToken / userId cookie 后，
// 带 cookie 请求 serviceLogin?_json=true（同 micloud _login_step1 / MiService _serviceLogin），
// 返回 code 0 时含 ssecurity / nonce / location，再跟随 location 换 serviceToken。
// serviceToken 失效时用同一条路径静默续期。日志只写「有/无」，不输出任何凭据值。

export const KC_PASS_TOKEN = "mj_pass_token"
export const KC_DEVICE_ID = "mj_device_id"
const ST_RENEW_LOCK = "mj_renew_lock"
/** 网络等临时失败后，本进程 60 秒内不重复续期 */
const RENEW_TEMP_BACKOFF_MS = 60 * 1000
const RENEW_LOCK_TTL_MS = 30 * 1000

/** 网页登录入口（302 到 /fe/service/login 网页，用户自行完成验证码 / 滑块） */
export const WEB_LOGIN_URL = `${ACCOUNT}/pass/serviceLogin?sid=${SID}&_json=false`
/** 带 passToken 换 ssecurity / location 的接口 */
export const SERVICE_LOGIN_JSON_URL = `${ACCOUNT}/pass/serviceLogin?sid=${SID}&_json=true`

export interface PassCredential {
  passToken: string
  userId: string
  deviceId: string
}

export function newDeviceId(): string {
  return randomString(16, "ABCDEF0123456789")
}

export function getPassCredential(): PassCredential | null {
  try {
    if (!Keychain.contains(KC_PASS_TOKEN) || !Keychain.contains(KC_USER_ID)) return null
    const passToken = Keychain.get(KC_PASS_TOKEN) || ""
    const userId = Keychain.get(KC_USER_ID) || ""
    const deviceId = (Keychain.contains(KC_DEVICE_ID) && Keychain.get(KC_DEVICE_ID)) ||
      (Keychain.contains(KC_CLIENT_ID) && Keychain.get(KC_CLIENT_ID)) || ""
    if (!passToken || !userId || !deviceId) return null
    return { passToken, userId, deviceId }
  } catch {
    return null
  }
}

export function hasPassToken(): boolean {
  return getPassCredential() !== null
}

export function savePassCredential(c: PassCredential) {
  const opt = { accessibility: "first_unlock_this_device" as const }
  Keychain.set(KC_PASS_TOKEN, c.passToken, opt)
  Keychain.set(KC_USER_ID, String(c.userId), opt)
  Keychain.set(KC_DEVICE_ID, c.deviceId, opt)
}

function usableCookieValue(v: any): string {
  const s = String(v ?? "").trim()
  return s && s !== "EXPIRED" && s !== "deleted" ? s : ""
}

/** Cookie 域名是否属于小米账号 / 米家（xiaomi.com、mi.com 及子域） */
export function isXiaomiCookieDomain(domain: string): boolean {
  const d = String(domain || "").trim().toLowerCase().replace(/^\./, "")
  return /(^|\.)(xiaomi\.com|mi\.com)$/.test(d)
}

export interface XiaomiWebCookies {
  passToken?: string
  userId?: string
  deviceId?: string
  cUserId?: string
}

/** 从 WebView cookie 列表里挑出 passToken / userId / deviceId（跳过 EXPIRED 与空值） */
export function pickXiaomiCookies(cookies: Array<{ name: string; value: string; domain?: string }>): XiaomiWebCookies {
  const out: XiaomiWebCookies = {}
  const rank = (domain?: string) => {
    const d = String(domain || "").toLowerCase().replace(/^\./, "")
    return d === "account.xiaomi.com" ? 2 : isXiaomiCookieDomain(d) ? 1 : 0
  }
  const best: Record<string, number> = {}
  for (const c of cookies || []) {
    if (!c || !c.name) continue
    const r = rank(c.domain)
    if (r === 0) continue
    const v = usableCookieValue(c.value)
    if (!v) continue
    const name = c.name
    if (name !== "passToken" && name !== "userId" && name !== "deviceId" && name !== "cUserId") continue
    if (name === "userId" && !/^\d+$/.test(v)) continue
    if (best[name] !== undefined && best[name] >= r) continue
    best[name] = r
    ;(out as any)[name] = v
  }
  return out
}

/** sts 回调（登录完成后跳转的 location） */
export function isStsCallbackUrl(url: string): boolean {
  return /^https?:\/\/sts\.api\.io\.mi\.com\/sts(\?|\/|$)/i.test(String(url || ""))
}

/** 极简 query 解析（JSC 无 URL / URLSearchParams） */
export function parseQuery(url: string): Record<string, string> {
  const out: Record<string, string> = {}
  const s = String(url || "")
  const q = s.indexOf("?")
  if (q < 0) return out
  const tail = s.slice(q + 1).split("#")[0]
  for (const part of tail.split("&")) {
    if (!part) continue
    const i = part.indexOf("=")
    const k = i >= 0 ? part.slice(0, i) : part
    const v = i >= 0 ? part.slice(i + 1) : ""
    try {
      out[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, " "))
    } catch {
      out[k] = v
    }
  }
  return out
}

/** 带 passToken 的 serviceLogin 请求（纯函数，便于单测） */
export function buildPassTokenLoginRequest(c: PassCredential, ua: string): { url: string; headers: Record<string, string> } {
  return {
    url: SERVICE_LOGIN_JSON_URL,
    headers: {
      "User-Agent": ua,
      Cookie: cookieHeader({ deviceId: c.deviceId, userId: c.userId, passToken: c.passToken }),
    },
  }
}

export interface ServiceLoginAuth {
  code: number
  ssecurity: string
  location: string
  nonce: string
  userId: string
  cUserId: string
  passToken: string
  notificationUrl: string
  captchaUrl: string
  hasSign: boolean
  desc: string
}

/** 解析 serviceLogin / serviceLoginAuth2 的 &&&START&&& JSON */
export function parseServiceLoginResponse(text: string): ServiceLoginAuth {
  const d = parseXiaomiJson(text) || {}
  const s = (v: any) => (v === undefined || v === null ? "" : String(v))
  return {
    code: Number(d.code ?? -1),
    ssecurity: s(d.ssecurity),
    location: s(d.location),
    nonce: s(d.nonce),
    userId: s(d.userId),
    cUserId: s(d.cUserId),
    passToken: s(d.passToken),
    notificationUrl: s(d.notificationUrl),
    captchaUrl: s(d.captchaUrl),
    hasSign: !!d._sign,
    desc: s(d.desc || d.description),
  }
}

/** clientSign = b64(sha1("nonce=<nonce>&<ssecurity>"))（MiService _securityTokenService） */
export function clientSignOf(nonce: string, ssecurity: string): string {
  return b64Encode(sha1(utf8Encode(`nonce=${nonce}&${ssecurity}`)))
}

/** 跟随 location 换 serviceToken；拿不到时带 clientSign 再试一次 */
async function exchangeServiceToken(location: string, nonce: string, ssecurity: string, ua: string, jar: Record<string, string>): Promise<string> {
  const st = await followForServiceToken(location, ua, jar)
  if (st || !nonce || location.includes("clientSign=")) return st
  const sep = location.includes("?") ? "&" : "?"
  return followForServiceToken(`${location}${sep}clientSign=${encodeURIComponent(clientSignOf(nonce, ssecurity))}`, ua, jar)
}

export type PassTokenLoginResult =
  | { ok: true }
  | { ok: false; reason: "invalid" | "network" | "no_token" | "error"; error: string }

/** 用 passToken 换 ssecurity + serviceToken 并保存（网页登录完成 / 静默续期共用） */
export async function loginWithPassToken(c: PassCredential, o: { agentId?: string } = {}): Promise<PassTokenLoginResult> {
  const agentId = o.agentId || randomString(13, "ABCDEF")
  const ua = userAgent(agentId)
  let auth: ServiceLoginAuth
  const jar: Record<string, string> = { deviceId: c.deviceId, userId: c.userId }
  try {
    const req = buildPassTokenLoginRequest(c, ua)
    const res = await fetchT(req.url, { method: "GET", headers: req.headers, handleRedirect: async () => null }, 10000)
    storeCookies(jar, res)
    auth = parseServiceLoginResponse(await res.text())
  } catch (e: any) {
    return { ok: false, reason: "network", error: `网络错误：${e?.message || e}` }
  }
  // 服务端在失败时用 Set-Cookie 把 passToken 置为 EXPIRED，不能带进后续请求
  for (const k of Object.keys(jar)) if (!usableCookieValue(jar[k])) delete jar[k]
  if (!auth.ssecurity) {
    // 实测：passToken 无效时返回 code 70016 + _sign / qs / callback（与未登录相同）
    if (auth.code === 70016 || auth.hasSign) return { ok: false, reason: "invalid", error: "passToken 已失效，请重新登录" }
    return { ok: false, reason: "error", error: auth.desc || `换取 ssecurity 失败（code ${auth.code}）` }
  }
  const userId = auth.userId || c.userId
  jar.userId = userId
  if (auth.cUserId) jar.cUserId = auth.cUserId
  const rotated = usableCookieValue(auth.passToken) || usableCookieValue(jar.passToken) || c.passToken
  delete jar.passToken
  // 个别情况 serviceLogin 已直接下发 serviceToken、没有 location
  let serviceToken = usableCookieValue(jar.serviceToken)
  try {
    if (auth.location) serviceToken = (await exchangeServiceToken(auth.location, auth.nonce, auth.ssecurity, ua, jar)) || serviceToken
  } catch (e: any) {
    return { ok: false, reason: "network", error: `网络错误：${e?.message || e}` }
  }
  if (!serviceToken) return { ok: false, reason: "no_token", error: "未能获取 serviceToken" }
  saveAuth({ serviceToken, ssecurity: auth.ssecurity, userId, agentId, clientId: c.deviceId })
  savePassCredential({ passToken: rotated, userId, deviceId: c.deviceId })
  return { ok: true }
}

/** 网页回调里直接带了 ssecurity 时：跟随回调 URL 换 serviceToken */
export async function loginWithStsCallback(stsUrl: string, ssecurity: string, cred: { userId: string; deviceId: string; passToken?: string }): Promise<boolean> {
  if (!ssecurity || !cred.userId) return false
  const agentId = randomString(13, "ABCDEF")
  const ua = userAgent(agentId)
  const jar: Record<string, string> = { deviceId: cred.deviceId, userId: cred.userId }
  const nonce = parseQuery(stsUrl).nonce || ""
  const serviceToken = await exchangeServiceToken(stsUrl, nonce, ssecurity, ua, jar)
  if (!serviceToken) return false
  saveAuth({ serviceToken, ssecurity, userId: cred.userId, agentId, clientId: cred.deviceId })
  if (cred.passToken) savePassCredential({ passToken: cred.passToken, userId: cred.userId, deviceId: cred.deviceId })
  return true
}

let renewing: Promise<boolean> | null = null
let lastTempFailAt = 0

function currentServiceToken(): string {
  try { return (Keychain.contains(KC_SERVICE_TOKEN) && Keychain.get(KC_SERVICE_TOKEN)) || "" } catch { return "" }
}

function sleepMs(ms: number) {
  return new Promise<void>((r) => setTimeout(() => r(), ms))
}

/**
 * serviceToken 失效时用 passToken 静默续期。
 * 同进程内并发调用共用一个 Promise；跨进程（小组件 / AppIntent / 设置页）用 Storage 锁，
 * 持锁方之外的进程等待对方写入新 serviceToken。
 */
export function renewServiceToken(): Promise<boolean> {
  if (!renewing) {
    renewing = doRenew().finally(() => { renewing = null })
  }
  return renewing
}

async function doRenew(): Promise<boolean> {
  const cred = getPassCredential()
  if (!cred) return false
  const now = Date.now()
  if (now - lastTempFailAt < RENEW_TEMP_BACKOFF_MS) return false
  const before = currentServiceToken()
  let lock = 0
  try { lock = Number(Storage.get<number>(ST_RENEW_LOCK, { shared: true }) || 0) } catch {}
  if (lock && now - lock < RENEW_LOCK_TTL_MS) {
    // 另一进程正在续期：最多等 6 秒看它是否写入新 serviceToken
    for (let i = 0; i < 12; i++) {
      await sleepMs(500)
      const t = currentServiceToken()
      if (t && t !== before) return true
    }
    return false
  }
  try { Storage.set(ST_RENEW_LOCK, now, { shared: true }) } catch {}
  try {
    let agentId = ""
    try { agentId = (Keychain.contains(KC_AGENT_ID) && Keychain.get(KC_AGENT_ID)) || "" } catch {}
    const r = await loginWithPassToken(cred, { agentId: agentId || undefined })
    console.log(`mijia renew: ${r.ok ? "成功" : "失败"}`)
    if (r.ok) {
      lastTempFailAt = 0
      return true
    }
    if (r.reason === "invalid") {
      // passToken 已失效：删掉，避免小组件每次刷新都去撞账号接口；之后提示重新登录
      try { Keychain.remove(KC_PASS_TOKEN) } catch {}
    } else {
      lastTempFailAt = Date.now()
    }
    return false
  } finally {
    try { Storage.remove(ST_RENEW_LOCK, { shared: true }) } catch {}
  }
}

/** 仅供单测：重置进程内续期状态 */
export function _resetRenewStateForTest() {
  renewing = null
  lastTempFailAt = 0
}

// ── 加密 API 请求 ──

function isTokenExpired(json: any): boolean {
  const code = Number(json?.code ?? 0)
  const msg = String(json?.message || "")
  return code === 2 || code === 3 || msg.includes("auth err") || msg === "invalid signature" || msg === "SERVICETOKEN_EXPIRED"
}

/**
 * POST https://api.io.mi.com/app<path>，RC4 加密，返回解密后的 JSON。
 * serviceToken 失效（401/403、code 2/3）或缺失时，先用 passToken 静默续期并重试一次；
 * 续期失败才抛 tokenExpired（界面提示「打开脚本重新登录」）。
 */
export async function miRequest(path: string, data: any, timeoutMs = 8000): Promise<any> {
  if (!getAuth() && !(await renewServiceToken())) throw new MiCloudError("未登录", 0, true)
  try {
    return await miRequestOnce(path, data, timeoutMs)
  } catch (e) {
    if (!(e instanceof MiCloudError && e.tokenExpired)) throw e
    if (!(await renewServiceToken())) throw e
    return miRequestOnce(path, data, timeoutMs)
  }
}

async function miRequestOnce(path: string, data: any, timeoutMs: number): Promise<any> {
  const auth = getAuth()
  if (!auth) throw new MiCloudError("未登录", 0, true)
  const url = apiBase(auth.country) + path
  const nonce = genNonce()
  const sNonce = signedNonce(auth.ssecurity, nonce)
  const body = generateEncParams(url, "POST", sNonce, nonce, { data: JSON.stringify(data) }, auth.ssecurity)
  const res = await fetchT(url, {
    method: "POST",
    headers: {
      "User-Agent": userAgent(auth.agentId),
      "x-xiaomi-protocal-flag-cli": "PROTOCAL-HTTP2",
      "Accept-Encoding": "identity",
      "Content-Type": "application/x-www-form-urlencoded",
      "MIOT-ENCRYPT-ALGORITHM": "ENCRYPT-RC4",
      Cookie: [
        "sdkVersion=accountsdk-18.8.15",
        `deviceId=${auth.clientId}`,
        `userId=${auth.userId}`,
        `yetAnotherServiceToken=${auth.serviceToken}`,
        `serviceToken=${auth.serviceToken}`,
        "locale=zh_CN",
        "timezone=GMT+08:00",
        "channel=MI_APP_STORE",
      ].join("; "),
    },
    body: formEncode(body),
    handleRedirect: async () => null,
  }, timeoutMs)
  const status = Number(res?.status ?? 0)
  if (status === 401 || status === 403) throw new MiCloudError(`HTTP ${status}`, status, true)
  if (!res.ok) throw new MiCloudError(`HTTP ${status}`, status)
  const text = await res.text()
  let json: any
  try {
    json = JSON.parse(decryptRc4(sNonce, text))
  } catch {
    // 少数错误响应是明文 JSON
    try { json = JSON.parse(text) } catch { throw new MiCloudError("响应解密失败") }
  }
  if (isTokenExpired(json)) throw new MiCloudError(json.message || "token 失效", Number(json.code || 0), true)
  return json
}

export interface MiDevice {
  did: string
  name: string
  model: string
  isOnline: boolean
  icon?: string
  specType?: string
}

/** /home/device_list */
export async function getDeviceList(): Promise<MiDevice[]> {
  const json = await miRequest("/home/device_list", {
    getVirtualModel: false,
    getHuamiDevices: 0,
    get_split_device: false,
    support_smart_home: true,
  }, 12000)
  if (json.code !== 0) throw new MiCloudError(json.message || `device_list code ${json.code}`, Number(json.code || 0))
  const list: any[] = json?.result?.list || []
  return list.map((d) => ({
    did: String(d.did),
    name: String(d.name || d.did),
    model: String(d.model || ""),
    isOnline: !!d.isOnline,
    icon: d.icon ? String(d.icon) : undefined,
    specType: d.spec_type ? String(d.spec_type) : undefined,
  }))
}

export interface PropParam { did: string; siid: number; piid: number }
export interface PropSetParam extends PropParam { value: any }

/** /miotspec/prop/get */
export async function getProps(params: PropParam[]): Promise<any[]> {
  const json = await miRequest("/miotspec/prop/get", { params })
  if (json.code !== 0) throw new MiCloudError(json.message || `prop/get code ${json.code}`, Number(json.code || 0))
  return json?.result || []
}

/** /miotspec/prop/set */
export async function setProps(params: PropSetParam[]): Promise<any[]> {
  const json = await miRequest("/miotspec/prop/set", { params })
  if (json.code !== 0) throw new MiCloudError(json.message || `prop/set code ${json.code}`, Number(json.code || 0))
  return json?.result || []
}

/** /user/get_user_device_data：蓝牙设备事件兜底（参考 Xiaomi Miot Auto） */
export async function getUserDeviceData(did: string, key: string, limit = 1): Promise<any[]> {
  const now = Math.floor(Date.now() / 1000)
  const json = await miRequest("/user/get_user_device_data", {
    did,
    key,
    type: "prop",
    time_start: now - 86400 * 7,
    time_end: now + 60,
    limit,
  })
  if (json.code !== 0) throw new MiCloudError(json.message || `user_device_data code ${json.code}`, Number(json.code || 0))
  return json?.result || []
}