// File: utils/ip.ts
// 获取 IP 信息并计算风险值（修正版）
import { fetch, Device } from "scripting"

export const API_URL = "http://ip-api.com/json/?lang=zh-CN"

// 国内探针：只有真正部署在境内的节点才有意义。
// ip.3322.net / ddns.oray.com 现在大量失效（2026-11 实测超时），换用 ipip 优先。
const CHINA_IP_APIS = [
  "https://myip.ipip.net",        // 首选：国内服务器，纯文本
  "https://ip.3322.net",          // 备用1
  "https://ddns.oray.com/checkip" // 备用2
]

export interface IPInfo {
  query: string;
  country: string;
  countryCode: string;
  regionName: string;
  city: string;
  isp: string;
  org: string;
  as: string;
  status: string;
  /** IPPure 给的住宅/机房、广播/原生、纯净度分 */
  isResidential?: boolean;
  isBroadcast?: boolean;
  fraudScore?: number;
}

const RISK_KEYWORDS = {
  dataCenter: [
    "数据中心", "机房", "IDC",
    "Amazon", "AWS", "Google", "Microsoft", "Azure", "Oracle", "Tencent", "Alibaba",
    "Cloudflare", "DMIT", "Vultr", "DigitalOcean", "Linode", "OVH", "Hetzner", "Contabo",
    "Leaseweb", "RackNerd", "CloudCone", "BandwagonHost", "V.PS", "Misaka", "Akile",
    "ByteVirt", "阿里云", "腾讯云", "华为云", "金山云", "UCloud",
    // 通用机房/托管词：没有品牌名时靠这些兜底
    "cloud", "hosting", "datacenter", "data center", "dedicated", "colocation",
    "server", "vps", "baremetal", "m247", "psychz", "choopa", "cogent", "leaseweb",
  ],
  homeBroadband: [
    "电信", "移动", "联通", "广电", "宽带", "家庭", "住宅",
    "ChinaNet", "Comcast", "Verizon", "AT&T", "Spectrum", "Cox",
    // 通用宽带词 + 香港主流家宽品牌（netvigator 是 HKT 的住宅宽带）
    "broadband", "residential", "fiber", "ftth", "adsl", "dsl", "cable",
    "netvigator", "hkt", "pccw",
  ],
  highRiskCountries: ["俄罗斯", "印度", "乌克兰"],
  vpnKeywords: ["VPN", "Proxy", "Tunnel", "虚拟", "加速器", "节点"]
};

/**
 * 获取本地活跃的网络接口信息
 * 只在真的存在 tun/utun/ppp 这类隧道接口（且拿到非内网 IPv4）时才算 VPN
 */
function getLocalNetworkInfo(): { hasVPNInterface: boolean; ifaceNames: string[] } {
  try {
    const interfaces = Device.networkInterfaces();
    const vpnInterfaceKeywords = ["utun", "ppp", "ipsec", "tun", "tap", "wireguard", "wg"];
    const ifaceNames: string[] = [];

    for (const [name, addresses] of Object.entries(interfaces || {})) {
      const lowerName = name.toLowerCase();
      if (!vpnInterfaceKeywords.some(kw => lowerName.includes(kw))) continue;
      const list = Array.isArray(addresses) ? addresses : [];
      const hasExternal = list.some((addr: any) => !addr.isInternal && addr.family === "IPv4");
      if (hasExternal) ifaceNames.push(name);
    }

    return { hasVPNInterface: ifaceNames.length > 0, ifaceNames };
  } catch (e) {
    return { hasVPNInterface: false, ifaceNames: [] };
  }
}

function isPrivateIP(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4) return false;
  if (parts[0] === 10) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 127) return true;
  if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT
  return false;
}

