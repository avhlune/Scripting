const vault='sky.qw.settings',opt={shared:true}
export const snapshot='sky.qw.snapshot.13'
export function hostOf(s:string){const h=s.trim().toLowerCase().replace(/^https:\/\//,'').replace(/\/$/,'');return /^([a-z0-9-]+\.)+qweatherapi\.com$/.test(h)?h:''}
export function config(){try{const o=JSON.parse(Keychain.get(vault)||'null');return o?.secret&&hostOf(o.host)===o.host?o:null}catch{return null}}
export function save(host:string,secret:string){
 if(host){if(!hostOf(host)||!secret.trim()||/\s/.test(secret.trim()))throw Error();Keychain.set(vault,JSON.stringify({host:hostOf(host),secret:secret.trim()}),{accessibility:'first_unlock_this_device'});if(config()?.secret!==secret.trim())throw Error()}
 else Keychain.remove(vault)
 Storage.remove(snapshot,opt)
}
export async function query(c:any,p:any,kind:string,ms:number){
 const lat=p.latitude.toFixed(2),lon=p.longitude.toFixed(2),xy=lat+'/'+lon
 const paths:Record<string,string>={now:`weather/v1/current/${xy}?lang=zh-hans`,day:`weather/v1/daily/${xy}?days=3&lang=zh-hans`,hour:`weather/v1/hourly/${xy}?hours=24&lang=zh-hans`,alert:`weatheralert/v1/current/${xy}?lang=zh-hans`,rain:`v7/minutely/5m?location=${lon},${lat}&lang=zh-hans`}
 try{
 const r=await fetch(`https://${c.host}/${paths[kind]}`,{headers:{'X-QW-Api-Key':c.secret},timeout:Math.ceil(ms/1000)})
 if(!r.ok)return {error:`HTTP ${r.status}`}
 const data:any=await r.json()
 if(data.code&&String(data.code)!=='200')return {error:'状态 '+String(data.code).slice(0,4)}
 const ok=kind==='now'?typeof data.temperature?.value==='number':kind==='day'?data.days?.length:kind==='hour'?data.hours?.length:kind==='rain'?data.summary:Array.isArray(data.alerts)||data.metadata?.zeroResult
 return ok?data:{error:'无数据'}
 }catch{return {error:'网络异常'}}
}
export function warnings(data:any,now:number){
 const colors:Record<string,string>={blue:'蓝色',yellow:'黄色',orange:'橙色',red:'红色'}
 return (data?.alerts||[]).filter((a:any)=>!['cancel','test'].includes(a.messageType?.code)&&(!a.effectiveTime||Date.parse(a.effectiveTime)<=now)&&(!a.expireTime||Date.parse(a.expireTime)>now)).map((a:any)=>{
 const color=a.color?.code||'',rank=Math.max(['','blue','yellow','orange','red'].indexOf(color),['','minor','moderate','severe','extreme'].indexOf(a.severity))
 return {rank,until:Date.parse(a.expireTime)||now+1800000,title:a.eventType?.name?`${a.eventType.name}${colors[color]||''}预警`:a.headline||'天气预警',detail:[a.headline,a.description,a.instruction].filter(Boolean).join('\n')}
 }).sort((a:any,b:any)=>b.rank-a.rank)
}
export function direction(w:any){const i='n nne ne ene e ese se sse s ssw sw wsw w wnw nw nnw'.split(' ').indexOf(w?.direction?.compass?.toLowerCase());const dir='北 北东北 东北 东东北 东 东东南 东南 南东南 南 南西南 西南 西西南 西 西西北 西北 北西北'.split(' ')[i]||'';return w?.scale!=null?dir+'风'+w.scale+'级':''}
export function symbol(code:string,night:boolean){const x=+code;if(x===100||x===150)return night?'moon.stars.fill':'sun.max.fill';if([101,102,103,151,152,153].includes(x))return night?'cloud.moon.fill':'cloud.sun.fill';if(x>=302&&x<=304)return 'cloud.bolt.rain.fill';if(x>=300&&x<400)return 'cloud.rain.fill';if(x>=400&&x<500)return 'cloud.snow.fill';if(x>=500&&x<600)return 'cloud.fog.fill';return 'cloud.fill'}
