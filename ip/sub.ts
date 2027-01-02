// ============================================================
// 机场订阅卡片：数据层
// 用量来自订阅响应头，重置规则可独立设置：
//   subscription-userinfo: upload / download / total / expire
//   content-disposition:   机场名字
// ============================================================
import { DEFAULT_SUB, SubCardData } from "./types"
import { fetchWithTimeout } from "./ipinfo"

export const SUB_NAME_KEY = "ipw_sub_name"
export const SUB_URL_KEY = "ipw_sub_url"
export const SUB_DATA_KEY = "ipw_sub_data"
export const SUB2_NAME_KEY = "ipw_sub2_name"
export const SUB2_URL_KEY = "ipw_sub2_url"
export const SUB2_DATA_KEY = "ipw_sub2_data"

/** 订阅槽位：1 = 第一条（原有），2 = 第二条（可选） */
export type SubSlot = 1 | 2

export interface SubSettings {
  airportDaily: boolean
  vpsDaily: boolean
  mode: ResetMode
  fixedDay: string
  vps: boolean
  vpsName: string
  panel: string
  uuid: string
  vpsMode: 'single'|'multiple'|'all'
  uuids: string[]
  username: string
  password: string
  twoFa?: string
  rev?: string
  name: string // 可选覆盖，留空用订阅里的名字
  url: string
}

/** 双订阅：primary 为第一条已配置的订阅，secondary 为第二条（未配置时为 null） */
export interface SubPair {
  primary: SubCardData | null
  secondary: SubCardData | null
}

interface SlotKeys {
  name: string
  url: string
  data: string
  daily: string
  file: string
}

const SLOT_KEYS: Record<SubSlot, SlotKeys> = {
  1: {
    name: SUB_NAME_KEY,
    url: SUB_URL_KEY,
    data: SUB_DATA_KEY,
    daily: "ipw_sub_daily",
    file: FileManager.appGroupDocumentsDirectory + "/ipw_sub_data.json",
  },
  2: {
    name: SUB2_NAME_KEY,
    url: SUB2_URL_KEY,
    data: SUB2_DATA_KEY,
    daily: "ipw_sub2_daily",
    file: FileManager.appGroupDocumentsDirectory + "/ipw_sub2_data.json",
  },
}

const SUB_FETCH_TIMEOUT_MS = 6000 // 单条订阅请求超时


function legacyBundled(x:any){
  // Pre-login defaults never carried a device selection mode.
  if(['single','multiple','all'].includes(x?.vpsMode))return false
  if(!x||typeof x.panel!=='string'||typeof x.uuid!=='string')return false
  const hash=(v:string)=>{let h=2166136261;for(const c of v){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}return h>>>0}
  return hash(x.panel)===3352065550 && hash(x.uuid)===3373505672
}
export function getSubSettings(slot: SubSlot = 1): SubSettings {
  const k = SLOT_KEYS[slot]
  const str = (key: string) => {
    try { return Keychain.contains(key) ? Keychain.get(key) || "" : "" } catch { return "" }
  }
  const extra=(()=>{try{return JSON.parse(str(k.url+'_source')||'{}')||{}}catch{return {}}})()
  return { airportDaily:extra.airportDaily!==false, vpsDaily:extra.vpsDaily===true, mode:['expire','fixed','none'].includes(extra.mode)?extra.mode:'auto', fixedDay:String(extra.fixedDay||'1'), name: str(k.name), url: str(k.url),username:str(k.url+'_user'),password:str(k.url+'_pass'),vpsMode:['multiple','all'].includes(extra.vpsMode)?extra.vpsMode:'single',uuids:Array.isArray(extra.uuids)?extra.uuids.filter(x=>typeof x==='string'&&x.trim()):[],vps:extra.vps===true&&!legacyBundled(extra),vpsName:legacyBundled(extra)?'':(extra.vpsName||''),panel:legacyBundled(extra)?'':(extra.panel||''),uuid:legacyBundled(extra)?'':(extra.uuid||''),rev:extra.rev||'' }
}

