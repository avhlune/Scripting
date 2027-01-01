// ============================================================
// 代理软件对接：读取最终节点名与入口地址
//   - Surge：HTTP API（/v1/requests/recent + 策略组展开），节点名 + 入口 IP
//   - Clash / Stash / Mihomo：REST API（/connections + /proxies），节点名 + 入口（节点 server）
// 配置只存本机 Keychain，键名前缀 ipw_
// ============================================================
import { fetch } from "scripting"

export type ProxyClient = "none" | "surge" | "clash" | "loon"

export const PROXY_CLIENT_KEY = "ipw_proxy_client"
export const PROXY_ENDPOINT_KEY = "ipw_proxy_endpoint"
export const PROXY_SECRET_KEY = "ipw_proxy_secret"

export const CLIENT_LABEL: Record<ProxyClient, string> = {
  none: "未对接",
  loon: "Loon MCP",
  surge: "Surge",
  clash: "Stash / Clash",
}

export const DEFAULT_ENDPOINT: Record<ProxyClient, string> = {
  none: "",
  loon: "http://127.0.0.1:9270/mcp",
  surge: "http://127.0.0.1:6171",
  clash: "http://127.0.0.1:9090",
}

export interface ProxySettings {
  client: ProxyClient
  endpoint: string
  secret: string
}

import type { LoonStatus } from "./types"

export interface ProxyMeta {
  measure?: () => Promise<number | undefined>
  loon?: LoonStatus
  policyName: string
  /** 入口：可能是 IP，也可能是节点服务器域名 */
  entrance: string
}

function kGet(k: string): string {
  try {
    return Keychain.contains(k) ? Keychain.get(k) || "" : ""
  } catch {
    return ""
  }
}

export function getProxySettings(): ProxySettings {
  const raw = kGet(PROXY_CLIENT_KEY) as ProxyClient
  const client: ProxyClient = ["surge", "clash", "loon"].includes(raw) ? raw : "none"
  return {
    client,
    endpoint: kGet(PROXY_ENDPOINT_KEY) || DEFAULT_ENDPOINT[client],
    secret: kGet(PROXY_SECRET_KEY),
  }
}

export function saveProxySettings(s: ProxySettings) {
  const opt = { accessibility: "first_unlock_this_device" } as any
  try {
    Keychain.set(PROXY_CLIENT_KEY, s.client, opt)
    if ((s.endpoint || "").trim()) Keychain.set(PROXY_ENDPOINT_KEY, s.endpoint.trim(), opt)
    else Keychain.remove(PROXY_ENDPOINT_KEY)
    if ((s.secret || "").trim()) Keychain.set(PROXY_SECRET_KEY, s.secret.trim(), opt)
    else Keychain.remove(PROXY_SECRET_KEY)
  } catch {}
}

export function clearProxySettings() {
  try {
    Keychain.remove("ipw_loon_map")
    Keychain.remove(PROXY_CLIENT_KEY)
    Keychain.remove(PROXY_ENDPOINT_KEY)
    Keychain.remove(PROXY_SECRET_KEY)
  } catch {}
}

export function hasProxyConfigured(): boolean {
  const s = getProxySettings()
  if (s.client === "none") return false
  if (s.client === "surge" || s.client === "loon") return !!s.secret.trim()
  return true
}

function normalizeEndpoint(raw: string, fallback: string): string {
  let base = (raw || "").trim() || fallback
  if (!/^https?:\/\//i.test(base)) base = `http://${base}`
  return base.replace(/\/+$/, "")
}

async function getJson(url: string, headers: Record<string, string>, timeoutMs: number): Promise<any> {
  let timer: any = null
  try {
    const req = fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", ...headers },
      timeout: Math.max(1, Math.ceil(timeoutMs / 1000)),
      allowInsecureRequest: url.startsWith("http://"),
    })
    const res: any = await Promise.race([
      req,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs)
      }),
    ])
    if (!res || !res.ok) return null
    return await res.json().catch(() => null)
  } catch {
    return null
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}

