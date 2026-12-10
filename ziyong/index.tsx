import {
  Button,
  HStack,
  Image,
  List,
  Navigation,
  NavigationStack,
  RoundedRectangle,
  Script,
  Section,
  Spacer,
  Text,
  TextField,
  Toggle,
  useState,
  VStack,
  Widget,
  ZStack,
} from "scripting"
import { BrandHeaderIcon } from "./cards"
import {
  MAGPIE_ENDPOINT_KEY,
  MAGPIE_KEY,
  MAGPIE_QUOTA_PATH_KEY,
  MAGPIE_CACHE_KEY,
  getSurgeSettings,
  saveSurgeSettings,
  clearSurgeSettings,
  hasSurgeConfigured,
  probeSurge,
  getSubSettings,
  saveSubSettings,
  hasSubConfigured,
  refreshSubData,
  getIpSettings,
  saveIpSettings,
  clearIpapiKey,
  hasIpapiConfigured,
  probeIpapiKey,
  hasMagpieConfigured,
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  refreshIpData,
  parseMagpieInput,
} from "./data"
import { WIDGET_OPTIONS, WORKBUDDY_ICON_IMAGE } from "./types"

// 引用系统标准全局 Dialog 对话框（Scripting 官方标准 API）
const gPrompt = (options: any) => Dialog.prompt(options)
const gAlert = (message: string) => Dialog.alert(message)
const gConfirm = (message: string) => Dialog.confirm(message)
const BG_BOX = { light: "#F1F5F9", dark: "#1E293B" } as any

const C_TITLE = { light: "#111827", dark: "#F9FAFB" } as any
const C_SUBTITLE = { light: "#6B7280", dark: "#9CA3AF" } as any
const APP_VERSION = "1.13.4"
const IPAPI_SITE_URL = "https://ipapi.is/"

async function copyText(text: string): Promise<boolean> {
  try {
    const pb = (globalThis as any).Pasteboard
    if (pb && typeof pb.setString === "function") {
      await pb.setString(text)
      return true
    }
    if (pb && typeof pb.setStringSync === "function") {
      pb.setStringSync(text)
      return true
    }
  } catch {}
  return false
}

async function copyParamWithTip(paramId: string, name: string) {
  const ok = await copyText(paramId)
  await gAlert(
    ok
      ? `已复制参数「${paramId}」（${name}）\n\n使用方式：\n1. 桌面长按添加 Scripting 小组件\n2. 长按小组件 → 编辑小组件\n3. Script 选 ziyong，Parameter 粘贴「${paramId}」`
      : `请手动填写参数：${paramId}（${name}）`,
  )
}

async function openUrlSafe(url: string) {
  try {
    const sf = (globalThis as any).Safari
    if (sf && typeof sf.present === "function") {
      await sf.present(url)
      return
    }
    if (sf && typeof sf.openURL === "function") {
      await sf.openURL(url)
      return
    }
  } catch {}
  const ok = await copyText(url)
  await gAlert(ok ? `已复制网址到剪贴板，请在浏览器打开：\n${url}` : `请在浏览器打开：\n${url}`)
}

function OptionBrandIcon({ id }: { id: string }) {
  if (id === "calendar") {
    return <BrandHeaderIcon iconName="calendar" iconColor="#EF4444" size={20} />
  }
  if (id === "workbuddy") {
    return <BrandHeaderIcon iconImage={WORKBUDDY_ICON_IMAGE} size={22} />
  }
  if (id === "ip") {
    return <BrandHeaderIcon iconName="antenna.radiowaves.left.and.right" iconColor="#7C3AED" size={20} />
  }
  if (id === "magpie") {
    return (
      <Image
        systemName="bird.fill"
        font={{ name: "system", size: 16 }}
        foregroundStyle="#8B5CF6"
      />
    )
  }
  return (
    <Image
      systemName="square.grid.2x2.fill"
      font={{ name: "system", size: 16 }}
      foregroundStyle="#6B7280"
    />
  )
}

