// ============================================================
// IP 探测与纯净度解析层（与 NetworkInfo.sgmodule 逻辑完全对齐）
//   1. 真实落地：ip-api.com（含 hosting/proxy/mobile/as 中文地区）
//   2. 国内直连：myip4.ipip.net/json（纯 IPv4；失败降级腾讯/花生壳取完整 IPv4 + speedtest.cn 补归属地）
//      —— 仅用于后台分流/直连判定（detectVpnState），不再在卡片上展示
//   3. 纯净度主源：my.ippure.com/v1/info + RIPEstat ASN 持有者（30 天缓存）
//   4. 纯净度互补：当 IPPure 出口与真实落地不同（或超时）且配置了 ipapi.is Key，
//      用 Authorization: Bearer <key> 查询 api.ipapi.is/?q=<落地IP>（同 IP 缓存 10 分钟）
// ============================================================
import { fetch, Device } from "scripting"
import type { PurityLevel } from "./types"

const DIRECT_URL = "https://myip4.ipip.net/json"
const DIRECT_FALLBACK_QQ_URL = "https://vv.video.qq.com/checktime?otype=json"
const DIRECT_FALLBACK_ORAY_URL = "https://ddns.oray.com/checkip"
const SPEEDTEST_IP_URL = "https://api-v3.speedtest.cn/ip"
const IPAPI_FIELDS = "status,country,countryCode,regionName,city,isp,org,as,hosting,proxy,mobile,query"
const IPPURE_URL = "https://my.ippure.com/v1/info"
const IPAPI_IS_URL = "https://api.ipapi.is/?q="
const ASN_URL = "https://stat.ripe.net/data/as-overview/data.json?resource=AS"

const ASN_TTL = 30 * 24 * 3600 * 1000
const ASN_RETRY = 3600 * 1000
const IPAPI_IS_TTL = 10 * 60 * 1000
const IPAPI_IS_CACHE_KEY = "ipw_ipapi_is_cache_v2"
const IPAPI_IS_CACHE_FILE =
  FileManager.appGroupDocumentsDirectory + "/ipw_ipapi_is_cache_v2.json"

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

export interface IpApiInfo {
  ip: string
  country: string
  countryCode: string
  regionName: string
  city: string
  isp: string
  org: string
  asn: string
  hosting: boolean
  proxy: boolean
  mobile: boolean
}

export interface DirectInfo {
  ip: string
  countryCode: string
  place: string
  isp: string
}

export interface IpPureInfo {
  ip: string
  isV6: boolean
  score: number | null
  bandName: string
  bandLevel: PurityLevel
  asnNum: number
  asn: string
  org: string
  country: string
  countryCode: string
  city: string
  residential: boolean | null
  broadcast: boolean | null
  error?: string
}

export interface IpapiIsInfo {
  ip: string
  isDatacenter: boolean
  isVpn: boolean
  isProxy: boolean
  isTor: boolean
  isAbuser: boolean
  isMobile: boolean
  companyType: string
  asnType: string
  companyScore: string
  asnScore: string
  org: string
  asn: string
  regCountry: string
  locCountry: string
  broadcast: boolean | null
  error?: string
}

// IPPure 官网 6 档映射
const IPPURE_BANDS: { max: number; name: string; level: PurityLevel }[] = [
  { max: 15, name: "极度纯净", level: "safe" },
  { max: 25, name: "纯净", level: "safe" },
  { max: 40, name: "中性", level: "safe" },
  { max: 50, name: "轻度风险", level: "warn" },
  { max: 70, name: "中度风险", level: "orange" },
  { max: 100, name: "极度风险", level: "danger" },
]

// ipapi.is abuser_score 分级映射
const IPAPI_RISK_LEVELS: Record<string, { rank: number; name: string; level: PurityLevel }> = {
  "very low": { rank: 1, name: "极低风险", level: "safe" },
  low: { rank: 2, name: "低风险", level: "safe" },
  elevated: { rank: 3, name: "轻度风险", level: "warn" },
  high: { rank: 4, name: "高风险", level: "orange" },
  "very high": { rank: 5, name: "极高风险", level: "danger" },
}

const IPAPI_TYPE_ZH: Record<string, string> = {
  hosting: "机房",
  isp: "家宽",
  business: "商宽",
  education: "教育网",
  government: "政府",
  banking: "金融",
}

const COUNTRY_ZH: Record<string, string> = {
  HK: "香港", MO: "澳门", TW: "台湾", CN: "中国", JP: "日本", KR: "韩国", SG: "新加坡", MY: "马来西亚",
  TH: "泰国", VN: "越南", PH: "菲律宾", ID: "印尼", IN: "印度", AU: "澳大利亚", NZ: "新西兰", US: "美国",
  CA: "加拿大", MX: "墨西哥", BR: "巴西", AR: "阿根廷", CL: "智利", CO: "哥伦比亚", PE: "秘鲁", UY: "乌拉圭",
  VE: "委内瑞拉", EC: "厄瓜多尔", PA: "巴拿马", CR: "哥斯达黎加", BO: "玻利维亚", PY: "巴拉圭",
  DO: "多米尼加", GT: "危地马拉", PR: "波多黎各", JM: "牙买加",
  GB: "英国", IE: "爱尔兰", DE: "德国", FR: "法国", NL: "荷兰", BE: "比利时", LU: "卢森堡", CH: "瑞士",
  AT: "奥地利", IT: "意大利", ES: "西班牙", PT: "葡萄牙", SE: "瑞典", NO: "挪威", DK: "丹麦", FI: "芬兰",
  IS: "冰岛", PL: "波兰", CZ: "捷克", SK: "斯洛伐克", SI: "斯洛文尼亚", HR: "克罗地亚", RS: "塞尔维亚",
  BA: "波黑", ME: "黑山", MK: "北马其顿", AL: "阿尔巴尼亚", RO: "罗马尼亚", BG: "保加利亚", HU: "匈牙利",
  GR: "希腊", CY: "塞浦路斯", MT: "马耳他", EE: "爱沙尼亚", LV: "拉脱维亚", LT: "立陶宛", UA: "乌克兰",
  MD: "摩尔多瓦", BY: "白俄罗斯", RU: "俄罗斯", TR: "土耳其", GE: "格鲁吉亚", AM: "亚美尼亚", AZ: "阿塞拜疆",
  IL: "以色列", AE: "阿联酋", SA: "沙特", QA: "卡塔尔", KW: "科威特", BH: "巴林", OM: "阿曼", JO: "约旦",
  LB: "黎巴嫩", IQ: "伊拉克", IR: "伊朗", KZ: "哈萨克斯坦", UZ: "乌兹别克斯坦", KG: "吉尔吉斯斯坦",
  MN: "蒙古", KH: "柬埔寨", LA: "老挝", MM: "缅甸", BN: "文莱", LK: "斯里兰卡", NP: "尼泊尔",
  PK: "巴基斯坦", BD: "孟加拉", MV: "马尔代夫",
  ZA: "南非", EG: "埃及", MA: "摩洛哥", TN: "突尼斯", DZ: "阿尔及利亚", NG: "尼日利亚", KE: "肯尼亚",
  GH: "加纳", TZ: "坦桑尼亚", ET: "埃塞俄比亚", MU: "毛里求斯", SC: "塞舌尔",
  AD: "安道尔", MC: "摩纳哥", LI: "列支敦士登", SM: "圣马力诺", GI: "直布罗陀", IM: "马恩岛", JE: "泽西岛",
  GU: "关岛", FJ: "斐济", AQ: "南极",
}

const CN_ISP_MAP: Record<string, string> = {
  电信: "中国电信",
  联通: "中国联通",
  移动: "中国移动",
  广电: "中国广电",
  铁通: "中国铁通",
  教育网: "中国教育网",
}

