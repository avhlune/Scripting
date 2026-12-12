// ============================================================
// 米家小组件 · 跳转米家 App 设备页的深链
// 默认格式来自 al-one/hass-xiaomi-miot（core/device.py 的 app_link）：
//   mihome://device?uid=<小米ID>&did=<设备ID>
// 可在设置页「高级 → 跳转链接格式」自定义（Storage 键 mj_deeplink_tpl），
// 占位符 {did} {model} {uid} {server}；留空用默认
// ============================================================

import { KC_USER_ID, getCountry } from "./mi_cloud"

export const ST_DEEPLINK_TPL = "mj_deeplink_tpl"
export const ST_SMALL_TAP = "mj_small_tap"
export const DEFAULT_DEEPLINK_TPL = "mihome://device?uid={uid}&did={did}"

export type SmallTapMode = "toggle" | "open"

export interface DeepLinkVars {
  did: string
  model?: string
  uid?: string
  server?: string
}

/** 模板为空或没有 scheme（如 "abc"）时回退默认格式 */
export function normalizeTemplate(tpl?: string | null): string {
  const t = String(tpl ?? "").trim()
  if (!t || !/^[a-z][a-z0-9+.-]*:/i.test(t)) return DEFAULT_DEEPLINK_TPL
  return t
}

/** 纯函数：替换全部 {did} {model} {uid} {server}，值做 URL 编码；未知占位符原样保留 */
export function fillDeepLink(tpl: string | null | undefined, vars: DeepLinkVars): string {
  const t = normalizeTemplate(tpl)
  const map: Record<string, string> = {
    did: String(vars.did ?? ""),
    model: String(vars.model ?? ""),
    uid: String(vars.uid ?? ""),
    server: String(vars.server ?? ""),
  }
  return t.replace(/\{(did|model|uid|server)\}/g, (_m, k: string) => encodeURIComponent(map[k]))
}

// ── 存取 ──

export function getDeepLinkTemplate(): string {
  try {
    const v = Storage.get<string>(ST_DEEPLINK_TPL, { shared: true }) ?? Storage.get<string>(ST_DEEPLINK_TPL)
    return typeof v === "string" ? v : ""
  } catch {
    return ""
  }
}

/** 留空即恢复默认 */
export function setDeepLinkTemplate(tpl: string) {
  const v = String(tpl || "").trim()
  try {
    if (v) {
      Storage.set(ST_DEEPLINK_TPL, v, { shared: true })
      Storage.set(ST_DEEPLINK_TPL, v)
    } else {
      Storage.remove(ST_DEEPLINK_TPL, { shared: true })
      Storage.remove(ST_DEEPLINK_TPL)
    }
  } catch {}
}

export function getSmallTapMode(): SmallTapMode {
  try {
    const v = Storage.get<string>(ST_SMALL_TAP, { shared: true }) ?? Storage.get<string>(ST_SMALL_TAP)
    return v === "open" ? "open" : "toggle"
  } catch {
    return "toggle"
  }
}

export function setSmallTapMode(m: SmallTapMode) {
  const v = m === "open" ? "open" : "toggle"
  try {
    Storage.set(ST_SMALL_TAP, v, { shared: true })
    Storage.set(ST_SMALL_TAP, v)
  } catch {}
}

function readUserId(): string {
  try {
    return Keychain.contains(KC_USER_ID) ? String(Keychain.get(KC_USER_ID) || "") : ""
  } catch {
    return ""
  }
}

/** 设备深链：opts 未给的项从 Storage / Keychain 读取 */
export function deviceDeepLink(
  did: string,
  model?: string,
  opts?: { template?: string | null; uid?: string; server?: string },
): string {
  const template = opts && opts.template !== undefined ? opts.template : getDeepLinkTemplate()
  const uid = opts && opts.uid !== undefined ? opts.uid : readUserId()
  const server = opts && opts.server !== undefined ? opts.server : getCountry()
  return fillDeepLink(template, { did, model, uid, server })
}

/** 小组件一次渲染里多次取链接：模板 / uid / 区域只读一次 */
export function makeDeepLinkResolver(): (did: string, model?: string) => string {
  const template = getDeepLinkTemplate()
  const uid = readUserId()
  const server = getCountry()
  return (did, model) => fillDeepLink(template, { did, model, uid, server })
}