export function saveSubSettings(s: SubSettings, slot: SubSlot = 1) {
  const k = SLOT_KEYS[slot]
  try {
    const old=getSubSettings(slot)
    const changed=old.vps!==s.vps || (s.vps
      ? old.vpsMode!==s.vpsMode || old.uuids.join(',')!==s.uuids.join(',') || old.username!==s.username || old.password!==s.password || old.panel!==s.panel || old.uuid!==s.uuid
      : old.url!==s.url)
    const rev=changed?String(Date.now())+'-'+Math.random():old.rev
    Keychain.set(k.url+'_source',JSON.stringify({airportDaily:s.airportDaily!==false,vpsDaily:s.vpsDaily===true,mode:s.mode,fixedDay:s.fixedDay||'1',vpsMode:s.vpsMode,uuids:s.uuids,vps:s.vps,panel:s.panel,uuid:s.uuid,vpsName:s.vpsName,rev}),{ accessibility:'first_unlock_this_device' })
    Keychain.set(k.name, s.name || "", { accessibility: "first_unlock_this_device" })
    Keychain.set(k.url, s.url || "", { accessibility: "first_unlock_this_device" })
    Keychain.set(k.url+'_user',s.username||'',{accessibility:'first_unlock_this_device'})
    Keychain.set(k.url+'_pass',s.password||'',{accessibility:'first_unlock_this_device'})
  } catch {throw Error(`第 ${slot} 行钥匙串写入失败`)}
  const verified=getSubSettings(slot)
    if(verified.airportDaily!==(s.airportDaily!==false)||verified.vpsDaily!==(s.vpsDaily===true)||verified.mode!==s.mode||verified.fixedDay!==(s.fixedDay||'1')||verified.vpsMode!==s.vpsMode||verified.uuids.join(',')!==s.uuids.join(',')||verified.vps!==s.vps||verified.url!==s.url||verified.uuid!==s.uuid||verified.username!==s.username||verified.password!==s.password||verified.panel!==s.panel||verified.name!==s.name||verified.vpsName!==s.vpsName)throw Error(`第 ${slot} 行配置读回不一致，请重新选择来源并保存`)
}

export function isSubSlotConfigured(slot: SubSlot): boolean {
  const s=getSubSettings(slot);return s.vps || !!s.url.trim()
}

const TRAFFIC_BAR_KEY='ipw_traffic_bar_enabled'
export function isTrafficBarEnabled():boolean{try{return Storage.get(TRAFFIC_BAR_KEY,{shared:true})!==false}catch{return true}}
export function setTrafficBarEnabled(on:boolean){Storage.set(TRAFFIC_BAR_KEY,!!on,{shared:true});return on}

/** 已配置的槽位（按 1、2 顺序）；关闭总开关后不读取或请求任何来源。 */
export function configuredSubSlots(): SubSlot[] {
  if(!isTrafficBarEnabled())return []
  return ([1, 2] as SubSlot[]).filter((s) => isSubSlotConfigured(s))
}

/** 任意一条订阅已配置 */
export function hasSubConfigured(): boolean {
  return configuredSubSlots().length > 0
}

/** 两条订阅都已配置 */
export function hasDualSubConfigured(): boolean {
  return configuredSubSlots().length >= 2
}

function saveSubSlotData(slot: SubSlot, d: SubCardData) {
  const k = SLOT_KEYS[slot]
  if((d.rev||'')!==(getSubSettings(slot).rev||''))return
  const json = JSON.stringify(d)
  try { FileManager.writeAsStringSync(k.file, json) } catch {}
  try {
    Storage.set(k.data, d, { shared: true })
    Storage.set(k.data, d)
  } catch {}
  try { Keychain.set(k.data, json, { accessibility: "first_unlock_this_device" }) } catch {}
}

