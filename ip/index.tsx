import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  Script,
  Section,
  Spacer,
  Text,
  TextField,
  SecureField,
  Toggle,
  useState,
  VStack,
  Widget,
} from "scripting"
import {
  getIpSettings,
  saveIpSettings,
  refreshIpData,
} from "./ipcard"
import {
  getPanelSettings, savePanelSettings, PAGES, PanelPage,
} from "./proxy"
import {
  getSubSettings, SubSettings, isTrafficBarEnabled, setTrafficBarEnabled, connectPanel, clearVpsCredentials,
  saveSubSettings,
  hasSubConfigured,
  hasDualSubConfigured,

  refreshSubData,
} from "./sub"
import { SubCardData } from "./types"
import {
  CLIENT_LABEL, loonMap, saveLoonMap,
  DEFAULT_ENDPOINT,
  ProxyClient,
  clearProxySettings,
  getProxySettings,
  hasProxyConfigured,
  probeProxy,
  saveProxySettings,
} from "./proxy"

const APP_VERSION = "1.3.0-beta.20"
const C_TITLE = { light: "#111827", dark: "#F9FAFB" } as any
const C_SUB = { light: "#6B7280", dark: "#9CA3AF" } as any
const gAlert = (m: string) => Dialog.alert(m)
const gConfirm = (m: string) => Dialog.confirm(m)

async function copyText(text: string): Promise<boolean> {
  try {
    const pb = (globalThis as any).Pasteboard
    if (pb?.setString) {
      await pb.setString(text)
      return true
    }
  } catch {}
  return false
}

async function openUrl(url: string) {
  try {
    const sf = (globalThis as any).Safari
    if (sf?.openURL) {
      await sf.openURL(url)
      return
    }
    if (sf?.present) {
      await sf.present(url)
      return
    }
  } catch {}
  const ok = await copyText(url)
  await gAlert(ok ? `已复制链接，请在浏览器打开：\n${url}` : url)
}

function LinkRow({ icon, title, action }: { icon: string; title: string; action: () => void }) {
  return (
    <Button action={action}>
      <HStack spacing={8} alignment="center">
        <Image systemName={icon} font={{ name: "system", size: 14 }} foregroundStyle="#2563EB" />
        <Text font={14} foregroundStyle="#2563EB">{title}</Text>
        <Spacer />
        <Image systemName="arrow.up.right" font={{ name: "system", size: 11 }} foregroundStyle={C_SUB} />
      </HStack>
    </Button>
  )
}

function StatusRow({
  on,
  title,
  sub,
  button,
  action,
}: {
  on: boolean
  title: string
  sub: string
  button: string
  action: () => void
}) {
  return (
    <HStack spacing={10} alignment="center">
      <Image systemName="circle.fill" font={{ name: "system", size: 8 }} foregroundStyle={on ? "#10B981" : "#F59E0B"} />
      <VStack alignment="leading" spacing={1.5}>
        <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>{title}</Text>
        <Text font={11.5} foregroundStyle={C_SUB}>{sub}</Text>
      </VStack>
      <Spacer />
      <Button title={button} buttonStyle="bordered" controlSize="mini" action={action} />
    </HStack>
  )
}

// ─────────────────────── 代理软件对接 ───────────────────────
const CLIENT_HELP: Record<ProxyClient, string> = {
  none: "不对接时，顶栏显示代理状态（如「分流代理」），中号左栏「代理入口」显示未配置提示，其余信息照常显示。",
  loon: "开启 Loon VPN 和 MCP，允许网络诊断、配置管理。按落地检测域名读取规则模式下的选中节点。无入口时显示本次连接时长、模式和连接数。入口可选填，格式为 节点名=域名或IP，多条用分号隔开。",
  surge: "Surge → 更多 → 通用 → HTTP API，设为 key@127.0.0.1:6171。下面地址填 http://127.0.0.1:6171，密钥填 key。可显示节点名 + 入口 IP（中号左栏：入口 IP、归属地、运营商）。",
  clash: "Stash：设置 → 控制器（外部控制）开启，默认 http://127.0.0.1:9090；软路由 Mihomo 填局域网地址与 secret。可显示节点名，入口为节点服务器地址（软件返回时），域名会自动解析并查归属地。",
}