function analyzeISP(isp: string, org: string): {
  isDataCenter: boolean;
  isHomeBroadband: boolean;
  isVPNService: boolean;
  confidence: number;
} {
  const ispLower = (isp || "").toLowerCase();
  const orgLower = (org || "").toLowerCase();
  const combined = `${ispLower} ${orgLower}`;

  const isDataCenter = RISK_KEYWORDS.dataCenter.some(kw => combined.includes(kw.toLowerCase()));
  const isHomeBroadband = RISK_KEYWORDS.homeBroadband.some(kw => combined.includes(kw.toLowerCase()));
  const isVPNService = RISK_KEYWORDS.vpnKeywords.some(kw => combined.includes(kw.toLowerCase()));

  let confidence = 50;
  if (isDataCenter) confidence += 30;
  if (isVPNService) confidence += 20;
  if (isHomeBroadband) confidence -= 20;

  return { isDataCenter, isHomeBroadband, isVPNService, confidence: Math.max(0, Math.min(100, confidence)) };
}

function isOverseasIP(ipInfo: IPInfo): boolean {
  if (ipInfo.countryCode && ipInfo.countryCode !== "CN") return true;
  if (ipInfo.country && !ipInfo.country.includes("中国")) return true;
  return false;
}

/**
 * 综合判断 VPN/代理状态
 *
 * 关键修正：以前只有在「拿不到国内 IP」时才用海外 IP 兜底，
 * 结果全代理（国内探针也看到海外 IP）时两个 IP 一样，判定成直连。
 * 现在出口在海外本身就是代理的铁证，优先按它判。
 */
export function detectVPNStatus(
  ipInfo: IPInfo,
  chinaIP: string | null
): {
  isVPN: boolean;
  isProxy: boolean;
  proxyType: string;
  confidence: number;
  method: string;
} {
  const localInfo = getLocalNetworkInfo();
  const ispAnalysis = analyzeISP(ipInfo.isp, ipInfo.org);
  const intlIP = ipInfo.query;
  const overseas = isOverseasIP(ipInfo);

  let vpnScore = 0;
  let isProxy = false;
  let proxyType = "";
  const methods: string[] = [];

  // 1. 出口 IP 在海外：国内直连不可能出现，等同代理
  if (overseas) {
    isProxy = true;
    vpnScore += 50;
    methods.push("海外出口");
  }

  // 2. 国内探针和出口 IP 不同 = 分流代理
  if (chinaIP && intlIP && chinaIP !== intlIP) {
    isProxy = true;
    proxyType = "分流代理";
    vpnScore += 20;
    methods.push("IP分流");
  }

  // 3. 隧道接口（系统级 VPN）
  if (localInfo.hasVPNInterface) {
    vpnScore += 40;
    methods.push("VPN接口");
  }

  // 4. ISP 特征
  if (ispAnalysis.isVPNService) {
    vpnScore += 35;
    methods.push("VPN服务商");
  } else if (ispAnalysis.isDataCenter) {
    vpnScore += 25;
    methods.push("数据中心");
  }

  if (ispAnalysis.isHomeBroadband && !ispAnalysis.isDataCenter) {
    vpnScore -= 20;
    methods.push("家宽特征");
  }

  let confidence = ispAnalysis.confidence;
  if (vpnScore > 0) {
    confidence = Math.min(95, confidence + vpnScore);
  } else {
    confidence = Math.max(5, confidence);
  }

  const isVPN = vpnScore >= 60;

  // 没拿到隧道，但出口在海外：按有没有对比出分流来命名
  if (isProxy && !localInfo.hasVPNInterface && !proxyType) {
    proxyType = chinaIP ? "全局代理" : "代理";
  }

  return {
    isVPN,
    isProxy,
    proxyType,
    confidence,
    method: methods.length > 0 ? methods.join("+") : "直连"
  };
}

/** 带硬超时的 fetch：小组件有时限，任何请求挂住都会让整个脚本超时。 */
async function fetchWithTimeout(url: string, opts: any, ms: number): Promise<any> {
  return await Promise.race([
    fetch(url, opts),
    new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms + 400)),
  ])
}

