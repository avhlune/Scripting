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
  hasIpapiConfigured,
  probeIpapiKey,
  refreshIpData,
} from "./ipcard"
import {
  getSubSettings,
  saveSubSettings,
  hasSubConfigured,
  hasDualSubConfigured,
  refreshSubSlot,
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

const APP_VERSION = "1.3.0-beta.3"
const IPAPI_SITE_URL = "https://ipapi.is/"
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
  const [apiKey, setApiKey] = useState(init.ipapiKey)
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
                const key = apiKey.trim()
                saveIpSettings({ ipapiKey: key, markIP, hideEntrancePlace: hidePlace })
                dismiss()
                const probe = key ? await probeIpapiKey(key) : ""
                await refreshIpData().catch(() => null)
                Widget.reloadAll()
                if (key) await gAlert(`已保存。\n\n${probe}`)
              }}
            />
          ),
        }}
      >
        <Section
          header={<Text>ipapi.is 互补（可选）</Text>}
          footer={
            <Text>
              某些节点会把 my.ippure.com 单独分流，导致纯净度测的不是你的真实落地。填免费 Key（每天 1,000 次）后，出口不同时自动改用 ipapi.is 查真实落地，同 IP 缓存 10 分钟。
            </Text>
          }
        >
          <TextField title="API Key" value={apiKey} prompt="留空则只用 IPPure" onChanged={setApiKey} />
          <LinkRow icon="safari" title="打开 ipapi.is 申请免费 Key" action={() => openUrl(IPAPI_SITE_URL)} />
        </Section>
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
function subSummary(label: string, d: SubCardData): string {
  return d.ok
    ? `✓ ${label}：${d.name}\n剩余：${(d.remainBytes / 1024 ** 3).toFixed(2)} GB\n已用：${d.pct}%${d.expireText ? `\n到期：${d.expireText}` : ""}`
    : `✗ ${label}：已保存，但没读到流量信息。确认链接能在浏览器打开，且响应头带 subscription-userinfo。`
}

function SubConfigView() {
  const dismiss = Navigation.useDismiss()
  const init = getSubSettings(1)
  const init2 = getSubSettings(2)
  const [url, setUrl] = useState(init.url)
  const [name, setName] = useState(init.name)
  const [url2, setUrl2] = useState(init2.url)
  const [name2, setName2] = useState(init2.name)

  return (
    <NavigationStack>
      <List
        navigationTitle="机场订阅"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          confirmationAction: (
            <Button
              title="保存"
              action={async () => {
                const u1 = url.trim()
                const u2 = url2.trim()
                saveSubSettings({ name: name.trim(), url: u1 }, 1)
                saveSubSettings({ name: name2.trim(), url: u2 }, 2)
                dismiss()
                if (!u1 && !u2) {
                  Widget.reloadAll()
                  return
                }
                const [d1, d2] = await Promise.all([
                  u1 ? refreshSubSlot(1).catch(() => null) : Promise.resolve(null),
                  u2 ? refreshSubSlot(2).catch(() => null) : Promise.resolve(null),
                ])
                Widget.reloadAll()
                const parts: string[] = []
                if (u1) parts.push(d1 ? subSummary(u2 ? "订阅 1" : "订阅", d1) : "✗ 订阅 1：读取失败")
                if (u2) parts.push(d2 ? subSummary(u1 ? "订阅 2" : "订阅", d2) : "✗ 订阅 2：读取失败")
                await gAlert(parts.join("\n\n"))
              }}
            />
          ),
        }}
      >
        <Section
          header={<Text>订阅链接</Text>}
          footer={<Text>机场名、总量、已用、到期都从订阅响应头自动读取。配置后显示在中号卡片底栏。订阅每日零点后自动拉取一次（机场限频保护），不随小组件刷新按钮更新；此处保存会立即强制拉一次。</Text>}
        >
          <TextField title="订阅 URL" value={url} onChanged={setUrl} />
          <TextField title="机场名（留空自动读）" value={name} onChanged={setName} />
        </Section>
        <Section
          header={<Text>订阅 2（可选）</Text>}
          footer={
            <Text>
              有第二个机场时再填，格式同上（同样从响应头读取流量）。两条都可用时，中号底栏显示两行流量条；留空则只显示一条。
            </Text>
          }
        >
          <TextField title="订阅 2 URL" value={url2} prompt="可选，留空不显示" onChanged={setUrl2} />
          <TextField title="机场名（留空自动读）" value={name2} onChanged={setName2} />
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
          <Q q="小号" a="节点名、落地 IP、中文归属地、运营商、家宽/机房与原生/广播、纯净度、更新时间。" />
          <Q q="中号" a="左栏代理入口（入口 IP、国旗归属地、运营商），右栏代理落地（直连时显示当前出口）；配置机场订阅后底栏显示剩余流量与重置天数（最多两条，两条时显示两行）。" />
        </Section>
        <Section header={<Text>哪些要配置</Text>}>
          <Q q="不配也能用" a="落地 IP、归属地、运营商、纯净度都自动获取；左栏「代理入口」需对接代理软件后才能显示。" />
          <Q q="代理软件对接（可选）" a="用来显示节点名和代理入口（入口 IP、归属地、运营商）。支持 Surge、Stash / Clash(Mihomo)、Loon MCP（入口需手填映射）；Shadowrocket、圈X、Egern 等没有对外接口，无法读取节点名。" />
          <Q q="机场订阅（可选）" a="支持两条订阅：填第一条订阅链接，中号底栏显示流量；有第二个机场可再填「订阅 2」，底栏改为两行显示，两条并行刷新、各自缓存。" />
          <Q q="ipapi.is Key（可选）" a="纯净度提示「出口不同」时再填，免费申请。" />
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
    hasIpapiConfigured() ? "ipapi.is 已启用" : "仅 IPPure",
    ipSet.markIP ? "打码" : "",
    ipSet.hideEntrancePlace ? "隐藏省市" : "",
  ]
    .filter(Boolean)
    .join(" · ")

  const preview = async (family: string) => {
    await Promise.all([
      refreshIpData().catch(() => null),
      subOn ? refreshSubData(true).catch(() => null) : Promise.resolve(null),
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
            title="机场订阅"
            sub={hasDualSubConfigured() ? "两条订阅 · 显示在中号卡片底栏" : "可选 · 显示在中号卡片底栏（最多两条）"}
            button={subOn ? "修改" : "去配置"}
            action={async () => {
              await Navigation.present(<SubConfigView />)
              reload()
            }}
          />
          <StatusRow
            on={true}
            title="IP 检测与隐私"
            sub={`开箱即用 · ${ipSummary}`}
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
