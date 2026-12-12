// ============================================================
// 米家小组件 · 网页登录（抓 passToken）
// WebViewController 打开小米官方登录页，用户在网页里完成手机号 / 短信验证码 / 滑块。
// 两条检测路径，任一成功即可：
//   1. shouldAllowRequest 截获跳转到 sts.api.io.mi.com/sts 的回调（带 ssecurity 时直接换 serviceToken）
//   2. 轮询 getCookies 读 account.xiaomi.com 的 passToken / userId
// 拿到 passToken 后走 mi_cloud.loginWithPassToken（serviceLogin?_json=true → location → serviceToken）。
// 调试输出只写「有/无」，不输出任何 token / cookie 值。
// ============================================================

import { type Cookie } from "scripting"
import {
  KC_DEVICE_ID, WEB_LOGIN_URL, isStsCallbackUrl, isXiaomiCookieDomain, loginWithPassToken,
  loginWithStsCallback, newDeviceId, parseQuery, pickXiaomiCookies, PassCredential, PassTokenLoginResult,
} from "./mi_cloud"

const ACCOUNT_COOKIE_URL = "https://account.xiaomi.com/"
const DEFAULT_POLL_MS = 1500
const DEFAULT_DEADLINE_MS = 10 * 60 * 1000
/** 换取失败（非 passToken 失效）后的重试间隔与上限，避免每次轮询都撞账号接口 */
const RETRY_GAP_MS = 5000
const MAX_FAILED_EXCHANGES = 4

export type WebLoginResult =
  | { ok: true; via: "sts" | "cookie" }
  | { ok: false; reason: "cancelled" | "timeout" | "failed"; error: string }

/** 测试注入点：真机下全部用默认值 */
export interface WebLoginDeps {
  createController?: () => WebViewController
  sleep?: (ms: number) => Promise<void>
  pollMs?: number
  deadlineMs?: number
  loginWithPassToken?: (c: PassCredential) => Promise<PassTokenLoginResult>
  loginWithStsCallback?: typeof loginWithStsCallback
  getDeviceId?: () => string
  log?: (msg: string) => void
}

function storedDeviceId(): string {
  try {
    const v = Keychain.contains(KC_DEVICE_ID) ? Keychain.get(KC_DEVICE_ID) : null
    return v || newDeviceId()
  } catch {
    return newDeviceId()
  }
}