const IPPURE_URL = "https://my.ippure.com/v1/info"

/** IPPure：直接给住宅/机房、广播/原生和纯净度分，比关键词猜准得多 */
async function fetchIppure(): Promise<IPInfo | null> {
  try {
    const r: any = await fetchWithTimeout(
      IPPURE_URL,
      { headers: { "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" } },
      8000,
    )
    if (!r.ok) return null
    const j: any = await r.json().catch(() => null)
    if (!j || !j.ip) return null
    let ispName = String(j.asOrganization || "")
    // IPPure 的 asOrganization 是 ASN 注册名，经常是「Private Customer」这种空壳，
    // 换个接口取真实 ISP 名
    if (!ispName || /^(private customer|n\/?a|unknown|none)$/i.test(ispName.trim())) {
      try {
        const r2: any = await fetchWithTimeout(
          `http://ip-api.com/json/${encodeURIComponent(String(j.ip))}?fields=isp,org,as`,
          { allowInsecureRequest: true },
          4000,
        )
        if (r2.ok) {
          const j2: any = await r2.json().catch(() => null)
          const alt = String(j2?.isp || j2?.org || "").trim()
          if (alt) ispName = alt
        }
      } catch {}
    }
    return {
      query: String(j.ip),
      country: String(j.country || ""),
      countryCode: String(j.countryCode || ""),
      regionName: "",
      city: String(j.city || ""),
      isp: ispName,
      org: ispName,
      as: j.asn ? `AS${j.asn}` : "",
      status: "success",
      isResidential: typeof j.isResidential === "boolean" ? j.isResidential : undefined,
      isBroadcast: typeof j.isBroadcast === "boolean" ? j.isBroadcast : undefined,
      fraudScore: typeof j.fraudScore === "number" ? j.fraudScore : undefined,
    }
  } catch {
    return null
  }
}

export async function fetchIPInfo(): Promise<IPInfo | null> {
  // 先用 IPPure；拿不到再退回 ip-api
  const pure = await fetchIppure()
  if (pure) return pure
  try {
    const response: any = await fetchWithTimeout(API_URL, { allowInsecureRequest: true }, 8000);
    return await response.json();
  } catch (error) {
    console.error("获取 IP 数据失败：", error);
    return null;
  }
}

/**
 * 获取国内出口 IP（用于对比检测分流代理/旁路由）
 * 只用境内探针，境内探针全挂时返回 null，不再拿 ipify 这种全球接口凑数
 */
export async function fetchChinaIP(): Promise<string | null> {
  for (const apiUrl of CHINA_IP_APIS) {
    try {
      const response: any = await fetchWithTimeout(apiUrl, {}, 2500);
      if (!response.ok) continue;

      const text = await response.text().catch(() => "");
      let ip: string | null = null;
      try {
        const data = JSON.parse(text);
        ip = data.ip || data.query || data.origin || null;
      } catch {
        const ipMatch = text.match(/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}/);
        if (ipMatch) ip = ipMatch[0];
      }

      if (ip && !isPrivateIP(ip)) {
        console.log(`[IP检测] 国内探针: ${ip} (${apiUrl})`);
        return ip;
      }
    } catch (error) {
      continue;
    }
  }

  console.log("[IP检测] 国内探针不可用，改用出口位置判断");
  return null;
}

const COUNTRY_ZH: Record<string, string> = {
  HK: "香港", TW: "台湾", MO: "澳门", SG: "新加坡", JP: "日本", KR: "韩国",
  US: "美国", GB: "英国", DE: "德国", NL: "荷兰", FR: "法国", RU: "俄罗斯",
  CA: "加拿大", AU: "澳洲", IN: "印度", TH: "泰国", MY: "马来西亚", VN: "越南",
  PH: "菲律宾", ID: "印尼", TR: "土耳其", BR: "巴西", AE: "阿联酋",
}