function ProxyConfigView() {
  const dismiss = Navigation.useDismiss()
  const init = getProxySettings()
  const [client, setClient] = useState<ProxyClient>(init.client)
  const [endpoint, setEndpoint] = useState(init.endpoint)
  const [secret, setSecret] = useState(init.secret)

  const [mapping,setMapping]=useState(loonMap())
  const pick = (c: ProxyClient) => {
    if(client===c) return
    setSecret("")
    setClient(c)
    setEndpoint(DEFAULT_ENDPOINT[c])
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="代理软件对接"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          confirmationAction: (
            <Button
              title="保存"
              action={async () => {
                if(client==="loon") saveLoonMap(mapping)
                saveProxySettings({ client, endpoint, secret })
                dismiss()
                if (client === "none") {
                  Widget.reloadAll()
                  return
                }
                const probe = await probeProxy()
                await refreshIpData().catch(() => null)
                Widget.reloadAll()
                await gAlert(`已保存（${CLIENT_LABEL[client]}）\n\n${probe}`)
              }}
            />
          ),
        }}
      >
        <Section header={<Text>选择你用的代理软件</Text>} footer={<Text>{CLIENT_HELP[client]}</Text>}>
          {(["none", "surge", "clash", "loon"] as ProxyClient[]).map((c) => (
            <Button key={c} action={() => pick(c)}>
              <HStack>
                <Text font={14} foregroundStyle={C_TITLE}>{CLIENT_LABEL[c]}</Text>
                <Spacer />
                {client === c ? (
                  <Image systemName="checkmark" font={{ name: "system", size: 13 }} foregroundStyle="#2563EB" />
                ) : null}
              </HStack>
            </Button>
          ))}
        </Section>

        {client === "loon" ? (
          <Section header={<Text>本机接口</Text>}>
            <TextField title="地址" value={endpoint} prompt={DEFAULT_ENDPOINT.loon} onChanged={setEndpoint} />
            <SecureField title="授权 Key" value={secret} prompt="必填" onChanged={setSecret} />
            <TextField title="入口映射" value={mapping} prompt="节点名=域名" onChanged={setMapping} />
          </Section>
        ) : null}
        {client === "surge" || client === "clash" ? (
          <Section header={<Text>接口信息</Text>}>
            <TextField title="地址" value={endpoint} prompt={DEFAULT_ENDPOINT[client]} onChanged={setEndpoint} />
            <TextField
              title={client === "surge" ? "密钥 key" : "Secret（可空）"}
              value={secret}
              prompt={client === "surge" ? "必填" : "未设置可留空"}
              onChanged={setSecret}
            />
          </Section>
        ) : null}

      </List>
    </NavigationStack>
  )
}

// ─────────────────────── IP 检测与隐私 ───────────────────────
function IpConfigView() {
  const dismiss = Navigation.useDismiss()
  const init = getIpSettings()
  const [markIP, setMarkIP] = useState(init.markIP)
  const [hidePlace, setHidePlace] = useState(Boolean(init.hideEntrancePlace))

  return (
    <NavigationStack>
      <List
        navigationTitle="IP 检测与隐私"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          confirmationAction: (
            <Button
              title="保存"
              action={async () => {
                saveIpSettings({ markIP, hideEntrancePlace: hidePlace })
                dismiss()
                await refreshIpData().catch(() => null)
                Widget.reloadAll()
              }}
            />
          ),
        }}
      >
        <Section
          header={<Text>显示与隐私</Text>}
          footer={<Text>打码会把 IP 中间两段换成星号（如 1.*.*.1）；隐藏省市后，入口归属地只留国家。</Text>}
        >
          <Toggle title="IP 打码（1.*.*.1）" value={markIP} onChanged={setMarkIP} />
          <Toggle title="隐藏代理入口省市" value={hidePlace} onChanged={setHidePlace} />
        </Section>
      </List>
    </NavigationStack>
  )
}