/** 读某一条订阅的缓存（Storage / 文件 / Keychain 取最新） */
export function getSubSlotData(slot: SubSlot = 1): SubCardData {
  const k = SLOT_KEYS[slot]
  let best: SubCardData | null = null
  const better = (a: SubCardData | null, b: SubCardData | null) => {
    if (!a) return b
    if (!b) return a
    return (Date.parse(b.updatedAt || "") || 0) > (Date.parse(a.updatedAt || "") || 0) ? b : a
  }
  try {
    const d =
      Storage.get<SubCardData>(k.data, { shared: true }) ||
      Storage.get<SubCardData>(k.data)
    if (d && typeof d === "object" && "pct" in d) best = d
  } catch {}
  try {
    if (FileManager.existsSync(k.file)) {
      const raw = FileManager.readAsStringSync(k.file)
      if (raw) {
        const f = JSON.parse(raw)
        if (f && "pct" in f) best = better(best, f)
      }
    }
  } catch {}
  try {
    if (Keychain.contains(k.data)) {
      const raw = Keychain.get(k.data) || ""
      if (raw) {
        const kc = JSON.parse(raw)
        if (kc && "pct" in kc) best = better(best, kc)
      }
    }
  } catch {}
  const s=getSubSettings(slot)
  if(!best || (best.rev||'')!==(s.rev||'') || !!best.vps!==s.vps)return {...DEFAULT_SUB,rev:s.rev,vps:s.vps,name:s.vps?s.vpsName||'VPS':s.name||'机场'}
  const cached={...DEFAULT_SUB,...best}
  const label=(s.vps?s.vpsName:s.name).trim()
  if(label)cached.name=label
  if(s.vps && s.vpsMode==='all' && best.ok && !best.devices)return {...DEFAULT_SUB,vps:true,name:label||'VPS',issue:'请刷新整面板'}
  if(s.vps)return {...cached,stale:!!best.stale||Date.now()-Date.parse(best.updatedAt)>(s.vpsDaily?DAY_MS:45*60000)}
  return withReset(cached,s)
}

function toPair(list: SubCardData[]): SubPair {
  return { primary: list[0] || null, secondary: list[1] || null }
}

/** 同步读取全部已配置订阅的缓存；只配一条时 secondary 为 null */
export function getSubData(): SubPair {
  return toPair(configuredSubSlots().map((s) => getSubSlotData(s)))
}

export type ResetMode = 'auto' | 'expire' | 'fixed' | 'none'

// 只使用明确的重置字段。不要把套餐到期时间当作自动检测结果。
export function resetHeaders(res: any) {
  const fields: Record<string,string> = {}
  for (const part of headerValue(res,'subscription-userinfo').split(/[;,]/)) {
    const m = part.trim().match(/^([\w-]+)\s*=\s*(.+)$/)
    if (m) fields[m[1].toLowerCase().replace(/-/g,'_')] = m[2].trim()
  }
  const day = fields.reset_day || fields.traffic_reset_day || headerValue(res,'subscription-reset-day') || headerValue(res,'x-traffic-reset-day')
  const stamp = fields.next_reset_at || fields.reset_at || fields.next_reset || fields.traffic_reset_at || fields.reset || headerValue(res,'subscription-reset-at') || headerValue(res,'x-traffic-reset-at')
  let autoAt = 0
  if (/^\d{10}$/.test(stamp)) autoAt = Number(stamp)*1000
  else if (/^\d{13}$/.test(stamp)) autoAt = Number(stamp)
  else if (/^\d{4}-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:\d\d))?$/i.test(stamp)) {
    const date = new Date(stamp.slice(0,10))
    if (Number.isFinite(+date) && date.toISOString().slice(0,10)===stamp.slice(0,10)) {
      autoAt = Date.parse(stamp.length===10 ? stamp+'T00:00:00+08:00' : stamp) || 0
    }
  }
  return { autoAt, autoDay: /^\d{1,2}$/.test(day) && +day>=1 && +day<=31 ? +day : 0 }
}

