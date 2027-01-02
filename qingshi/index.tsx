import {Navigation,NavigationStack,NavigationLink,List,Section,Text,Button,HStack,VStack,Image,Spacer,Toggle,SecureField,TextField,Widget,Script,useState,useEffect} from 'scripting'
import {cached,refresh,clock,headline,lunar} from './data'
import {config,hostOf,save} from './qweather'
import {enabled,selected,load,remindersOn,range,type Entry} from './events'
const sub={light:'#727783',dark:'#ABAEB9'} as any,blue='#2581EC',opt={shared:true}
function WeatherGuide(){
 const [failed,setFailed]=useState(false)
 return <List navigationTitle="和风天气接入指南" navigationBarTitleDisplayMode="inline">
 <Section header={<Text>准备两个值</Text>} footer={<Text>已有 API Key 可以直接复用。请从同一个和风账号获取密钥和域名。</Text>}>
 <Text>API Key 用于验证身份，API Host 是你的专属请求域名。配置后，晴时优先使用和风天气。</Text>
 <Button action={async()=>{try{setFailed(!await Safari.openURL('https://console.qweather.com/'))}catch{setFailed(true)}}}>{row('safari','打开和风开发控制台','登录或注册和风账号')}</Button>
 {failed?<Text>请在 Safari 中访问 console.qweather.com</Text>:null}
 </Section>
 <Section header={<Text>1　获取 API Key</Text>}>
 <Text>登录后打开左上角菜单，选择「项目管理」。首次使用先创建项目，名称可填「晴时」。点项目名称进入详情。</Text>
 <Text>在凭据区域点「创建凭据」或「添加凭据」，认证方式选择 API KEY，填写名称后点「创建」。</Text>
 <Text>复制标有 API KEY 的完整密钥。请勿填写凭据 ID、项目 ID 或 JWT。</Text>
 <Text>返回上一级。若在晴时主页，先点「和风天气」，把密钥粘贴到 API Key 一栏。</Text>
 </Section>
 <Section header={<Text>2　填写 API Host</Text>}>
 <Text>回到和风控制台，打开菜单里的「设置」，找到 API Host，复制完整的专属域名。</Text>
 <Text>粘贴到晴时的 API Host 一栏。域名以 .qweatherapi.com 结尾，保留前面所有字符，不加接口路径或参数。</Text>
 </Section>
 <Section header={<Text>3　保存并验证</Text>}>
 <Text>点「保存并检测」，按系统提示允许定位。看到「已保存，和风接口正常」就完成了。</Text>
 <Text>返回晴时主页，检查「天气概况」中的数据来源。需要复查时点「重新检测」。</Text>
 </Section>
 <Section header={<Text>遇到问题</Text>}>
 <Text>提示域名无效时，请从控制台「设置」重新复制 API Host。控制台网页地址不能用作 API Host。</Text>
 <Text>如果出现 401 或 403，请核对密钥、账号、项目状态和凭据的应用限制。出现 429 时请稍后重试，并检查调用量。</Text>
 <Text>如果仍显示 Apple 天气，请检查网络和定位权限，再查看检测结果。部分地区可能没有分钟降水数据。</Text>
 </Section>
 <Section header={<Text>隐私与用量</Text>}>
 <Text>密钥保存在本机钥匙串。请勿分享密钥或包含密钥的截图。如已泄露，请更换密钥并重新保存。</Text>
 <Text>查询天气时会向和风发送保留两位小数的经纬度。接口用量和费用请在和风控制台查看。</Text>
 </Section></List>
}
function GuideLink(){return <NavigationLink destination={<WeatherGuide/>}>{row('book.fill','和风天气接入指南','获取 API Key、填写域名与排查错误')}</NavigationLink>}
function row(icon:string,title:string,hint:string,color=blue){return <HStack spacing={12}><Image systemName={icon} foregroundStyle={color as any} font={18} frame={{width:24}}/><VStack alignment="leading" spacing={3}><Text font={15} fontWeight="medium">{title}</Text><Text font={12} foregroundStyle={sub}>{hint}</Text></VStack><Spacer/></HStack>}
function Events({changed}:{changed:()=>void}){
 const [on,setOn]=useState(enabled()),[id,setId]=useState(selected()),[items,setItems]=useState<Entry[]>([]),[sources,setSources]=useState<any[]>([]),[state,setState]=useState('正在读取日历…')
 const [rem,setRem]=useState(remindersOn())
 const [rev,reload]=useState(0)
 useEffect(()=>{let live=true;setItems([]);setState('正在读取…');(async()=>{
 const result=await load(Date.now(),id,rem,60000);if(!live)return
 setItems(result.rows);setState([result.calendarError?'日历不可用，请检查日历完整访问权限。':'',result.reminderError?'提醒事项不可用，请允许 Scripting 访问提醒事项后刷新。':''].filter(Boolean).join(' '));Widget.reloadAll()
 try{const calendars=await Calendar.forEvents();if(live)setSources(calendars)}catch{}
 })();return ()=>{live=false}},[id,rev,rem])
 const now=Date.now(),d=new Date(now),future=items.filter(e=>e.end>now),past=items.filter(e=>e.end<=now)
 const line=(e:Entry,i:number)=><VStack key={i} alignment="leading" spacing={4}><Text font={15} fontWeight="medium">{e.title}</Text><Text font={12} foregroundStyle={!e.reminder&&e.start<=now&&e.end>now?'#10B981':sub}>{(!e.reminder&&e.start<=now&&e.end>now?'进行中 · ':'')+range(e,now)}</Text></VStack>
 return <List navigationTitle="七天日程与提醒" navigationBarTitleDisplayMode="inline" toolbar={{topBarTrailing:<Button title="刷新" action={()=>reload(x=>x+1)}/>}}>
 <Section header={<Text>{`${d.getMonth()+1}月${d.getDate()}日 周${'日一二三四五六'[d.getDay()]} · ${lunar(d)}`}</Text>}>{state?<Text foregroundStyle={sub}>{state}</Text>:null}{future.length?future.map(line):state?null:<Text>暂无日程或待办</Text>}</Section>
 {past.length?<Section header={<Text>已结束</Text>}>{past.map(line)}</Section>:null}
 <Section header={<Text>桌面显示</Text>} footer={<Text>中号按时间显示最多三项，空心圆表示提醒。空行用节日补齐。小号只显示今日圆点。</Text>}><Toggle title="中号显示日程与提醒标题" value={on} onChanged={v=>{Storage.set('sky.show.events',v,opt);setOn(v);changed();Widget.reloadAll()}}/></Section>
 <Section header={<Text>提醒事项</Text>} footer={<Text>读取所有列表中未来七天到期及今天已到期的未完成提醒。无日期提醒不显示。仅在本机读取。</Text>}><Toggle title="合并系统提醒事项" value={rem} onChanged={v=>{Storage.set('sky.reminders',v,opt);setRem(v);Widget.reloadAll()}}/></Section>
 <Section header={<Text>日历来源</Text>} footer={<Text>仅显示定时事件，不含全天事件。日程仅在本机读取。</Text>}>{[{identifier:'',title:'全部日历'},...sources].map(c=><Button key={'c'+c.identifier} action={()=>{Storage.set('sky.calendar',c.identifier,opt);setId(c.identifier);Widget.reloadAll()}}><HStack><Text>{c.title}</Text><Spacer/>{id===c.identifier?<Image systemName="checkmark" foregroundStyle={blue}/>:null}</HStack></Button>)}</Section>
 </List>
}
function Provider({changed}:{changed:()=>void}){
 const [host,setHost]=useState(config()?.host||''),[token,setToken]=useState(''),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false)
 async function update(){if(busy)return;const h=hostOf(host),old=config();if(!h){setMsg('请填写控制台设置中的完整 API Host 域名。');return}const secret=token.trim()||(old?.host===h?old.secret:'');if(!secret){setMsg('请输入 API Key。');return}setBusy(true);try{save(h,secret);setToken('');const w=await refresh(true,true);setMsg(w?.source==='和风'&&!w.status.length?'已保存，和风接口正常':w?.status?.join(' · ')||'已保存，暂未取得和风数据。')}catch{setMsg('保存或检测失败，请检查配置和网络。')}finally{setBusy(false);changed();Widget.reloadAll()}}
 return <List navigationTitle="和风天气" navigationBarTitleDisplayMode="inline"><Section><GuideLink/></Section><Section header={<Text>开发者配置</Text>} footer={<Text>密钥保存在本机钥匙串。同一域名留空可沿用原密钥。请求会向和风发送保留两位小数的经纬度。</Text>}><TextField title="API Host" value={host} onChanged={setHost} prompt="专属域名.qweatherapi.com"/><SecureField title="API Key" value={token} onChanged={setToken} prompt={config()?'已保存，留空沿用':'请输入密钥'}/><Button title={busy?'检测中…':'保存并检测'} action={update}/>{msg?<Text font={13}>{msg}</Text>:null}</Section>
 {config()?<Section><Button title="移除本机和风配置" role="destructive" action={async()=>{if(busy||!await Dialog.confirm('确定移除本机凭据并切换到 Apple 天气？'))return;save('','');setHost('');setToken('');setMsg('已移除');changed();Widget.reloadAll()}}/></Section>:null}</List>
}
function Detail(){const w=cached(),n=Date.now(),alerts=w?.alerts?.filter((x:any)=>x.until>n&&n-w.alertTime<1800000)||[]
 return <List navigationTitle="天气与预警" navigationBarTitleDisplayMode="inline"><Section header={<Text>当前天气</Text>}><Text>{w?.at?`${w.name} · ${w.v} · ${w.source} ${clock(w.at)}`:'暂无天气'}</Text><Text>{`体感 ${w?.feel||'–'}　湿度 ${w?.humidity||'–'}`}</Text><Text>{`风速 ${w?.speed||'–'}　${w?.wind===w?.speed?'':w?.wind||''}`}</Text><Text>{w?.summary&&n-w.rainTime<1200000?w.summary:'临近降水暂缺'}</Text></Section>
 <Section header={<Text>天气预警</Text>} footer={<Text>预警信息以当地官方发布为准。和风天气 · https://developer.qweather.com/attribution.html</Text>}>{alerts.length?alerts.map((x:any,i:number)=><Text key={i}>{x.detail||x.title}</Text>):<Text>{w?.alertOk&&n-w.alertTime<1800000?'当前无有效预警':'预警数据暂缺'}</Text>}</Section>
 <Section header={<Text>苹果天气字段</Text>}><Text font={12}>{Storage.get<string>('sky.fields',opt)||'使用 Apple 天气时自动记录可用字段。'}</Text></Section></List>}
function Home(){const dismiss=Navigation.useDismiss(),[rev,setRev]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const changed=()=>{setRev(x=>x+1);setError('')}
 async function check(){if(busy)return;setBusy(true);setError('');try{const fresh=await refresh(true,true);if(!fresh||fresh.failed)setError('更新失败，请检查定位与网络');setRev(x=>x+1);Widget.reloadAll()}catch{setError('更新失败，请检查定位与网络')}finally{setBusy(false)}}
 useEffect(()=>{if(!cached()?.at||Date.now()-cached().at>900000)check()},[])
 const w=cached(),has=!!config(),ok=has&&w?.configured&&!w.failed&&!w.status?.length&&!!w.at&&Date.now()-w.at<3600000
 const status=busy?'正在更新…':error||(!has?'未配置 · 使用 Apple 天气':w?.status?.length?w.status.join(' · '):ok?'最近一次检测正常':'等待重新检测')
 return <NavigationStack><List navigationTitle="晴时" navigationBarTitleDisplayMode="large" toolbar={{confirmationAction:<Button title="完成" action={()=>{Widget.reloadAll();dismiss()}}/>}}>
 <Section header={<Text>天气概况</Text>}><NavigationLink destination={<Detail/>}>{row('cloud.sun.fill',w?.at?`${w.name}  ${w.v} · ${w.source} ${clock(w.at)}`:'天气与预警详情',w?.at?headline(w,Date.now()).text:'点下方重新获取天气','#ED9C29')}</NavigationLink><HStack><Image systemName="circle.fill" font={8} foregroundStyle={ok?'#10B981':'#F59E0B'}/><Text font={13} foregroundStyle={sub}>{status}</Text><Spacer/><Button title={busy?'更新中':'重新检测'} buttonStyle="bordered" controlSize="mini" action={check}/></HStack></Section>
 <Section header={<Text>配置</Text>}><NavigationLink destination={<Events changed={changed}/>}>{row('calendar','七天日程与提醒',enabled()?'日历与未完成提醒 · 桌面显示':'中号显示节日 · 查看日程','#EB5761')}</NavigationLink><NavigationLink destination={<Provider changed={changed}/>}>{row('cloud.sun.rain.fill','和风天气',has?'已配置 · 修改域名与密钥':'设置 API Host 和密钥')}</NavigationLink><GuideLink/></Section>
 <Section header={<Text>小组件预览</Text>} footer={<Text>桌面添加 Scripting 小组件并选择「晴时」。无需填写参数。</Text>}><Button action={()=>Widget.preview({family:'systemMedium'})}>{row('rectangle','预览中号',enabled()?'天气、日程与预警':'天气、节日与预警')}</Button><Button action={()=>Widget.preview({family:'systemSmall'})}>{row('square','预览小号','天气、农历与事件圆点')}</Button></Section>
 </List></NavigationStack>}
async function start(){try{await Navigation.present(<Home/>)}finally{Script.exit()}}
start()