const PLACE_ZH: Record<string, string> = {
  // 中国大陆（防止 ip-api 偶发返回拼音）
  beijing: "北京", shanghai: "上海", tianjin: "天津", chongqing: "重庆",
  guangdong: "广东", zhejiang: "浙江", jiangsu: "江苏", fujian: "福建", shandong: "山东",
  sichuan: "四川", hubei: "湖北", hunan: "湖南", henan: "河南", hebei: "河北", anhui: "安徽",
  jiangxi: "江西", shaanxi: "陕西", shanxi: "山西", liaoning: "辽宁", jilin: "吉林",
  heilongjiang: "黑龙江", yunnan: "云南", guizhou: "贵州", guangxi: "广西", hainan: "海南",
  gansu: "甘肃", qinghai: "青海", ningxia: "宁夏", xinjiang: "新疆", tibet: "西藏", xizang: "西藏",
  "inner mongolia": "内蒙古", neimenggu: "内蒙古",
  guangzhou: "广州", shenzhen: "深圳", zhuhai: "珠海", foshan: "佛山", dongguan: "东莞",
  hangzhou: "杭州", ningbo: "宁波", wenzhou: "温州", jiaxing: "嘉兴", shaoxing: "绍兴", jinhua: "金华",
  nanjing: "南京", suzhou: "苏州", wuxi: "无锡", changzhou: "常州", nantong: "南通", xuzhou: "徐州",
  fuzhou: "福州", xiamen: "厦门", quanzhou: "泉州", jinan: "济南", qingdao: "青岛", yantai: "烟台",
  chengdu: "成都", wuhan: "武汉", changsha: "长沙", zhengzhou: "郑州", hefei: "合肥",
  nanchang: "南昌", xian: "西安", "xi'an": "西安", taiyuan: "太原", shijiazhuang: "石家庄",
  shenyang: "沈阳", dalian: "大连", changchun: "长春", harbin: "哈尔滨", kunming: "昆明",
  guiyang: "贵阳", nanning: "南宁", haikou: "海口", sanya: "三亚", lanzhou: "兰州",
  urumqi: "乌鲁木齐", hohhot: "呼和浩特",
  // 香港
  "hong kong": "香港", "hong kong island": "香港岛", kowloon: "九龙", "new territories": "新界",
  "kwai chung": "葵涌", "kwai tsing": "葵青", "tsuen wan": "荃湾", "tseung kwan o": "将军澳",
  "sai kung": "西贡", "sha tin": "沙田", shatin: "沙田", "tai po": "大埔", "yuen long": "元朗",
  "tuen mun": "屯门", islands: "离岛", "central and western": "中西区", "wan chai": "湾仔",
  eastern: "东区", southern: "南区", "yau tsim mong": "油尖旺", "sham shui po": "深水埗",
  "kowloon city": "九龙城", "wong tai sin": "黄大仙", "kwun tong": "观塘",
  "tsim sha tsui": "尖沙咀", "mong kok": "旺角", jordan: "佐敦", "yau ma tei": "油麻地",
  "causeway bay": "铜锣湾", "north point": "北角", "quarry bay": "鲗鱼涌", "chai wan": "柴湾",
  aberdeen: "香港仔", "mantin heights": "何文田", "ho man tin": "何文田", "to kwa wan": "土瓜湾",
  "hung hom": "红磡", "lai chi kok": "荔枝角", "cheung sha wan": "长沙湾", "mei foo": "美孚",
  "fo tan": "火炭", "ma on shan": "马鞍山", fanling: "粉岭", "sheung shui": "上水",
  "tin shui wai": "天水围", "tung chung": "东涌", "ap lei chau": "鸭脷洲", "sheung wan": "上环",
  admiralty: "金钟", "happy valley": "跑马地", "fortress hill": "炮台山", "tai koo": "太古",
  "shau kei wan": "筲箕湾", "san po kong": "新蒲岗", "kowloon bay": "九龙湾", "ngau tau kok": "牛头角",
  "lam tin": "蓝田", "yau tong": "油塘", "tsing yi": "青衣", "sha tau kok": "沙头角",
  "tai wai": "大围", "diamond hill": "钻石山", "lok fu": "乐富", "lai king": "荔景",
  "kwai fong": "葵芳", "tsing lung tau": "青龙头", "repulse bay": "浅水湾", stanley: "赤柱",
  "sai wan": "西环", "kennedy town": "坚尼地城", "mid-levels": "半山",
  // 澳门
  macau: "澳门", macao: "澳门", taipa: "氹仔", coloane: "路环", cotai: "路氹",
  // 台湾
  taiwan: "台湾", taipei: "台北", "new taipei": "新北", taoyuan: "桃园", taichung: "台中",
  tainan: "台南", kaohsiung: "高雄", keelung: "基隆", hsinchu: "新竹", chiayi: "嘉义",
  miaoli: "苗栗", changhua: "彰化", nantou: "南投", yunlin: "云林", pingtung: "屏东",
  yilan: "宜兰", hualien: "花莲", taitung: "台东", penghu: "澎湖", kinmen: "金门", lienchiang: "连江",
  banqiao: "板桥", zhonghe: "中和", yonghe: "永和", xinzhuang: "新庄", sanchong: "三重",
  xindian: "新店", tucheng: "土城", luzhou: "芦洲", xizhi: "汐止", tamsui: "淡水",
  neihu: "内湖", xinyi: "信义", songshan: "松山", datong: "大同", daan: "大安", "da'an": "大安",
  zhongshan: "中山", zhongzheng: "中正", wanhua: "万华", wenshan: "文山", shilin: "士林",
  beitou: "北投", nangang: "南港", zhubei: "竹北", zhongli: "中坜", pingzhen: "平镇",
  // 新加坡
  singapore: "新加坡", "central singapore": "中区", "north west": "西北区", "north east": "东北区",
  "south west": "西南区", "south east": "东南区", "north-east": "东北区",
  jurong: "裕廊", "jurong west": "裕廊西", "jurong east": "裕廊东", woodlands: "兀兰",
  tampines: "淡滨尼", changi: "樟宜", bedok: "勿洛", queenstown: "女皇镇", novena: "诺维娜",
  kallang: "加冷", "toa payoh": "大巴窑", bishan: "碧山", "ang mo kio": "宏茂桥", hougang: "后港",
  punggol: "榜鹅", sengkang: "盛港", "pasir ris": "巴西立", clementi: "金文泰",
  "bukit merah": "红山", "bukit timah": "武吉知马", "bukit batok": "武吉巴督",
  "bukit panjang": "武吉班让", "choa chu kang": "蔡厝港", yishun: "义顺", sembawang: "三巴旺",
  serangoon: "实龙岗", geylang: "芽笼", "marine parade": "马林百列", orchard: "乌节",
  "downtown core": "市中心", "marina bay": "滨海湾", tuas: "大士", "paya lebar": "巴耶利峇",
  outram: "欧南", rochor: "梧槽", pioneer: "先驱", "boon lay": "文礼", "tai seng": "大成",
  north: "北区", south: "南区", east: "东区", west: "西区", central: "中区",
  // 日本
  tokyo: "东京", osaka: "大阪", kyoto: "京都", hokkaido: "北海道", aichi: "爱知",
  kanagawa: "神奈川", saitama: "埼玉", chiba: "千叶", hyogo: "兵库", fukuoka: "福冈",
  miyagi: "宫城", hiroshima: "广岛", okinawa: "冲绳", shizuoka: "静冈", ibaraki: "茨城",
  tochigi: "栃木", gunma: "群马", niigata: "新潟", nagano: "长野", gifu: "岐阜",
  mie: "三重", nara: "奈良", shiga: "滋贺", wakayama: "和歌山", okayama: "冈山",
  yamaguchi: "山口", kagawa: "香川", ehime: "爱媛", kumamoto: "熊本", kagoshima: "鹿儿岛",
  nagasaki: "长崎", oita: "大分", miyazaki: "宫崎", ishikawa: "石川", toyama: "富山",
  fukui: "福井", aomori: "青森", iwate: "岩手", akita: "秋田", yamagata: "山形",
  fukushima: "福岛", yamanashi: "山梨", tottori: "鸟取", shimane: "岛根", tokushima: "德岛",
  kochi: "高知", saga: "佐贺", nagoya: "名古屋", yokohama: "横滨", kawasaki: "川崎",
  sapporo: "札幌", kobe: "神户", sendai: "仙台", naha: "那霸", kitakyushu: "北九州",
  sakai: "堺", hamamatsu: "滨松", inzai: "印西", narita: "成田", machida: "町田",
  hachioji: "八王子", funabashi: "船桥", kawaguchi: "川口", sagamihara: "相模原",
  shinjuku: "新宿", shibuya: "涩谷", minato: "港区", chiyoda: "千代田", chuo: "中央区",
  bunkyo: "文京", taito: "台东", sumida: "墨田", koto: "江东", shinagawa: "品川",
  meguro: "目黑", ota: "大田", setagaya: "世田谷", nakano: "中野", suginami: "杉并",
  toshima: "丰岛", kita: "北区", arakawa: "荒川", itabashi: "板桥", nerima: "练马",
  adachi: "足立", katsushika: "葛饰", edogawa: "江户川",
  // 韩国
  seoul: "首尔", busan: "釜山", incheon: "仁川", daegu: "大邱", daejeon: "大田",
  gwangju: "光州", ulsan: "蔚山", sejong: "世宗", gyeonggi: "京畿道", gangwon: "江原道",
  chungcheongbuk: "忠清北道", chungcheongnam: "忠清南道", jeollabuk: "全罗北道",
  jeollanam: "全罗南道", gyeongsangbuk: "庆尚北道", gyeongsangnam: "庆尚南道", jeju: "济州",
  suwon: "水原", goyang: "高阳", yongin: "龙仁", seongnam: "城南", bucheon: "富川",
  ansan: "安山", anyang: "安养", hwaseong: "华城", pyeongtaek: "平泽", cheongju: "清州",
  cheonan: "天安", jeonju: "全州", changwon: "昌原", pohang: "浦项", chuncheon: "春川",
  gangnam: "江南", seocho: "瑞草", songpa: "松坡", mapo: "麻浦", yongsan: "龙山",
  yeongdeungpo: "永登浦", guro: "九老", geumcheon: "衿川",
  // 美国 50 州 + 特区 + 常见城市
  california: "加利福尼亚", texas: "德克萨斯", "new york": "纽约", florida: "佛罗里达",
  virginia: "弗吉尼亚", washington: "华盛顿", oregon: "俄勒冈", illinois: "伊利诺伊",
  georgia: "佐治亚", "new jersey": "新泽西", arizona: "亚利桑那", nevada: "内华达",
  utah: "犹他", colorado: "科罗拉多", massachusetts: "马萨诸塞", pennsylvania: "宾夕法尼亚",
  ohio: "俄亥俄", michigan: "密歇根", "north carolina": "北卡罗来纳", "south carolina": "南卡罗来纳",
  tennessee: "田纳西", missouri: "密苏里", minnesota: "明尼苏达", wisconsin: "威斯康星",
  indiana: "印第安纳", maryland: "马里兰", connecticut: "康涅狄格", delaware: "特拉华",
  iowa: "艾奥瓦", kansas: "堪萨斯", kentucky: "肯塔基", louisiana: "路易斯安那",
  alabama: "亚拉巴马", alaska: "阿拉斯加", arkansas: "阿肯色", hawaii: "夏威夷",
  idaho: "爱达荷", maine: "缅因", mississippi: "密西西比", montana: "蒙大拿",
  nebraska: "内布拉斯加", "new hampshire": "新罕布什尔", "new mexico": "新墨西哥",
  "north dakota": "北达科他", oklahoma: "俄克拉荷马", "rhode island": "罗德岛",
  "south dakota": "南达科他", vermont: "佛蒙特", "west virginia": "西弗吉尼亚",
  wyoming: "怀俄明", "district of columbia": "华盛顿特区",
  "los angeles": "洛杉矶", "san jose": "圣何塞", "san francisco": "旧金山", fremont: "弗里蒙特",
  "santa clara": "圣克拉拉", sunnyvale: "森尼韦尔", "palo alto": "帕洛阿尔托",
  "mountain view": "山景城", oakland: "奥克兰", sacramento: "萨克拉门托", "san diego": "圣迭戈",
  irvine: "尔湾", anaheim: "阿纳海姆", pasadena: "帕萨迪纳", burbank: "伯班克",
  ontario: "安大略", riverside: "里弗赛德", corona: "科罗纳", walnut: "核桃市",
  "diamond bar": "钻石吧", "el segundo": "埃尔塞贡多", hawthorne: "霍桑", torrance: "托伦斯",
  "long beach": "长滩", glendale: "格伦代尔", "santa monica": "圣莫尼卡", "beverly hills": "比佛利山",
  "culver city": "卡尔弗城", milpitas: "米尔皮塔斯", cupertino: "库比蒂诺",
  "redwood city": "红木城", "menlo park": "门洛帕克", "san mateo": "圣马特奥",
  hayward: "海沃德", livermore: "利弗莫尔", stockton: "斯托克顿", fresno: "弗雷斯诺",
  bakersfield: "贝克斯菲尔德", "costa mesa": "科斯塔梅萨", "newport beach": "纽波特比奇",
  "santa ana": "圣安娜", "garden grove": "加登格罗夫", "huntington beach": "亨廷顿比奇",
  "new york city": "纽约", manhattan: "曼哈顿", brooklyn: "布鲁克林", queens: "皇后区",
  bronx: "布朗克斯", buffalo: "布法罗", albany: "奥尔巴尼", rochester: "罗切斯特", syracuse: "锡拉丘兹",
  newark: "纽瓦克", secaucus: "锡考克斯", "jersey city": "泽西市", piscataway: "皮斯卡塔韦",
  edison: "爱迪生", parsippany: "帕西帕尼", clifton: "克利夫顿", weehawken: "威霍肯",
  "north bergen": "北伯根", carlstadt: "卡尔斯塔特",
  ashburn: "阿什本", reston: "雷斯顿", herndon: "赫恩登", sterling: "斯特林",
  manassas: "马纳萨斯", chantilly: "尚蒂伊", fairfax: "费尔法克斯", arlington: "阿灵顿",
  alexandria: "亚历山大", richmond: "里士满", norfolk: "诺福克", mclean: "麦克莱恩", tysons: "泰森斯",
  seattle: "西雅图", bellevue: "贝尔维尤", redmond: "雷德蒙德", tacoma: "塔科马",
  spokane: "斯波坎", tukwila: "塔克维拉", quincy: "昆西", hillsboro: "希尔斯伯勒",
  portland: "波特兰", "the dalles": "达尔斯", boardman: "博德曼",
  chicago: "芝加哥", "elk grove village": "埃尔克格罗夫村", schaumburg: "绍姆堡", naperville: "内珀维尔",
  dallas: "达拉斯", houston: "休斯顿", austin: "奥斯汀", "san antonio": "圣安东尼奥",
  "fort worth": "沃斯堡", plano: "普莱诺", richardson: "理查森", irving: "欧文",
  garland: "加兰", carrollton: "卡罗尔顿",
  miami: "迈阿密", orlando: "奥兰多", tampa: "坦帕", jacksonville: "杰克逊维尔",
  "fort lauderdale": "劳德代尔堡", "boca raton": "博卡拉顿", doral: "多拉尔",
  phoenix: "凤凰城", scottsdale: "斯科茨代尔", tempe: "坦佩", chandler: "钱德勒",
  mesa: "梅萨", tucson: "图森", "las vegas": "拉斯维加斯", henderson: "亨德森", reno: "里诺",
  atlanta: "亚特兰大", alpharetta: "阿尔法雷塔", marietta: "玛丽埃塔", norcross: "诺克罗斯",
  denver: "丹佛", boulder: "博尔德", aurora: "奥罗拉", englewood: "恩格尔伍德",
  "salt lake city": "盐湖城", bluffdale: "布拉夫代尔", provo: "普罗沃",
  boston: "波士顿", cambridge: "剑桥", somerville: "萨默维尔", waltham: "沃尔瑟姆",
  philadelphia: "费城", pittsburgh: "匹兹堡", baltimore: "巴尔的摩", columbia: "哥伦比亚",
  detroit: "底特律", southfield: "绍斯菲尔德", minneapolis: "明尼阿波利斯",
  "st. paul": "圣保罗", "saint paul": "圣保罗", "st. louis": "圣路易斯", "saint louis": "圣路易斯",
  "kansas city": "堪萨斯城", columbus: "哥伦布", cleveland: "克利夫兰", cincinnati: "辛辛那提",
  indianapolis: "印第安纳波利斯", charlotte: "夏洛特", raleigh: "罗利", durham: "达勒姆",
  nashville: "纳什维尔", memphis: "孟菲斯", "new orleans": "新奥尔良", milwaukee: "密尔沃基",
  omaha: "奥马哈", "council bluffs": "康瑟尔布拉夫斯", "des moines": "得梅因",
  albuquerque: "阿尔伯克基", honolulu: "檀香山", anchorage: "安克雷奇",
  wilmington: "威尔明顿", stamford: "斯坦福德",
  // 英国 / 德国 / 荷兰 / 法国 / 欧洲其他
  england: "英格兰", scotland: "苏格兰", wales: "威尔士", "northern ireland": "北爱尔兰",
  london: "伦敦", manchester: "曼彻斯特", birmingham: "伯明翰", edinburgh: "爱丁堡",
  glasgow: "格拉斯哥", bristol: "布里斯托", leeds: "利兹", liverpool: "利物浦",
  slough: "斯劳", reading: "雷丁", maidenhead: "梅登黑德", oxford: "牛津",
  coventry: "考文垂", cardiff: "卡迪夫", belfast: "贝尔法斯特", newcastle: "纽卡斯尔",
  nottingham: "诺丁汉", southampton: "南安普顿", portsmouth: "朴茨茅斯", brighton: "布莱顿",
  "milton keynes": "米尔顿凯恩斯", sheffield: "谢菲尔德", redditch: "雷迪奇", farnborough: "法恩伯勒",
  frankfurt: "法兰克福", "frankfurt am main": "法兰克福", berlin: "柏林", munich: "慕尼黑",
  munchen: "慕尼黑", hamburg: "汉堡", dusseldorf: "杜塞尔多夫", cologne: "科隆", koln: "科隆",
  stuttgart: "斯图加特", nuremberg: "纽伦堡", nurnberg: "纽伦堡", falkenstein: "法尔肯施泰因",
  hanover: "汉诺威", hannover: "汉诺威", leipzig: "莱比锡", dresden: "德累斯顿",
  dortmund: "多特蒙德", essen: "埃森", bremen: "不来梅", bonn: "波恩", karlsruhe: "卡尔斯鲁厄",
  mannheim: "曼海姆", offenbach: "奥芬巴赫", eschborn: "埃施博恩", limburg: "林堡",
  hesse: "黑森", hessen: "黑森", bavaria: "巴伐利亚", bayern: "巴伐利亚",
  "north rhine-westphalia": "北莱茵-威斯特法伦", "baden-wurttemberg": "巴登-符腾堡",
  saxony: "萨克森", "lower saxony": "下萨克森", brandenburg: "勃兰登堡",
  "schleswig-holstein": "石勒苏益格-荷尔斯泰因", "rhineland-palatinate": "莱茵兰-普法尔茨",
  amsterdam: "阿姆斯特丹", rotterdam: "鹿特丹", "the hague": "海牙", "den haag": "海牙",
  utrecht: "乌得勒支", eindhoven: "埃因霍温", haarlem: "哈勒姆", almere: "阿尔梅勒",
  groningen: "格罗宁根", dronten: "德龙滕", naaldwijk: "纳尔德韦克", lelystad: "莱利斯塔德",
  schiphol: "史基浦", hoofddorp: "霍夫多普", alblasserdam: "阿尔布拉瑟丹", diemen: "迪门",
  amstelveen: "阿姆斯特尔芬", "north holland": "北荷兰", "south holland": "南荷兰",
  flevoland: "弗莱福兰", gelderland: "海尔德兰", "north brabant": "北布拉班特",
  paris: "巴黎", marseille: "马赛", lyon: "里昂", toulouse: "图卢兹", nice: "尼斯",
  nantes: "南特", strasbourg: "斯特拉斯堡", bordeaux: "波尔多", lille: "里尔",
  roubaix: "鲁贝", gravelines: "格拉沃利讷", courbevoie: "库尔贝瓦", "saint-denis": "圣但尼",
  aubervilliers: "欧贝维利耶", pantin: "庞坦", "vitry-sur-seine": "塞纳河畔维特里",
  "ile-de-france": "法兰西岛", "auvergne-rhone-alpes": "奥弗涅-罗讷-阿尔卑斯",
  "provence-alpes-cote d'azur": "普罗旺斯", "hauts-de-france": "上法兰西", "grand est": "大东部",
  zurich: "苏黎世", geneva: "日内瓦", geneve: "日内瓦", basel: "巴塞尔", bern: "伯尔尼",
  lausanne: "洛桑", vienna: "维也纳", wien: "维也纳", graz: "格拉茨",
  milan: "米兰", milano: "米兰", rome: "罗马", roma: "罗马", turin: "都灵", torino: "都灵",
  palermo: "巴勒莫", madrid: "马德里", barcelona: "巴塞罗那", valencia: "瓦伦西亚",
  seville: "塞维利亚", bilbao: "毕尔巴鄂", lisbon: "里斯本", lisboa: "里斯本", porto: "波尔图",
  stockholm: "斯德哥尔摩", gothenburg: "哥德堡", malmo: "马尔默", oslo: "奥斯陆",
  copenhagen: "哥本哈根", kobenhavn: "哥本哈根", helsinki: "赫尔辛基", espoo: "埃斯波", tuusula: "图苏拉",
  warsaw: "华沙", warszawa: "华沙", krakow: "克拉科夫", gdansk: "格但斯克", wroclaw: "弗罗茨瓦夫",
  prague: "布拉格", praha: "布拉格", brno: "布尔诺", budapest: "布达佩斯",
  bucharest: "布加勒斯特", bucuresti: "布加勒斯特", sofia: "索非亚", athens: "雅典",
  thessaloniki: "塞萨洛尼基", dublin: "都柏林", cork: "科克", brussels: "布鲁塞尔",
  bruxelles: "布鲁塞尔", antwerp: "安特卫普", luxembourg: "卢森堡",
  tallinn: "塔林", riga: "里加", vilnius: "维尔纽斯", reykjavik: "雷克雅未克",
  kyiv: "基辅", kiev: "基辅", kharkiv: "哈尔科夫", odesa: "敖德萨", odessa: "敖德萨", lviv: "利沃夫",
  istanbul: "伊斯坦布尔", ankara: "安卡拉", izmir: "伊兹密尔", bursa: "布尔萨",
  moscow: "莫斯科", moskva: "莫斯科", "saint petersburg": "圣彼得堡", "st. petersburg": "圣彼得堡",
  novosibirsk: "新西伯利亚", yekaterinburg: "叶卡捷琳堡", khabarovsk: "哈巴罗夫斯克",
  vladivostok: "海参崴", kazan: "喀山", samara: "萨马拉",
  belgrade: "贝尔格莱德", zagreb: "萨格勒布", bratislava: "布拉迪斯拉发", ljubljana: "卢布尔雅那",
  chisinau: "基希讷乌", nicosia: "尼科西亚", limassol: "利马索尔", valletta: "瓦莱塔",
  tbilisi: "第比利斯", yerevan: "埃里温", baku: "巴库",
  // 加拿大 / 澳新 / 东南亚 / 南亚 / 中东 / 拉美 / 非洲
  toronto: "多伦多", vancouver: "温哥华", montreal: "蒙特利尔", calgary: "卡尔加里",
  ottawa: "渥太华", edmonton: "埃德蒙顿", winnipeg: "温尼伯", quebec: "魁北克",
  "quebec city": "魁北克市", beauharnois: "博阿尔努瓦", mississauga: "密西沙加",
  markham: "万锦", burnaby: "本拿比", "british columbia": "不列颠哥伦比亚", alberta: "艾伯塔",
  manitoba: "马尼托巴", saskatchewan: "萨斯喀彻温", "nova scotia": "新斯科舍",
  sydney: "悉尼", melbourne: "墨尔本", brisbane: "布里斯班", perth: "珀斯",
  adelaide: "阿德莱德", canberra: "堪培拉", hobart: "霍巴特", darwin: "达尔文",
  "new south wales": "新南威尔士", victoria: "维多利亚", queensland: "昆士兰",
  "western australia": "西澳大利亚", "south australia": "南澳大利亚",
  auckland: "奥克兰", wellington: "惠灵顿", christchurch: "基督城",
  "kuala lumpur": "吉隆坡", cyberjaya: "赛城", "johor bahru": "新山", penang: "槟城",
  selangor: "雪兰莪", "petaling jaya": "八打灵再也", "shah alam": "莎阿南",
  bangkok: "曼谷", nonthaburi: "暖武里", "chiang mai": "清迈", phuket: "普吉",
  "ho chi minh": "胡志明市", "ho chi minh city": "胡志明市", hanoi: "河内", "da nang": "岘港",
  manila: "马尼拉", "quezon city": "奎松市", makati: "马卡蒂", cebu: "宿务",
  jakarta: "雅加达", surabaya: "泗水", bandung: "万隆", bali: "巴厘岛", batam: "巴淡岛",
  mumbai: "孟买", delhi: "德里", "new delhi": "新德里", bengaluru: "班加罗尔", bangalore: "班加罗尔",
  chennai: "金奈", hyderabad: "海得拉巴", pune: "浦那", kolkata: "加尔各答", noida: "诺伊达", gurugram: "古尔冈",
  dubai: "迪拜", "abu dhabi": "阿布扎比", fujairah: "富查伊拉", riyadh: "利雅得",
  jeddah: "吉达", dammam: "达曼", doha: "多哈", "tel aviv": "特拉维夫", jerusalem: "耶路撒冷",
  haifa: "海法", "petah tikva": "佩塔提克瓦", manama: "麦纳麦", "kuwait city": "科威特城", muscat: "马斯喀特",
  almaty: "阿拉木图", astana: "阿斯塔纳", "nur-sultan": "阿斯塔纳", tashkent: "塔什干",
  "sao paulo": "圣保罗", "rio de janeiro": "里约热内卢", fortaleza: "福塔莱萨",
  curitiba: "库里蒂巴", brasilia: "巴西利亚", "buenos aires": "布宜诺斯艾利斯",
  santiago: "圣地亚哥", bogota: "波哥大", lima: "利马", "mexico city": "墨西哥城",
  queretaro: "克雷塔罗", monterrey: "蒙特雷", guadalajara: "瓜达拉哈拉",
  johannesburg: "约翰内斯堡", "cape town": "开普敦", durban: "德班", pretoria: "比勒陀利亚",
  cairo: "开罗", lagos: "拉各斯", nairobi: "内罗毕", casablanca: "卡萨布兰卡",
}

