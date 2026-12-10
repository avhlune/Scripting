// ============================================================
// 数据服务层：公共工具 + 各卡片模块的统一出口
// ============================================================

/** 规范化 URL 地址：没写协议补 http://，去掉结尾斜杠 */
export function normalizeUrl(raw: string): string {
  let s = (raw || "").trim()
  if (!s) return ""
  if (!/^https?:\/\//i.test(s)) s = "http://" + s
  return s.replace(/\/+$/, "")
}

// 转发 Surge API 配置（给 IP 卡片查最终策略名与入口 IP）
export {
  SURGE_ENDPOINT_KEY,
  SURGE_KEY_KEY,
  getSurgeSettings,
  saveSurgeSettings,
  clearSurgeSettings,
  hasSurgeConfigured,
  querySurgeLandingMeta,
  probeSurge,
  type SurgeSettings,
  type SurgeLandingMeta,
} from "./surge"

// 转发机场订阅卡片模块导出
export {
  SUB_NAME_KEY,
  SUB_URL_KEY,
  SUB_DATA_KEY,
  getSubSettings,
  saveSubSettings,
  hasSubConfigured,
  getSubData,
  refreshSubData,
  type SubSettings,
} from "./sub"

// 转发 IP 检测卡片模块导出
export {
  IP_CACHE_KEY,
  IPAPI_KEY_KEY,
  IP_MARK_KEY,
  getIpSettings,
  saveIpSettings,
  clearIpapiKey,
  hasIpapiConfigured,
  probeIpapiKey,
  getIpData,
  refreshIpData,
  flagEmoji,
  type IpSettings,
} from "./ipcard"

// 转发 Magpie 网关看板模块导出
export {
  MAGPIE_ENDPOINT_KEY,
  MAGPIE_KEY,
  MAGPIE_QUOTA_PATH_KEY,
  MAGPIE_CACHE_KEY,
  MAGPIE_WB_CACHE_KEY,
  getMagpieData,
  getMagpieSettings,
  getMagpieWorkBuddyData,
  hasMagpieConfigured,
  parseMagpieInput,
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  saveMagpieData,
  type MagpieSettings,
} from "./magpie"
