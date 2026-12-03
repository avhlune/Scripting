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
  getWeatherCitySetting,
  setWeatherCitySetting,
  refreshWeatherData,
  getSurgeSettings,
  saveSurgeSettings,
  hasSurgeConfigured,
  probeSurge,
  refreshSurgeData,
  getSubSettings,
  saveSubSettings,
  hasSubConfigured,
  refreshSubData,
  hasMagpieConfigured,
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  refreshIpData,
  parseMagpieInput,
} from "./data"
import { THEME } from "./theme"
import { WIDGET_OPTIONS, WORKBUDDY_ICON_IMAGE } from "./types"

// 引用系统标准全局 Dialog 对话框（Scripting 官方标准 API）
const gPrompt = (options: any) => Dialog.prompt(options)
const gAlert = (message: string) => Dialog.alert(message)
const gConfirm = (message: string) => Dialog.confirm(message)
const COLOR_SUCCESS = THEME.green
const COLOR_WARN = THEME.yellow
const BG_BOX = { light: "#F1F5F9", dark: "#1E293B" } as any

const C_TITLE = { light: "#111827", dark: "#F9FAFB" } as any
const C_SUBTITLE = { light: "#6B7280", dark: "#9CA3AF" } as any
const C_SECTION_HEADER = { light: "#4B5563", dark: "#9CA3AF" } as any

function OptionBrandIcon({ id }: { id: string }) {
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

/** 引导录入 WorkBuddy 配置 */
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

  // 若链接里没带密钥，且已有旧密钥则保留；否则留空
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
  const realSuccess = !!res && res.statusText === "在线" && res.mainValue !== "--" && refreshedAt >= refreshStartedAt - 1000
  if (realSuccess) {
    Widget.reloadAll()
    await gAlert(
      `✓ 连接成功！\n\n${res.mainLabel}：${res.mainValue}\n${res.subLabel1}：${res.subValue1}\n${res.subLabel2}：${res.subValue2}\n\n小组件现已展示今日真实用量。`
    )
  } else {
    Widget.reloadAll()
    const st = (res?.statusText || "").trim()
    if (st === "被网关拦截") {
      await gAlert(
        "配置已保存，但请求被前置网关挡住了。\n\n服务端回了跳转，要求先登录网关（常见于 fn-knock、带登录页的反向代理），脚本拿不到 Magpie 的会话 cookie。\n\n处理办法二选一：\n1. 改用内网地址，例如 http://192.168.1.100:3430/?k=…\n2. 在该网关里把这条域名规则设为免认证（Magpie 自身有 k 值保护）"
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
  await gAlert("已清除配置，Magpie 卡片已恢复为默认数据。")
}

/** 配置天气城市 */
async function configureWeather() {
  const cur = getWeatherCitySetting()
  const v = await gPrompt({
    title: "天气城市",
    message: "填城市名，比如 合肥、北京、阳江。\n留空或填「自动」就按 IP 定位。",
    defaultValue: cur,
    placeholder: "合肥",
    confirmLabel: "保存",
    cancelLabel: "取消",
  })
  if (v === null) return
  setWeatherCitySetting((v || "").trim())
  Widget.reloadAll()
  const d = await refreshWeatherData(true)
  Widget.reloadAll()
  await gAlert(
    d.ok
      ? `✓ ${d.city}\n${d.condition} ${d.temp}°\n最高 ${d.high}° 最低 ${d.low}°`
      : `没取到天气：${d.statusText}`
  )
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
  Widget.reloadAll()
  const probe = await probeSurge()
  await gAlert(`已保存，接口探测结果：\n\n${probe}`)
  const d = await refreshSurgeData()
  Widget.reloadAll()
  if (d.ok) await gAlert(`✓ 连上了\n\n模式：${d.mode}\n策略组：${d.group || "--"}`)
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
                      : "已保存，但没取到订阅流量信息。\n确认订阅链接能在浏览器打开，且响应头带 subscription-userinfo。"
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

export default function ConfigView() {
  const dismiss = Navigation.useDismiss()
  const hasSurge = hasSurgeConfigured()
  const hasMagpie = hasMagpieConfigured()
  const hasSub = hasSubConfigured()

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
              foregroundStyle="#10B981"
            />
            <Text font={14} fontWeight="medium">天气</Text>
            <Spacer />
            <Text font={12} foregroundStyle={C_SUBTITLE}>
              {getWeatherCitySetting() || "自动定位"}
            </Text>
            <Button
              title="修改"
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await configureWeather()
              }}
            />
          </HStack>
          <HStack spacing={10} alignment="center">
            <Image
              systemName="circle.fill"
              font={{ name: "system", size: 8 }}
              foregroundStyle={hasSurge ? "#10B981" : "#F59E0B"}
            />
            <Text font={14} fontWeight="medium">Surge (HTTP API)</Text>
            <Spacer />
            <Button
              title={hasSurge ? "已配置" : "去配置"}
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await configureSurge()
              }}
            />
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
            <Text font={14} fontWeight="medium">机场订阅</Text>
            <Spacer />
            <Button
              title={hasSub ? "已配置" : "去配置"}
              buttonStyle="bordered"
              controlSize="mini"
              action={async () => {
                await Navigation.present(<SubConfigView />)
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
            <Text font={14} fontWeight="medium">IP 检测</Text>
            <Spacer />
            <Text font={12} foregroundStyle={C_SUBTITLE}>无需配置</Text>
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
              <ZStack
                frame={{ width: 36, height: 36 }}
                alignment="center"
              >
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
                  <Text
                    font={11}
                    fontWeight="medium"
                    foregroundStyle="#6366F1"
                  >
                    {`ID: ${opt.id}`}
                  </Text>
                </HStack>
                <Text font={12} foregroundStyle={C_SUBTITLE}>
                  {opt.desc}
                </Text>
              </VStack>
              <Spacer />
              <Button
                title="预览"
                buttonStyle="borderedProminent"
                controlSize="small"
                action={async () => {
                  const paramOptions = Object.fromEntries(
                    WIDGET_OPTIONS.map((o) => [o.name, o.id])
                  )
                  // 针对在线看板，在启动预览前触发一次数据准备
                  if (opt.id === "workbuddy") {
                    await refreshMagpieWorkBuddyData().catch(() => null)
                  } else if (opt.id === "magpie") {
                    await refreshMagpieData().catch(() => null)
                  } else if (opt.id === "surge") {
                    await refreshSurgeData().catch(() => null)
                  } else if (opt.id === "sub") {
                    await refreshSubData().catch(() => null)
                  } else if (opt.id === "ip") {
                    await refreshIpData().catch(() => null)
                  } else if (opt.id === "weather") {
                    await refreshWeatherData().catch(() => null)
                  }

                  // 保存当前预览卡片 ID 供预览渲染时优先读取
                  try {
                    Storage.set("dashboard_kit_preview_active_id", opt.id, { shared: true })
                    Storage.set("dashboard_kit_preview_active_id", opt.id)
                    FileManager.writeAsStringSync(
                      FileManager.appGroupDocumentsDirectory + "/dashboard_kit_preview_active.txt",
                      opt.id
                    )
                  } catch {}

                  // 预览尺寸直接用看板自己的默认尺寸（见 WIDGET_OPTIONS.defaultFamily）
                  const previewFamily = opt.defaultFamily as any

                  await Widget.preview({
                    family: previewFamily,
                    parameters: {
                      options: paramOptions,
                      default: opt.name,
                    },
                  })
                }}
              />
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
