// ============================================================
// 数据服务层：这里只做公共工具 + 各卡片模块的统一出口
// 具体数据抓取分别在各模块文件里（surge / sub / ipcard / magpie / calendar）
// ============================================================

/** 规范化 URL 地址：没写协议补 http://，去掉结尾斜杠 */
export function normalizeUrl(raw: string): string {
  let s = (raw || "").trim()
  if (!s) return ""
  if (!/^https?:\/\//i.test(s)) s = "http://" + s
  return s.replace(/\/+$/, "")
}

// 转发 Surge API 配置（只给 IP 卡片查入口用，没有独立看板）
export {
  SURGE_ENDPOINT_KEY,
  SURGE_KEY_KEY,
  getSurgeSettings,
  saveSurgeSettings,
  hasSurgeConfigured,
  probeSurge,
  type SurgeSettings,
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
  getIpData,
  refreshIpData,
  flagEmoji,
} from "./ipcard"

// 转发 Magpie 网关看板模块导出
export {
  WBQ_ENDPOINT_KEY,
  WBQ_KEY,
  clearWbQuotaSettings,
  getWbQuotaSettings,
  hasWbQuotaConfigured,
  saveWbQuotaSettings,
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