const isBuiltin = (n: string) => /^(DIRECT|REJECT|REJECT-DROP|REJECT-TINYGIF|PASS|COMPATIBLE|GLOBAL)$/i.test(n)
const builtinZh = (n: string) => (/^DIRECT$/i.test(n) ? "直连" : /^REJECT/i.test(n) ? "拒绝" : n)

// 本脚本会访问的 IP 检测域名：在代理软件的最近请求/连接里据此定位入口
const IP_PROBE_RE = /ip-api\.com|ippure\.com|ipinfo\.io/i

/** 去掉入口地址末尾的端口（IPv4:port / 域名:port / [IPv6]:port），裸 IPv6 不受影响 */
function stripPort(addr: string): string {
  const s = addr.trim()
  const bracket = s.match(/^\[([^\]]+)\]:\d+$/)
  if (bracket) return bracket[1]
  if (/^[^:]+:\d+$/.test(s)) return s.replace(/:\d+$/, "")
  return s
}

// ─────────────────────────── Surge ───────────────────────────
function surgeConnectMs(r:any): number | undefined {
  const tcp = Array.isArray(r?.timingRecords) && r.timingRecords.find((t:any) =>
    /^Establishing TCP Connection$/i.test(String(t?.name || '').trim()))
  const ms = positiveMs(tcp?.durationInMillisecond) ?? positiveMs(Number(tcp?.duration) * 1000)
  if (ms) return ms
  for (const note of Array.isArray(r?.notes) ? r.notes : []) {
    const match = String(note).match(/\[Socket\]\s+Connected to address .+? in (\d+(?:\.\d+)?)\s*ms\b/i)
    if (match) return positiveMs(match[1])
  }
  return undefined
}

type Counters = [number,number,number]
type Usage = { nodeTotals?:Record<string,number>; day:number; at:number; start:number; rows:Record<string,Counters>; up:number; down:number }
const OFFICIAL_TODAY_KEY = 'ipw_surge_today_persistent_v1'
export const usageDay = (ms: number) => Math.floor((ms + 28800000) / 86400000)
type TodayRow = { name: string; up: number; down: number; bytes: number; requests: number }
type TodaySummary = { day: number; at: number; up: number; down: number; rows: TodayRow[] }

function loadOfficialToday(): TodaySummary | undefined {
  try { return Storage.get<TodaySummary>(OFFICIAL_TODAY_KEY, { shared: true }) || undefined } catch { return undefined }
}
function nonProxyPolicy(name: string): boolean {
  return isBuiltin(name) || /^(?:DIRECT|REJECT)(?:$|[- :])/i.test(name)
}
export async function readOfficialToday(forceTraffic = false): Promise<TodaySummary> {
  const now = Date.now()
  const cached = forceTraffic ? undefined : loadOfficialToday()
  if (cached && cached.day === usageDay(now) && now - cached.at >= 0 && now - cached.at < 60_000) return cached
  const s = getProxySettings()
  if (s.client !== 'surge' || !s.secret.trim()) throw Error('Surge 未连接')
  const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.surge)
  const r = await getJsonPost(`${base}/v1/mcp`, { 'X-Key': s.secret.trim(), Accept: 'application/json' }, 2600, {
    jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'dump_runtime_data', arguments: { type: 'traffic-stat-records', argument: 'today' } },
  })
  const text = r?.result?.content?.[0]?.text
  if (!text || r.result.isError) throw Error('持久统计不可用')
  const body = JSON.parse(text)
  const list = body?.result
  if (!Array.isArray(list)) throw Error('统计格式异常')
  const groups: Record<string, { up: number; down: number; requests: number }> = {}
  for (const item of list) {
    const p = String(item?.policy || 'DIRECT')
    if (nonProxyPolicy(p)) continue
    if (!groups[p]) groups[p] = { up: 0, down: 0, requests: 0 }
    const up = Number(item?.up), down = Number(item?.down)
    if (Number.isFinite(up) && up >= 0) groups[p].up += up
    if (Number.isFinite(down) && down >= 0) groups[p].down += down
    if (Number.isFinite(Number(item?.requestCount))) groups[p].requests += Number(item.requestCount)
  }
  const rows: TodayRow[] = Object.entries(groups).map(([name, v]) => ({
    name, up: v.up, down: v.down, bytes: v.up + v.down, requests: v.requests,
  })).sort((a, b) => b.bytes - a.bytes)
  const summary: TodaySummary = {
    day: usageDay(now), at: now,
    up: rows.reduce((a, r) => a + r.up, 0), down: rows.reduce((a, r) => a + r.down, 0), rows,
  }
  Storage.set(OFFICIAL_TODAY_KEY, summary, { shared: true })
  return summary
}