/** 带硬超时与定时器清理的 fetch：防止任何慢请求拖死小组件 */
export async function fetchWithTimeout(url: string, opts: any = {}, ms = 4000): Promise<any> {
  let timer: any = null
  const merged = {
    ...opts,
    timeout: Math.max(1, Math.ceil(ms / 1000)),
  }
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

function readJsonStore(key: string, filePath?: string): any {
  try {
    const v = Storage.get<any>(key, { shared: true }) || Storage.get<any>(key)
    if (v && typeof v === "object") return v
  } catch {}
  if (filePath) {
    try {
      if (FileManager.existsSync(filePath)) {
        const raw = FileManager.readAsStringSync(filePath)
        if (raw) return JSON.parse(raw)
      }
    } catch {}
  }
  return null
}

function writeJsonStore(key: string, value: any, filePath?: string) {
  try {
    Storage.set(key, value, { shared: true })
    Storage.set(key, value)
  } catch {}
  if (filePath) {
    try {
      FileManager.writeAsStringSync(filePath, JSON.stringify(value))
    } catch {}
  }
}

export function extractASN(asField: string): string {
  const m = String(asField || "").match(/AS\d+/i)
  return m ? m[0].toUpperCase() : ""
}

function normalizeCnIsp(isp: string): string {
  const text = String(isp || "").trim()
  if (!text) return ""
  return CN_ISP_MAP[text] || text
}

function cleanCnPart(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/^(中国|香港特别行政区|澳门特别行政区)\s*/, "")
    .replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$/, "")
    .trim()
}