/** 引导录入 Magpie 配置 */
async function configureMagpie() {
  const curEndpoint = Keychain.contains(MAGPIE_ENDPOINT_KEY) ? Keychain.get(MAGPIE_ENDPOINT_KEY) || "" : ""
  const curKey = Keychain.contains(MAGPIE_KEY) ? Keychain.get(MAGPIE_KEY) || "" : ""
  const curExample = curEndpoint ? `${curEndpoint}${curKey ? `/?k=${curKey}` : ""}` : ""

  const raw = await gPrompt({
    title: "Magpie · 一步配置",
    message: "粘贴管理台链接即可，例如：\nhttp://host:3430/?k=你的密钥\n\n地址和密钥会自动识别（也支持 API 地址 + 单独密钥）。",
    defaultValue: curExample,
    placeholder: "http://host:3430/?k=xxx",
    keyboardType: "URL",
    confirmLabel: "保存并连接",
    cancelLabel: "取消",
  })
  if (raw === null) return
  if (!raw.trim()) {
    await gAlert("链接不能为空")
    return
  }

  const parsed = parseMagpieInput(raw)
  if (!parsed.endpoint) {
    await gAlert("没能识别出地址，请检查链接格式")
    return
  }

  const finalKey = parsed.apiKey || curKey || ""
  Keychain.set(MAGPIE_ENDPOINT_KEY, parsed.endpoint, { accessibility: "first_unlock_this_device" })
  if (finalKey) {
    Keychain.set(MAGPIE_KEY, finalKey, { accessibility: "first_unlock_this_device" })
  } else {
    Keychain.remove(MAGPIE_KEY)
  }
  Keychain.remove(MAGPIE_QUOTA_PATH_KEY)

  const refreshStartedAt = Date.now()
  const res = await refreshMagpieData()
  const refreshedAt = Date.parse(res?.updatedAt || "") || 0
  const realSuccess =
    !!res && res.statusText === "在线" && res.mainValue !== "--" && refreshedAt >= refreshStartedAt - 1000
  if (realSuccess) {
    Widget.reloadAll()
    await gAlert(
      `✓ 连接成功！\n\n${res.mainLabel}：${res.mainValue}\n${res.subLabel1}：${res.subValue1}\n${res.subLabel2}：${res.subValue2}\n\n小组件现已展示今日真实用量。`,
    )
  } else {
    Widget.reloadAll()
    const st = (res?.statusText || "").trim()
    if (st === "被网关拦截") {
      await gAlert(
        "配置已保存，但请求被前置网关挡住了。\n\n服务端回了跳转，要求先登录网关（常见于 fn-knock、带登录页的反向代理），脚本拿不到 Magpie 的会话 cookie。\n\n处理办法二选一：\n1. 改用内网地址，例如 http://192.168.1.100:3430/?k=…\n2. 在该网关里把这条域名规则设为免认证（Magpie 自身有 k 值保护）",
      )
    } else if (st === "密钥无效") {
      await gAlert("地址已连通，但密钥不对。\n请重新复制管理台链接里的 k 值再试一次。")
    } else {
      await gAlert("配置已保存，但尚未读取到今日用量。\n请点小组件右上角刷新；若仍无数据，请确认管理台链接中的 k 值有效。")
    }
  }
}

/** 清理 Magpie 配置 */
async function clearMagpieConfig() {
  const ok = await gConfirm("确定要清除本机保存的 Magpie 配置吗？")
  if (!ok) return
  Keychain.remove(MAGPIE_ENDPOINT_KEY)
  Keychain.remove(MAGPIE_KEY)
  Keychain.remove(MAGPIE_QUOTA_PATH_KEY)
  Storage.remove(MAGPIE_CACHE_KEY, { shared: true })
  Storage.remove(MAGPIE_CACHE_KEY)
  Widget.reloadAll()
  await gAlert("已清除配置，Magpie 卡片已恢复为默认数据。")
}