// 与 Surge 官方统计页一致使用十进制 KB/MB/GB，保留一位小数减少视觉差异。
function unit(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'G'
  if (n >= 1e6) return (n / 1e6).toFixed(1) + 'M'
  if (n >= 1e3) return Math.round(n / 1e3) + 'K'
  return Math.round(n) + 'B'
}
export function proxyToday(): string {
  if (getProxySettings().client !== 'surge') return ''
  const u = loadOfficialToday()
  if (!u || u.day !== usageDay(Date.now())) return '今日 —'
  return `今日 ↑${unit(u.up)} ↓${unit(u.down)}`
}

export type PanelPage='traffic'|'route'|'speed'|'health'|'nodes'
export interface PanelSettings { page:number; enabled:Record<PanelPage,boolean>; site1:string; expect1:string; site2:string; expect2:string }
export interface PanelData { page:PanelPage; title:string; lines:string[]; alert:string; alertLevel:'none'|'warn'|'danger'; peak:string; bars:number[]; checkedAt:string; stale:boolean }
const PANEL_KEY='{{SECRET_ij2wuawy}}'
export const PAGES:PanelPage[]=['traffic','route','speed','health','nodes']
const normHost=(s:string)=>s.trim().replace(/^https?:\/\//i,'').split(/[/?#]/)[0].toLowerCase()
const shortPol=(s:string)=>s.replace(/^策略[组]?/,'').replace(/_No_Resolv$/i,'').slice(0,8)||'未知'
const siteLabel=(s:string)=>{const h=normHost(s);if(h.includes('muse.ai'))return 'Muse';if(h.includes('youtube.com'))return 'YouTube';if(h.includes('chatgpt.com'))return 'ChatGPT';if(h.includes('claude.ai'))return 'Claude';if(h==='meta.ai'||h.endsWith('.meta.ai'))return 'Meta';return h.split('.')[0].slice(0,7)||'网站'}
export function getPanelSettings():PanelSettings {
 let raw:any={};try{raw=Storage.get(PANEL_KEY,{shared:true})||{}}catch{}
 const enabled=raw.enabled||{};for(const k of PAGES)if(typeof enabled[k]!=='boolean')enabled[k]=true
 return {page:Math.max(0,Math.min(4,Number(raw.page)||0)),enabled,site1:String(raw.site1||'muse.ai'),expect1:String(raw.expect1||'台湾'),site2:String(raw.site2||'www.youtube.com'),expect2:String(raw.expect2||'美国')}
}
export function savePanelSettings(s:PanelSettings){
 const clean={...s,site1:normHost(s.site1),site2:normHost(s.site2),expect1:s.expect1.trim(),expect2:s.expect2.trim()}
 Storage.set(PANEL_KEY,clean,{shared:true});return clean
}
export function nextPanelPage(){
 const s=getPanelSettings();s.page=(s.page+1)%PAGES.length
 for(let i=0;i<PAGES.length&&!s.enabled[PAGES[s.page]];i++)s.page=(s.page+1)%PAGES.length
 s.page=savePanelSettings(s).page;return s.page
}
export function currentPanelPage():PanelPage{if(getProxySettings().client!=='surge')return 'traffic';const s=getPanelSettings();return s.enabled[PAGES[s.page]]?PAGES[s.page]:'traffic'}

async function mcpCall(s:{endpoint:string;secret:string},name:string,args:any){
 const base=normalizeEndpoint(s.endpoint,DEFAULT_ENDPOINT.surge)
 const r=await getJsonPost(`${base}/v1/mcp`,{'X-Key':s.secret.trim(),Accept:'application/json'},1000,{jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})
 const text=r?.result?.content?.[0]?.text
 if(!text||r?.result?.isError)throw Error('MCP调用失败')
 return JSON.parse(text)
}
async function getJsonPost(url:string,headers:Record<string,string>,timeoutMs:number,body:any){
 let timer:any
 try{return await Promise.race([
  fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),allowInsecureRequest:url.startsWith('http://'),timeout:Math.ceil(timeoutMs/1000)}).then(async(r:any)=>{
   if(!r?.ok)throw Error('HTTP '+r?.status)
   return r.json()
  }),new Promise<never>((_,rej)=>{timer=setTimeout(()=>rej(Error('超时')),timeoutMs)})
 ])}finally{clearTimeout(timer)}
}