function hasCJK(text: string): boolean {
  return /[\u4e00-\u9fff]/.test(String(text || ""))
}

function normalizePlaceKey(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[øØ]/g, "o")
    .replace(/[ß]/g, "ss")
    .replace(/[łŁ]/g, "l")
    .replace(/[’'`]/g, "'")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

function lookupPlaceZh(raw: string, cc: string): string {
  const key = normalizePlaceKey(raw)
  if (!key) return ""
  if (cc === "HK" && (key === "central" || key === "central district")) return "中环"
  if (cc === "SG" && key === "central") return "中区"
  if (PLACE_ZH[key]) return PLACE_ZH[key]

  const stripped = key
    .replace(/^(state of|city of|county of|province of|region of|municipality of|district of|greater|metro)\s+/i, "")
    .replace(
      /\s+(community development council|special administrative region|autonomous region|metropolitan area|metropolitan|municipality|governorate|prefecture|province|district|region|county|city|state|township|borough|parish|canton|voivodeship|oblast|krai|sar)$/i,
      "",
    )
    .replace(/-(shi|fu|to|ken|do|si|gu|gun)$/i, "")
    .trim()
  if (stripped && PLACE_ZH[stripped]) return PLACE_ZH[stripped]

  const head = stripped.split(/\s*[,/]\s*/)[0].trim()
  if (head && head !== stripped && PLACE_ZH[head]) return PLACE_ZH[head]
  return ""
}

function translatePlacePart(raw: string, cc: string, countryZh: string): string {
  let text = String(raw || "").trim()
  if (!text) return ""
  text = text.split(/\s+or\s+/i)[0].trim()
  text = text.replace(/[（(][A-Za-z0-9\s.,'-]+[)）]/g, "").trim()

  if (!hasCJK(text)) {
    const mapped = lookupPlaceZh(text, cc)
    if (!mapped) return ""
    text = mapped
  } else if (/[A-Za-z]/.test(text)) {
    const cnOnly = text.replace(/[A-Za-z0-9.,'-]+/g, " ").replace(/\s+/g, " ").trim()
    const enOnly = text.replace(/[\u4e00-\u9fff]+/g, " ").replace(/\s+/g, " ").trim()
    const enMapped = enOnly ? lookupPlaceZh(enOnly, cc) : ""
    text =
      enMapped && enMapped !== cnOnly
        ? cnOnly
          ? `${cnOnly} ${enMapped}`
          : enMapped
        : cnOnly
  }

  text = text.replace(/^(中国|香港特别行政区|澳门特别行政区)\s*/, "")
  if (countryZh === "中国") {
    text = text.replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区)$/, "")
  }
  return hasCJK(text) ? text.trim() : ""
}

export function shortCountry(countryCode: string, country?: string): string {
  let cc = String(countryCode || "").trim().toUpperCase()
  const raw = String(country || "").trim()
  if (raw.includes("台湾") && cc === "CN") cc = "TW"
  if (COUNTRY_ZH[cc]) return COUNTRY_ZH[cc]
  return hasCJK(raw) ? raw : "--"
}

export function shortCity(
  city: string,
  countryName?: string,
  regionName?: string,
  countryCode?: string,
): string {
  const cc = String(countryCode || "").trim().toUpperCase()
  const cZh = String(countryName || "").trim()
  const sameAsCountry = (s: string) =>
    !!cZh && (s === cZh || s.includes(cZh) || cZh.includes(s))

  const cityZh = translatePlacePart(city, cc, cZh)
  if (cityZh && !sameAsCountry(cityZh)) return cityZh

  const regionZh = translatePlacePart(regionName || "", cc, cZh)
  if (regionZh && !sameAsCountry(regionZh)) return regionZh

  return ""
}

export function shortIsp(isp: string, org?: string): string {
  const raw = String(isp || org || "").trim()
  if (!raw) return "--"
  if (/China\s*Telecom|Chinatelecom|ChinaNet|CTCC|中国电信/i.test(raw)) return "中国电信"
  if (/China\s*Unicom|Chinaunicom|CUCC|中国联通/i.test(raw)) return "中国联通"
  if (/China\s*Mobile|Chinamobile|CMCC|中国移动/i.test(raw)) return "中国移动"
  if (/China\s*Broadcasting|Chinabroadnet|中国广电/i.test(raw)) return "中国广电"
  return raw
}

export function maskIP(ip: string): string {
  const text = String(ip || "").trim()
  if (!text || text === "--") return text
  if (text.includes(":")) {
    const parts = text.split(":").filter(Boolean)
    return parts.length >= 3 ? `${parts[0]}:*:*:${parts[parts.length - 1]}` : text
  }
  const parts = text.split(".")
  return parts.length === 4 ? `${parts[0]}.*.*.${parts[3]}` : text
}

export function flagEmoji(code: string): string {
  const cc = (code || "").trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(cc)) return ""
  const base = 0x1f1e6
  return String.fromCodePoint(base + cc.charCodeAt(0) - 65, base + cc.charCodeAt(1) - 65)
}

/** 查询 ip-api.com（空参数查真实落地，传 IP 查入口归属） */
export async function fetchIpApi(ip = "", timeoutMs = 4000): Promise<IpApiInfo | null> {
  const path = ip ? `/${encodeURIComponent(ip)}` : ""
  const url = `http://ip-api.com/json${path}?lang=zh-CN&fields=${IPAPI_FIELDS}`
  try {
    const res: any = await fetchWithTimeout(
      url,
      {
        allowInsecureRequest: true,
        headers: { "User-Agent": MOBILE_UA, Accept: "application/json" },
      },
      timeoutMs,
    )
    if (!res || !res.ok) return null
    const d: any = await res.json().catch(() => null)
    if (!d || d.status !== "success" || !d.query) return null
    let cc = String(d.countryCode || "").trim().toUpperCase()
    const countryStr = String(d.country || "").trim()
    if (countryStr.includes("台湾") && cc === "CN") cc = "TW"
    return {
      ip: String(d.query).trim(),
      country: countryStr,
      countryCode: cc,
      regionName: String(d.regionName || "").trim(),
      city: String(d.city || "").trim(),
      isp: String(d.isp || d.org || "").trim(),
      org: String(d.org || d.isp || "").trim(),
      asn: extractASN(String(d.as || "")),
      hosting: Boolean(d.hosting),
      proxy: Boolean(d.proxy),
      mobile: Boolean(d.mobile),
    }
  } catch {
    return null
  }
}

/** 用 speedtest.cn 查询国内本机或国内入口 IP 精准归属 */
export async function fetchSpeedtestIp(ip = "", timeoutMs = 2600): Promise<DirectInfo | null> {
  const url = ip ? `${SPEEDTEST_IP_URL}?ip=${encodeURIComponent(ip)}` : SPEEDTEST_IP_URL
  try {
    const res: any = await fetchWithTimeout(
      url,
      { headers: { "User-Agent": MOBILE_UA, Accept: "application/json" } },
      timeoutMs,
    )
    if (!res || !res.ok) return null
    const json: any = await res.json().catch(() => null)
    const data = json && json.data
    if (!data || (!ip && !data.ip)) return null
    const cc = String(data.countryCode || "CN").trim().toUpperCase()
    const prov = cleanCnPart(data.province || "")
    const city = cleanCnPart(data.city || "")
    const parts = [prov, city && city !== prov ? city : ""].filter(Boolean)
    return {
      ip: ip || String(data.ip).trim(),
      countryCode: cc,
      place: parts.join(" ") || shortCountry(cc, data.country),
      isp: normalizeCnIsp(data.operator || data.isp || ""),
    }
  } catch {
    return null
  }
}

function isPlainIpv4(ip: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test((ip || "").trim())
}

/** 备用纯 IPv4 出口探测（仅选无 AAAA 记录且国内直连的源，保证不带星号且不出 IPv6） */
async function fetchPlainCnIpv4(timeoutMs = 2200): Promise<string> {
  try {
    const res: any = await fetchWithTimeout(
      DIRECT_FALLBACK_QQ_URL,
      { headers: { "User-Agent": MOBILE_UA } },
      timeoutMs,
    )
    if (res && res.ok) {
      const text = await res.text().catch(() => "")
      const m = text.match(/"ip"\s*:\s*"(\d{1,3}(?:\.\d{1,3}){3})"/)
      if (m && m[1]) return m[1]
    }
  } catch {}
  try {
    const res: any = await fetchWithTimeout(
      DIRECT_FALLBACK_ORAY_URL,
      { headers: { "User-Agent": MOBILE_UA } },
      Math.min(timeoutMs, 1800),
    )
    if (res && res.ok) {
      const text = await res.text().catch(() => "")
      const m = text.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/)
      if (m && m[1]) return m[1]
    }
  } catch {}
  return ""
}

/** 国内直连 IPv4：优先 myip4.ipip.net/json，失败并行降级（腾讯/花生壳取完整 IP + speedtest.cn 补归属地） */
export async function fetchDirectInfo(prevDirectIp = ""): Promise<DirectInfo | null> {
  try {
    const res: any = await fetchWithTimeout(
      DIRECT_URL,
      { headers: { Accept: "application/json" } },
      2800,
    )
    if (res && res.ok) {
      const json: any = await res.json().catch(() => null)
      const data = json && json.data
      const rawIp = data && data.ip ? String(data.ip).trim() : ""
      if (rawIp && !rawIp.includes("*")) {
        const loc = Array.isArray(data.location) ? data.location : []
        const country = String(loc[0] || "").trim()
        const prov = cleanCnPart(String(loc[1] || ""))
        const city = cleanCnPart(String(loc[2] || ""))
        const rawIsp = String(loc[4] || loc[3] || "").trim()
        const cc = country === "中国" || !country ? "CN" : ""
        const parts = [prov, city && city !== prov ? city : ""].filter(Boolean)
        return {
          ip: rawIp,
          countryCode: cc,
          place: parts.join(" ") || country,
          isp: normalizeCnIsp(rawIsp),
        }
      }
    }
  } catch {}

  const [plainIp, st] = await Promise.all([
    fetchPlainCnIpv4(2200),
    fetchSpeedtestIp("", 2200),
  ])

  let resolvedIp = plainIp
  if (!resolvedIp && st && st.ip) {
    if (!st.ip.includes("*")) {
      resolvedIp = st.ip
    } else {
      const prefix = st.ip.slice(0, st.ip.indexOf("*"))
      if (prefix && isPlainIpv4(prevDirectIp) && prevDirectIp.startsWith(prefix)) {
        resolvedIp = prevDirectIp
      }
    }
  }

  if (!resolvedIp && !st) return null
  return {
    ip: resolvedIp,
    countryCode: st?.countryCode || "CN",
    place: st?.place || "",
    isp: st?.isp || "",
  }
}

/** 查询 IPPure 纯净度 */
export async function fetchIppure(timeoutMs = 3800): Promise<IpPureInfo> {
  try {
    const res: any = await fetchWithTimeout(
      IPPURE_URL,
      { headers: { "User-Agent": MOBILE_UA, Accept: "application/json" } },
      timeoutMs,
    )
    if (!res) return emptyIppureError("连接失败")
    if (res.status === 429) return emptyIppureError("请求频繁")
    if (res.status === 403) return emptyIppureError("请求被拒")
    if (!res.ok) return emptyIppureError(`HTTP ${res.status}`)

    const data: any = await res.json().catch(() => null)
    if (!data || !data.ip) return emptyIppureError("无返回数据")

    const ip = String(data.ip).trim()
    const rawScore = data.fraudScore
    const numScore =
      rawScore !== null && rawScore !== undefined && rawScore !== "" && Number.isFinite(Number(rawScore))
        ? Math.min(100, Math.max(0, Number(rawScore)))
        : null
    const band =
      numScore === null
        ? null
        : IPPURE_BANDS.find((b) => Math.round(numScore) <= b.max) ||
          IPPURE_BANDS[IPPURE_BANDS.length - 1]
    const asnNum = Number(data.asn) > 0 ? Number(data.asn) : 0
    return {
      ip,
      isV6: ip.includes(":"),
      score: numScore,
      bandName: band ? band.name : "",
      bandLevel: band ? band.level : "muted",
      asnNum,
      asn: asnNum > 0 ? `AS${asnNum}` : "",
      org: String(data.asOrganization || "").trim(),
      country: String(data.country || "").trim(),
      countryCode: String(data.countryCode || "").trim().toUpperCase(),
      city: String(data.city || data.region || "").trim(),
      residential: typeof data.isResidential === "boolean" ? data.isResidential : null,
      broadcast: typeof data.isBroadcast === "boolean" ? data.isBroadcast : null,
    }
  } catch (e: any) {
    const msg = String(e?.message || e || "")
    return emptyIppureError(/timeout/i.test(msg) ? "超时" : "连接失败")
  }
}

function emptyIppureError(error: string): IpPureInfo {
  return {
    ip: "",
    isV6: false,
    score: null,
    bandName: "",
    bandLevel: "muted",
    asnNum: 0,
    asn: "",
    org: "",
    country: "",
    countryCode: "",
    city: "",
    residential: null,
    broadcast: null,
    error,
  }
}

function cleanHolderName(holder: string): string {
  const text = String(holder || "").replace(/\s+/g, " ").trim()
  if (!text) return ""
  const dash = text.indexOf(" - ")
  if (dash > 0) return text.slice(dash + 3).trim()
  const parts = text.match(/^([A-Z0-9][A-Z0-9_-]*) (.+)$/)
  const rest = parts ? parts[2] : ""
  const name =
    rest && (/[a-z]/.test(rest) || rest.toUpperCase().includes(parts![1])) ? rest : text
  return /\d\s*,|^No\.?\s*\d/i.test(name) ? "" : name
}

/** RIPEstat ASN 持有者查询（30 天缓存，解决 IPPure 返回 Private Customer） */
export async function fetchAsHolder(asnNum: number): Promise<string> {
  if (!(asnNum > 0)) return ""
  const key = `ippure_as_holder_${asnNum}`
  const now = Date.now()
  const cached = readJsonStore(key)
  const known = cached && typeof cached === "object" ? String(cached.name || "") : ""
  if (cached && now - Number(cached.ts || 0) < (cached.failed ? ASN_RETRY : ASN_TTL)) {
    return known
  }
  try {
    const res: any = await fetchWithTimeout(
      ASN_URL + asnNum,
      { headers: { Accept: "application/json" } },
      2200,
    )
    const holder = res && res.ok ? (await res.json().catch(() => null))?.data : null
    if (!holder) {
      writeJsonStore(key, { name: known, ts: now, failed: true })
      return known
    }
    const name = cleanHolderName(holder.holder || "")
    writeJsonStore(key, { name, ts: now })
    return name
  } catch {
    writeJsonStore(key, { name: known, ts: now, failed: true })
    return known
  }
}

/** ipapi.is 按指定 IP 补查（Authorization: Bearer，同 IP 缓存 10 分钟） */
export async function fetchIpapiIs(
  ip: string,
  apiKey: string,
  skipCache = false,
  timeoutMs = 3800,
): Promise<IpapiIsInfo | null> {
  const key = String(apiKey || "").trim()
  if (!ip || !key) return null

  const now = Date.now()
  if (!skipCache) {
    const cached = readJsonStore(IPAPI_IS_CACHE_KEY, IPAPI_IS_CACHE_FILE)
    if (cached && cached.ip === ip && cached.data && now - Number(cached.ts || 0) < IPAPI_IS_TTL) {
      return cached.data as IpapiIsInfo
    }
  }

  try {
    const res: any = await fetchWithTimeout(
      `${IPAPI_IS_URL}${encodeURIComponent(ip)}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${key}`,
        },
      },
      Math.max(800, timeoutMs),
    )
    if (!res) return emptyIpapiError(ip, "连接失败")
    if (res.status === 401 || res.status === 403) return emptyIpapiError(ip, "Key 无效")
    if (res.status === 429) return emptyIpapiError(ip, "额度已满")
    if (!res.ok) return emptyIpapiError(ip, `HTTP ${res.status}`)

    const data: any = await res.json().catch(() => null)
    if (!data || typeof data !== "object") return emptyIpapiError(ip, "无返回数据")
    if (data.error) return emptyIpapiError(ip, String(data.error).slice(0, 28))
    if (typeof data.is_datacenter === "undefined" && typeof data.is_vpn === "undefined") {
      return emptyIpapiError(ip, "Key 未生效")
    }

    const company = data.company && typeof data.company === "object" ? data.company : null
    const asnObj = data.asn && typeof data.asn === "object" ? data.asn : null
    const locObj = data.location && typeof data.location === "object" ? data.location : null
    const regCountry =
      normCountryCode(asnObj?.country || asnObj?.country_code) ||
      normCountryCode(company?.country_code || company?.country)
    const locCountry = normCountryCode(locObj?.country_code || locObj?.country)
    const parsed: IpapiIsInfo = {
      ip: String(data.ip || ip).trim(),
      isDatacenter: Boolean(data.is_datacenter),
      isVpn: Boolean(data.is_vpn),
      isProxy: Boolean(data.is_proxy),
      isTor: Boolean(data.is_tor),
      isAbuser: Boolean(data.is_abuser),
      isMobile: Boolean(data.is_mobile),
      companyType: company?.type ? String(company.type).toLowerCase() : "",
      asnType: asnObj?.type ? String(asnObj.type).toLowerCase() : "",
      companyScore: company?.abuser_score ? String(company.abuser_score) : "",
      asnScore: asnObj?.abuser_score ? String(asnObj.abuser_score) : "",
      org: String(company?.name || asnObj?.org || "").trim(),
      asn: asnObj && Number(asnObj.asn) > 0 ? `AS${Number(asnObj.asn)}` : "",
      regCountry,
      locCountry,
      broadcast:
        typeof data.is_broadcast === "boolean"
          ? data.is_broadcast
          : regCountry && locCountry
            ? regCountry !== locCountry
            : null,
    }
    writeJsonStore(IPAPI_IS_CACHE_KEY, { ip, ts: now, data: parsed }, IPAPI_IS_CACHE_FILE)
    return parsed
  } catch (e: any) {
    const msg = String(e?.message || e || "")
    return emptyIpapiError(ip, /timeout/i.test(msg) ? "超时" : "连接失败")
  }
}

function normCountryCode(value: any): string {
  const s = String(value || "").trim().toUpperCase()
  return /^[A-Z]{2}$/.test(s) ? s : ""
}

function emptyIpapiError(ip: string, error: string): IpapiIsInfo {
  return {
    ip,
    isDatacenter: false,
    isVpn: false,
    isProxy: false,
    isTor: false,
    isAbuser: false,
    isMobile: false,
    companyType: "",
    asnType: "",
    companyScore: "",
    asnScore: "",
    org: "",
    asn: "",
    regCountry: "",
    locCountry: "",
    broadcast: null,
    error,
  }
}

function parseIpapiRisk(scoreText: string) {
  const m = String(scoreText || "").match(/\((Very Low|Low|Elevated|High|Very High)\)/i)
  if (!m) return null
  return IPAPI_RISK_LEVELS[m[1].toLowerCase()] || null
}

export function resolveIpapiSummary(
  item: IpapiIsInfo,
  fallbackCountryCode = "",
): {
  label: string
  level: PurityLevel
  lineType: string
  originTag: string
  note: string
} {
  const r1 = parseIpapiRisk(item.companyScore)
  const r2 = parseIpapiRisk(item.asnScore)
  let best = r1 && r2 ? (r1.rank >= r2.rank ? r1 : r2) : r1 || r2
  if (!best) {
    if (item.isTor || item.isAbuser) best = IPAPI_RISK_LEVELS.high
    else if (item.isVpn || item.isProxy) best = IPAPI_RISK_LEVELS.elevated
    else best = IPAPI_RISK_LEVELS.low
  }
  if ((item.isTor || item.isAbuser) && best.rank < IPAPI_RISK_LEVELS.high.rank) {
    best = IPAPI_RISK_LEVELS.high
  }

  let lineType = ""
  if (item.isDatacenter || item.companyType === "hosting" || item.asnType === "hosting") {
    lineType = "机房"
  } else if (item.isMobile) {
    lineType = "移动网络"
  } else {
    lineType = IPAPI_TYPE_ZH[item.companyType] || IPAPI_TYPE_ZH[item.asnType] || "常规"
  }

  const tags = [
    item.isTor ? "Tor" : "",
    item.isVpn ? "VPN" : "",
    item.isProxy ? "代理" : "",
    item.isAbuser ? "滥用" : "",
  ].filter(Boolean)

  let isBroadcast: boolean | null =
    typeof item.broadcast === "boolean" ? item.broadcast : null
  if (isBroadcast === null) {
    const reg = normCountryCode(item.regCountry)
    const loc = normCountryCode(item.locCountry) || normCountryCode(fallbackCountryCode)
    if (reg && loc) isBroadcast = reg !== loc
  }

  const originTag =
    isBroadcast !== null
      ? isBroadcast
        ? "广播"
        : "原生"
      : tags.length > 0
        ? tags.join("·")
        : "ipapi.is"
  const note =
    isBroadcast !== null && tags.length > 0
      ? `${tags.join("·")} · ipapi.is`
      : "ipapi.is"

  return {
    label: best.name,
    level: best.level,
    lineType,
    originTag,
    note,
  }
}

function isCgnatIpv4(ip: string): boolean {
  const m = String(ip || "").trim().match(/^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/)
  if (!m) return false
  const a = Number(m[1])
  const b = Number(m[2])
  // 100.64.0.0/10（Tailscale 等内网组网段，不作为上网代理 VPN）
  return a === 100 && b >= 64 && b <= 127
}

function hasVpnInterface(): boolean {
  try {
    const interfaces = Device.networkInterfaces()
    const keywords = ["utun", "ppp", "ipsec", "tun", "tap", "wireguard", "wg"]
    for (const [name, addresses] of Object.entries(interfaces || {})) {
      const lower = name.toLowerCase()
      if (!keywords.some((kw) => lower.includes(kw))) continue
      const list = Array.isArray(addresses) ? addresses : []
      if (
        list.some(
          (addr: any) =>
            !addr.isInternal &&
            addr.family === "IPv4" &&
            !isCgnatIpv4(String(addr.address || "")),
        )
      ) {
        return true
      }
    }
  } catch {}
  return false
}

/** IPv4-mapped IPv6 归一：::ffff:a.b.c.d / ::ffff:xxxx:xxxx → a.b.c.d */
function normalizeMappedIp(ip: string): string {
  const text = String(ip || "").trim().toLowerCase()
  const dotted = text.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (dotted) return dotted[1]
  const hex = text.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (hex) {
    const hi = parseInt(hex[1], 16)
    const lo = parseInt(hex[2], 16)
    return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".")
  }
  return String(ip || "").trim()
}

