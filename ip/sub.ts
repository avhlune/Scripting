// ============================================================
// 机场订阅卡片：数据层
// 全部数据来自订阅响应头，不用手填：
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
  vps: boolean
  vpsName: string
  panel: string
  uuid: string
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


export function getSubSettings(slot: SubSlot = 1): SubSettings {
  const k = SLOT_KEYS[slot]
  const str = (key: string) => {
    try { return Keychain.contains(key) ? Keychain.get(key) || "" : "" } catch { return "" }
  }
  const extra=(()=>{try{return JSON.parse(str(k.url+'_source')||'{}')||{}}catch{return {}}})()
  return { name: str(k.name), url: str(k.url),vps:extra.vps===true,vpsName:extra.vpsName??'ZONT',panel:extra.panel??ZONT_PANEL,uuid:extra.uuid??ZONT_ID,rev:extra.rev||'' }
}

export function saveSubSettings(s: SubSettings, slot: SubSlot = 1) {
  const k = SLOT_KEYS[slot]
  try {
    const old=getSubSettings(slot)
    const changed=old.vps!==s.vps||old.url!==s.url||old.panel!==s.panel||old.uuid!==s.uuid||old.name!==s.name||old.vpsName!==s.vpsName
    const rev=changed?String(Date.now())+'-'+Math.random():old.rev
    Keychain.set(k.url+'_source',JSON.stringify({vps:s.vps,panel:s.panel,uuid:s.uuid,vpsName:s.vpsName,rev}),{ accessibility:'first_unlock_this_device' })
    Keychain.set(k.name, s.name || "", { accessibility: "first_unlock_this_device" })
    Keychain.set(k.url, s.url || "", { accessibility: "first_unlock_this_device" })
    const verified=getSubSettings(slot)
    if(verified.vps!==s.vps||verified.url!==s.url||verified.uuid!==s.uuid||verified.panel!==s.panel||verified.name!==s.name||verified.vpsName!==s.vpsName)throw Error('配置保存失败')
  } catch {throw Error('钥匙串未保存')}
}

export function isSubSlotConfigured(slot: SubSlot): boolean {
  const s=getSubSettings(slot);return s.vps || !!s.url.trim()
}

/** 已配置的槽位（按 1、2 顺序） */
export function configuredSubSlots(): SubSlot[] {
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
  return {...DEFAULT_SUB,...best,stale:best.stale||(s.vps&&Date.now()-Date.parse(best.updatedAt)>45*60000)}
}

function toPair(list: SubCardData[]): SubPair {
  return { primary: list[0] || null, secondary: list[1] || null }
}