export interface SpeedInfo { title:string; alert:string; level:'none'|'warn'|'danger'; peak:string; bars:number[] }
export async function readPanel(page: PanelPage, forceTraffic = false): Promise<SpeedInfo> {
 const s=getProxySettings();if(s.client!=='surge')return {title:s.client==='loon'?'Loon 基础模式':s.client==='clash'?'Stash 基础模式':'基础模式',alert:'',level:'none',peak:'',bars:[]}
 if(!s.secret.trim())return {title:'配置 Surge Key',alert:'',level:'none',peak:'',bars:[]}
 const base=normalizeEndpoint(s.endpoint,DEFAULT_ENDPOINT.surge),h={'X-Key':s.secret.trim()},p=getPanelSettings()
 if(page==='traffic'){await readOfficialToday(forceTraffic);return {title:proxyToday(),alert:'',level:'none',peak:'',bars:[]}}
 if(page==='route'){
  const [a,b]=await Promise.all([mcpCall(s,'match_rule',{target:normHost(p.site1)}),mcpCall(s,'match_rule',{target:normHost(p.site2)})])
  const pa=shortPol(String(a?.policy||'未知')),pb=shortPol(String(b?.policy||'未知')),ea=p.expect1.trim(),eb=p.expect2.trim()
  const bad=(ea&&pa!==shortPol(ea))||(eb&&pb!==shortPol(eb))
  return {title:`${siteLabel(p.site1)} ${pa} · ${siteLabel(p.site2)} ${pb}`,alert:bad?`分流偏离 ${p.site1} → ${pa}`:'',level:bad?'danger':'none',peak:'',bars:[]}
 }
 if(page==='speed'){
  const d=await getJson(`${base}/v1/traffic/speed`,h,1000)
  if(!d||!Array.isArray(d.downloadSpeedHistory))throw Error('不支持速率')
  const arr=d.downloadSpeedHistory.slice(-24).map(Number).map(n=>Number.isFinite(n)&&n>=0?n:0)
  const max=Math.max(1,...arr)
  const bars=arr.map(v=>Math.max(1,Math.round(v/max*14)))
  const peakB=Math.max(...arr)
  return {title:`60s 下载  ${formatSpeed(peakB)}`,alert:'',level:'none',peak:peakB<1024?peakB+'B':peakB<1048576?Math.round(peakB/1024)+'K/s':(peakB/1048576).toFixed(1)+'M/s',bars}
 }
 if(page==='health'){
  const [out,res,av]=await Promise.all([getJson(`${base}/v1/outbound`,h,1000),getJson(`${base}/v1/external_resources`,h,1000),getJson(`${base}/v1/policies/avoided`,h,900).catch(()=>null)])
  if(!out?.mode||!Array.isArray(res?.defines))throw Error('状态读取失败')
  const list=res.defines,ready=list.filter((x:any)=>x.ready===true).length
  const mode=out.mode==='rule'?'规则':out.mode==='direct'?'直连':'全局'
  const alert=out.mode!=='rule'?`Surge ${mode}模式`:ready<list.length?`资源未就绪 ${ready}/${list.length}`:''
  return {title:`资源 ${ready}/${list.length} · ${mode}`,alert,level:alert?(ready<list.length||out.mode!=='rule')?'warn':'none':'none',peak:'',bars:[]}
 }
 const summary=await readOfficialToday(forceTraffic),items=summary.rows.slice(0,2)
 return {title:items.length?items.map(r=>`${shortPol(r.name)} ${unit(r.bytes)}`).join(' · '):'今日代理暂无记录',alert:'',level:'none',peak:'',bars:[]}
}
function formatSpeed(n:number){return n<1024?n+'B/s':n<1048576?Math.round(n/1024)+'K/s':(n/1048576).toFixed(1)+'M/s'}