/** 协议族判定（先做 IPv4-mapped 归一）：v4 / v6 / 空（无效） */
function ipFamily(ip: string): "v4" | "v6" | "" {
  const text = normalizeMappedIp(ip)
  if (!text) return ""
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(text)) return "v4"
  if (text.includes(":")) return "v6"
  return ""
}

/** 综合判断代理状态（海外出口 / 国内直连对比 / 隧道接口） */
export function detectVpnState(
  landingIp: string,
  countryCode: string,
  directIp: string,
): { vpnOn: boolean; vpnStatus: string } {
  const overseas = !!countryCode && countryCode.toUpperCase() !== "CN"
  const dIp = normalizeMappedIp(directIp)
  const lIp = normalizeMappedIp(landingIp)
  const dFamily = ipFamily(dIp)
  const lFamily = ipFamily(lIp)
  // 分流仅在同协议族且 IP 不同时成立；双栈网络下「直连 IPv4 / 落地 IPv6」属正常现象，不算分流
  const split = !!dIp && !!lIp && !!dFamily && dFamily === lFamily && dIp !== lIp
  const hasTun = hasVpnInterface()

  if (split) return { vpnOn: true, vpnStatus: "分流代理" }
  if (overseas) {
    // 海外落地 + 存在国内直连：同族已被 split 覆盖，此处跨族（IPv4 直连 / IPv6 落地）仍是分流
    if (dIp && lIp && dIp !== lIp) return { vpnOn: true, vpnStatus: "分流代理" }
    return { vpnOn: true, vpnStatus: directIp ? "全局代理" : hasTun ? "VPN 已连接" : "代理" }
  }
  // 国内直连与落地均已确认且未分流（同 IP 或国内双栈），直接判直连，不被系统 utun/组网干扰
  if (dIp && lIp && (!countryCode || countryCode.toUpperCase() === "CN")) {
    return { vpnOn: false, vpnStatus: "直连" }
  }
  if (hasTun) return { vpnOn: true, vpnStatus: "VPN 已连接" }
  return { vpnOn: false, vpnStatus: "直连" }
}

