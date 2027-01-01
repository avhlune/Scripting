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
  VStack,
  Widget,
  useState,
} from "scripting"
import {
  MAGPIE_ENDPOINT_KEY,
  MAGPIE_KEY,
  MAGPIE_QUOTA_PATH_KEY,
  MAGPIE_CACHE_KEY,
  hasMagpieConfigured, refreshGPT, resetGPT,
  parseMagpieInput,
  refreshMagpieData,
  refreshMagpieWorkBuddyData,
  refreshMagpieRaccoonData,
} from "./magpie"
import { WIDGET_OPTIONS } from "./types"

const APP_VERSION = "2.3.1"
const gPrompt = (o: any) => Dialog.prompt(o)
const gAlert = (m: string) => Dialog.alert(m)
const gConfirm = (m: string) => Dialog.confirm(m)
const C_TITLE = { light: "#111827", dark: "#F9FAFB" } as any
const C_SUB = { light: "#6B7280", dark: "#9CA3AF" } as any

async function copyParam(id: string) {
  try {
    await (globalThis as any).Pasteboard?.setString(id)
    await gAlert(`已复制参数「${id}」\n\n长按小组件 → 编辑小组件 → Script 选 Magpie → Parameter 粘贴。`)
  } catch {
    await gAlert(`参数：${id}`)
  }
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
  resetGPT()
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
  resetGPT()
  Keychain.remove(MAGPIE_QUOTA_PATH_KEY)
  Storage.remove(MAGPIE_CACHE_KEY, { shared: true })
  Storage.remove(MAGPIE_CACHE_KEY)
  Widget.reloadAll()
  await gAlert("已清除配置，Magpie 卡片已恢复为默认数据。")
}


export default function ConfigView() {
  const dismiss = Navigation.useDismiss()
  const [, setRev] = useState(0)
  const reload = () => setRev((v) => v + 1)
  const on = hasMagpieConfigured()

  const preview = async (id: string, family: string) => {
    if (on) {
      const job = id === "gpt" ? refreshGPT() :
        id === "raccoon"
          ? refreshMagpieRaccoonData()
          : id === "workbuddy"
            ? refreshMagpieWorkBuddyData()
            : refreshMagpieData()
      await job.catch(() => null)
    }
    await Widget.preview({
      family: family as any,
      parameters: {
        options: Object.fromEntries(WIDGET_OPTIONS.map((o) => [o.name, o.id])),
        default: id === "gpt" ? "GPT" : id === "workbuddy" ? "WorkBuddy" : id === "raccoon" ? "小浣熊" : "Magpie",
      },
    })
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="Magpie"
        navigationBarTitleDisplayMode="large"
        toolbar={{ confirmationAction: <Button title="完成" action={() => { Widget.reloadAll(); dismiss() }} /> }}
      >
        <Section header={<Text>快速上手</Text>}>
          <Text font={12.5} foregroundStyle={C_SUB}>
            1. 下方粘贴 Magpie 管理台链接（http://地址:3430/?k=密钥）。{"\n"}2. 桌面添加 Scripting 小组件 → 编辑小组件 → Script 选 Magpie。{"\n"}3. Parameter 填 gpt、magpie、workbuddy 或 raccoon（小浣熊）；留空时中号显示 Magpie、小号显示 WorkBuddy。
          </Text>
        </Section>

        <Section header={<Text>Magpie 网关</Text>} footer={<Text>地址与密钥只存本机 Keychain。GPT / WorkBuddy / 小浣熊看板共用这份配置。</Text>}>
          <HStack spacing={10} alignment="center">
            <Image systemName="circle.fill" font={{ name: "system", size: 8 }} foregroundStyle={on ? "#10B981" : "#F59E0B"} />
            <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>{on ? "已配置" : "未配置"}</Text>
            <Spacer />
            <Button title={on ? "修改" : "去配置"} buttonStyle="bordered" controlSize="mini" action={async () => { await configureMagpie(); reload() }} />
            {on ? <Button title="清除" role="destructive" buttonStyle="bordered" controlSize="mini" action={async () => { await clearMagpieConfig(); reload() }} /> : null}
          </HStack>
        </Section>

        <Section header={<Text>看板</Text>} footer={<Text>{`Magpie v${APP_VERSION} · 四个看板都支持小号与中号`}</Text>}>
          {WIDGET_OPTIONS.map((o) => (
            <VStack key={o.id} alignment="leading" spacing={8} padding={{ top: 4, bottom: 4 }}>
              <Text font={15} fontWeight="bold" foregroundStyle={C_TITLE}>{o.name}</Text>
              <Text font={12} foregroundStyle={C_SUB}>{o.desc}</Text>
              <HStack spacing={8}>
                <Button title={`参数: ${o.id}`} buttonStyle="bordered" controlSize="mini" action={() => copyParam(o.id)} />
                <Spacer />
                <Button title="小号" buttonStyle="bordered" controlSize="mini" action={() => preview(o.id, "systemSmall")} />
                <Button title="中号" buttonStyle="bordered" controlSize="mini" action={() => preview(o.id, "systemMedium")} />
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