// 右上角轮换面板缓存与全局异常监控。
const PANEL_CACHE='{{SECRET_af7ozrno}}'
function readPanelCache():any{try{return Storage.get(PANEL_CACHE,{shared:true})||null}catch{return null}}
export function getPanelState():any{
  if(getProxySettings().client!=='surge')return {page:'traffic',title:getProxySettings().client==='loon'?'Loon 基础模式':getProxySettings().client==='clash'?'Stash 基础模式':'基础模式',alert:'',level:'none',peak:'',bars:[],checkedAt:'',stale:false}
  const c=readPanelCache()
  if(c&&c.data)return c.data
  return {page:'traffic',title:proxyToday(),alert:'',level:'none',peak:'',bars:[],checkedAt:'',stale:false}
}
export async function refreshPanelNow(forceTraffic = false): Promise<any> {
  const page=currentPanelPage(), old=getPanelState()
  try {
    // 当前页无需等待另外两项完成，避免占用按钮的执行时间。
    const checks: PanelPage[] = ['health', 'route']
    const [main, results] = await Promise.all([
      readPanel(page, forceTraffic),
      Promise.all(checks.filter(k => k !== page).map(k => readPanel(k).catch(() => null))),
    ])
    const extras = results.filter((v): v is SpeedInfo => v !== null)
    // 严重度优先：danger 高于 warn，普通异常高于本页面提示。
    let alert='',level:'none'|'warn'|'danger'='none'
    for(const e of [...extras,main]){
      if(!e.alert)continue
      if(level!=='danger'&&(e.level==='danger'||!alert)){alert=e.alert;level=e.level}
    }
    const next={...main,alert:alert||main.alert,level:alert?level:main.level,page,checkedAt:new Date().toISOString(),stale:false}
    Storage.set(PANEL_CACHE,{data:next},{shared:true});return next
  }catch{
    const fallback={...old,stale:true}
    Storage.set(PANEL_CACHE,{data:fallback},{shared:true});return fallback
  }
}