// ============================================================
// 多源交叉验证（ipquery / vpndetection / proxycheck 免费接口直连）
//   - 只查指定目标 IP，不受 my.ippure.com 分流影响，无 Key 也能用
//   - 每源独立缓存 10 分钟（App Group 文件 + Storage 双写），部分失败不影响其余源
//   - IPPure 仅作 0.5 权重的家宽/机房旁证，绝不参与风险分计算
// ============================================================
const CROSS_TTL = 10 * 60 * 1000
const CROSS_CACHE_KEY = "ipw_cross_cache_v1"
const CROSS_CACHE_FILE = FileManager.appGroupDocumentsDirectory + "/ipw_cross_cache_v1.json"

export interface ProxycheckInfo {
  ip: string
  proxy: boolean
  vpn: boolean
  type: string
  risk: number | null
}

export interface IpQueryInfo {
  ip: string
  isVpn: boolean
  isProxy: boolean
  isTor: boolean
  isMobile: boolean
  isDatacenter: boolean
  riskScore: number | null
}

export interface VpnDetectInfo {
  ip: string
  isVpn: boolean
  isProxy: boolean
  isRelay: boolean
  isTor: boolean
  isAnycast: boolean
}

export interface CrossIntelResult {
  ip: string
  pc: ProxycheckInfo | null
  iq: IpQueryInfo | null
  vd: VpnDetectInfo | null
}