/** 打开网页登录，登录成功后关闭网页并保存凭据 */
export async function runWebLogin(deps: WebLoginDeps = {}): Promise<WebLoginResult> {
  const sleep = deps.sleep || ((ms: number) => new Promise<void>((r) => setTimeout(() => r(), ms)))
  const pollMs = deps.pollMs ?? DEFAULT_POLL_MS
  const deadline = Date.now() + (deps.deadlineMs ?? DEFAULT_DEADLINE_MS)
  const passLogin = deps.loginWithPassToken || ((c: PassCredential) => loginWithPassToken(c))
  const stsLogin = deps.loginWithStsCallback || loginWithStsCallback
  const log = deps.log || ((m: string) => console.log(m))
  const seededDeviceId = (deps.getDeviceId || storedDeviceId)()

  const wv = deps.createController ? deps.createController() : new WebViewController()
  let closed = false
  let done: WebLoginResult | null = null
  let lastError = ""
  let stsUrl = ""
  /** 已被服务端判定失效的 passToken（只在内存里比较，不输出） */
  const rejected: string[] = []
  let completing: Promise<void> | null = null
  let failedExchanges = 0
  let nextExchangeAt = 0
  let fatal = false
  let lastLogged = ""

  /** 先按 URL 匹配；缺 passToken / userId 时（例如 Path=/pass/auth 或 .xiaomi.com 上的 cookie）再扫全部 cookie */
  async function readCookies() {
    let list: Cookie[] = []
    try { list = await wv.getCookies(ACCOUNT_COOKIE_URL) } catch {}
    let ck = pickXiaomiCookies(list)
    if (!ck.passToken || !ck.userId) {
      try { ck = pickXiaomiCookies(list.concat(await wv.getAllCookies())) } catch {}
    }
    return ck
  }

  async function attempt(trigger: "sts" | "cookie"): Promise<void> {
    if (done) return
    const ck = await readCookies()
    const deviceId = ck.deviceId || seededDeviceId
    const line = `mijia web login(${trigger}): passToken ${ck.passToken ? "有" : "无"}, userId ${ck.userId ? "有" : "无"}, 回调 ${stsUrl ? "有" : "无"}`
    if (line !== lastLogged) { lastLogged = line; log(line) }

    // 首选：回调里直接带 ssecurity
    if (stsUrl) {
      const q = parseQuery(stsUrl)
      const userId = ck.userId || q.userId || ""
      if (q.ssecurity && userId) {
        try {
          if (await stsLogin(stsUrl, q.ssecurity, { userId, deviceId, passToken: ck.passToken })) {
            done = { ok: true, via: "sts" }
            return
          }
        } catch (e: any) {
          lastError = String(e?.message || e)
        }
      }
    }

    // 其次：passToken + userId + deviceId 换 ssecurity / location
    if (!ck.passToken || !ck.userId || rejected.includes(ck.passToken)) return
    if (Date.now() < nextExchangeAt) return
    const r = await passLogin({ passToken: ck.passToken, userId: ck.userId, deviceId })
    if (r.ok) {
      done = { ok: true, via: trigger }
      return
    }
    lastError = r.error
    log(`mijia web login: 换取凭据失败（${r.reason}）`)
    if (r.reason !== "invalid") {
      failedExchanges += 1
      nextExchangeAt = Date.now() + RETRY_GAP_MS
      if (failedExchanges >= MAX_FAILED_EXCHANGES) fatal = true
    } else {
      rejected.push(ck.passToken)
      // 旧的失效 passToken 留在 WebView 里会反复命中，删掉让用户重新登录
      try { await wv.deleteCookie({ name: "passToken" }) } catch {}
    }
  }

  /** 串行化：sts 回调与 cookie 轮询同时命中时只跑一次 */
  function tryComplete(trigger: "sts" | "cookie"): Promise<void> {
    if (!completing) completing = attempt(trigger).finally(() => { completing = null })
    return completing
  }

  wv.shouldAllowRequest = async (req) => {
    if (isStsCallbackUrl(req.url)) {
      stsUrl = req.url
      void tryComplete("sts")
      // 回调由脚本自己跟随换 serviceToken，网页里不再继续加载
      return false
    }
    return true
  }

  let presenting: Promise<void> = Promise.resolve()
  try {
    // 预置 deviceId，使网页登录与后续 serviceLogin 用同一个设备标识
    try {
      const existing = await readCookies()
      if (!existing.deviceId) {
        await wv.setCookie({
          name: "deviceId", value: seededDeviceId, domain: ".xiaomi.com", path: "/",
          isSecure: true, isHTTPOnly: false, isSessionOnly: false,
          expiresDate: new Date(Date.now() + 365 * 86400 * 1000),
        })
      }
    } catch {}

    void wv.loadURL(WEB_LOGIN_URL).catch(() => false)
    presenting = wv.present({ fullscreen: false, navigationTitle: "登录小米账号" }).then(
      () => { closed = true },
      () => { closed = true },
    )

    while (!done && !closed && !fatal && Date.now() < deadline) {
      await sleep(pollMs)
      if (done || closed) break
      await tryComplete("cookie")
    }
    if (completing) await completing
    // 用户刚登录完就手动关掉网页：再读一次 cookie
    if (!done && closed) await tryComplete("cookie")
  } finally {
    if (!closed) {
      try { wv.dismiss() } catch {}
      await Promise.race([presenting, sleep(1500)])
    }
    try { wv.dispose() } catch {}
  }

  if (done) return done
  if (fatal) return { ok: false, reason: "failed", error: lastError || "登录失败" }
  if (closed) return { ok: false, reason: lastError ? "failed" : "cancelled", error: lastError || "已取消" }
  return { ok: false, reason: "timeout", error: lastError || "登录超时，请重试" }
}

/** 退出登录：删除 WebView 数据仓里小米域名（xiaomi.com / mi.com）的全部 cookie */
export async function clearXiaomiWebCookies(createController?: () => WebViewController): Promise<number> {
  let wv: WebViewController | null = null
  let n = 0
  try {
    wv = createController ? createController() : new WebViewController()
    const all = await wv.getAllCookies()
    for (const c of all) {
      if (!isXiaomiCookieDomain(c.domain)) continue
      try {
        if (await wv.deleteCookie({ name: c.name, domain: c.domain, path: c.path })) n++
      } catch {}
    }
  } catch {}
  finally {
    try { wv?.dispose() } catch {}
  }
  return n
}