async function surgeMeta(s: ProxySettings, host:string, startedAt:number): Promise<ProxyMeta | null> {
  const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.surge)
  const h = { "X-Key": s.secret.trim() }
  const recent = await getJson(`${base}/v1/requests/recent`, h, 1800)
  const list: any[] = Array.isArray(recent?.requests) ? recent.requests : []
  const probeHost = (r:any) => String(r?.URL || '').toLowerCase().replace(/^https?:\/\//,'').split(/[/:?#]/)[0]
  const hits = list.filter(r => {
    const t = Number(r?.startDate)
    const start = t < 1e12 ? t * 1000 : t
    return !r?.rejected && !r?.failed && ['ip-api.com','my.ippure.com'].includes(probeHost(r)) &&
      (!startedAt || !Number.isFinite(start) || start >= startedAt - 100)
  })
  const proxy = (r:any) => /\(Proxy\)/i.test(String(r?.remoteAddress || ''))
  const hit = hits.find(r => proxy(r) && probeHost(r) === host) || hits.find(proxy) || hits[0]
  if (!hit) return null

  let entrance = ""
  const remote = String(hit.remoteAddress || "").trim()
  if (/\(Proxy\)/i.test(remote)) entrance = stripPort(remote.replace(/\s*\(Proxy\)\s*/i, ""))

  const notes: string[] = Array.isArray(hit.notes) ? hit.notes.map((n: any) => String(n || "")) : []
  let cur = String(hit.policyName || "").trim()
  let groups: any = undefined
  const seen = new Set<string>()
  for (let d = 0; d < 4 && cur && !isBuiltin(cur) && !seen.has(cur); d++) {
    seen.add(cur)
    const sel = await getJson(
      `${base}/v1/policy_groups/select?group_name=${encodeURIComponent(cur)}`,
      h,
      1000,
    )
    const next = sel && typeof sel.policy === "string" ? sel.policy.trim() : ""
    if (next && next !== cur) {
      cur = next
      continue
    }
    if (groups === undefined) groups = (await getJson(`${base}/v1/policy_groups`, h, 1200)) || null
    const members: string[] = (groups && Array.isArray(groups[cur]) ? groups[cur] : [])
      .map((m: any) => (typeof m === "string" ? m : m?.name ? String(m.name) : ""))
      .filter((n: string) => n && n !== cur)
      .sort((a: string, b: string) => b.length - a.length)
    let matched = ""
    for (let i = notes.length - 1; i >= 0 && !matched; i--) {
      matched = members.find((n) => notes[i].includes(n)) || ""
    }
    if (!matched) break
    cur = matched
  }
  // 连接复用时只借用本轮同节点、同入口的另一条探测记录。
  const tcp = hits.filter(r => proxy(r) && r.policyName === hit.policyName && r.remoteAddress === hit.remoteAddress)
    .map(surgeConnectMs).find(Boolean)
  return { policyName: builtinZh(cur), entrance, measure: async () =>
    isBuiltin(cur) ? undefined : tcp ?? await restDelay(base,h,cur,true) }

}

// ─────────────────────── Clash / Stash / Mihomo ───────────────────────
async function clashMeta(s: ProxySettings): Promise<ProxyMeta | null> {
  const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.clash)
  const h: Record<string, string> = s.secret.trim() ? { Authorization: `Bearer ${s.secret.trim()}` } : {}

  const [conns, proxies] = await Promise.all([
    getJson(`${base}/connections`, h, 1800),
    getJson(`${base}/proxies`, h, 1800),
  ])
  const pmap: Record<string, any> = (proxies && proxies.proxies) || {}

  let leaf = ""
  // 1) 最近命中 IP 检测域名的连接：chains[0] 即最终节点
  const list: any[] = conns && Array.isArray(conns.connections) ? conns.connections : []
  const hit = list
    .filter((c) => IP_PROBE_RE.test(String(c?.metadata?.host || "")))
    .sort((a, b) => (Date.parse(b?.start || "") || 0) - (Date.parse(a?.start || "") || 0))[0]
  if (hit && Array.isArray(hit.chains) && hit.chains.length > 0) leaf = String(hit.chains[0] || "")

  // 2) 兜底：从 GLOBAL / 常见入口组沿 now 字段递归展开
  if (!leaf && Object.keys(pmap).length > 0) {
    const preferred = ["GLOBAL", "Proxy", "PROXY", "节点选择", "🚀 节点选择", "代理"]
    let cur = preferred.find((n) => pmap[n]) || ""
    const seen = new Set<string>()
    for (let d = 0; d < 6 && cur && !seen.has(cur); d++) {
      seen.add(cur)
      const now = String(pmap[cur]?.now || "")
      if (!now || now === cur) break
      cur = now
    }
    if (cur && !preferred.includes(cur)) leaf = cur
  }
  if (!leaf) return null

  // 节点 server（Stash / 部分 Mihomo 会返回）
  const node = pmap[leaf] || {}
  const entrance = stripPort(String(node.server || node.address || ""))
  return { policyName: builtinZh(leaf), entrance, measure: () => restDelay(base,h,leaf,false) }
}