type CrossCacheSlot<T> = { ts: number; data: T }
type CrossCacheEntry = {
  pc?: CrossCacheSlot<ProxycheckInfo>
  iq?: CrossCacheSlot<IpQueryInfo>
  vd?: CrossCacheSlot<VpnDetectInfo>
}

function readCrossCache(): Record<string, CrossCacheEntry> {
  const obj = readJsonStore(CROSS_CACHE_KEY, CROSS_CACHE_FILE)
  return obj && typeof obj === "object" ? obj : {}
}

function writeCrossCache(ip: string, kind: "pc" | "iq" | "vd", data: any) {
  try {
    const all = readCrossCache()
    all[ip] = { ...(all[ip] || {}), [kind]: { ts: Date.now(), data } }
    const keys = Object.keys(all)
    if (keys.length > 24) {
      keys
        .sort(
          (a, b) =>
            Math.max(Number(all[a]?.pc?.ts || 0), Number(all[a]?.iq?.ts || 0), Number(all[a]?.vd?.ts || 0)) -
            Math.max(Number(all[b]?.pc?.ts || 0), Number(all[b]?.iq?.ts || 0), Number(all[b]?.vd?.ts || 0)),
        )
        .slice(0, keys.length - 24)
        .forEach((k) => delete all[k])
    }
    writeJsonStore(CROSS_CACHE_KEY, all, CROSS_CACHE_FILE)
  } catch {}
}

function finiteScore(v: any): number | null {
  const n = Number(v)
  return v !== null && v !== undefined && v !== "" && Number.isFinite(n)
    ? Math.max(0, Math.min(100, n))
    : null
}

async function fetchOneCross<T>(
  ip: string,
  kind: "pc" | "iq" | "vd",
  timeoutMs: number,
  url: string,
  parse: (data: any) => T | null,
): Promise<T | null> {
  const now = Date.now()
  const slot = readCrossCache()[ip]?.[kind] as CrossCacheSlot<T> | undefined
  if (slot && slot.data && now - Number(slot.ts || 0) < CROSS_TTL) return slot.data
  try {
    const res: any = await fetchWithTimeout(
      url,
      { headers: { Accept: "application/json" } },
      timeoutMs,
    )
    if (!res || !res.ok) return null
    const data: any = await res.json().catch(() => null)
    const parsed = data ? parse(data) : null
    if (!parsed) return null
    writeCrossCache(ip, kind, parsed)
    return parsed
  } catch {
    return null
  }
}

