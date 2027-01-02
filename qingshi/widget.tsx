import {upcoming,dots,enabled,timing,type Entry} from './events'
import {symbol} from './qweather'
import { holidays } from './holidays'
import { Widget, ZStack, VStack, HStack, Text, Image, Spacer, gradient } from 'scripting'
import { H, clock, cached, refresh, limit, lunar, headline } from './data'
const names:Record<string,string>={clear:'晴朗',mostlyClear:'大部晴朗',partlyCloudy:'局部多云',mostlyCloudy:'大部多云',cloudy:'多云',rain:'雨',heavyRain:'大雨',sunShowers:'太阳雨',drizzle:'毛毛雨',freezingRain:'冻雨',freezingDrizzle:'冻毛毛雨',snow:'雪',heavySnow:'大雪',flurries:'零星小雪',blowingSnow:'风吹雪',blizzard:'暴风雪',sunFlurries:'太阳雪',sleet:'雨夹雪',wintryMix:'雨雪混合',hail:'冰雹',foggy:'雾',haze:'霾',smoky:'烟雾',breezy:'微风',windy:'大风',strongStorms:'强雷暴',thunderstorms:'雷暴',isolatedThunderstorms:'局部雷暴',scatteredThunderstorms:'零星雷暴',tropicalStorm:'热带风暴',hurricane:'飓风',blowingDust:'扬尘',hot:'炎热',frigid:'严寒'}
const dim='rgba(255,255,255,0.78)'
function label(s:string,n=12,color='white',weight:any='medium'){
 return <Text font={n} fontWeight={weight} foregroundStyle={color as any} lineLimit={1} minScaleFactor={0.72}>{s}</Text>
}
function icon(s:string,n:number){return <Image systemName={s||'cloud.fill'} font={n} foregroundStyle={s?.startsWith('sun.')?'#FFDA50':'white'} />}
function dot(on:boolean){return <Image systemName="circle.fill" font={4.5} foregroundStyle={on?'#FFDA72':'rgba(255,255,255,0)'} frame={{width:6,height:6}}/>}
function bottom(w:any,wide:boolean,marks:boolean[],now:number,desc:string){
 const d=new Date(now),today=(d.getDay()+6)%7,days='一二三四五六日'
 if(!wide)return <VStack spacing={1}>
 <HStack spacing={3}>{label(`${d.getMonth()+1}月${d.getDate()}日 周${days[today]}`,10.5,'#FFE6B0','semibold')}{marks[today]?dot(true):null}<Spacer minLength={0}/>{label(lunar(d),10.5,'#FFE6B0')}</HStack>
 {metrics(w,now,false)}
 </VStack>
 return null
}
function stripe(c:string,h=13){return <Image systemName="rectangle.fill" resizable frame={{width:2.5,height:h}} foregroundStyle={c as any} cornerRadius={1.2}/>}
function right(rows:Entry[],now:number){
 const colors=['#FFDA88','#FFB2A6','#A2E3FF']
 const items=holidays(now)
 return <VStack spacing={9} frame={{minWidth:0,maxWidth:'infinity'}}>
 {rows.map((e,i)=><HStack key={i} spacing={5} frame={{height:20}}>{e.reminder?<Image systemName="circle" foregroundStyle="#FF8585" font={9}/>:stripe(colors[i])}<Text font={11.5} fontWeight="semibold" foregroundStyle="white" lineLimit={1} minScaleFactor={0.83} frame={{maxWidth:'infinity',alignment:'leading'}}>{e.title}</Text><Text font={10.5} foregroundStyle={colors[i] as any} lineLimit={1} frame={{width:61,alignment:'trailing'}} minScaleFactor={0.78}>{timing(e,now)}</Text></HStack>)}
 {[0,1,2].slice(rows.length).map(i=>{
 const offset=(i-rows.length)*2,c=colors[i]
 return <HStack key={'f'+i} spacing={7} frame={{height:20}}>
 {items.slice(offset,offset+2).map((e,j)=><HStack key={j} spacing={1.5} frame={{minWidth:0,maxWidth:'infinity'}}>
 {stripe(c,10)}{label(e.name,10,'white','semibold')}<Spacer minLength={0}/>
 {label(e.days===0?'今天':e.days===1?'明天':e.days+'天',10,c,'semibold')}
 </HStack>)}
 </HStack>})}
 </VStack>
}
function forecast(w:any,now:number,s:string,desc:string){
 const date=new Date(now)
 const days=[0,1,2].map(i=>{
  const dt=new Date(date.getFullYear(),date.getMonth(),date.getDate()+i)
  const x=w.days?.find((d:any)=>new Date(d.t).toDateString()===dt.toDateString())
  const lo=parseFloat(x?.lo),hi=parseFloat(x?.hi)
  return {name:i===0?'今天':i===1?'明天':'周'+'日一二三四五六'[dt.getDay()],lo,hi,valid:isFinite(lo)&&isFinite(hi)&&lo<=hi,x}
 })
 const valid=days.filter(a=>a.valid),low=Math.min(...valid.map(a=>a.lo)),span=Math.max(1,Math.max(...valid.map(a=>a.hi))-low)
 const direction=w.wind?.match(/^(.+?风)/)?.[1]
 return <VStack alignment="leading" spacing={2} frame={{minWidth:0,maxWidth:'infinity',alignment:'leading'}}>
 <HStack spacing={5} frame={{height:32}}>{label(w.v,29,'white','light')}{icon(s,17)}{label(desc,11.5,'white','semibold')}<Spacer minLength={0}/>{direction?label(direction,10,dim):null}</HStack>
 {days.map(({name,x,valid,lo,hi},i)=>{
 const left=valid?Math.min(45,(lo-low)*48/span):0,width=valid?Math.min(48-left,Math.max(3,(hi-lo)*48/span)):0
 const tint=['#92DEFF','#80DFCC','#FFB574'][i]
 return <HStack key={name} spacing={1} frame={{height:15}}>
 <Text font={10.5} foregroundStyle="white" frame={{width:23,alignment:'leading'}}>{name}</Text><Spacer minLength={0}/>
 <Image systemName={x?.code?symbol(x.code,false):x?.icon||'minus'} symbolRenderingMode="multicolor" font={11} frame={{width:16}} foregroundStyle="white"/>
 <Text font={10.5} foregroundStyle={dim as any} frame={{width:25,alignment:'trailing'}} lineLimit={1} minScaleFactor={0.7}>{x?.lo||'–'}</Text><Spacer minLength={0}/>
 <ZStack alignment="leading" frame={{width:48,height:4}}>
 <Image systemName="rectangle.fill" resizable frame={{width:48,height:4}} cornerRadius={2} foregroundStyle="rgba(190,210,246,0.24)"/>
 {valid?<HStack spacing={0}>{left>0?<Spacer frame={{width:left}}/>:null}<Image systemName="rectangle.fill" resizable frame={{width,height:4}} cornerRadius={2} foregroundStyle={tint as any}/></HStack>:null}
 </ZStack>
 <Text font={10.5} foregroundStyle="white" frame={{width:23,alignment:'trailing'}} lineLimit={1} minScaleFactor={0.7}>{x?.hi||'–'}</Text>
 </HStack>})}</VStack>
}
function middle(w:any,now:number,rows:Entry[],today:any,s:string,desc:string){
 return <ZStack alignment="center" frame={{maxWidth:'infinity'}}>
 <HStack spacing={18} frame={{maxWidth:'infinity'}}>{forecast(w,now,s,desc)}{right(rows,now)}</HStack>
 <Image systemName="rectangle.fill" resizable frame={{width:0.7,height:78}} foregroundStyle="rgba(255,255,255,0.24)"/>
 </ZStack>
}
function metrics(w:any,now:number,wide:boolean){
 const msg=headline(w,now),wind=w.wind||'–',humidity=w.humidity||'–'
 if(wide)return <HStack spacing={4}>{label(wind.includes('风')?wind:'风 '+wind,11.5,dim)}<Spacer/>{label('湿度 '+humidity,11.5,dim)}<Spacer/>{label('体感 '+w.feel,11.5,dim)}</HStack>
 return <VStack spacing={1}>
 <HStack spacing={1}>{label(w.configured?msg.text:'Apple 天气',11,msg.alert?'#FFCD74':'white')}<Spacer minLength={0}/></HStack>
 {[[w.wind?.includes('风')?'风向风力':'风速',wind],['湿度',humidity],['体感温度',w.feel]].map(([k,v],i)=><HStack key={i} spacing={3}>{label(k,12)}<Spacer minLength={1}/>{label(v,12,dim)}</HStack>)}</VStack>
}
function footer(w:any,now:number){
 const m=headline(w,now)
 if(m.alert||!w.alertOk&&w.configured||w.summary&&now-w.rainTime<1200000&&!/未来两小时无降水|未来2小时无降水/.test(w.summary))return <HStack spacing={4} frame={{height:19}}><Spacer minLength={0}/>{icon(m.alert?'exclamationmark.triangle.fill':'cloud.rain.fill',11)}{label(m.text,11.5,m.alert?'#FFCE69':'white','semibold')}<Spacer minLength={0}/></HStack>
 const sun=(w.days||[]).flatMap((x:any)=>[{t:x.rise,name:'sunrise.fill'},{t:x.set,name:'sunset.fill'}]).filter((x:any)=>x.t>now).sort((a:any,b:any)=>a.t-b.t)[0]
 const rain=w.configured&&w.summary&&now-w.rainTime<1200000?'2h 无雨':'暂缺'
 const values=[['thermometer.medium',w.feel||'–','#FFAB98'],['drop.fill',w.humidity||'–','#97D9FF'],['wind',w.wind?.match(/([0-9]+级)$/)?.[1]||w.speed?.replace(' 公里/时','km/h')||'–','#90E7D7'],[sun?.name||'sunrise.fill',sun?clock(sun.t):'–','#FFD772'],['umbrella.fill',rain,'#A0E2FF']]
 return <HStack spacing={1} frame={{height:19}}>{values.map(([sym,v,c],i)=><HStack key={i} spacing={2} frame={{minWidth:0,maxWidth:'infinity'}}><Spacer minLength={0}/><Image systemName={sym} font={11} foregroundStyle={c as any}/>{label(v,10.7,'white','semibold')}<Spacer minLength={0}/>{i<4?<Image systemName="rectangle.fill" resizable frame={{width:0.6,height:10}} foregroundStyle="rgba(255,255,255,0.22)"/>:null}</HStack>)}</HStack>
}
function card(w:any,events:boolean[],now:number,wide:boolean,rows:Entry[]){
 if(!w)w={name:'打开晴时获取天气',v:'–°',feel:'–',days:[],at:now,condition:'天气待更新'}
 const d=new Date(now),hour=d.getHours(),s=w.icon||''
 const today=w.days?.find((a:any)=>new Date(a.t).toDateString()===d.toDateString())
 const night=today?.rise&&today?.set?(now<today.rise||now>=today.set):/moon|stars/.test(s)||(!/sun/.test(s)&&(hour<6||hour>=18))
 const colors=night?['#202134','#3A4866']:/雨|雷|冰雹|rain|storm|drizzle|sleet/i.test(w.condition)?['#35495D','#657F93']:/云|阴|雾|雪|霾|cloud|fog|snow|haze/i.test(w.condition)?['#425E7F','#7997B0']:['#16529F','#4899D7']
 const desc=names[w.condition]||String(w.condition||'–')

 const stale=w.failed||now-w.at>H
 if(wide)return <VStack alignment="leading" spacing={0} padding={{top:11,bottom:8,leading:16,trailing:16}} frame={{maxWidth:'infinity',maxHeight:'infinity'}} widgetBackground={gradient('linear',{colors:colors as any,startPoint:'top',endPoint:'bottom'})}>
 <HStack spacing={4}>{label(w.name,13,'white','semibold')}{w.located&&!stale?icon('location.fill',9):null}{stale?label('缓存',9,dim):null}<Spacer minLength={2}/>{label(`${d.getMonth()+1}月${d.getDate()}日 周${'日一二三四五六'[d.getDay()]} · ${lunar(d)}`,11,dim)}</HStack>
 <Spacer minLength={2}/>{middle(w,now,rows,today,w.code?symbol(w.code,night):s,desc)}<Spacer minLength={2}/>
 <HStack frame={{height:0.6,maxWidth:'infinity'}} background="rgba(255,255,255,0.22)"><Spacer/></HStack><Spacer minLength={3}/>{footer(w,now)}
 </VStack>
 return <VStack alignment="leading" spacing={0} padding={{top:wide?9:11,bottom:wide?6:11,leading:wide?16:13,trailing:wide?16:13}} frame={{maxWidth:'infinity',maxHeight:'infinity'}} widgetBackground={gradient('linear',{colors:colors as any,startPoint:'top',endPoint:'bottom'})}>
 <HStack spacing={4}>{label(w.name,14,'white','semibold')}{w.located&&!stale?icon('location.fill',9):null}<Spacer minLength={0}/>{wide?label(`${d.getMonth()+1}月${d.getDate()}日 周${"日一二三四五六"[d.getDay()]}  ${lunar(d)}`,11,dim):null}{stale?label('缓存',10,dim):null}{icon(w.code?symbol(w.code,night):s,wide?18:15)}</HStack>
 <HStack spacing={2}>{label(w.v,31,'white','light')}<Spacer minLength={1}/>
 <VStack alignment="trailing" spacing={0}>{wide?label(desc,12):null}{today?wide?label(`高 ${today.hi}  低 ${today.lo}`,14):<VStack spacing={0}>{label(today.hi,12)}{label(today.lo,12,dim)}</VStack>:null}</VStack></HStack>
 {wide?metrics(w,now,true):null}
 <Spacer minLength={2}/>{bottom(w,wide,events,now,desc)}
 {wide?<Spacer minLength={2}/>:null}{wide?footer(w,now):null}
 </VStack>
}
async function main(){
 const wide=Widget.family==='systemMedium'
 const [w,list,items]=await Promise.all([limit(refresh(),6100),wide?Promise.resolve([]):limit(dots(),2400),wide&&enabled()?limit(upcoming(),2400):Promise.resolve([])])
 const now=Date.now(),rows=(items||[]).filter(e=>e.end>now).slice(0,3),d=new Date(now)
 let next=Math.min(now+900000,+new Date(d.getFullYear(),d.getMonth(),d.getDate()+1))
 for(const e of rows)for(const t of [e.start,e.end])if(t>now)next=Math.min(t,next)
 Widget.present(card(w||cached(),list||[],now,wide,rows),{policy:'after',date:new Date(next)})
}
main()