const DAY_MS=86400000, CN_OFFSET=8*3600000
function cnDate(t:number){return new Date(t+CN_OFFSET).toISOString().slice(0,10)}
function paceOf(d:SubCardData, day:number, daysLeft:number, now:number){
  if(!d.totalBytes||!day||!daysLeft)return 'normal'
  const wall=new Date(now+CN_OFFSET),m=wall.getUTCMonth()
  const prev=Date.UTC(wall.getUTCFullYear(),m,day)-CN_OFFSET
  const start=prev<=now?prev:(Date.UTC(wall.getUTCFullYear(),m-1,day)-CN_OFFSET)
  const elapsed=Math.max(0.5,(now-start)/DAY_MS)
  const ratio=(d.remainBytes/daysLeft)/(d.usedBytes/elapsed)
  return ratio<0.8?'critical':ratio<1.05?'fast':'normal'
}
export function withReset(d:SubCardData,s:SubSettings,now=Date.now()):SubCardData {
  if (!d.ok) return d
  const mode=s.mode || 'auto'
  const limit = d.expireAt || 0
  const expired = limit>0 && limit<=now
  let day = mode==='fixed' ? Number(s.fixedDay) : mode==='expire' ? Number(d.expireText.slice(-2)) : mode==='auto' ? d.autoDay || 0 : 0
  if (!Number.isInteger(day)||day<1||day>31) day=0
  let next=mode==='auto' && (d.autoAt||0)>now ? d.autoAt! : 0
  if (!next && day) {
    const wall=new Date(now+CN_OFFSET), year=wall.getUTCFullYear(), month=wall.getUTCMonth()
    for (const m of [month,month+1]) {
      const last=new Date(Date.UTC(year,m+1,0)).getUTCDate()
      const candidate=Date.UTC(year,m,Math.min(day,last))-CN_OFFSET
      if(candidate>now){next=candidate;break}
    }
  }
  const pastExpiry = !!limit && !!next && next>=limit
  if (expired || pastExpiry) next=0
  const days=next ? Math.ceil((next-now)/DAY_MS) : 0
  const resetLabel = expired ? '已到期' : mode==='none' ? '不重置' : pastExpiry ? `到期 ${d.expireText.slice(5)}` : !days ? '重置未知' : mode==='expire' ? `约${days}天重置` : `${days}天重置`
  const crossed=!!d.autoAt && d.autoAt<=now && Date.parse(d.updatedAt)<d.autoAt
  return {...d, resetLabel, resetDay:day, nextResetText:next?cnDate(next):'', daysToReset:days,
    pace:paceOf(d,day,days,now),
    dailyBytes:days?d.remainBytes/days:0,stale:!!d.stale||crossed||now-Date.parse(d.updatedAt)>DAY_MS}
}

function parseUserInfo(raw: string): { used: number; total: number; expire: number } | null {
  if (!raw) return null
  const get = (k: string) => {
    const m = raw.match(new RegExp(`${k}=([0-9]+)`, "i"))
    return m ? Number(m[1]) : 0
  }
  const up = get("upload")
  const down = get("download")
  const total = get("total")
  const expire = get("expire")
  if (!up && !down && !total) return null
  return { used: up + down, total, expire }
}

/** content-disposition 里的机场名：filename*=UTF-8''xxx 或 filename="xxx" */
function parseName(raw: string): string {
  if (!raw) return ""
  const star = raw.match(/filename\*=UTF-8''([^;]+)/i)
  if (star) {
    try { return decodeURIComponent(star[1]).trim() } catch { return star[1].trim() }
  }
  const plain = raw.match(/filename="?([^";]+)"?/i)
  if (plain) {
    try { return decodeURIComponent(plain[1]).trim() } catch { return plain[1].trim() }
  }
  return ""
}

function headerValue(res: any, name: string): string {
  try {
    const h = res?.headers || {}
    const lname = name.toLowerCase()
    if (h[lname] != null) return String(h[lname])
    if (h[name] != null) return String(h[name])
    const map = h.map || {}
    if (map[lname] != null) return String(map[lname])
    if (map[name] != null) return String(map[name])
    for (const record of [h,map]) {
      const key = Object.keys(record).find(k => k.toLowerCase()===lname)
      if (key && typeof record[key]==='string') return record[key]
    }
    if (typeof h.get === "function") return String(h.get(name) || "")
  } catch {}
  return ""
}

export function fmtGB(bytes: number): string {
  const gb = bytes / 1024 / 1024 / 1024
  if (gb >= 100) return gb.toFixed(0)
  if (gb >= 10) return gb.toFixed(1)
  return gb.toFixed(2)
}

function todayKey(): string {
  try {
    const d = new Date()
    const p = (n: number) => (n < 10 ? "0" + n : String(n))
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  } catch {
    return ""
  }
}

/** 每天的用量基线，用来算「今日使用」 */
function readDaily(key: string): { date: string; used: number } | null {
  try {
    const raw = Storage.get<any>(key, { shared: true }) || Storage.get<any>(key)
    if (raw && typeof raw === "object" && raw.date) return raw
  } catch {}
  return null
}

function writeDaily(key: string, d: { date: string; used: number }) {
  try {
    Storage.set(key, d, { shared: true })
    Storage.set(key, d)
  } catch {}
}