/** 统一入口：按设置的客户端查询节点名与入口 */
export async function queryProxyMeta(host="ip-api.com", startedAt=0): Promise<ProxyMeta | null> {
  const s = getProxySettings()
  try {
    if (s.client === "loon") return await loonMeta(s,host)
    if (s.client === "surge") return s.secret.trim() ? await surgeMeta(s,host,startedAt) : null
    if (s.client === "clash") return await clashMeta(s)
  } catch {}
  return null
}

/** 设置页连通性测试 */
export async function probeProxy(): Promise<string> {
  const s = getProxySettings()
  if (s.client === "none") return "未选择代理软件"
  if(s.client==="loon") {
    try {
      const m = await loonMeta(s,'ip-api.com',6000)
      return `✓ Loon MCP · ${m.policyName || m.loon?.mode || '已连接'}`
    }
    catch(e:any){return 'Loon 连接失败，检查 VPN、端口与授权。'+(e?.message||'')}
  }
  if (s.client === "surge") {
    if (!s.secret.trim()) return "没有填 Surge HTTP API key"
    const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.surge)
    const j = await getJson(`${base}/v1/requests/recent`, { "X-Key": s.secret.trim() }, 4000)
    return j ? `✓ Surge 连接正常（最近请求 ${Array.isArray(j.requests) ? j.requests.length : 0} 条）` : "连不上 Surge HTTP API，检查地址与 key"
  }
  if (s.client === "clash") {
    const base = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.clash)
    const h: Record<string, string> = s.secret.trim() ? { Authorization: `Bearer ${s.secret.trim()}` } : {}
    const j = await getJson(`${base}/version`, h, 4000)
    return j ? `✓ 连接正常（${j.meta ? "Mihomo" : "Clash API"} ${j.version || ""}）` : "连不上 API，检查地址、端口与 Secret"
  }
  return "未选择代理软件"
}