/** 国家名简称：IPPure 会返回 "Hong Kong SAR China" 这种全称，卡片放不下 */
export function shortCountry(info: IPInfo): string {
  const code = (info.countryCode || "").toUpperCase()
  if (COUNTRY_ZH[code]) return COUNTRY_ZH[code]
  const c = (info.country || "").trim()
  if (!c) return code || "--"
  return c.length > 12 ? c.slice(0, 12) : c
}

/** 常见地区中英对照：IPPure 只给英文地名，卡片上直接显示英文很割裂 */
const CITY_ZH: Record<string, string> = {
  // 香港
  "kwai chung": "葵涌", "tseung kwan o": "将军澳", "jordan": "佐敦", "central": "中环",
  "tsim sha tsui": "尖沙咀", "mong kok": "旺角", "causeway bay": "铜锣湾", "wan chai": "湾仔",
  "sha tin": "沙田", "kowloon": "九龙", "hong kong": "香港", "aberdeen": "香港仔",
  "yau ma tei": "油麻地", "sham shui po": "深水埗", "kwun tong": "观塘", "tai po": "大埔",
  "tsuen wan": "荃湾", "tuen mun": "屯门", "yuen long": "元朗", "fanling": "粉岭",
  "sheung shui": "上水", "sai kung": "西贡", "wong tai sin": "黄大仙", "to kwa wan": "土瓜湾",
  "north point": "北角", "quarry bay": "鲗鱼涌", "chai wan": "柴湾", "sha tau kok": "沙头角",
  // 台湾
  "taipei": "台北", "taipei city": "台北", "new taipei": "新北", "taoyuan": "桃园",
  "taichung": "台中", "tainan": "台南", "kaohsiung": "高雄", "hsinchu": "新竹",
  "keelung": "基隆", "chiayi": "嘉义", "changhua": "彰化", "hualien": "花莲",
  "taitung": "台东", "pingtung": "屏东", "yilan": "宜兰", "miaoli": "苗栗",
  "yunlin": "云林", "nantou": "南投", "penghu": "澎湖", "banqiao": "板桥",
  "zhonghe": "中和", "xinzhuang": "新庄", "sanchong": "三重", "neihu": "内湖",
  "xinyi": "信义", "songshan": "松山", "datong": "大同", "zhubei": "竹北",
  // 日本
  "tokyo": "东京", "osaka": "大阪", "nagoya": "名古屋", "yokohama": "横滨",
  "fukuoka": "福冈", "sapporo": "札幌", "kyoto": "京都", "kobe": "神户",
  "chiba": "千叶", "saitama": "埼玉", "kawasaki": "川崎", "sendai": "仙台",
  "hiroshima": "广岛", "naha": "那霸", "shinjuku": "新宿", "shibuya": "涩谷",
  "minato": "港区", "chiyoda": "千代田", "setagaya": "世田谷", "nerima": "练马",
  "shinagawa": "品川", "toshima": "丰岛", "sumida": "墨田", "ota": "大田",
  // 新加坡
  "singapore": "新加坡", "jurong": "裕廊", "woodlands": "兀兰", "tampines": "淡滨尼",
  "changi": "樟宜", "bedok": "勿洛", "queenstown": "女皇镇", "novena": "诺维娜",
  // 美国
  "los angeles": "洛杉矶", "san jose": "圣何塞", "san francisco": "旧金山",
  "new york": "纽约", "seattle": "西雅图", "chicago": "芝加哥", "dallas": "达拉斯",
  "miami": "迈阿密", "ashburn": "阿什本", "phoenix": "凤凰城", "atlanta": "亚特兰大",
  "denver": "丹佛", "portland": "波特兰", "san diego": "圣迭戈", "houston": "休斯顿",
  "boston": "波士顿", "washington": "华盛顿", "las vegas": "拉斯维加斯",
  "fremont": "弗里蒙特", "sunnyvale": "森尼韦尔", "santa clara": "圣克拉拉",
  "reston": "雷斯顿", "secaucus": "锡考克斯", "newark": "纽瓦克", "buffalo": "布法罗",
  "salt lake city": "盐湖城", "kansas city": "堪萨斯城", "st. louis": "圣路易斯",
  "san antonio": "圣安东尼奥", "austin": "奥斯汀", "philadelphia": "费城",
  "detroit": "底特律", "minneapolis": "明尼阿波利斯", "charlotte": "夏洛特",
  // 韩国
  "seoul": "首尔", "busan": "釜山", "incheon": "仁川", "daegu": "大邱",
  "daejeon": "大田", "gwangju": "光州", "suwon": "水原", "ulsan": "蔚山",
  "goyang": "高阳", "seongnam": "城南", "bucheon": "富川", "cheongju": "清州",
}