/** 刷新某一条订阅（单条 6 秒超时），失败时返回上次缓存 */
export async function refreshSubSlot(slot: SubSlot = 1): Promise<SubCardData> {
  const k = SLOT_KEYS[slot]
  const s = getSubSettings(slot)
  const prev = getSubSlotData(slot)

  const fail=(issue?:string)=>{const d={...prev,issue,stale:true,rev:s.rev};saveSubSlotData(slot,d);return d}
  if(s.vps){
    try {const d={...await loadVps(s),rev:s.rev};saveSubSlotData(slot,d);return d} catch (e) {
      const msg=String((e as Error)?.message)
      return fail(['面板无设备','缺少采样','所选节点不在此面板中','限额或用量缺失','未知计费方式','面板鉴权读取失败','接口不兼容','登录失败，若开启 2FA 请填写当前验证码'].includes(msg)?msg:'查询失败，请检查网络或重新登录')
    }
  }
  if (!s.url.trim()) {
    const d: SubCardData = { ...DEFAULT_SUB, name: s.name || "机场订阅", updatedAt: new Date().toISOString() }
    saveSubSlotData(slot, d)
    return d
  }

  try {
    const subUrl = s.url.trim()
    const res = await fetchWithTimeout(
      subUrl,
      {
        method: "GET",
        headers: { "User-Agent": "clash-verge/v2.0.0", Accept: "*/*" },
        allowInsecureRequest: subUrl.startsWith("http://"),
      },
      SUB_FETCH_TIMEOUT_MS,
    )

    const info = parseUserInfo(headerValue(res, "subscription-userinfo"))
    if (!res.ok || !info || !info.total) return fail()
    // 名字：设置里的优先，否则用订阅 head 里的
    const headName = parseName(headerValue(res, "content-disposition"))
    const name = (s.name || "").trim() || headName || prev.name || "机场订阅"

    const totalBytes = info.total
    const usedBytes = Math.max(0, info.used)
    const remainBytes = Math.max(0, totalBytes - usedBytes)
    const pct = totalBytes > 0 ? Math.min(100, Math.max(0, (usedBytes / totalBytes) * 100)) : 0

    const expireAt = info.expire > 0 && info.expire < 253402300800 ? info.expire*1000 : 0
    const expireText = expireAt ? cnDate(expireAt) : ''
    // 每日用量
    const tk = todayKey()
    let daily = readDaily(k.daily)
    if (!daily || daily.date !== tk) {
      daily = { date: tk, used: usedBytes }
      writeDaily(k.daily, daily)
    }
    const todayBytes = Math.max(0, usedBytes - daily.used)

    const d = withReset({
      ...DEFAULT_SUB, ...resetHeaders(res), expireAt,
      ok: true, rev:s.rev,
      name,
      usedBytes,
      totalBytes,
      remainBytes,
      pct: Math.round(pct * 10) / 10,
      todayBytes, expireText,
      iconPath: "",
      updatedAt: new Date().toISOString(),
    },s)
    saveSubSlotData(slot, d)
    return d
  } catch (e) {
    return fail()
  }
}

/** 带整体预算的单条刷新：超出预算直接回落缓存，不拖慢小组件 */
function refreshSlotWithBudget(slot: SubSlot, ms: number): Promise<SubCardData> {
  let timer: any = null
  return Promise.race([
    refreshSubSlot(slot).catch(() => getSubSlotData(slot)),
    new Promise<SubCardData>((resolve) => {
      timer = setTimeout(() => resolve({...getSubSlotData(slot),stale:true}), ms)
    }),
  ]).finally(() => {
    if (timer !== null) clearTimeout(timer)
  })
}

// Per-row request date. Never place the URL or credentials in the marker.
function dailyOnly(s:SubSettings){return s.vps?s.vpsDaily:s.airportDaily}
function stampKey(slot:SubSlot){return `ipw_row_fetch_v2_${slot}`}
function stamp(s:SubSettings){return [todayKey(),s.vps?'v2':'a',s.rev||''].join('|')}
function fetchedToday(slot:SubSlot,s:SubSettings,d:SubCardData){
  try {
    const saved=Storage.get<string>(stampKey(slot),{shared:true})
    if(saved)return saved===stamp(s)
  }catch{}
  // Upgrade from beta.18 using only this row's own valid cached sample.
  return d.ok && new Date(d.updatedAt).toDateString()===new Date().toDateString()
}