/** 并行拉取 3 个免费交叉源；返回结果中非 null 的项均可信且 IP 匹配目标 */
export async function fetchCrossIntel(
  ip: string,
  timeoutMs = 3600,
): Promise<CrossIntelResult> {
  const target = String(ip || "").trim()
  if (!target) return { ip: "", pc: null, iq: null, vd: null }
  const ms = Math.max(800, timeoutMs)

  const pcP = fetchOneCross<ProxycheckInfo>(
    target,
    "pc",
    ms,
    `https://proxycheck.io/v2/${encodeURIComponent(target)}?vpn=3&risk=1`,
    (data) => {
      if (data?.status !== "ok") return null
      const row = data[target] ||
        Object.keys(data)
          .filter((k) => data[k] && typeof data[k].proxy === "string")
          .map((k) => data[k])[0]
      if (!row || typeof row.proxy !== "string") return null
      return {
        ip: target,
        proxy: String(row.proxy).toLowerCase() === "yes",
        vpn: String(row.vpn).toLowerCase() === "yes",
        type: String(row.type || "").toLowerCase(),
        risk: finiteScore(row.risk),
      }
    },
  )

  const iqP = fetchOneCross<IpQueryInfo>(
    target,
    "iq",
    ms,
    `https://api.ipquery.io/${encodeURIComponent(target)}?format=json`,
    (data) => {
      const r = data?.risk
      if (!r || typeof r !== "object") return null
      if (data.ip && String(data.ip).toLowerCase() !== target.toLowerCase()) return null
      return {
        ip: target,
        isVpn: Boolean(r.is_vpn),
        isProxy: Boolean(r.is_proxy),
        isTor: Boolean(r.is_tor),
        isMobile: Boolean(r.is_mobile),
        isDatacenter: Boolean(r.is_datacenter),
        riskScore: finiteScore(r.risk_score),
      }
    },
  )

  const vdP = fetchOneCross<VpnDetectInfo>(
    target,
    "vd",
    ms,
    `https://api.vpndetection.io/${encodeURIComponent(target)}`,
    (data) => {
      if (typeof data.is_vpn !== "boolean" && typeof data.is_proxy !== "boolean") return null
      if (data.ip && String(data.ip).toLowerCase() !== target.toLowerCase()) return null
      return {
        ip: target,
        isVpn: Boolean(data.is_vpn),
        isProxy: Boolean(data.is_proxy),
        isRelay: Boolean(data.is_relay),
        isTor: Boolean(data.is_tor),
        isAnycast: Boolean(data.is_anycast),
      }
    },
  )

  const [pc, iq, vd] = await Promise.all([pcP, iqP, vdP])
  return { ip: target, pc, iq, vd }
}

export interface CrossSummaryResult {
  label: string
  level: PurityLevel
  lineType: string
  originTag: string
  riskValue: number
  note: string
}

/** 多源交叉投票：风险分取数值风险源的加权均值，代理/VPN 标记按检出源数分级；IPPure 不参与风险分 */
export function resolveCrossSummary(input: {
  ip: string
  landing: IpApiInfo | null
  ipapi: IpapiIsInfo | null
  ippure: IpPureInfo | null
  cross: CrossIntelResult
}): CrossSummaryResult {
  const { landing, cross } = input
  const ipapi = input.ipapi && !input.ipapi.error ? input.ipapi : null
  const { pc, iq, vd } = cross

  const riskParts: { weight: number; risk: number }[] = []
  const intelOk: string[] = []
  let anonHits = 0
  let torFlag = false
  let abuserFlag = false

  if (ipapi) {
    intelOk.push("ipapi.is")
    const r1 = parseIpapiRisk(ipapi.companyScore)
    const r2 = parseIpapiRisk(ipapi.asnScore)
    const best = r1 && r2 ? Math.max(r1.rank, r2.rank) : r1 ? r1.rank : r2 ? r2.rank : 0
    const baseByRank = [12, 10, 22, 52, 80, 95]
    let r = baseByRank[best] || 12
    if (ipapi.isProxy || ipapi.isVpn) r = Math.max(r, 50) + 8
    if (ipapi.isTor || ipapi.isAbuser) r = Math.max(r, 85)
    r = Math.min(100, r)
    riskParts.push({ weight: 1.5, risk: r })
    if (ipapi.isProxy || ipapi.isVpn || ipapi.isTor) anonHits++
    if (ipapi.isTor) torFlag = true
    if (ipapi.isAbuser) abuserFlag = true
  }

  if (pc) {
    intelOk.push("proxycheck")
    const t = pc.type
    const pTor = t === "tor"
    const pAnon = pc.proxy || pc.vpn || t === "proxy" || t === "vpn" || pTor
    let r = pc.risk !== null ? pc.risk : pAnon ? 50 : 10
    if (pAnon && !pTor) r = Math.min(100, Math.max(r, 30) + 8)
    if (pTor) r = Math.max(r, 80)
    riskParts.push({ weight: 1.2, risk: Math.min(100, r) })
    if (pAnon) anonHits++
    if (pTor) torFlag = true
  }

  if (iq) {
    intelOk.push("ipquery")
    let r = iq.riskScore !== null ? iq.riskScore : iq.isProxy || iq.isVpn ? 45 : 10
    if (iq.isTor) r = Math.max(r, 80)
    riskParts.push({ weight: 1.0, risk: Math.min(100, r) })
    if (iq.isProxy || iq.isVpn || iq.isTor) anonHits++
    if (iq.isTor) torFlag = true
  }

  if (vd) {
    intelOk.push("vpndetection")
    const r = vd.isTor ? 85 : vd.isProxy || vd.isVpn ? 48 : vd.isRelay ? 25 : 8
    riskParts.push({ weight: 1.0, risk: r })
    if (vd.isProxy || vd.isVpn || vd.isTor) anonHits++
    if (vd.isTor) torFlag = true
  }

  // ip-api 的 proxy 标记只计弱票数（1 票），不编造它的风险数值
  if (landing?.proxy) anonHits++
  if (landing) intelOk.push("ip-api")

  const wSum = riskParts.reduce((s, x) => s + x.weight, 0)
  let risk = wSum > 0 ? riskParts.reduce((s, x) => s + x.weight * x.risk, 0) / wSum : 20
  if (torFlag || abuserFlag) risk = Math.max(risk, 82)
  else if (anonHits >= 2) risk = Math.max(risk, 40)
  else if (anonHits === 1) risk = Math.max(risk, 28)

  const riskValue = Math.round(Math.max(0, Math.min(100, risk)))
  let label = "极低风险"
  let level: PurityLevel = "safe"
  if (riskValue >= 80) {
    label = "高风险"
    level = "danger"
  } else if (riskValue >= 60) {
    label = "中度风险"
    level = "orange"
  } else if (riskValue >= 38) {
    label = "轻度风险"
    level = "warn"
  } else if (riskValue >= 20) {
    label = "低风险"
    level = "safe"
  }

  // 家宽 / 机房 / 商宽 / 移动 投票（家宽须明显领先才算，避免机房 IP 被误标家宽）
  const votes: Record<string, number> = { 家宽: 0, 机房: 0, 商宽: 0, 移动: 0 }
  const addVote = (k: string, w: number) => {
    if (votes[k] !== undefined) votes[k] += w
  }

  if (ipapi) {
    if (ipapi.isMobile || ipapi.companyType === "mobile" || ipapi.asnType === "mobile") addVote("移动", 2)
    else if (ipapi.isDatacenter || ipapi.companyType === "hosting" || ipapi.asnType === "hosting") addVote("机房", 2)
    else if (ipapi.companyType === "residential" || ipapi.asnType === "isp") addVote("家宽", 2)
    else if (ipapi.companyType === "business") addVote("商宽", 2)
  }
  if (pc) {
    if (pc.type === "residential") addVote("家宽", 1.5)
    else if (pc.type === "hosting" || pc.type === "datacenter") addVote("机房", 1.5)
    else if (pc.type === "business") addVote("商宽", 1.5)
    else if (pc.type === "mobile" || pc.type === "wireless") addVote("移动", 1.5)
  }
  if (iq) {
    if (iq.isMobile) addVote("移动", 1)
    else if (iq.isDatacenter) addVote("机房", 1)
  }
  if (landing) {
    if (landing.mobile) addVote("移动", 1)
    else if (landing.hosting) addVote("机房", 1)
  }
  // IPPure 只作 0.5 权重的家宽/机房旁证（且必须同一目标 IP）
  const ippure = input.ippure && !input.ippure.error && input.ippure.ip === input.ip ? input.ippure : null
  if (ippure && ippure.residential !== null) {
    addVote(ippure.residential ? "家宽" : "机房", 0.5)
  }

  let lineType = "常规"
  if (votes["家宽"] > 0 || votes["机房"] > 0 || votes["商宽"] > 0 || votes["移动"] > 0) {
    const order = ["移动", "家宽", "机房", "商宽"]
    const top = order.reduce((a, b) => (votes[b] > votes[a] ? b : a))
    if (top === "家宽" && votes["家宽"] <= votes["机房"] + 0.5) {
      lineType = votes["机房"] >= votes["商宽"] ? "机房" : "商宽"
    } else {
      lineType = top
    }
  } else if (landing?.hosting) {
    lineType = "机房"
  } else if (landing?.mobile) {
    lineType = "移动"
  }

  let originTag = "--"
  if (vd?.isAnycast) {
    originTag = "--"
  } else if (ipapi && typeof ipapi.broadcast === "boolean") {
    originTag = ipapi.broadcast ? "广播" : "原生"
  } else if (ippure && typeof ippure.broadcast === "boolean") {
    originTag = ippure.broadcast ? "广播" : "原生"
  }

  const totalSources = intelOk.length
  const flagNote = torFlag ? "·Tor" : anonHits > 0 ? `·${anonHits}报代理` : "·一致干净"
  const note = `${totalSources}源交叉${flagNote}`

  return { label, level, lineType, originTag, riskValue, note }
}