/** 配置 Surge HTTP API */
async function configureSurge() {
  const cur = getSurgeSettings()
  const endpoint = await gPrompt({
    title: "Surge API 地址",
    message: "Surge → 通用 → HTTP API\n填成 key@0.0.0.0:6171 后，这里填 http://127.0.0.1:6171",
    defaultValue: cur.endpoint || "http://127.0.0.1:6171",
    placeholder: "http://127.0.0.1:6171",
    keyboardType: "URL",
    confirmLabel: "下一步",
  })
  if (endpoint === null) return
  const key = await gPrompt({
    title: "Surge API Key",
    message: "就是 http-api = key@0.0.0.0:6171 里的那段 key",
    defaultValue: cur.apiKey,
    confirmLabel: "保存并测试",
  })
  if (key === null) return

  saveSurgeSettings({ endpoint: endpoint.trim() || "http://127.0.0.1:6171", apiKey: key.trim() })
  const probe = await probeSurge()
  await refreshIpData().catch(() => null)
  Widget.reloadAll()
  await gAlert(
    `已保存，接口探测结果：\n\n${probe}\n\nIP 检测卡片会自动读取 Surge 最终代理策略名与入口 IP。`,
  )
}

/** IP 检测配置页：ipapi.is 互补 Key + 显示隐私开关 */
function IpConfigView() {
  const dismiss = Navigation.useDismiss()
  const init = getIpSettings()
  const [apiKey, setApiKey] = useState(init.ipapiKey)
  const [markIP, setMarkIP] = useState(init.markIP)
  const [hideDirectPlace, setHideDirectPlace] = useState(Boolean(init.hideDirectPlace))

  return (
    <NavigationStack>
      <List
        navigationTitle="IP 检测设置"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          confirmationAction: (
            <Button
              title="保存"
              action={async () => {
                const trimmed = apiKey.trim()
                saveIpSettings({ ipapiKey: trimmed, markIP, hideDirectPlace })
                dismiss()
                const probe = trimmed ? await probeIpapiKey(trimmed) : ""
                await refreshIpData().catch(() => null)
                Widget.reloadAll()
                await gAlert(
                  trimmed
                    ? `已保存设置。\n\n${probe}\n\n规则：IPPure 与真实落地一致时走 IPPure（不耗额度）；出口不同或超时时自动用 ipapi.is 补查（同 IP 缓存 10 分钟）。`
                    : "已保存设置（当前仅使用 IPPure，未启用 ipapi.is 互补）。",
                )
              }}
            />
          ),
        }}
      >
        <Section
          header={<Text>ipapi.is 互补查询（可选）</Text>}
          footer={
            <Text>
              密钥仅保存在本机 Keychain，通过 Authorization 请求头发送。当机场将 my.ippure.com 单独分流导致出口与真实落地不同时，自动改用 ipapi.is 免费 Key（1,000 次/天）查询真实落地风控与原生/广播属性，同 IP 缓存 10 分钟。
            </Text>
          }
        >
          <TextField
            title="API Key"
            value={apiKey}
            prompt="留空则仅用 IPPure"
            onChanged={setApiKey}
          />
          <Button
            action={async () => {
              await openUrlSafe(IPAPI_SITE_URL)
            }}
          >
            <HStack spacing={8} alignment="center">
              <Image
                systemName="safari"
                font={{ name: "system", size: 14 }}
                foregroundStyle="#2563EB"
              />
              <Text font={14} foregroundStyle="#2563EB">
                打开 ipapi.is 官网申请免费 Key
              </Text>
              <Spacer />
              <Image
                systemName="arrow.up.right"
                font={{ name: "system", size: 11 }}
                foregroundStyle={C_SUBTITLE}
              />
            </HStack>
          </Button>
        </Section>
        <Section
          header={<Text>显示与隐私选项</Text>}
          footer={
            <Text>
              IP 打码会把中间两段替换为星号（如 1.*.*.1）；开启「隐藏国内直连地址」后，中号卡片直连行隐藏省市地名，仅保留运营商。
            </Text>
          }
        >
          <Toggle title="IP 打码显示（如 1.*.*.1）" value={markIP} onChanged={setMarkIP} />
          <Toggle
            title="隐藏国内直连地址（省市）"
            value={hideDirectPlace}
            onChanged={setHideDirectPlace}
          />
        </Section>
      </List>
    </NavigationStack>
  )
}

