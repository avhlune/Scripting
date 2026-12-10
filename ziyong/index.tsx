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
              密钥仅保存在本机 Keychain，通过 Authorization 请求头发送。当机场将 my.ippure.com 单独分流导致出口与真实落地不同时，自动改用 ipapi.is 免费 Key（1,000 次/天）查询真实落地风控，同 IP 缓存 10 分钟。
            </Text>
          }
        >
          <TextField
            title="API Key"
            value={apiKey}
            prompt="留空则仅用 IPPure"
            onChanged={setApiKey}
          />
        </Section>
        <Section
          header={<Text>显示选项</Text>}
          footer={
            <Text>
              开启「隐藏国内直连地址」后，中号卡片直连行不再显示省市地名（仅保留运营商）。
            </Text>
          }
        >
          <Toggle title="IP 打码显示（隐藏中间段）" value={markIP} onChanged={setMarkIP} />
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

export default function ConfigView() {
  const dismiss = Navigation.useDismiss()
  const [, setRev] = useState(0)
  const reloadState = () => setRev((v) => v + 1)

  const hasSurge = hasSurgeConfigured()
  const hasMagpie = hasMagpieConfigured()
  const hasSub = hasSubConfigured()
  const hasIpapi = hasIpapiConfigured()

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
        {/* 数据源状态 */}
        <Section header={<Text>数据源状态</Text>}>
          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle={hasSurge ? "#10B981" : "#F59E0B"}
            />
            <Text font={14} fontWeight="medium">Surge API（IP 策略与入口）</Text>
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
            <Text font={14} fontWeight="medium">Magpie (API 网关)</Text>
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
              foregroundStyle={hasSub ? "#10B981" : "#F59E0B"}
            />
            <Text font={14} fontWeight="medium">机场订阅（IP 中号底栏）</Text>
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
              foregroundStyle={hasMagpie ? "#10B981" : "#F59E0B"}
            />
            <Text font={14} fontWeight="medium">WorkBuddy</Text>
            <Spacer />
            <Text font={12} foregroundStyle={C_SUBTITLE}>
              {hasMagpie ? "跟随 Magpie 配置" : "先配置上面的 Magpie 网关"}
            </Text>
          </HStack>

          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle="#10B981"
            />
            <Text font={14} fontWeight="medium">IP 检测（ipapi.is 互补）</Text>
            <Spacer />
            <Button
              title={hasIpapi ? "已配置" : "设置"}
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await Navigation.present(<IpConfigView />)
                reloadState()
              }}
            />
            {hasIpapi ? (
              <Button
                title="清除"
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
        </Section>

        {/* 各看板列表与预览入口 */}
        <Section header={<Text>支持的看板模版（点击即刻预览）</Text>}>
          {WIDGET_OPTIONS.map((opt) => (
            <HStack
              key={opt.id}
              spacing={12}
              padding={{ top: 6, bottom: 6 }}
              alignment="center"
            >
              <ZStack frame={{ width: 36, height: 36 }} alignment="center">
                <RoundedRectangle
                  fill={BG_BOX}
                  cornerRadius={10}
                  frame={{ width: 36, height: 36 }}
                />
                <OptionBrandIcon id={opt.id} />
              </ZStack>

              <VStack alignment="leading" spacing={3}>
                <HStack spacing={6}>
                  <Text font={15} fontWeight="bold" foregroundStyle={C_TITLE}>
                    {opt.name}
                  </Text>
                  <Text font={11} fontWeight="medium" foregroundStyle="#6366F1">
                    {`ID: ${opt.id}`}
                  </Text>
                </HStack>
                <Text font={12} foregroundStyle={C_SUBTITLE}>
                  {opt.desc}
                </Text>
              </VStack>
              <Spacer />
              <HStack spacing={6}>
                <Button
                  title="小号"
                  buttonStyle={opt.defaultFamily === "systemSmall" ? "borderedProminent" : "bordered"}
                  controlSize="small"
                  action={async () => {
                    await launchPreview(opt.id, opt.name, "systemSmall")
                  }}
                />
                <Button
                  title="中号"
                  buttonStyle={opt.defaultFamily === "systemMedium" ? "borderedProminent" : "bordered"}
                  controlSize="small"
                  action={async () => {
                    await launchPreview(opt.id, opt.name, "systemMedium")
                  }}
                />
              </HStack>
            </HStack>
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