/** 城市名中文化：命中映射就换中文，否则保持原样 */
export function shortCity(info: IPInfo): string {
  const raw = (info.city || "").trim()
  if (!raw) return ""
  const zh = CITY_ZH[raw.toLowerCase()]
  return zh || raw
}

/** ISP 简称：卡片上放全名太长，常见品牌直接归一化 */
export function shortIsp(info: IPInfo): string {
  const raw = (info.isp || info.org || "").trim()
  if (!raw) return "--"
  if (/HKT|PCCW|Netvigator/i.test(raw)) return "HKT"
  if (/China Telecom|中国电信/i.test(raw)) return "电信"
  if (/China Unicom|中国联通/i.test(raw)) return "联通"
  if (/China Mobile|中国移动/i.test(raw)) return "移动"
  if (/China Broadcasting|中国广电|广电网络/i.test(raw)) return "广电"
  const t = raw.split(/[(（,，]/)[0].trim()
  return t.length > 20 ? t.slice(0, 20) + "…" : t
}

export function calculateRiskValue(ipInfo: IPInfo, chinaIP: string | null = null) {
  let riskValue = 0;

  const vpnStatus = detectVPNStatus(ipInfo, chinaIP);
  const ispAnalysis = analyzeISP(ipInfo.isp, ipInfo.org);

  if (vpnStatus.isVPN || vpnStatus.isProxy) {
    riskValue += vpnStatus.confidence * 0.5;
  }
  if (ispAnalysis.isDataCenter) riskValue += 20;
  if (ispAnalysis.isHomeBroadband) riskValue -= 15;
  if (RISK_KEYWORDS.highRiskCountries.some(kw => (ipInfo.country || "").includes(kw))) riskValue += 25;

  riskValue = Math.max(0, Math.min(100, riskValue));

  let vpnStatusText = "未连接";
  let vpnColorKey: "safe" | "warning" | "secondary" = "secondary";
  if (vpnStatus.isVPN || vpnStatus.isProxy) {
    vpnStatusText = vpnStatus.proxyType || "已连接";
    vpnColorKey = vpnStatus.isVPN ? "safe" : "warning";
  }

  // IPPure 有权威字段时直接用：isResidential 判机房/家宽，isBroadcast 判广播/原生
  let lineType = ""
  let origin = ""
  if (typeof ipInfo.isResidential === "boolean") {
    lineType = ipInfo.isResidential ? "家宽" : "机房"
  }
  if (typeof ipInfo.isBroadcast === "boolean") {
    origin = ipInfo.isBroadcast ? "广播" : "原生"
  }
  if (!lineType) {
    lineType = ispAnalysis.isDataCenter ? "机房" : ispAnalysis.isHomeBroadband ? "家宽" : "未知"
  }
  if (!origin) origin = shortIsp(ipInfo)
  const finalRisk = typeof ipInfo.fraudScore === "number" ? ipInfo.fraudScore : Math.round(riskValue)

  return {
    riskValue: Math.round(finalRisk),
    isHomeBroadband: origin,
    isNative: lineType,
    vpnStatus: vpnStatusText,
    vpnColorKey,
    vpnConfidence: vpnStatus.confidence,
    vpnMethod: vpnStatus.method
  };
}