// ─────────────────────── 机场订阅 ───────────────────────
function subSummary(d: SubCardData | null) {
  if (!d?.ok) return d?.vps ? (d.issue||'VPS 暂无采样，请检查登录和设备选择') : '未读到订阅流量，请检查链接与订阅响应头。'
  const gib=(n:number)=>(n/1024**3).toFixed(2)
  if(d.vps && d.devices?.length){
    const list=d.devices, count=list.filter(x=>x.limit>0).length
    const lines=[`${d.name} · ${list.length} 台${d.stale?' · 缓存或旧采样':''}`,`全部已用 ${gib(d.usedBytes)} GiB`]
    if(d.issue) lines.push(d.issue)
    if(count)lines.push(`有额度 ${count}/${list.length} 台 · 剩 ${gib(d.remainBytes)} / ${gib(d.totalBytes)} GiB`)
    if(count<list.length)lines.push('未设额度的设备只计已用量')
    for(const x of list) lines.push(`${x.name} · 已用 ${gib(x.used)} GiB${x.limit?' / '+gib(x.limit)+' GiB':' · 未设额度'}${x.days?' · '+x.days+'天重置':''}`)
    lines.push('最早采样 '+new Date(d.updatedAt).toLocaleString())
    return lines.join('\n')
  }
  return `${d.name}${d.stale?' · 缓存或旧采样':''}\n剩余 ${gib(d.remainBytes)} / ${gib(d.totalBytes)} GiB\n已用 ${gib(d.usedBytes)} GiB · ${d.pct.toFixed(1)}%${d.mixedReset?'（各设备重置日不同）':''}\n${d.vps?'':(d.nextResetText?`下次重置 ${d.nextResetText} · `:'')+(d.resetLabel||'重置未知')+(d.expireText?`\n套餐到期 ${d.expireText}`:'')+'\n'}${new Date(d.updatedAt).toLocaleString()}`
}
function SourceFields({row,s,set}:{row:number,s:SubSettings,set:(s:SubSettings)=>void}){
  const change=(p:Partial<SubSettings>)=>set({...s,...p})
  const [options,setOptions]=useState<Array<{uuid:string;name:string}>>([])
  const [loading,busyNodes]=useState(false)
  const [twoFa,setTwoFa]=useState('')
  const slot=row===2?2:1
  const loginAndLoad=async()=>{
    if(loading)return;busyNodes(true)
    try{
      const list=await connectPanel(slot as 1|2,{...s,twoFa})
      setOptions(list.map((n:any)=>({uuid:String(n.uuid||''),name:String(n.name||'VPS')})))
      await gAlert(`登录成功，读取到 ${list.length} 台设备。`)
    }catch(e:any){await gAlert(e?.message||'登录或读取失败')}
    finally{busyNodes(false);setTwoFa('')}
  }
  const toggleMany=(id:string)=>{const low=id.toLowerCase(),list=s.uuids.map(x=>x.toLowerCase());change({uuids:list.includes(low)?s.uuids.filter(x=>x.toLowerCase()!==low):[...s.uuids,id]})}
  return <Section header={<Text>{`第 ${row} 行 · ${s.vps?'VPS':'机场'}`}</Text>}
    footer={<Text>{s.vps?'登录后从设备列表勾选。密码与登录 Cookie 分开存放于本机 Keychain，不写入源码。会话到期会自动续期或重登。':'留空隐藏。自动识别只读取明确的重置字段。'}</Text>}>
    <Toggle title="使用 VPS 流量" value={s.vps} onChanged={v=>change({vps:v})} />
    <Toggle title="每天仅刷新一次" value={s.vps?s.vpsDaily:s.airportDaily} onChanged={v=>change(s.vps?{vpsDaily:v}:{airportDaily:v})}/>
    <Text font="caption" foregroundStyle={C_SUB}>{(s.vps?s.vpsDaily:s.airportDaily)?'按手机日期，每天首次刷新时查询。失败也计一次，手动刷新遵守限制。':'随组件更新，点圆箭头可立即查询。'}</Text>
    {s.vps ? <VStack spacing={8} alignment="leading">
      <TextField title="显示名称" value={s.vpsName} prompt="自动读取或显示汇总" onChanged={v=>change({vpsName:v})} />
      <TextField title="面板地址" value={s.panel} prompt="https://你的 Lite-Plus 面板" onChanged={v=>change({panel:v})} />
      <TextField title="用户名" value={s.username} prompt="面板登录用户名" onChanged={v=>change({username:v})} />
      <SecureField title="密码" value={s.password} prompt={s.password?'已保存在本机':'面板登录密码'} onChanged={v=>change({password:v})} />
      <SecureField title="2FA 验证码（可选）" value={twoFa} prompt="开启 2FA 时登录时填写" onChanged={setTwoFa} />
      <Button title={loading?'登录中…':'登录并读取 VPS'} buttonStyle="borderedProminent" action={loginAndLoad}/>
      <Text font="caption">设备范围</Text>
      <HStack spacing={5}><Button title="单台" buttonStyle={s.vpsMode==='single'?'borderedProminent':'bordered'} controlSize="mini" action={()=>change({vpsMode:'single'})}/><Button title="多台汇总" buttonStyle={s.vpsMode==='multiple'?'borderedProminent':'bordered'} controlSize="mini" action={()=>change({vpsMode:'multiple'})}/><Button title="整面板" buttonStyle={s.vpsMode==='all'?'borderedProminent':'bordered'} controlSize="mini" action={()=>change({vpsMode:'all'})}/></HStack>
      {options.length ? (
        s.vpsMode==='all' ? <Text font="caption">已加载 {options.length} 台，保存后自动汇总全部设备</Text> : (
          s.vpsMode==='single' ? <VStack alignment="leading" spacing={3}>{options.map(o=><Button key={o.uuid} title={(s.uuid.toLowerCase()===o.uuid.toLowerCase()?'✓ ':'')+o.name} buttonStyle={s.uuid.toLowerCase()===o.uuid.toLowerCase()?'borderedProminent':'bordered'} controlSize="small" action={()=>change({uuid:o.uuid})}/>)}</VStack>
          : <VStack alignment="leading" spacing={3}>{options.map(o=>{const on=s.uuids.map(x=>x.toLowerCase()).includes(o.uuid.toLowerCase());return <Toggle key={o.uuid} title={o.name} value={on} onChanged={()=>toggleMany(o.uuid)}/>})}<Button title="清空勾选" controlSize="mini" action={()=>change({uuids:[]})}/></VStack>
        )
      ) : <Text font="caption">{s.vpsMode==='all'?'登录后自动汇总全部设备':'请先点击「登录并读取 VPS」，再按名称选择设备'}</Text>}
      {s.vpsMode==='all'&&options.length===0 ? null : null}
      <Button title="清除本机保存的密码" controlSize="small" action={()=>{clearVpsCredentials(slot as 1|2);change({password:'',username:''})}}/>
    </VStack> : <VStack spacing={8} alignment="leading">
      <SecureField title="订阅 URL" value={s.url} prompt="留空隐藏" onChanged={v=>change({url:v})} />
      <TextField title="名称" value={s.name} prompt="自动读取" onChanged={v=>change({name:v})} />
    </VStack>}
  </Section>
}
function SubConfigView(){
  const dismiss=Navigation.useDismiss()
  const [a,setA]=useState(getSubSettings(1))
  const [b,setB]=useState(getSubSettings(2))
  const [saving,busy]=useState(false)
  const [showBar,setShowBar]=useState(isTrafficBarEnabled())
  const save=async()=>{
    if(saving)return
    for(const [i,s] of [a,b].entries()) {
      if(!s.vps && s.url.trim() && s.mode==='fixed' && !/^(0?[1-9]|[12][0-9]|3[01])$/.test(s.fixedDay)) {
        await gAlert(`第 ${i+1} 行的重置日请填写 1 至 31 的整数`);return
      }
    }
    if(showBar)for(const s of [a,b])if(s.vps){
      const singleBad=s.vpsMode==='single'&&!s.uuid.trim(),multiBad=s.vpsMode==='multiple'&&!s.uuids.length
      if(!/^https:\/\/[^\s?#@]+$/i.test(s.panel.trim())||singleBad||multiBad){await gAlert('请检查面板地址，并登录后在设备列表中选择设备');return}
    }
    let stage='第 1 行保存失败，请检查钥匙串'
    busy(true)
    try{
      saveSubSettings({...a,url:a.url.trim(),name:a.name.trim()},1)
      stage='第 2 行保存失败，请检查钥匙串'
      saveSubSettings({...b,url:b.url.trim(),name:b.name.trim()},2)
      stage='配置已写入，读取流量失败，请重新查询'
      setTrafficBarEnabled(showBar)
      if(!showBar){dismiss();Widget.reloadAll();return}
      const pair=await refreshSubData()
      Widget.reloadAll()
      const rows=[pair.primary,pair.secondary].filter(Boolean)
      if(rows.length)await gAlert(rows.map(subSummary).join('\n\n'))
      dismiss()
    }catch(e:any){await gAlert(/^第 [12] 行(钥匙串写入失败|配置读回不一致)/.test(e?.message)?e.message:stage)}finally{busy(false)}
  }
  return <NavigationStack><List navigationTitle="流量来源" navigationBarTitleDisplayMode="inline" toolbar={{confirmationAction:<Button title={saving?'查询中…':'保存'} action={save}/>}}>
    <Section header={<Text>底部流量显示</Text>} footer={<Text>关闭后完全隐藏底部流量行并暂停请求，原机场和 VPS 配置会保留。</Text>}><Toggle title="显示底部流量" value={showBar} onChanged={setShowBar}/></Section>
    <SourceFields row={1} s={a} set={setA}/>
    <SourceFields row={2} s={b} set={setB}/>
  </List></NavigationStack>
}

function TopInfoConfigView(){
  const dismiss=Navigation.useDismiss()
  const init=getPanelSettings()
  const [enabled,setEnabled]=useState(init.enabled)
  const [site1,setSite1]=useState(init.site1),[expect1,setExpect1]=useState(init.expect1)
  const [site2,setSite2]=useState(init.site2),[expect2,setExpect2]=useState(init.expect2)
  const titles:Record<PanelPage,string>={traffic:'今日代理流量',route:'自定义分流检查',speed:'60 秒下载曲线',health:'Surge 运行状态',nodes:'今日节点用量排行'}
  const save=async()=>{
    if(!PAGES.some(k=>enabled[k]))return
    savePanelSettings({...init,enabled,site1,expect1,site2,expect2})
    dismiss();await refreshIpData().catch(()=>null);Widget.reloadAll()
  }
  return (
    <NavigationStack>
      <List navigationTitle="右上角信息" navigationBarTitleDisplayMode="inline" toolbar={{confirmationAction:<Button title="保存" action={save}/>}}>
        <Section header={<Text>点击桌面右上角轮换</Text>} footer={<Text>至少开启一项。异常提醒优先于手动选择的内容。</Text>}>
          {PAGES.map(k=><Toggle key={k} title={titles[k]} value={!!enabled[k]} onChanged={v=>{if(!v&&PAGES.filter(x=>enabled[x]).length===1)return;setEnabled({...enabled,[k]:v})}}/>)}
        </Section>
        <Section header={<Text>分流检查与预期策略</Text>} footer={<Text>填写域名和策略组或节点名称，例如台湾、美国。匹配策略与预期不一致时标红提醒。显示的是策略匹配结果。</Text>}>
          <TextField title="网站 1" value={site1} onChanged={setSite1}/><TextField title="预期策略 1" value={expect1} onChanged={setExpect1}/>
          <TextField title="网站 2" value={site2} onChanged={setSite2}/><TextField title="预期策略 2" value={expect2} onChanged={setExpect2}/>
        </Section>
      </List>
    </NavigationStack>
  )
}
// ─────────────────────── 使用说明 ───────────────────────
function GuideView() {
  const dismiss = Navigation.useDismiss()
  const Q = ({ q, a }: { q: string; a: string }) => (
    <VStack alignment="leading" spacing={4} padding={{ top: 2, bottom: 2 }}>
      <Text font={13.5} fontWeight="semibold" foregroundStyle={C_TITLE}>{q}</Text>
      <Text font={12.5} foregroundStyle={C_SUB}>{a}</Text>
    </VStack>
  )
  return (
    <NavigationStack>
      <List navigationTitle="使用说明" navigationBarTitleDisplayMode="inline" toolbar={{ confirmationAction: <Button title="完成" action={dismiss} /> }}>
        <Section header={<Text>它能做什么</Text>} footer={<Text>看中号或大号小组件；小号只显示节点、落地和右上角信息。</Text>}>
          <Text font={12.5} foregroundStyle={C_SUB}>查看代理节点与延迟、真实落地地区，以及两行可自由组合的机场或 VPS 流量。三步：配置代理软件 → 配置流量来源 → 桌面添加 Scripting 小组件并选择「IP/流量」（内部名称保持 IP）。</Text>
        </Section>
        <Section header={<Text>客户端支持一览</Text>}>
          <Q q="Surge · 全部可用" a="节点、入口、延迟、落地与两行流量；右上角点击轮换五项：今日代理、自定义分流、60 秒下载曲线、Surge 状态、节点用量排行。分流偏离、非规则模式、资源未就绪或出口变化会优先提醒。" />
          <Q q="Loon · 基础卡片与流量" a="可显示节点、模式、连接数与运行时长；入口需配置映射。底部机场和 VPS 流量通用。右上角五项监控目前为 Surge 专属，Loon 下显示基础模式且不能点击轮换。" />
          <Q q="Stash / Clash · 基础卡片与流量" a="按控制器返回显示节点、服务器入口和延迟，支持落地信息及底部机场和 VPS 流量。右上角五项监控目前为 Surge 专属，Stash 下显示基础模式且不能点击轮换。" />
        </Section>
        <Section header={<Text>底部两行怎么配</Text>}>
          <Q q="机场" a="支持带 subscription-userinfo 响应头的订阅。可设自动识别、跟随到期日、每月固定日期或不重置；链接本身不含流量头时无法读取剩余流量。" />
          <Q q="VPS（仅 Lite-Plus）" a="填面板地址和账号密码，点「登录并读取 VPS」，在设备名称列表选择单台、多台汇总或整面板。不同重置规则汇总时「首重」表示最近一个重置日。不消耗部分样本拼凑数据。" />
          <Q q="不想显示流量" a="在流量来源顶部关闭「显示底部流量」，两行全部隐藏并暂停请求，原配置保留。底部平时为绿色，预计消耗过快才变橙或红。" />
        </Section>
        <Section header={<Text>数据与隐私</Text>}>
          <Q q="密码、Cookie 与统计口径" a="VPS 密码和登录 Cookie 只存本机 Keychain，不写进安装包或普通缓存。VPS 流量来自探针，与商家账单可能略有差异；今日代理为 Surge 采样估算，跨零点或重启可能漏计。" />
        </Section>
      </List>
    </NavigationStack>
  )
}

// ─────────────────────── 首页 ───────────────────────
export default function ConfigView() {
  const dismiss = Navigation.useDismiss()
  const [, setRev] = useState(0)
  const reload = () => setRev((v) => v + 1)

  const proxy = getProxySettings()
  const proxyOn = hasProxyConfigured()
  const subOn = hasSubConfigured()
  const ipSet = getIpSettings()
  const ipSummary = [
    ipSet.markIP ? "打码" : "",
    ipSet.hideEntrancePlace ? "隐藏省市" : "",
  ]
    .filter(Boolean)
    .join(" · ")

  const preview = async (family: string) => {
    await Promise.all([
      refreshIpData().catch(() => null),
      subOn ? refreshSubData().catch(() => null) : Promise.resolve(null),
    ])
    await Widget.preview({ family: family as any })
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="IP/流量"
        navigationBarTitleDisplayMode="large"
        toolbar={{
          confirmationAction: (
            <Button
              title="完成"
              action={() => {
                Widget.reloadAll()
                dismiss()
              }}
            />
          ),
        }}
      >
        <Section header={<Text>这是什么</Text>} footer={<Text>三步：① 配代理软件 → ② 配流量来源 → ③ 桌面添加 Scripting 小组件（建议中号）并选择「IP/流量」（内部名称保持 IP）。不需要在桌面小组件里填写参数。</Text>}>
          <Text font={13} fontWeight="semibold" foregroundStyle={C_TITLE}>代理节点与延迟 · 落地信息 · 两行机场/VPS流量</Text>
          <Text font={12} foregroundStyle={C_SUB}>Surge：全部功能可用（含右上角五项轮换）。</Text>
          <Text font={12} foregroundStyle={C_SUB}>Loon / Stash：基础卡片和两行流量可用；右上角五项为 Surge 专属。</Text>
          <Text font={12} foregroundStyle={C_SUB}>当前客户端：{proxyOn ? CLIENT_LABEL[proxy.client] : '未对接（仅落地与流量）'}</Text>
          <LinkRow icon="book.fill" title="客户端对照与简明说明" action={() => Navigation.present(<GuideView />)} />
        </Section>

        <Section header={<Text>配置</Text>} footer={<Text>绿点已启用，黄点未配置（可选）。</Text>}>
          <StatusRow on={true} title="右上角信息（仅 Surge）" sub="5 项轮换与异常提醒 · 非 Surge 显示基础模式" button="设置" action={async()=>{await Navigation.present(<TopInfoConfigView/>);reload()}}/>
          <StatusRow
            on={proxyOn}
            title="代理软件对接"
            sub={proxyOn ? `${CLIENT_LABEL[proxy.client]} · 显示节点名与入口` : "可选 · Surge / Stash / Clash / Loon"}
            button={proxyOn ? "修改" : "去配置"}
            action={async () => {
              await Navigation.present(<ProxyConfigView />)
              reload()
            }}
          />
          <StatusRow
            on={subOn}
            title="流量来源"
            sub={hasDualSubConfigured() ? "两行 · 机场或 VPS" : "机场或 VPS · 最多两行"}
            button={subOn ? "修改" : "去配置"}
            action={async () => {
              await Navigation.present(<SubConfigView />)
              reload()
            }}
          />
          <StatusRow
            on={true}
            title="IP 检测与隐私"
            sub={ipSummary || "IP 与归属地显示"}
            button="设置"
            action={async () => {
              await Navigation.present(<IpConfigView />)
              reload()
            }}
          />
          {proxyOn ? (
            <Button
              title="清除代理对接配置"
              role="destructive"
              action={async () => {
                if (!(await gConfirm("确定清除代理软件对接配置吗？"))) return
                clearProxySettings()
                Widget.reloadAll()
                reload()
              }}
            />
          ) : null}
        </Section>

        <Section header={<Text>预览</Text>} footer={<Text>{`IP v${APP_VERSION}`}</Text>}>
          <HStack spacing={10}>
            <Button title="小号预览" buttonStyle="bordered" action={() => preview("systemSmall")} />
            <Button title="中号预览" buttonStyle="borderedProminent" action={() => preview("systemMedium")} />
          </HStack>
        </Section>
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present(<ConfigView />)
  Script.exit()
}

run()