export const loonMap = () => kGet('ipw_loon_map')
export function saveLoonMap(value:string) {
  Keychain.set('ipw_loon_map', value.trim(), {accessibility:'first_unlock_this_device'} as any)
}
async function loonMeta(s:ProxySettings, host:string,timeoutMs=2200):Promise<ProxyMeta> {
  const url = normalizeEndpoint(s.endpoint, DEFAULT_ENDPOINT.loon).replace(/(?:\/mcp)?$/, '/mcp')
  if (!/^http:\/\/127\.0\.0\.1:\d{1,5}\/mcp$/.test(url)) throw Error('仅支持本机 http://127.0.0.1:端口/mcp')
  if (!s.secret.trim()) throw Error('请填写 Loon 授权 Key')
  const deadline = Date.now()+timeoutMs
  async function call(name:string,args:any={}) {
    let timer:any
    const ms=deadline-Date.now()
    if(ms<1) throw Error('MCP 超时')
    try {
      const run=async()=>{
        const res=await fetch(url,{method:'POST',allowInsecureRequest:true, timeout:Math.ceil(ms/1000),
          headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:`Bearer ${s.secret.trim()}`},
          body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})})
        if(res.status===401) throw Error('授权 Key 无效')
        const j:any=await res.json()
        if(j.error || j.result?.isError) throw Error('请检查 Loon 的网络诊断和配置管理权限')
        return JSON.parse(j.result.content[0].text)
      }
      return await Promise.race([run(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('MCP 超时')),ms)})])
    } finally {clearTimeout(timer)}
  }
  const https=host==='my.ippure.com'
  const [status, match] = await Promise.all([
    call('loon_status'),
    call('loon_rule_match',{host,port:https?443:80,protocol:https?'https':'http',resolve:true}).catch(()=>null),
  ])
  const c = status.connections
  const modes: Record<string,string> = { rule:'规则模式', direct:'直连模式', proxy:'全局代理', global:'全局代理' }
  const loon = c && [status.uptimeSeconds,c.total,c.proxy,c.direct].every(v => Number.isFinite(v) && v >= 0)
    ? { seconds: Math.floor(status.uptimeSeconds), mode: modes[status.flowMode] || '运行中',
        total: c.total, proxy: c.proxy, direct: c.direct } : undefined
  const fallback = { loon, policyName:status.flowMode==='direct' ? '直连' : '', entrance:'' }
  if(status.flowMode!=='rule'||match?.status!=='matched'||!match.policy) return fallback
  // 规则或策略组不可用时，保留独立读取的连接状态。
  try {
    let name=match.policy
    const seen=new Set<string>()
    for(let n=0;n<5;n++) {
      if(/^(DIRECT|REJECT)/i.test(name)) return {loon,policyName:builtinZh(name),entrance:''}
      if(seen.has(name)) throw Error('策略组循环')
      seen.add(name)
      const group=await call('loon_policy_get',{group:name,limit:100})
      if(!group.selected) throw Error('策略组未返回选中节点')
      name=group.selected
      const item=group.items?.find((x:any)=>x.name===name)
      if(item?.type==='group'||item?.type==='policy') continue
      const addr=loonMap().split(/[;；\n]/).map(line=>line.split('=').map(x=>x.trim())).find(([key])=>key===name)?.[1]||''
      const measure = async () => {
        if (isBuiltin(name)) return undefined
        const test = await call('loon_benchmark_node',{node:name})
        if (test.result !== 'success') return undefined
        const samples = String(test.results?.[name] ?? '').match(/\d+(?:\.\d+)?\s*ms/gi)
        return samples?.length ? positiveMs(parseFloat(samples[samples.length - 1])) : undefined
      }
      return {loon,measure,policyName:builtinZh(name),entrance:/^[a-zA-Z0-9.:-]+$/.test(addr)?addr:''}
    }
  } catch {}
  return fallback
}

function positiveMs(value:any): number | undefined {
  const ms = Number(value)
  return Number.isFinite(ms) && ms > 0 && ms < 60000 ? Math.max(1,Math.round(ms)) : undefined
}

async function restDelay(base:string,headers:Record<string,string>,name:string,surge:boolean) {
  if (!name || isBuiltin(name)) return undefined
  const url = 'https://www.gstatic.com/generate_204'
  if (!surge) {
    const data = await getJson(`${base}/proxies/${encodeURIComponent(name)}/delay?timeout=1200&url=${encodeURIComponent(url)}`,headers,1450)
    return positiveMs(data?.delay)
  }
  const response = await fetch(`${base}/v1/policies/test`, {
    method:'POST', headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({policy_names:[name],url}),timeout:2,allowInsecureRequest:base.startsWith('http://'),
  })
  if (!response.ok) return undefined
  const body:any = await response.json()
  const results = body?.results ?? body?.result ?? body
  const row = Array.isArray(results) ? results.find(x => (x?.name ?? x?.policy_name ?? x?.policy) === name) : results?.[name]
  if (row?.error || row?.success === false) return undefined
  const time = row?.time ?? row?.rtt ?? row?.latency ?? row?.delay ?? row
  if (typeof time === 'string' && /^\d+(?:\.\d+)?\s*ms$/i.test(time)) return positiveMs(parseFloat(time))
  return positiveMs(typeof time==='number' && time<1 ? time*1000 : time)
}

export async function measureDelay(meta:ProxyMeta|null, ms:number) {
  if (!meta?.measure || ms < 100) return undefined
  let timer:any
  try {
    return await Promise.race([meta.measure(),new Promise<undefined>(resolve=>{
      timer=setTimeout(()=>resolve(undefined),Math.min(1500,ms))
    })])
  } catch { return undefined } finally { clearTimeout(timer) }
}
