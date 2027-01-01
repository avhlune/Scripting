import {config,query,direction,warnings,snapshot as key} from './qweather'
export const H=3600000
const opt={shared:true}
export function cached():any {return Storage.get<any>(key,opt)}
export async function limit<T>(job:Promise<T>,ms:number):Promise<T|null>{
 let id:any
 try{return await Promise.race([job,new Promise<null>(r=>{id=setTimeout(()=>r(null),ms)})])}catch{return null}finally{clearTimeout(id)}
}
export function stamp(d:any){let v=Number(d);return isFinite(v)?(v<1e11?v*1000:v):Date.parse(d)}
export function temp(t:any){if(t?.value==null)return '–';let v=Number(t.value);if(/F|℉/.test(t.symbol||t.unit))v=(v-32)/1.8;else if(t.symbol==='K')v-=273.15;return isFinite(v)?Math.round(v)+'°':'–'}
function wind(w:any){let s=w?.speed??w;if(s?.value==null)return s?.formatted||'–';let u=s.symbol||s.unit||'',v=s.value;if(/^(m\/s|米\/秒|mps)$/.test(u))v*=3.6;else if(/mph|mi\/h/.test(u))v*=1.609344;else if(/kt|kn/.test(u))v*=1.852;else if(!/km\/h|kph|公里\/时|千米\/小时/.test(u))return s.formatted||`${Math.round(v)} ${u}`;return Math.round(v)+' 公里/时'}
export async function refresh(init=false,force=false){
 const now=Date.now(),old=cached(),cfg=config()
 if(!init&&!force&&old&&old.layout===15&&now-old.at<900000&&!!cfg===old.configured&&new Date(old.at).toDateString()===new Date(now).toDateString())return old
 const pos=await limit(Promise.resolve().then(()=>Location.requestCurrent()),init?20000:1300)
 const p=pos?{latitude:pos.latitude,longitude:pos.longitude}:old?.p
 if(!p)return null
 const prev=old&&Math.abs(p.latitude-old.p.latitude)+Math.abs(p.longitude-old.p.longitude)<.012?old:null
 const ms=init?8500:2350
 const geo=limit(Location.reverseGeocode({...p,locale:'zh_CN'}),init?4500:1600)
 const status:string[]=[],labels:Record<string,string>={now:'实况',day:'每日',hour:'逐时',rain:'降水',alert:'预警'}
 async function read(k:string,age=0){
 if(!cfg)return null
 if(!force&&!init&&(k!=='day'||(prev?.layout===15&&new Date(prev.dayTime).toDateString()===new Date(now).toDateString()))&&(k!=='hour'||prev?.hours?.[0]?.v)&&prev?.[k+'Time']&&now-prev[k+'Time']<age)return {reuse:true}
 const result:any=await limit(query(cfg,p,k,ms),ms)
 if(!result||result.error){status.push(labels[k]+' '+(result?.error||'超时'));return null}
 return result
 }
 const [q,d,h,r,a]=await Promise.all([read('now'),read('day',6*H),read('hour',H),read('rain'),read('alert')])
 const budget=init?6500:cfg?1700:3300
 const [cur,day,places]=await Promise.all([q?null:limit(Promise.resolve().then(()=>Weather.requestCurrent(p)),budget),d?null:limit(Promise.resolve().then(()=>Weather.requestDailyForecast(p)),budget),geo])
 const place=places?.[0],city=place?.locality||place?.administrativeArea||'',area=place?.subLocality||''
 const name=(city+(city.endsWith(area)?'':area))||prev?.name||'当前位置'
 if(init&&cur){const fields=(x:any)=>Object.keys(x||{}).join(', ');Storage.set('sky.fields',`实况 · ${fields(cur)}\n风 · ${fields(cur.wind)}\n每日 · ${fields(day?.forecast?.[0])}`,opt)}
 const days=d?.reuse?prev.days:d?d.days.map((x:any)=>({t:Date.parse(x.forecastStartTime)+12*H,code:x.daytime?.condition?.code,hi:temp(x.temperatureMax),lo:temp(x.temperatureMin),rise:Date.parse(x.astro?.sunrise)||0,set:Date.parse(x.astro?.sunset)||0})):day?.forecast?.map(x=>({t:stamp(x.date),icon:(x as any).symbolName,hi:temp(x.highTemperature),lo:temp(x.lowTemperature)}))||prev?.days||[]
 const hours=h?.reuse?prev.hours:h?h.hours.map((x:any)=>({t:Date.parse(x.forecastTime),v:temp(x.temperature),pop:x.precipitation?.probability})):[]
 const current:any=q||cur,humidity=current?.humidity
 const alerts=a?warnings(a,now):(prev?.alerts||[]).filter((x:any)=>x.until>now&&now-prev.alertTime<1800000)
 const rainTime=Date.parse(r?.updateTime)||now
 const base=current?{at:now,v:temp(current.temperature),feel:temp(q?q.feelsLike:cur?.apparentTemperature),source:q?'和风':'Apple',condition:q?q.condition?.text:cur?.condition,icon:cur?.symbolName,code:q?.condition?.code,humidity:humidity==null?'–':Math.round(100*humidity)+'%',wind:q?(direction(q.wind)||wind(q.wind)):wind(cur?.wind),speed:wind(current.wind)}:prev||{v:'–°',feel:'–°',source:'暂无实况',at:0}
 const snap={...base,layout:15,p,name,located:!!pos,configured:!!cfg,days,hours,dayTime:d?.reuse?prev.dayTime:d?now:0,hourTime:h?.reuse?prev.hourTime:h?now:0,alerts,alertTime:a?now:prev?.alertTime||0,alertOk:!!a,summary:r?.summary||'',rainTime,status,failed:!current}
 Storage.set(key,snap,opt);return snap
}
export function headline(w:any,now:number){
 const warning=w.alerts?.find((a:any)=>a.until>now&&now-w.alertTime<1800000)
 if(warning)return {text:warning.title,alert:true}
 if(!w.configured)return {text:'Apple 天气 · 打开晴时配置和风'}
 if(w.summary&&now-w.rainTime<1200000)return {text:w.summary+(w.alertOk?'':' · 预警未更新')}
 const next=w.hours?.find((x:any)=>x.t>=now&&x.t<now+24*H&&x.pop>=.3)
 if(next)return {text:`${clock(next.t)} 降水概率 ${Math.round(next.pop*100)}%`}
 return {text:w.source==='Apple'?'Apple 备用 · 临近降水暂缺':'临近降水暂缺'}
}
export function clock(t:number){const d=new Date(t);return [d.getHours(),d.getMinutes()].map(v=>String(v).padStart(2,'0')).join(':')}
export function week(now:number){
 const d=new Date(now),idx=(d.getDay()+6)%7
 return Array.from({length:8},(_,i)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()-idx+i))
}
export async function agenda(now=Date.now()){
 const dates=week(now),selected=Storage.get<string>('sky.calendar',opt)
 const all=await CalendarEvent.getAll(dates[0],dates[7])
 const timed=all.filter(e=>!e.isAllDay&&(!selected||e.calendar?.identifier===selected))
 return dates.slice(0,7).map((d,i)=>timed.some(e=>+e.startDate<+dates[i+1]&&Math.max(+e.endDate,+e.startDate+1)>+d))
}
export function lunar(d:Date){
 let raw=''
 try{const f=new DateFormatter();f.locale='zh_CN';f.calendar='chinese';f.dateFormat='MMMMd';raw=f.string(d).trim()}catch{}
 if(!raw||/^\d/.test(raw))try{raw=new Intl.DateTimeFormat('zh-CN-u-ca-chinese',{month:'long',day:'numeric'}).format(d)}catch{}
 return raw.replace(/(月)(\d{1,2})日?$/,(_,m,v)=>{const n=+v;return m+(['','初一','初二','初三','初四','初五','初六','初七','初八','初九','初十','十一','十二','十三','十四','十五','十六','十七','十八','十九','二十','廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十'][n]||v)})
}