export function resetDays(node:any, now=Date.now()): number {
  const day = Number(node.traffic_reset_day)
  if (!Number.isInteger(day)||day<1||day>31) return 0
  const zone=String(node.traffic_reset_timezone||'')
  const m=/^(\d\d?):(\d\d)(?::(\d\d))?$/.exec(node.traffic_reset_time||'00:00:00')
  if(!m||+m[1]>23||+m[2]>59||+(m[3]||0)>59) return 0
  const offset=(t:number)=>{
    if(['Asia/Shanghai','Asia/Hong_Kong','Asia/Taipei','Asia/Singapore'].includes(zone)) return 28800000
    if(['UTC','Etc/UTC','GMT'].includes(zone)) return 0
    const dt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
    const p:any={};for(const v of dt.formatToParts(new Date(t)))p[v.type]=+v.value
    return Date.UTC(p.year,p.month-1,p.day,p.hour%24,p.minute)-Math.floor(t/60000)*60000
  }
  try {
    const local=new Date(now+offset(now)), y=local.getUTCFullYear()
    for(let i=0;i<2;i++){
      const mo=local.getUTCMonth()+i
      const d=Math.min(day,new Date(Date.UTC(y,mo+1,0)).getUTCDate())
      const wall=Date.UTC(y,mo,d,+m[1],+m[2],+(m[3]||0))
      const reset=wall-offset(wall-offset(wall))
      if(reset>now)return Math.ceil((reset-now)/86400000)
    }
  }catch{}
  return 0
}

export function vpsUsage(s:SubSettings,nodes:any[],samples:any[],now=Date.now()):SubCardData {
  const id=s.uuid.trim().toLowerCase()
  const node=nodes.find(n=>n.uuid?.toLowerCase()===id)
  if(!node) throw Error('找不到公开节点')
  const record=samples.filter(r=>r.uuid?.toLowerCase()===id&&Number.isFinite(Date.parse(r.updated_at)))
    .sort((a,b)=>Date.parse(b.updated_at)-Date.parse(a.updated_at))[0]
  const ts=Date.parse(record?.updated_at)
  if(!record || ts>now+120000) throw Error('缺少采样')
  const total=Number(node.effective_traffic_limit??node.traffic_limit??0)
  const mode=String(node.effective_traffic_type||node.traffic_limit_type||'')
  const up=record.network?.totalUp,down=record.network?.totalDown
  if(!(total>=0&&Number.isFinite(total))||![up,down].every(x=>Number.isFinite(x)&&x>=0))throw Error('限额或用量缺失')
  const used=mode==='sum'?up+down:mode==='up'?up:mode==='down'?down:mode==='max'?Math.max(up,down):NaN
  if(!Number.isFinite(used))throw Error('未知计费方式')
  const days=resetDays(node,now),remain=Math.max(0,total-used)
  return {...DEFAULT_SUB,vps:true,ok:true,name:s.vpsName.trim()||node.name||'VPS',usedBytes:used,totalBytes:total,remainBytes:remain,
    pct:total?Math.min(100,100*used/total):0,daysToReset:days,dailyBytes:days?remain/days:0,resetDay:Number(node.traffic_reset_day)||0,
    updatedAt:new Date(ts).toISOString(),stale:now-ts>600000}
}
function validPanelBase(panel:string){const base=panel.trim().replace(/\/+$/,'');if(!/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[a-z0-9_.-]+)*$/i.test(base))throw Error('填写有效的 HTTPS 面板地址');return base}
type SessionRec={token:string;user:string;expiresAt:number}
const SESSION_STORE='{{SECRET_v42qeg63}}'
function readSessions():Record<string,SessionRec>{try{return JSON.parse(Keychain.get(SESSION_STORE)||'{}')||{}}catch{return {}}}
function writeSessions(m:Record<string,SessionRec>){Keychain.set(SESSION_STORE,JSON.stringify(m),{accessibility:'first_unlock_this_device'})}
function setKey(key:string,value:string){Keychain.set(key,value,{accessibility:'first_unlock_this_device'})}
function headerText(headers:any,name:string):string{
  try{if(!headers)return '';const want=name.toLowerCase();for(const k of Object.keys(headers))if(k.toLowerCase()===want)return String(headers[k]);if(typeof headers.get==='function')return String(headers.get(name)||'')}catch{}return ''
}
function readCookie(r:any):string{const raw=headerText(r.headers,'set-cookie');const m=raw.match(/session_token=([^;,\s]+)/);return m?m[1]:''}
function panelUrl(panel:string){return validPanelBase(panel)}
async function rawHttp(base:string,path:string,opts:{method?:string;body?:any;cookie?:string}={}){
  const headers:Record<string,string>={'Content-Type':'application/json',Accept:'application/json'}
  if(opts.cookie)headers.Cookie='session_token='+opts.cookie
  const r=await fetchWithTimeout(base+path,{method:opts.method||'GET',headers,body:opts.body?JSON.stringify(opts.body):undefined,allowInsecureRequest:false},3200)
  return r
}
const loginInflight:Record<string,Promise<SessionRec>>={}
async function loginFresh(s:SubSettings,force=true,extraCode=''):Promise<SessionRec>{
  const base=panelUrl(s.panel),map=readSessions(),existing=map[base]
  if(!force&&existing&&existing.user===s.username&&existing.token&&existing.expiresAt>Date.now()+120000)return existing
  if(!s.username||!s.password)throw Error('请填写用户名和密码')
  const lockKey=base+'|'+s.username+'|'+extraCode
  if(loginInflight[lockKey])return loginInflight[lockKey]
  const task=(async()=>{
  const r=await rawHttp(base,'/api/login',{method:'POST',body:{username:s.username,password:s.password,'2fa_code':extraCode||''}})
  if(r.status===429)throw Error('登录尝试频繁，请稍后重试')
  if(r.status===403)throw Error('面板未开启密码登录')
  if(r.status===401)throw Error(extraCode?'账号、密码或 2FA 验证码不正确':'登录失败，若开启 2FA 请填写当前验证码')
  if(!r.ok)throw Error('登录请求失败')
  const token=readCookie(r)
  if(!token)throw Error('未收到登录会话，请检查证书或面板跳转')
  const rec:SessionRec={token,user:s.username,expiresAt:Date.now()+23*3600000}
  map[base]=rec;writeSessions(map);return rec
  })()
  loginInflight[lockKey]=task
  try{return await task}finally{delete loginInflight[lockKey]}
}

