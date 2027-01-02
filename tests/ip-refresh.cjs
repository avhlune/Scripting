// Run with Node and TypeScript 5: node tests/ip-refresh.cjs [unpacked script directory]
// The widget modules are real. Only the Scripting host, clock and network are simulated.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const Module = require('node:module')
const path = require('node:path')
const ts = require('typescript')
const root = path.resolve(process.argv[2] || path.join(__dirname, '../ip'))
const file = name => path.join(root, name)
// Declare only the native host surface. Do not suppress missing symbols in project code.
const sources = fs.readdirSync(root).filter(f => /\.tsx?$/.test(f)).map(file)
const program = ts.createProgram([...sources, path.join(__dirname, 'ip-host.d.ts')], {
  lib:['lib.es2021.d.ts'], target:ts.ScriptTarget.ES2020, module:ts.ModuleKind.CommonJS,
  types:[], jsx:ts.JsxEmit.Preserve, noEmit:true,
})
const errors = ts.getPreEmitDiagnostics(program)
if (errors.length) throw Error(ts.formatDiagnostics(errors, {
  getCanonicalFileName:f=>f, getCurrentDirectory:()=>process.cwd(), getNewLine:()=>'\n',
}))
const originalLoad = Module._load
const intents = new Map(), vault = new Map(), files = new Map()
const realDate = Date
let now = new realDate(2027, 0, 2, 3, 10, 2).getTime()
global.Date = class extends realDate {
  constructor(...a) { super(...(a.length ? a : [now])) }
  static now() { return now }
}
global.Storage = new Map()
global.Keychain = { contains:k=>vault.has(k), get:k=>vault.get(k), set:(k,v)=>vault.set(k,v), remove:k=>vault.delete(k) }
global.FileManager = { appGroupDocumentsDirectory:'/test', existsSync:k=>files.has(k), readAsStringSync:k=>files.get(k), writeAsStringSync:(k,v)=>files.set(k,v) }
let view, reloads=0, reads=0, downloads=1e6, ip='192.0.2.10', statsFail=false, ipFail=false
const unknown = []
let airports=0, vpsReads=0, offline=false
const json = data => ({ ok:true, status:200, json:async()=>data })
const mcp = data => json({result:{content:[{text:JSON.stringify(data)}]}})
const runtime = {
  Device:{networkInterfaces:()=>({})},
  Widget:{family:'systemMedium',present:v=>{view=v},reloadAll:()=>{reloads++}},
  AppIntentProtocol:{AppIntent:0}, AppIntentManager:{register(i){intents.set(i.name,i);return params=>({name:i.name,params})}},
  async fetch(url,options={}) {
    const {hostname,pathname} = new URL(url)
    if (hostname==='ip-api.com') return json(ipFail ? {} : {status:'success',query:ip,countryCode:'US',country:'United States',city:'Seattle'})
    if (hostname==='my.ippure.com') return json(ipFail ? {} : {ip,countryCode:'US',asOrganization:'Example'})
    if (hostname==='myip4.ipip.net') return json({data:{ip:'203.0.113.3'}})
    if (pathname==='/v1/mcp') {
      const {name,arguments:args} = JSON.parse(options.body).params
      if(name==='match_rule')return mcp({policy:args.target.includes('youtube')?'美国':'台湾'})
      if(name==='dump_runtime_data' && args.type==='traffic-stat-records' && args.argument==='today') {
        reads++
        if(statsFail)throw Error('offline')
        return mcp({result:[{policy:'DIRECT',up:1e6,down:1e8},{policy:'REJECT',up:1e6,down:1e8},
          {policy:'Test',up:1e4,down:downloads,host:'private.example',requestCount:1}]})
      }
    }
    if (pathname==='/v1/outbound') return json({mode:'rule'})
    if (pathname==='/v1/external_resources') return json({defines:[]})
    if (pathname==='/v1/policies/avoided') return json([])
    if (pathname==='/v1/requests/recent') return json({requests:[]})
    if(hostname==='subscription.example') {
      airports++
      if(offline)throw Error('offline')
      return {...json({}),headers:{'subscription-userinfo':'upload=20; download=100; total=10000000'}}
    }
    if(hostname==='panel.example') {
      if(pathname==='/api/session/touch')return json({})
      if(pathname==='/api/nodes')vpsReads++
      if(pathname==='/api/login')return {...json({}),headers:{'Set-Cookie':['session','token'].join('_')+'=mock; Secure'}}
      if(pathname==='/api/nodes')return json({data:[{uuid:'demo',name:'VPS',traffic_limit:1e9,traffic_limit_type:'sum'}]})
      if(pathname==='/api/recent/demo')return json({data:[{uuid:'demo',updated_at:new Date().toISOString(),network:{totalUp:500,totalDown:downloads}}]})
    }
    unknown.push(hostname+pathname)
    throw Error('Unexpected URL')
  }
}
Module._load = function(name,...rest){return name==='scripting'?runtime:originalLoad.call(this,name,...rest)}
for (const ext of ['.ts','.tsx']) require.extensions[ext]=(mod,f)=>{
  const out = ts.transpileModule(fs.readFileSync(f,'utf8'),{fileName:f,reportDiagnostics:true,
    compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,jsxFactory:'h'}})
  assert.equal(out.diagnostics.length,0)
  mod._compile(out.outputText,f)
}
global.h = (type,props,...children)=>typeof type==='function' ? type({...props,children}) : {props,children}
const proxy=require(file('proxy')), card=require(file('ipcard')), sub=require(file('sub'))
{
  const a={...sub.getSubSettings(1),vps:true,vpsMode:'all',panel:'https://example.org',uuid:'one'}
  const nodes=['one','two'].map((uuid,i)=>({uuid,name:uuid,traffic_limit:i?0:800,traffic_limit_type:'sum'}))
  const samples=Object.fromEntries(nodes.map(({uuid})=>[uuid,[{uuid,updated_at:new Date(now).toISOString(),network:{totalUp:2,totalDown:3}}]]))
  const all=sub.vpsMultiUsage(a,nodes,samples,now)
  assert.deepEqual([all.usedBytes,all.totalBytes,all.remainBytes,all.devices.length],[10,800,795,2])
  assert.throws(()=>sub.vpsMultiUsage(a,nodes,{one:samples.one},now))
  sub.saveSubSettings(a,1)
  sub.saveSubSettings({...a,vpsMode:'single'},1)
  assert.equal(sub.getSubSettings(1).vpsMode,'single')
  assert.equal(sub.vpsMultiUsage(sub.getSubSettings(1),nodes,samples,now).usedBytes,5)
  vault.clear()
}