/** 同步读取全部已配置订阅的缓存；只配一条时 secondary 为 null */
export function getSubData(): SubPair {
  return toPair(configuredSubSlots().map((s) => getSubSlotData(s)))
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

  const fail=()=>{const d={...prev,stale:true,rev:s.rev};saveSubSlotData(slot,d);return d}
  if(s.vps){
    try {const d={...await loadVps(s),rev:s.rev};saveSubSlotData(slot,d);return d} catch {return fail()}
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

    // 到期时间 / 重置日（取 expire 的「日」，机场一般按这个日子重置）
    let expireText = ""
    let resetDay = 0
    if (info.expire > 0) {
      const ed = new Date(info.expire * 1000)
      const p2 = (n: number) => (n < 10 ? "0" + n : String(n))
      expireText = `${ed.getFullYear()}-${p2(ed.getMonth() + 1)}-${p2(ed.getDate())}`
      resetDay = ed.getDate()
    }

    // 今日用量：每天第一次拉取时记基线
    const tk = todayKey()
    let daily = readDaily(k.daily)
    if (!daily || daily.date !== tk) {
      daily = { date: tk, used: usedBytes }
      writeDaily(k.daily, daily)
    }
    const todayBytes = Math.max(0, usedBytes - daily.used)

    // 日均可用 = 剩余流量 / 距离下次重置的天数
    let dailyBytes = 0
    let nextResetText = ""
    let daysToReset = 0
    if (resetDay > 0) {
      const now = new Date()
      let next = new Date(now.getFullYear(), now.getMonth(), resetDay)
      if (next.getTime() <= now.getTime()) next = new Date(now.getFullYear(), now.getMonth() + 1, resetDay)
      const days = Math.max(1, Math.ceil((next.getTime() - now.getTime()) / 86400000))
      daysToReset = days
      if (remainBytes > 0) dailyBytes = remainBytes / days
      const p3 = (n: number) => (n < 10 ? "0" + n : String(n))
      nextResetText = `${p3(next.getMonth() + 1)}-${p3(next.getDate())}`
    }

    const d: SubCardData = {
      ...DEFAULT_SUB,
      ok: true, rev:s.rev,
      name,
      usedBytes,
      totalBytes,
      remainBytes,
      pct: Math.round(pct * 10) / 10,
      todayBytes,
      dailyBytes,
      expireText,
      nextResetText,
      daysToReset,
      resetDay,
      iconPath: "",
      updatedAt: new Date().toISOString(),
    }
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

/** 并行刷新全部已配置订阅（各自缓存、各自 6 秒超时，整体不超过 8 秒） */
const SUB_FETCH_DATE_KEY = "ipw_sub_fetch_date"
const SUB_FETCH_DATE_FILE = FileManager.appGroupDocumentsDirectory + "/ipw_sub_fetch_date.txt"

/** 今天是否已经自动拉取过机场订阅（每日一次刷新的兜底标记） */
export function subFetchedToday(): boolean {
  const tk = todayKey()
  if (!tk) return false
  try {
    const s1 = Storage.get<string>(SUB_FETCH_DATE_KEY, { shared: true }) || Storage.get<string>(SUB_FETCH_DATE_KEY) || ""
    if (s1 === tk) return true
  } catch {}
  try {
    if (FileManager.existsSync(SUB_FETCH_DATE_FILE)) {
      return (FileManager.readAsStringSync(SUB_FETCH_DATE_FILE) || "").trim() === tk
    }
  } catch {}
  return false
}

function markSubFetchedToday() {
  const tk = todayKey()
  try { FileManager.writeAsStringSync(SUB_FETCH_DATE_FILE, tk) } catch {}
  try {
    Storage.set(SUB_FETCH_DATE_KEY, tk, { shared: true })
    Storage.set(SUB_FETCH_DATE_KEY, tk)
  } catch {}
}


export const ZONT_PANEL = 'https://myvps.bid'
export const ZONT_ID = 'a8696900-8689-4cda-b667-e31814336332'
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
  const total=Number(node.effective_traffic_limit??node.traffic_limit)
  const mode=String(node.effective_traffic_type||node.traffic_limit_type||'')
  const up=record.network?.totalUp,down=record.network?.totalDown
  if(!(total>0&&Number.isFinite(total))||![up,down].every(x=>Number.isFinite(x)&&x>=0))throw Error('限额或用量缺失')
  const used=mode==='sum'?up+down:mode==='up'?up:mode==='down'?down:mode==='max'?Math.max(up,down):NaN
  if(!Number.isFinite(used))throw Error('未知计费方式')
  const days=resetDays(node,now),remain=Math.max(0,total-used)
  return {...DEFAULT_SUB,vps:true,ok:true,name:s.vpsName.trim()||node.name||'VPS',usedBytes:used,totalBytes:total,remainBytes:remain,
    pct:Math.min(100,100*used/total),daysToReset:days,dailyBytes:days?remain/days:0,resetDay:Number(node.traffic_reset_day)||0,
    updatedAt:new Date(ts).toISOString(),stale:now-ts>600000}
}
async function loadVps(s:SubSettings){
  const base=s.panel.trim().replace(/\/+$/,'');const id=s.uuid.trim().toLowerCase()
  if(!/^https:\/\/[a-z0-9.-]+(:\d+)?(\/[a-z0-9_.-]+)*$/i.test(base)||!/^\w[\w-]{1,79}$/.test(id))throw Error('检查 HTTPS 面板和 UUID')
  const read=async(path:string)=>{
    const r=await fetchWithTimeout(base+path,{headers:{Accept:'application/json'}},4800)
    if(!r?.ok)throw Error('面板访问失败')
    const d=(await r.json())?.data
    if(!Array.isArray(d))throw Error('接口不兼容')
    return d
  }
  const [nodes,samples]=await Promise.all([read('/api/nodes'),read('/api/recent/'+id)])
  return vpsUsage(s,nodes,samples)
}

export function needsTraffic(){
  return configuredSubSlots().some(slot=>{
    const d=getSubSlotData(slot)
    return getSubSettings(slot).vps ? !d.ok||!!d.stale||Date.now()-Date.parse(d.updatedAt)>5*60000 : !subFetchedToday()
  })
}
export async function refreshSubData(force=false,onlyVps=false):Promise<SubPair>{
  const today=subFetchedToday()
  let airport=false
  const list=await Promise.all(configuredSubSlots().map(slot=>{
    if(!getSubSettings(slot).vps){
      if(onlyVps||(!force&&today))return getSubSlotData(slot)
      airport=true
    }
    return refreshSlotWithBudget(slot,5600)
  }))
  if(airport)markSubFetchedToday()
  return toPair(list)
}