/** 机场订阅配置页：只需要订阅地址，其余全从响应头自动读 */
function SubConfigView() {
  const dismiss = Navigation.useDismiss()
  const init = getSubSettings()
  const [url, setUrl] = useState(init.url)
  const [name, setName] = useState(init.name)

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
                saveSubSettings({ name: name.trim(), url: url.trim() })
                Widget.reloadAll()
                dismiss()
                if (url.trim()) {
                  const d = await refreshSubData()
                  Widget.reloadAll()
                  await gAlert(
                    d.ok
                      ? `✓ 已更新\n\n${d.name}\n剩余：${(d.remainBytes / 1024 / 1024 / 1024).toFixed(2)} GB\n已用：${d.pct}%${d.expireText ? `\n到期：${d.expireText}` : ""}`
                      : "已保存，但没取到订阅流量信息。\n确认订阅链接能在浏览器打开，且响应头带 subscription-userinfo。",
                  )
                }
              }}
            />
          ),
        }}
      >
        <Section
          header={<Text>订阅</Text>}
          footer={
            <Text>
              机场名、总量、已用流量、到期时间都从订阅响应头自动读取，不用手填。今日用量从当天第一次刷新开始累计。
            </Text>
          }
        >
          <TextField title="订阅 URL" value={url} onChanged={setUrl} />
          <TextField title="机场名字（留空自动读）" value={name} onChanged={setName} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function launchPreview(optId: string, optName: string, family: string) {
  const paramOptions = Object.fromEntries(WIDGET_OPTIONS.map((o) => [o.name, o.id]))
  if (optId === "workbuddy") {
    await refreshMagpieWorkBuddyData().catch(() => null)
  } else if (optId === "magpie") {
    await refreshMagpieData().catch(() => null)
  } else if (optId === "ip") {
    await Promise.all([
      refreshIpData().catch(() => null),
      hasSubConfigured() ? refreshSubData().catch(() => null) : Promise.resolve(null),
    ])
  }

  try {
    Storage.set("dashboard_kit_preview_active_id", optId, { shared: true })
    Storage.set("dashboard_kit_preview_active_id", optId)
    FileManager.writeAsStringSync(
      FileManager.appGroupDocumentsDirectory + "/dashboard_kit_preview_active.txt",
      optId,
    )
  } catch {}

  await Widget.preview({
    family: family as any,
    parameters: {
      options: paramOptions,
      default: optName,
    },
  })
}

function GuideItem({
  badge,
  badgeColor,
  title,
  detail,
}: {
  badge: string
  badgeColor: string
  title: string
  detail: string
}) {
  return (
    <HStack spacing={10} alignment="top" padding={{ top: 4, bottom: 4 }}>
      <ZStack frame={{ width: 22, height: 22 }} alignment="center">
        <RoundedRectangle
          fill={badgeColor as any}
          cornerRadius={6}
          frame={{ width: 22, height: 22 }}
        />
        <Text font={11} fontWeight="bold" foregroundStyle="#FFFFFF">
          {badge}
        </Text>
      </ZStack>
      <VStack alignment="leading" spacing={3}>
        <Text font={14} fontWeight="semibold" foregroundStyle={C_TITLE}>
          {title}
        </Text>
        <Text font={12} foregroundStyle={C_SUBTITLE}>
          {detail}
        </Text>
      </VStack>
    </HStack>
  )
}

