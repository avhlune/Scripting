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
  getSubSettings, SubSettings, isTrafficBarEnabled, setTrafficBarEnabled,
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

const APP_VERSION = "1.3.0-beta.13"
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
  if (!d?.ok) return d?.vps ? 'VPS 未读到限额或用量，请检查公开面板和节点 UUID。' : '未读到订阅流量，请检查链接与订阅响应头。'
  const gib=(n:number)=>(n/1024**3).toFixed(2)
  return `${d.name}${d.stale?' · 缓存或旧采样':''}\n剩余 ${gib(d.remainBytes)} / ${gib(d.totalBytes)} GiB\n已用 ${gib(d.usedBytes)} GiB · ${d.pct.toFixed(1)}%\n${d.vps?'':(d.nextResetText?`下次重置 ${d.nextResetText} · `:'')+(d.resetLabel||'重置未知')+(d.expireText?`\n套餐到期 ${d.expireText}`:'')+'\n'}${new Date(d.updatedAt).toLocaleString()}`
}
function SourceFields({row,s,set}:{row:number,s:SubSettings,set:(s:SubSettings)=>void}){
  const change=(p:Partial<SubSettings>)=>set({...s,...p})
  const option=(mode:SubSettings['mode'],title:string)=>(
    <Button title={title} controlSize="small" buttonStyle={s.mode===mode?'borderedProminent':'bordered'} action={()=>change({mode})}/>
  )
  return <Section header={<Text>{`第 ${row} 行 · ${s.vps?'VPS':'机场'}`}</Text>}
    footer={<Text>{s.vps?'读取 Lite-Plus 公开节点和最新网络采样。切换到机场仍保留 VPS 设置。':'留空隐藏。自动识别只读取明确的重置字段。跟随到期日为推算。每月按北京时间零点计算，短月取月末。'}</Text>}>
    <Toggle title="使用 VPS 流量" value={s.vps} onChanged={v=>change({vps:v})} />
    {s.vps ? <VStack spacing={8} alignment="leading">
      <TextField title="名称" value={s.vpsName} prompt="自动读取" onChanged={v=>change({vpsName:v})} />
      <TextField title="面板" value={s.panel} prompt="https://…" onChanged={v=>change({panel:v})} />
      <TextField title="节点 UUID" value={s.uuid} onChanged={v=>change({uuid:v})} />
      <Button title="清空 VPS 配置" buttonStyle="bordered" action={()=>change({panel:'',uuid:'',vpsName:'',vps:false})} />
    </VStack> : <VStack spacing={8} alignment="leading">
      <SecureField title="订阅 URL" value={s.url} prompt="留空隐藏" onChanged={v=>change({url:v})} />
      <TextField title="名称" value={s.name} prompt="自动读取" onChanged={v=>change({name:v})} />
      <Text font="caption">流量重置方式</Text>
      <HStack spacing={6}>{option('auto','自动识别')}{option('expire','跟随到期日')}</HStack>
      <HStack spacing={6}>{option('fixed','每月固定日期')}{option('none','不重置')}</HStack>
      {s.mode==='fixed'? <TextField title="每月几号" value={s.fixedDay} prompt="1 至 31" onChanged={v=>change({fixedDay:v.trim()})}/> : null}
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
    for(const s of [a,b])if(s.vps&&(!/^https:\/\/[^\s?#@]+$/i.test(s.panel.trim())||!s.uuid.trim())){await gAlert('请填写 HTTPS 面板根地址和节点 UUID');return}
    busy(true)
    try{
      saveSubSettings({...a,url:a.url.trim(),name:a.name.trim()},1);saveSubSettings({...b,url:b.url.trim(),name:b.name.trim()},2)
      setTrafficBarEnabled(showBar)
      if(!showBar){dismiss();Widget.reloadAll();return}
      const pair=await refreshSubData(true)
      Widget.reloadAll()
      const rows=[pair.primary,pair.secondary].filter(Boolean)
      if(rows.length)await gAlert(rows.map(subSummary).join('\n\n'))
      dismiss()
    }catch{await gAlert('未能保存或读取，请检查流量来源。')}finally{busy(false)}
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
      <List
        navigationTitle="使用说明"
        navigationBarTitleDisplayMode="inline"
        toolbar={{ confirmationAction: <Button title="完成" action={dismiss} /> }}
      >
        <Section header={<Text>添加到桌面</Text>}>
          <Q q="1. 添加小组件" a="长按桌面空白处 → 左上角「+」→ 搜索 Scripting → 选小号或中号（推荐中号）。" />
          <Q q="2. 选择脚本" a="长按小组件 → 编辑小组件 → Script 选 IP。参数不用填。" />
          <Q q="3. 完成" a="回到桌面即可显示。右上角圆形按钮可手动刷新。" />
        </Section>
        <Section header={<Text>卡片内容</Text>}>
          <Q q="小号" a="节点名、落地 IP、中文归属地、运营商、家宽/机房与原生/广播、更新时间。" />
          <Q q="中号" a="左栏代理入口（入口 IP、国旗归属地、运营商），右栏代理落地（直连时显示当前出口）；配置流量来源后底栏显示剩余流量与重置天数（最多两条，两条时显示两行）。" />
        </Section>
        <Section header={<Text>哪些要配置</Text>}>
          <Q q="不配也能用" a="落地 IP、归属地、运营商都自动获取；左栏「代理入口」需对接代理软件后才能显示。" />
          <Q q="代理软件对接（可选）" a="用来显示节点名和代理入口（入口 IP、归属地、运营商）。支持 Surge、Stash / Clash(Mihomo)、Loon MCP（入口需手填映射）；Shadowrocket、圈X、Egern 等没有对外接口，无法读取节点名。" />
          <Q q="流量来源" a="每行可选机场或 Lite-Plus。开启 VPS 需自行填写面板地址和节点 UUID。进度与百分比均指剩余量，G 按 GiB 换算。VPS 采用公开探针的数据，机场重置日按到期日推算。" />
          <Q q="异常提醒" a="分流偏离预期、非规则模式、资源未就绪或出口 IP 变化时会覆盖右上角显示，恢复后回到原页面。" />
          <Q q="今日代理流量" a="Surge 汇总本机所有代理节点，↑ 上传、↓ 下载。北京时间每日首次采样起算，排除直连，扣除测速合计后按比例估算上下行。跨日及重启可能漏计。切换出口时优先提示变化。" />
        </Section>
        <Section header={<Text>常见问题</Text>} footer={<Text>{`IP v${APP_VERSION} · 密钥与订阅链接只存本机 Keychain`}</Text>}>
          <Q q="入口显示的是域名？" a="Stash 返回的是节点服务器地址，可能是域名，会自动解析成 IP 并查归属地（解析失败时直接显示域名）；Surge 返回实际连接的入口 IP。入口归属地按入口缓存 30 分钟。" />
          <Q q="左栏为什么是灰色提示？" a="未对接代理软件显示「未配置代理 API」；判定为直连显示「当前直连」；已走代理但软件没返回入口时显示「未获取到入口」。" />
          <Q q="多久刷新一次？" a="系统约每 30 分钟刷新一次，5 分钟内复用缓存；单次最多等 7 秒，超时显示上次结果。" />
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
        navigationTitle="IP"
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
        <Section header={<Text>快速上手</Text>}>
          <Text font={12.5} foregroundStyle={C_SUB}>
            桌面添加 Scripting 小组件 → 编辑小组件 → Script 选 IP，不用填参数。以下配置都是可选的。
          </Text>
          <LinkRow icon="book.fill" title="查看完整使用说明" action={() => Navigation.present(<GuideView />)} />
        </Section>

        <Section header={<Text>配置</Text>} footer={<Text>绿点已启用，黄点未配置（可选）。</Text>}>
          <StatusRow on={true} title="右上角信息" sub="点击切换 5 种监控 · 异常优先提醒" button="设置" action={async()=>{await Navigation.present(<TopInfoConfigView/>);reload()}}/>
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