const {IpCard}=require(file('cards'))
proxy.saveProxySettings({client:'surge',endpoint:'http://localhost:6171',secret:'mock'})
function button(v) {
  if(v?.props?.intent?.name==='RefreshIpWidget')return v.props.intent
  for(const child of v?.children || []){const result=button(child);if(result)return result}
}
async function click(family='systemMedium') {
  const intent=button(IpCard({data:{...card.getIpData(),panel:proxy.getPanelState()},family}))
  assert(intent, `missing button ${family}`)
  const before=reloads
  await intents.get(intent.name).perform(intent.params)
  assert.equal(reloads,before+1)
}
async function redraw() {
  const widget = require.resolve(file('widget'))
  delete require.cache[widget]
  view=undefined
  require(widget)
  await new Promise(resolve=>setImmediate(resolve))
  assert(view,'no timeline')
  return JSON.stringify(view)
}
async function test(){
  await click()
  const first=card.getIpData()
  assert(first.ok && first.ip===ip, 'button did not save new IP data')
  const sample={...first,entranceIp:ip}
  const minimal=IpCard({data:sample,family:'systemMedium'})
  assert(button(minimal))
  assert.equal(JSON.stringify(minimal).split(ip).length,3)
  assert(JSON.stringify(minimal).includes('代理入口'))
  assert(!JSON.stringify(minimal).includes('落地 IP'))
  assert(JSON.stringify(minimal).includes('"font":17'))
  const relay=JSON.stringify(IpCard({data:{...sample,entranceIp:'192.0.2.40'},family:'systemMedium'}))
  assert(relay.includes('代理入口') && relay.includes(ip) && relay.includes('192.0.2.40'))
  assert(JSON.stringify(IpCard({data:sample,sub:{ok:true,name:'quota',totalBytes:10,remainBytes:5,pct:50},family:'systemMedium'})).includes('代理入口'))
  assert.equal(first.usageDay,proxy.usageDay(now))
  assert.equal(first.updatedAt,new Date().toISOString())
  assert.equal(reads,1)
  assert.match((await redraw()), /今日 ↑10K ↓1\.0M/)
  assert.equal(reads,1,'timeline reused the result instead of a second full fetch')
  await proxy.readOfficialToday()
  assert.equal(reads,1,'normal cache should still work')
  now+=6000;downloads=2e6
  await click('systemSmall')
  assert.equal(reads,2,'manual refresh must bypass the 60-second cache')
  assert.equal(card.getIpData().updatedAt,new Date().toISOString())
  const second=await redraw()
  assert.match(second,/今日 ↑10K ↓2\.0M/)
  assert.match(second,/\d{2}:10:08/)
  proxy.savePanelSettings({...proxy.getPanelSettings(),page:4})
  now+=4000;downloads=3e6
  await click('systemLarge')
  assert.equal(reads,3)
  assert.match((await redraw()),/Test 3\.0M/)
  now+=2000;statsFail=true;ip='192.0.2.11'
  await click()
  assert.equal(reads,4)
  assert.equal(card.getIpData().ip,ip)
  assert.equal(proxy.getPanelState().stale,true)
  assert.match((await redraw()),/缓存 Test 3\.0M/)
  statsFail=false;ipFail=true
  const last=card.getIpData().updatedAt
  now+=3000
  await click()
  assert.equal(card.getIpData().updatedAt,last)
  assert.equal(card.getIpData().note,'刷新失败')
  ipFail=false
  proxy.savePanelSettings({...proxy.getPanelSettings(),page:0})
  now+=86400000;downloads=5000
  await click()
  assert.match((await redraw()),/今日 ↑10K ↓5K/)
  assert.equal(card.getIpData().usageDay,first.usageDay+1)
  // A daily row may load on its first refresh, but cannot be forced twice.
  sub.saveSubSettings({...sub.getSubSettings(1),vps:true,panel:'https://panel.example',uuid:'demo',username:'demo',password:'example'},1)
  sub.saveSubSettings({...sub.getSubSettings(2),url:'https://subscription.example'},2)
  await click()
  assert.equal(sub.getSubSlotData(1).usedBytes,5500)
  now+=4000;downloads=7000
  await click()
  assert.equal(sub.getSubSlotData(1).usedBytes,7500)
  assert.equal(sub.getSubSlotData(2).usedBytes,120)
  assert.deepEqual([vpsReads,airports],[2,1])
  sub.saveSubSettings({...sub.getSubSettings(1),vpsDaily:true},1)
  sub.saveSubSettings({...sub.getSubSettings(2),airportDaily:false},2)
  await click(); await click()
  assert.deepEqual([vpsReads,airports],[2,3])
  sub.saveSubSettings({...sub.getSubSettings(2),airportDaily:true},2)
  now+=3600000
  await sub.refreshSubData();await click()
  assert.deepEqual([vpsReads,airports],[2,3])
  assert.equal(sub.needsTraffic(),false)
  assert(!sub.getSubSlotData(1).stale)
  now+=86400000;offline=true
  assert(sub.needsTraffic())
  await Promise.all([sub.refreshSubData(),sub.refreshSubData(true)])
  await click()
  assert.deepEqual([vpsReads,airports],[3,4])
  assert(sub.getSubSlotData(2).stale)
  offline=false
  sub.saveSubSettings({...sub.getSubSettings(2),url:'https://subscription.example/new'},2)
  await sub.refreshSubData();await click()
  assert.deepEqual([vpsReads,airports],[3,5])
  sub.saveSubSettings({...sub.getSubSettings(1),vps:false,url:'https://subscription.example/other'},1)
  await sub.refreshSubData();await click()
  assert.deepEqual([vpsReads,airports],[3,6])
  sub.saveSubSettings({...sub.getSubSettings(1),vps:true},1)
  assert(sub.getSubSettings(1).vpsDaily)
  await sub.refreshSubData()
  assert.deepEqual([vpsReads,airports],[4,6])
  sub.setTrafficBarEnabled(false)
  now+=4000;downloads=8000
  await click()
  assert.equal(sub.getSubSlotData(1).usedBytes,7500)
  assert.deepEqual([vpsReads,airports],[4,6])
  assert.equal(sub.hasSubConfigured(),false)
  assert(!JSON.stringify([...Storage]).includes('private.example'))
  assert.deepEqual(unknown,[])
  console.log('PASS manual refresh, all sizes, IP snapshot, time, Surge summary & ranking, fallback, rollover, per-row frequency')
}
test().catch(err=>{ console.error(String(err.stack||err).slice(0,700)); process.exitCode=1 })