export async function connectPanel(slot:SubSlot,s:SubSettings){
  const k=SLOT_KEYS[slot]
  // 验证登录成功后才写入密码；密码与 Cookie 不进入普通缓存。
  await loginFresh(s,true,s.twoFa||'')
  saveSubSettings(s,slot)
  return panelGet(s,'/api/nodes')
}
async function ensureSession(s:SubSettings,force=false):Promise<SessionRec>{
  const base=panelUrl(s.panel),map=readSessions(),rec=map[base]
  if(!force&&rec&&rec.user===s.username&&rec.token){
    if(rec.expiresAt>Date.now()+300000)return rec
    try{
      const r=await rawHttp(base,'/api/session/touch',{method:'POST',cookie:rec.token,body:{}})
      if(r.ok){const ttl=Number((await r.json())?.data?.ttl_seconds)||3600;rec.expiresAt=Date.now()+Math.max(60,ttl-120)*1000;map[base]=rec;writeSessions(map);return rec}
      // 非管理员角色不能调用会话续期接口时，沿用现有会话；真实请求 401 时再重登。
      if(r.status===401||r.status===403)return rec
    }catch{return rec}
  }
  return loginFresh(s,true)
}
async function panelGet(s:SubSettings,path:string):Promise<any[]>{
  let session=await ensureSession(s)
  let r=await rawHttp(panelUrl(s.panel),path,{cookie:session.token})
  if(r.status===401||r.status===403){session=await loginFresh(s,true);r=await rawHttp(panelUrl(s.panel),path,{cookie:session.token})}
  if(!r?.ok)throw Error('面板鉴权读取失败')
  const data=(await r.json())?.data
  if(!Array.isArray(data))throw Error('接口不兼容')
  return data
}
export function clearVpsCredentials(slot:SubSlot){
  const panel=getSubSettings(slot).panel,k=SLOT_KEYS[slot];try{Keychain.remove(k.url+'_user');Keychain.remove(k.url+'_pass')}catch{}
  let base='';try{base=validPanelBase(panel)}catch{}const map=readSessions();if(base){delete map[base];writeSessions(map)}
}