/** 完整使用说明页：面向首次安装用户 */
export function UsageGuideView() {
  const dismiss = Navigation.useDismiss()

  const paramGuides = [
    {
      id: "ip",
      name: "IP 与订阅",
      alias: "别名：IP 检测 / IP 与订阅",
      size: "推荐中号",
      detail:
        "小号看落地 IP、中文归属与纯净度；中号双栏显示国内直连 + 入口 + 代理落地 + 家宽/机房与原生/广播胶囊，配了机场订阅后底栏自动显示剩余流量、进度条与重置天数。",
    },
    {
      id: "calendar",
      name: "日历",
      alias: "别名：日历",
      size: "小号 / 中号",
      detail: "小号为当月月历（6 行月自适应不裁底）；中号为两周视图 + 农历、节日与节气。完全免配置。",
    },
    {
      id: "magpie",
      name: "Magpie",
      alias: "别名：喜鹊 / 网关",
      size: "推荐中号",
      detail: "自建 Magpie 网关今日 Tokens、缓存命中率、请求数、成功率与费用（无自建可忽略）。",
    },
    {
      id: "workbuddy",
      name: "WorkBuddy",
      alias: "别名：wb",
      size: "小号 / 中号",
      detail: "跟随 Magpie 网关配置，展示 WorkBuddy 账号池剩余积分、今日消耗、已用与启用数。",
    },
  ]

  return (
    <NavigationStack>
      <List
        navigationTitle="使用说明"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          confirmationAction: <Button title="完成" action={dismiss} />,
        }}
      >
        <Section
          header={<Text>三步添加到桌面</Text>}
          footer={
            <Text>
              Parameter 留空时：中号默认显示 Magpie，小号默认显示 WorkBuddy。建议始终手动填好对应参数（如 ip 或 calendar）。
            </Text>
          }
        >
          <GuideItem
            badge="1"
            badgeColor="#2563EB"
            title="添加 Scripting 小组件"
            detail="长按手机桌面空白处 → 点左上角「+」→ 搜索 Scripting → 选小号或中号添加到桌面。"
          />
          <GuideItem
            badge="2"
            badgeColor="#7C3AED"
            title="绑定 ziyong 脚本"
            detail="长按刚放上桌面的小组件 → 点「编辑小组件」→ 将 Script（脚本）选为 ziyong。"
          />
          <GuideItem
            badge="3"
            badgeColor="#059669"
            title="填写看板参数（Parameter）"
            detail="在 Parameter 一栏填入下方对应参数（支持直接点「复制」粘贴），点空白处退出即生效。"
          />
        </Section>

        <Section header={<Text>四个看板与参数对照</Text>}>
          {paramGuides.map((g) => (
            <VStack key={g.id} alignment="leading" spacing={6} padding={{ top: 4, bottom: 4 }}>
              <HStack spacing={8} alignment="center">
                <Text font={14} fontWeight="bold" foregroundStyle={C_TITLE}>
                  {g.name}
                </Text>
                <Text font={11} fontWeight="semibold" foregroundStyle="#6366F1">
                  {`参数: ${g.id}`}
                </Text>
                <Text font={10.5} foregroundStyle={C_SUBTITLE}>
                  {g.size}
                </Text>
                <Spacer />
                <Button
                  title="复制参数"
                  buttonStyle="bordered"
                  controlSize="mini"
                  action={async () => {
                    await copyParamWithTip(g.id, g.name)
                  }}
                />
              </HStack>
              <Text font={12} foregroundStyle={C_SUBTITLE}>
                {g.detail}
              </Text>
              <Text font={11} foregroundStyle={C_SUBTITLE}>
                {g.alias}
              </Text>
            </VStack>
          ))}
        </Section>

        <Section header={<Text>哪些需要配置（免配 vs 可选）</Text>}>
          <GuideItem
            badge="免"
            badgeColor="#10B981"
            title="开箱即用：日历 / IP 基础检测"
            detail="什么都不用填就能直接用，默认自动获取国内直连、代理落地 IP、纯中文归属地与 IPPure 纯净度。"
          />
          <GuideItem
            badge="选"
            badgeColor="#3B82F6"
            title="Surge API（可选，显示节点名与入口）"
            detail="在 Surge → 通用 → HTTP API 开启并设为 key@0.0.0.0:6171；回到首页填 http://127.0.0.1:6171 与对应 key，即可显示最终节点名与入口 IP。"
          />
          <GuideItem
            badge="选"
            badgeColor="#0EA5E9"
            title="机场订阅（可选，集成在 IP 中号底栏）"
            detail="填入机场订阅链接（响应头带 subscription-userinfo 即可），自动读取机场名、剩余流量、已用比例与重置/到期时间，无需单独占一块桌面小组件。"
          />
          <GuideItem
            badge="选"
            badgeColor="#8B5CF6"
            title="ipapi.is 互补与隐私开关（可选）"
            detail="若节点把 my.ippure.com 单独分流导致出口不同，可填 ipapi.is 免费 Key（1,000 次/天）自动补查真实落地风险与原生/广播属性；同一页面还支持开启「IP 打码（1.*.*.1）」和「隐藏国内直连省市」。"
          />
          <GuideItem
            badge="自"
            badgeColor="#6B7280"
            title="Magpie / WorkBuddy（自建可选）"
            detail="仅自建 Magpie 网关用户需要：粘贴管理台链接 http://地址:3430/?k=密钥 即可自动识别；不用这两个看板可直接忽略。"
          />
          <Button
            action={async () => {
              await openUrlSafe(IPAPI_SITE_URL)
            }}
          >
            <HStack spacing={8} alignment="center">
              <Image
                systemName="safari"
                font={{ name: "system", size: 14 }}
                foregroundStyle="#2563EB"
              />
              <Text font={14} foregroundStyle="#2563EB">
                打开 ipapi.is 官网（免费 Key）
              </Text>
              <Spacer />
              <Image
                systemName="arrow.up.right"
                font={{ name: "system", size: 11 }}
                foregroundStyle={C_SUBTITLE}
              />
            </HStack>
          </Button>
        </Section>

        <Section
          header={<Text>刷新机制与常见疑问</Text>}
          footer={<Text>{`ziyong v${APP_VERSION} · 所有密钥与订阅链接仅存于本机 Keychain / 本地存储，不上传第三方。`}</Text>}
        >
          <VStack alignment="leading" spacing={4} padding={{ top: 2, bottom: 2 }}>
            <Text font={13} fontWeight="semibold" foregroundStyle={C_TITLE}>
              怎么手动刷新小组件？
            </Text>
            <Text font={12} foregroundStyle={C_SUBTITLE}>
              点击小组件右上角的圆形刷新按钮即可立即刷新（IP 中号会同时并行更新机场流量）。系统后台自动刷新约每 30 分钟一次，5 分钟内优先复用缓存，超时 7 秒自动兜底旧缓存不白屏。
            </Text>
          </VStack>
          <VStack alignment="leading" spacing={4} padding={{ top: 2, bottom: 2 }}>
            <Text font={13} fontWeight="semibold" foregroundStyle={C_TITLE}>
              为什么 IP 卡片顶栏没显示节点名 / 没显示入口？
            </Text>
            <Text font={12} foregroundStyle={C_SUBTITLE}>
              节点名和入口 IP 来自 Surge HTTP API；没用 Surge 或未在首页配置 Surge API 时，顶栏会自动显示当前代理状态（如「分流代理」），其余信息正常展示。
            </Text>
          </VStack>
          <VStack alignment="leading" spacing={4} padding={{ top: 2, bottom: 2 }}>
            <Text font={13} fontWeight="semibold" foregroundStyle={C_TITLE}>
              为什么纯净度提示「出口不同」？
            </Text>
            <Text font={12} foregroundStyle={C_SUBTITLE}>
              说明当前节点或分流规则把 my.ippure.com 送到了另一条出口。为避免套错 IP 分数，未配 ipapi.is Key 时会标明「出口不同」；填上免费 Key 即可自动查真实落地风险。
            </Text>
          </VStack>
        </Section>
      </List>
    </NavigationStack>
  )
}

