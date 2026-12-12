// ============================================================
// 米家小组件 · 小米云客户端
// 登录（账号密码 / 扫码）+ RC4 加密请求
// 算法对照 micloud(miutils.py) 与 homebridge-miot(MiCloud.js)：
//   signed_nonce = b64(sha256(b64dec(ssecurity) + b64dec(nonce)))
//   rc4_hash__   = b64(sha1("POST&<path>&data=<json>&<signed_nonce>"))
//   各字段用 RC4(signed_nonce, 丢弃前1024字节) 加密后再算 signature
// 凭据只存 Keychain，不保存密码。
// ============================================================

import { fetch, type AbortSignal } from "scripting"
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

export function hasAuth(): boolean {
  return getAuth() !== null
}

export function saveAuth(a: { serviceToken: string; ssecurity: string; userId: string; agentId?: string; clientId?: string }) {
  const opt = { accessibility: "first_unlock_this_device" as const }
  Keychain.set(KC_SERVICE_TOKEN, a.serviceToken, opt)
  Keychain.set(KC_SSECURITY, a.ssecurity, opt)
  Keychain.set(KC_USER_ID, String(a.userId), opt)
  Keychain.set(KC_AGENT_ID, a.agentId || randomString(13, "ABCDEF"), opt)
  Keychain.set(KC_CLIENT_ID, a.clientId || randomString(6, "abcdefghijklmnopqrstuvwxyz"), opt)
}

export function clearAuth() {
  for (const k of [KC_SERVICE_TOKEN, KC_SSECURITY, KC_USER_ID, KC_AGENT_ID, KC_CLIENT_ID]) {
    try { Keychain.remove(k) } catch {}
  }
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
  /** 需要扫码 / 身份验证 */
  needQr?: boolean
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
      if (d2.notificationUrl && !d2.ssecurity) {
        return { ok: false, needQr: true, notificationUrl: d2.notificationUrl }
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
    if (!serviceToken) return { ok: false, error: "未能获取 serviceToken，请改用扫码登录" }
    saveAuth({ serviceToken, ssecurity, userId, agentId, clientId })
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

export interface QrSession {
  qr: string
  lp: string
  loginUrl: string
  timeout: number
}

/** 创建扫码登录会话（longPolling/loginUrl） */
export async function createQrSession(): Promise<QrSession> {
  const agentId = randomString(13, "ABCDEF")
  const ua = userAgent(agentId)
  const qs = formEncode({
    _qrsize: "480",
    qs: `?sid=${SID}&_json=true`,
    callback: STS_CALLBACK,
    _hasLogo: "false",
    sid: SID,
    serviceParam: "",
    _locale: "zh_CN",
    _dc: String(Date.now()),
  })
  const res = await fetchT(`${ACCOUNT}/longPolling/loginUrl?${qs}`, {
    method: "GET",
    headers: { "User-Agent": ua },
    handleRedirect: async () => null,
  }, 10000)
  const data = parseXiaomiJson(await res.text())
  if (!data.lp || !data.loginUrl) throw new MiCloudError("扫码会话创建失败")
  return { qr: data.qr || "", lp: data.lp, loginUrl: data.loginUrl, timeout: Number(data.timeout || 60) }
}

export interface QrPollResult {
  success: boolean
  expired?: boolean
  ssecurity?: string
  userId?: string
  cUserId?: string
  passToken?: string
  location?: string
  desc?: string
}

/** 长轮询等待扫码确认 */
export async function pollQrLogin(lpUrl: string, timeoutSec: number, signal?: AbortSignal): Promise<QrPollResult> {
  const sep = lpUrl.includes("?") ? "&" : "?"
  const url = `${lpUrl}${sep}_=${Date.now()}`
  const opts: any = {
    method: "GET",
    headers: { "User-Agent": userAgent(randomString(13, "ABCDEF")) },
    handleRedirect: async () => null,
  }
  if (signal) opts.signal = signal
  const res = await fetchT(url, opts, (timeoutSec + 15) * 1000)
  const text = await res.text()
  let data: any
  try {
    data = parseXiaomiJson(text)
  } catch {
    return { success: false, desc: "轮询响应解析失败" }
  }
  if (data.ssecurity && data.userId && data.location) {
    return {
      success: true,
      ssecurity: data.ssecurity,
      userId: String(data.userId),
      cUserId: data.cUserId ? String(data.cUserId) : undefined,
      passToken: data.passToken ? String(data.passToken) : undefined,
      location: data.location,
    }
  }
  const desc = String(data.desc || data.description || data.message || "")
  const expired = /过期|失效|expire/i.test(desc) || data.code === 81003
  return { success: false, expired, desc }
}

export type QrLoopOutcome =
  | { kind: "success"; result: QrPollResult }
  | { kind: "expired" }
  | { kind: "stale" }

export interface QrLoopOptions {
  /** 本轮轮询是否仍有效（刷新二维码 / 关闭页面后返回 false，旧轮询的结果一律丢弃） */
  isCurrent: () => boolean
  onStatus?: (status: string) => void
  signal?: AbortSignal
  deadlineMs?: number
  poll?: (lp: string, timeoutSec: number, signal?: AbortSignal) => Promise<QrPollResult>
  sleep?: (ms: number) => Promise<void>
}

/** 对一个扫码会话循环长轮询，直到确认 / 过期 / 被新一轮取代 */
export async function runQrPollLoop(session: QrSession, o: QrLoopOptions): Promise<QrLoopOutcome> {
  const poll = o.poll || pollQrLogin
  const sleep = o.sleep || ((ms: number) => new Promise<void>((r) => setTimeout(() => r(), ms)))
  const deadline = Date.now() + (o.deadlineMs ?? 5 * 60 * 1000)
  while (Date.now() < deadline) {
    if (!o.isCurrent()) return { kind: "stale" }
    try {
      const r = await poll(session.lp, session.timeout, o.signal)
      if (!o.isCurrent()) return { kind: "stale" }
      if (r.success) return { kind: "success", result: r }
      if (r.expired) return { kind: "expired" }
      if (o.onStatus) o.onStatus("等待扫码确认…")
    } catch {
      if (!o.isCurrent()) return { kind: "stale" }
      if (o.onStatus) o.onStatus("网络波动，重试中…")
      await sleep(2000)
    }
  }
  return o.isCurrent() ? { kind: "expired" } : { kind: "stale" }
}

/** 扫码确认后：用 location 换 serviceToken 并保存凭据 */
export async function completeQrLogin(p: QrPollResult): Promise<boolean> {
  if (!p.ssecurity || !p.userId || !p.location) return false
  const agentId = randomString(13, "ABCDEF")
  const clientId = randomString(6, "abcdefghijklmnopqrstuvwxyz")
  const jar: Record<string, string> = { deviceId: clientId, userId: p.userId }
  if (p.cUserId) jar.cUserId = p.cUserId
  if (p.passToken) jar.passToken = p.passToken
  const serviceToken = await followForServiceToken(p.location, userAgent(agentId), jar)
  if (!serviceToken) return false
  saveAuth({ serviceToken, ssecurity: p.ssecurity, userId: p.userId, agentId, clientId })
  return true
}

// ── 加密 API 请求 ──

function isTokenExpired(json: any): boolean {
  const code = Number(json?.code ?? 0)
  const msg = String(json?.message || "")
  return code === 2 || code === 3 || msg.includes("auth err") || msg === "invalid signature" || msg === "SERVICETOKEN_EXPIRED"
}

/** POST https://api.io.mi.com/app<path>，RC4 加密，返回解密后的 JSON */
export async function miRequest(path: string, data: any, timeoutMs = 8000): Promise<any> {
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