function selectedNodeIds(s:SubSettings,nodes:any[]):string[]{
  const ids=nodes.map(n=>String(n.uuid||'').trim().toLowerCase()).filter(Boolean)
  if(s.vpsMode==='all')return [...new Set(ids)]
  const list=s.vpsMode==='multiple'?s.uuids:[s.uuid]
  const clean=[...new Set(list.map(x=>x.trim().toLowerCase()).filter(Boolean))]
  if(!clean.length)throw Error(s.vpsMode==='multiple'?'请选择至少一台设备':'请填写节点 UUID')
  if(clean.some(id=>!ids.includes(id)))throw Error('所选节点不在此面板中')
  return clean
}
export function vpsMultiUsage(s:SubSettings,nodes:any[],samplesById:Record<string,any[]>,now=Date.now()):SubCardData{
  const ids=selectedNodeIds(s,nodes)
  if(!ids.length)throw Error('面板无设备')
  const rows=ids.map(id=>vpsUsage({...s,uuid:id,vpsName:''},nodes,samplesById[id]||[],now))
  const totalBytes=rows.reduce((a,r)=>a+r.totalBytes,0),usedBytes=rows.reduce((a,r)=>a+r.usedBytes,0),remainBytes=rows.reduce((a,r)=>a+r.remainBytes,0)
  const devices=rows.map(r=>({name:r.name,used:r.usedBytes,limit:r.totalBytes,days:r.daysToReset}))
  const pos=rows.map(r=>r.daysToReset).filter(d=>d>0),days=pos.length?Math.min(...pos):0
  const schedules=new Set(rows.map(r=>`${r.resetDay}|${(nodes.find(n=>n.uuid.toLowerCase()===ids[rows.indexOf(r)])||{}).traffic_reset_timezone||''}|${(nodes.find(n=>n.uuid.toLowerCase()===ids[rows.indexOf(r)])||{}).traffic_reset_time||''}`))
  const mixedReset=schedules.size>1,updatedAt=rows.map(r=>r.updatedAt).sort()[0]
  const single=ids.length===1&&s.vpsMode==='single'
  const name=s.vpsName.trim()||(single?nodes.find(n=>n.uuid.toLowerCase()===ids[0])?.name:ids.length+'台汇总')||'VPS汇总'
  return {...DEFAULT_SUB,vps:true,ok:true,name:String(name),usedBytes,totalBytes,remainBytes,devices,pct:totalBytes?100*(totalBytes-remainBytes)/totalBytes:0,
    daysToReset:days,mixedReset,resetDay:rows[0]?.resetDay||0,dailyBytes:days?remainBytes/days:0,updatedAt,stale:rows.some(r=>r.stale)}
}
async function loadVps(s:SubSettings){
  const nodes=await panelGet(s,'/api/nodes'),ids=selectedNodeIds(s,nodes),samplesById:Record<string,any[]>={}
  for(let i=0;i<ids.length;i+=6){await Promise.all(ids.slice(i,i+6).map(async id=>{samplesById[id]=await panelGet(s,'/api/recent/'+encodeURIComponent(id))}))}
  return vpsMultiUsage(s,nodes,samplesById)
}

function due(slot:SubSlot,s:SubSettings,d:SubCardData,manual:boolean){
  if(dailyOnly(s))return !fetchedToday(slot,s,d)
  return manual || !d.ok || !!d.stale || !(Date.now()-Date.parse(d.updatedAt)<300000)
}
export function needsTraffic(){
  return configuredSubSlots().some(slot=>due(slot,getSubSettings(slot),getSubSlotData(slot),false))
}
const pending=new Map<string,Promise<SubCardData>>()
async function refreshRow(slot:SubSlot,manual:boolean){
  const s=getSubSettings(slot), cached=getSubSlotData(slot)
  const key=stampKey(slot), value=stamp(s), request=key+value
  const running=pending.get(request)
  if(running)return running
  if(!due(slot,s,cached,manual))return cached
  // Count attempts, including timeouts, before starting network I/O.
  try{Storage.set(key,value,{shared:true})}catch{}
  const task=refreshSlotWithBudget(slot,s.vps?6600:5600)
  pending.set(request,task)
  try{return await task}finally{pending.delete(request)}
}
export async function refreshSubData(manual=false):Promise<SubPair>{
  return toPair(await Promise.all(configuredSubSlots().map(slot=>refreshRow(slot,manual))))
}