export default function ConfigView() {
  const dismiss = Navigation.useDismiss()
  const [, setRev] = useState(0)
  const reloadState = () => setRev((v) => v + 1)

  const hasSurge = hasSurgeConfigured()
  const hasMagpie = hasMagpieConfigured()
  const hasSub = hasSubConfigured()
  const hasIpapi = hasIpapiConfigured()
  const ipSettings = getIpSettings()
  const ipOptSummary = [
    hasIpapi ? "ipapi.is 已启用" : "仅 IPPure",
    ipSettings.markIP ? "已打码" : "",
    ipSettings.hideDirectPlace ? "已藏省市" : "",
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <NavigationStack>
      <List
        navigationTitle="ziyong"
        navigationBarTitleDisplayMode="large"
        toolbar={{
          confirmationAction: (
            <Button
              title="保存"
              action={() => {
                Widget.reloadAll()
                dismiss()
              }}
            />
          ),
        }}
      >
        {/* 快速上手与说明入口 */}
        <Section header={<Text>快速上手</Text>}>
          <VStack alignment="leading" spacing={4} padding={{ top: 2, bottom: 2 }}>
            <Text font={12.5} foregroundStyle={C_SUBTITLE}>
              1. 日历与 IP 检测免配置，直接可用；其他项按需填写。
            </Text>
            <Text font={12.5} foregroundStyle={C_SUBTITLE}>
              2. 桌面长按添加 Scripting 小组件 → 编辑小组件 → Script 选 ziyong。
            </Text>
            <Text font={12.5} foregroundStyle={C_SUBTITLE}>
              3. 在 Parameter 填下方参数（如 ip / calendar），点空白处生效。
            </Text>
          </VStack>
          <Button
            action={async () => {
              await Navigation.present(<UsageGuideView />)
            }}
          >
            <HStack spacing={10} alignment="center">
              <Image
                systemName="book.fill"
                font={{ name: "system", size: 15 }}
                foregroundStyle="#2563EB"
              />
              <VStack alignment="leading" spacing={1}>
                <Text font={14} fontWeight="semibold" foregroundStyle="#2563EB">
                  查看完整使用说明
                </Text>
                <Text font={11.5} foregroundStyle={C_SUBTITLE}>
                  添加步骤、参数对照、Surge / 机场 / 隐私开关说明与常见疑问
                </Text>
              </VStack>
              <Spacer />
              <Image
                systemName="chevron.right"
                font={{ name: "system", size: 12 }}
                foregroundStyle={C_SUBTITLE}
              />
            </HStack>
          </Button>
        </Section>

        {/* 数据源状态（常用通用项在前，自建项在后，标明可选避免新用户困惑） */}
        <Section
          header={<Text>数据源与隐私设置</Text>}
          footer={
            <Text>
              绿点表示可用，黄点为可选未配；所有密钥与订阅链接仅存于本机 Keychain / 本地存储。
            </Text>
          }
        >
          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle="#10B981"
            />
            <VStack alignment="leading" spacing={1.5}>
              <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>
                IP 检测与隐私
              </Text>
              <Text font={11.5} foregroundStyle={C_SUBTITLE}>
                {`开箱即用 · ${ipOptSummary}`}
              </Text>
            </VStack>
            <Spacer />
            <Button
              title="设置"
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await Navigation.present(<IpConfigView />)
                reloadState()
              }}
            />
            {hasIpapi ? (
              <Button
                title="清Key"
                role="destructive"
                buttonStyle="bordered"
                controlSize="mini"
                action={async () => {
                  const ok = await gConfirm("确定要清除 ipapi.is API Key 吗？")
                  if (!ok) return
                  clearIpapiKey()
                  Widget.reloadAll()
                  reloadState()
                  await gAlert("已清除 ipapi.is Key。")
                }}
              />
            ) : null}
          </HStack>

          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle={hasSub ? "#10B981" : "#F59E0B"}
            />
            <VStack alignment="leading" spacing={1.5}>
              <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>
                机场订阅
              </Text>
              <Text font={11.5} foregroundStyle={C_SUBTITLE}>
                可选 · 自动显示在 IP 中号卡片底栏
              </Text>
            </VStack>
            <Spacer />
            <Button
              title={hasSub ? "已配置" : "去配置"}
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await Navigation.present(<SubConfigView />)
                reloadState()
              }}
            />
            {hasSub ? (
              <Button
                title="清除"
                role="destructive"
                buttonStyle="bordered"
                controlSize="mini"
                action={async () => {
                  const ok = await gConfirm("确定要清除机场订阅配置吗？")
                  if (!ok) return
                  saveSubSettings({ name: "机场订阅", url: "" })
                  Widget.reloadAll()
                  reloadState()
                  await gAlert("已清除。")
                }}
              />
            ) : null}
          </HStack>

          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle={hasSurge ? "#10B981" : "#F59E0B"}
            />
            <VStack alignment="leading" spacing={1.5}>
              <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>
                Surge API
              </Text>
              <Text font={11.5} foregroundStyle={C_SUBTITLE}>
                可选 · IP 卡片显示最终节点名与入口 IP
              </Text>
            </VStack>
            <Spacer />
            <Button
              title={hasSurge ? "已配置" : "去配置"}
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await configureSurge()
                reloadState()
              }}
            />
            {hasSurge ? (
              <Button
                title="清除"
                role="destructive"
                buttonStyle="bordered"
                controlSize="mini"
                action={async () => {
                  const ok = await gConfirm("确定要清除 Surge API 配置吗？")
                  if (!ok) return
                  clearSurgeSettings()
                  Widget.reloadAll()
                  reloadState()
                  await gAlert("已清除 Surge API 配置。")
                }}
              />
            ) : null}
          </HStack>

          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle={hasMagpie ? "#10B981" : "#F59E0B"}
            />
            <VStack alignment="leading" spacing={1.5}>
              <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>
                Magpie (API 网关)
              </Text>
              <Text font={11.5} foregroundStyle={C_SUBTITLE}>
                自建可选 · Magpie 与 WorkBuddy 看板共用
              </Text>
            </VStack>
            <Spacer />
            <Button
              title={hasMagpie ? "已配置" : "去配置"}
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await configureMagpie()
                reloadState()
              }}
            />
            {hasMagpie ? (
              <Button
                title="清除"
                role="destructive"
                buttonStyle="bordered"
                controlSize="mini"
                action={async () => {
                  await clearMagpieConfig()
                  reloadState()
                }}
              />
            ) : null}
          </HStack>

          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle={hasMagpie ? "#10B981" : "#F59E0B"}
            />
            <VStack alignment="leading" spacing={1.5}>
              <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>
                WorkBuddy
              </Text>
              <Text font={11.5} foregroundStyle={C_SUBTITLE}>
                {hasMagpie ? "已跟随 Magpie 网关配置" : "自建可选 · 先配置上面的 Magpie 网关"}
              </Text>
            </VStack>
            <Spacer />
          </HStack>
        </Section>

        {/* 各看板列表、复制参数与预览入口 */}
        <Section
          header={<Text>支持的看板模版（点参数可复制，点尺寸即刻预览）</Text>}
          footer={<Text>{`版本 v${APP_VERSION} · 所有看板均支持小号与中号双尺寸布局。`}</Text>}
        >
          {WIDGET_OPTIONS.map((opt) => (
            <VStack
              key={opt.id}
              alignment="leading"
              spacing={8}
              padding={{ top: 6, bottom: 6 }}
            >
              <HStack spacing={12} alignment="center">
                <ZStack frame={{ width: 36, height: 36 }} alignment="center">
                  <RoundedRectangle
                    fill={BG_BOX}
                    cornerRadius={10}
                    frame={{ width: 36, height: 36 }}
                  />
                  <OptionBrandIcon id={opt.id} />
                </ZStack>

                <VStack alignment="leading" spacing={3}>
                  <HStack spacing={6} alignment="center">
                    <Text font={15} fontWeight="bold" foregroundStyle={C_TITLE}>
                      {opt.name}
                    </Text>
                    <Text font={11} foregroundStyle={C_SUBTITLE}>
                      {opt.defaultFamily === "systemMedium" ? "推荐中号" : "小号 / 中号"}
                    </Text>
                  </HStack>
                  <Text font={12} foregroundStyle={C_SUBTITLE}>
                    {opt.desc}
                  </Text>
                </VStack>
              </HStack>

              <HStack spacing={8} alignment="center">
                <Button
                  buttonStyle="bordered"
                  controlSize="mini"
                  action={async () => {
                    await copyParamWithTip(opt.id, opt.name)
                  }}
                >
                  <HStack spacing={4} alignment="center">
                    <Image
                      systemName="doc.on.doc"
                      font={{ name: "system", size: 10 }}
                      foregroundStyle="#6366F1"
                    />
                    <Text font={11.5} fontWeight="semibold" foregroundStyle="#6366F1">
                      {`参数: ${opt.id}`}
                    </Text>
                  </HStack>
                </Button>
                <Spacer />
                <Button
                  title="小号预览"
                  buttonStyle={opt.defaultFamily === "systemSmall" ? "borderedProminent" : "bordered"}
                  controlSize="mini"
                  action={async () => {
                    await launchPreview(opt.id, opt.name, "systemSmall")
                  }}
                />
                <Button
                  title="中号预览"
                  buttonStyle={opt.defaultFamily === "systemMedium" ? "borderedProminent" : "bordered"}
                  controlSize="mini"
                  action={async () => {
                    await launchPreview(opt.id, opt.name, "systemMedium")
                  }}
                />
              </HStack>
            </VStack>
          ))}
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
