// ============================================================
// 米家小组件 · 设置页
// 登录（网页登录抓 passToken / 账号密码）→ 勾选设备（最多 4 个、排序、改名）
// 凭据存 Keychain（含 passToken，用于静默续期），选择存 Storage（mj_ 前缀），不保存密码
// ============================================================

import {
  Button, HStack, Image, List, Navigation, NavigationStack, Script,
  Section, Spacer, Text, VStack, Widget, useState,
} from "scripting"
import {
  clearAuth, getAuth, getCountry, getPassCredential, hasAuth, hasPassToken,
  loginWithPassword, setCountry,
} from "./mi_cloud"
import { clearXiaomiWebCookies, runWebLogin } from "./web_login"
import {
  MAX_SELECTED, getCachedDevices, getSelected, refreshDeviceList, refreshMijiaData,
  saveSelected, SelectedDevice,
} from "./mijia"
import { resolveMapping } from "./miot_spec"
import {
  DEFAULT_DEEPLINK_TPL, deviceDeepLink, getDeepLinkTemplate, getSmallTapMode,
  setDeepLinkTemplate, setSmallTapMode,
} from "./deeplink"

const APP_VERSION = "1.0.7"
const C_TITLE = { light: "#111827", dark: "#F9FAFB" } as any
const C_SUB = { light: "#6B7280", dark: "#9CA3AF" } as any
const C_GREEN = { light: "#10B981", dark: "#5CE0A8" } as any

// ── 设置页 ──

export default function ConfigView() {
  const dismiss = Navigation.useDismiss()
  const [, setRev] = useState(0)
  const reload = () => setRev((v) => v + 1)
  const [busy, setBusy] = useState(false)

  const auth = getAuth()
  const passCred = getPassCredential()
  const loggedIn = !!auth || !!passCred
  const shownUserId = auth?.userId || passCred?.userId || ""
  const selected = getSelected()
  const devices = getCachedDevices()

  async function afterLogin() {
    setBusy(true)
    try {
      await refreshDeviceList().catch(() => null)
      for (const s of getSelected()) {
        await resolveMapping(s.did, s.model, true, getCachedDevices().find((d) => d.did === s.did)?.specType).catch(() => null)
      }
      await refreshMijiaData().catch(() => null)
      Widget.reloadAll()
    } finally {
      setBusy(false)
      reload()
    }
  }

  async function doWebLogin(): Promise<boolean> {
    if (busy) return false
    setBusy(true)
    try {
      const r = await runWebLogin()
      if (r.ok) {
        await afterLogin()
        await Dialog.alert("✓ 登录成功！已拉取设备列表，请在下方勾选要显示的设备。\nserviceToken 过期后会用 passToken 自动续期。")
        return true
      }
      if (r.reason !== "cancelled") await Dialog.alert(`网页登录未完成：${r.error}`)
      return false
    } catch (e: any) {
      await Dialog.alert(`网页登录失败：${e?.message || e}`)
      return false
    } finally {
      setBusy(false)
      reload()
    }
  }

  async function doPasswordLogin() {
    const user = await Dialog.prompt({
      title: "小米账号",
      message: "输入小米账号（手机号 / 邮箱 / 小米 ID）。密码只用于本次登录，不会保存。",
      placeholder: "手机号 / 邮箱 / 小米 ID",
      confirmLabel: "下一步",
    })
    if (user === null || !user.trim()) return
    const pass = await Dialog.prompt({
      title: "密码",
      message: "输入密码（仅本次登录使用，不保存）。",
      obscureText: true,
      confirmLabel: "登录",
    })
    if (pass === null || !pass) return
    setBusy(true)
    try {
      const r = await loginWithPassword(user.trim(), pass)
      if (r.ok) {
        await afterLogin()
        await Dialog.alert("✓ 登录成功！已拉取设备列表，请在下方勾选要显示的设备。")
        return
      }
      if (r.needVerify) {
        const go = await Dialog.confirm("此账号需要验证码 / 身份验证，脚本内无法完成。\n改用网页登录（在小米官方页面里输入短信验证码）？")
        if (go) await doWebLogin()
        return
      }
      await Dialog.alert(r.error || "登录失败")
    } finally {
      setBusy(false)
      reload()
    }
  }

  async function doLogout() {
    const ok = await Dialog.confirm("确定退出登录？将清除本机保存的凭据（含 passToken）和网页登录的小米 cookie（设备选择保留）。")
    if (!ok) return
    clearAuth()
    await clearXiaomiWebCookies()
    Widget.reloadAll()
    reload()
  }

  async function changeCountry() {
    const c = await Dialog.prompt({
      title: "服务器区域",
      message: "米家服务器区域代码：cn（中国大陆，默认）、de、us、sg、tw、ru、in、i2。\n修改后需要重新登录。",
      defaultValue: getCountry(),
      confirmLabel: "保存",
    })
    if (c === null || !c.trim()) return
    setCountry(c.trim())
    await Dialog.alert("已保存。请退出登录后重新登录。")
    reload()
  }

  async function pullDevices() {
    if (!hasAuth()) {
      await Dialog.alert("请先登录小米账号")
      return
    }
    setBusy(true)
    try {
      const list = await refreshDeviceList()
      await Dialog.alert(`✓ 已拉取 ${list.length} 个设备`)
    } catch (e: any) {
      await Dialog.alert(`拉取失败：${e?.message || e}`)
    } finally {
      setBusy(false)
      reload()
    }
  }

  function toggleSelect(did: string) {
    const list = getSelected()
    const idx = list.findIndex((s) => s.did === did)
    if (idx >= 0) {
      list.splice(idx, 1)
    } else {
      if (list.length >= MAX_SELECTED) {
        Dialog.alert(`最多选择 ${MAX_SELECTED} 个设备`)
        return
      }
      const d = devices.find((x) => x.did === did)
      if (!d) return
      list.push({ did: d.did, name: d.name, model: d.model, specType: d.specType })
      resolveMapping(d.did, d.model, true, d.specType).catch(() => null)
    }
    saveSelected(list)
    Widget.reloadAll()
    reload()
  }

  function move(idx: number, dir: -1 | 1) {
    const list = getSelected()
    const j = idx + dir
    if (j < 0 || j >= list.length) return
    const t = list[idx]; list[idx] = list[j]; list[j] = t
    saveSelected(list)
    Widget.reloadAll()
    reload()
  }

  async function rename(idx: number) {
    const list = getSelected()
    const name = await Dialog.prompt({
      title: "显示名称",
      defaultValue: list[idx]?.name || "",
      confirmLabel: "保存",
    })
    if (name === null || !name.trim()) return
    list[idx].name = name.trim()
    saveSelected(list)
    Widget.reloadAll()
    reload()
  }

  async function refreshNow() {
    setBusy(true)
    try {
      const d = await refreshMijiaData()
      Widget.reloadAll()
      if (d.status === "ok") await Dialog.alert(`✓ 已刷新 ${d.tiles.length} 个设备`)
      else await Dialog.alert(d.message || `刷新失败（${d.status}）`)
    } finally {
      setBusy(false)
      reload()
    }
  }

  async function editDeepLinkTpl() {
    const v = await Dialog.prompt({
      title: "跳转链接格式",
      message: `占位符：{did} 设备 ID、{model} 型号、{uid} 小米 ID、{server} 区域。\n留空恢复默认：\n${DEFAULT_DEEPLINK_TPL}`,
      defaultValue: getDeepLinkTemplate(),
      placeholder: DEFAULT_DEEPLINK_TPL,
      confirmLabel: "保存",
    })
    if (v === null) return
    setDeepLinkTemplate(v)
    Widget.reloadAll()
    reload()
  }

  async function testDeepLink() {
    const list = getSelected()
    if (!list.length) {
      await Dialog.alert("请先勾选至少一个设备")
      return
    }
    let s = list[0]
    if (list.length > 1) {
      const idx = await Dialog.actionSheet({
        title: "测试跳转",
        message: "选择要在米家 App 里打开的设备",
        cancelButton: true,
        actions: list.map((x) => ({ label: x.name })),
      })
      if (idx === null || idx === undefined || idx < 0) return
      s = list[idx]
    }
    const url = deviceDeepLink(s.did, s.model)
    const ok = await Safari.openURL(url).catch(() => false)
    if (!ok) await Dialog.alert(`无法打开：\n${url}\n\n请确认已安装米家 App，或修改跳转链接格式。`)
  }

  async function chooseSmallTap() {
    const idx = await Dialog.actionSheet({
      title: "小号小组件点按",
      message: "小号空间有限，只能二选一",
      cancelButton: true,
      actions: [{ label: "圆钮开关设备（默认）" }, { label: "整块跳转米家（顶部传感器 / 第一个设备）" }],
    })
    if (idx === null || idx === undefined || idx < 0) return
    setSmallTapMode(idx === 1 ? "open" : "toggle")
    Widget.reloadAll()
    reload()
  }

  async function preview(family: string) {
    if (hasAuth() && getSelected().length) await refreshMijiaData().catch(() => null)
    await Widget.preview({
      family: family as any,
      parameters: { options: { "米家": "" }, default: "米家" },
    })
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="米家"
        navigationBarTitleDisplayMode="large"
        toolbar={{ confirmationAction: <Button title="完成" action={() => { Widget.reloadAll(); dismiss() }} /> }}
      >
        <Section header={<Text>快速上手</Text>}>
          <Text font={12.5} foregroundStyle={C_SUB}>
            1. 登录小米账号：推荐「网页登录」，在小米官方页面完成短信验证码 / 滑块；之后 serviceToken 过期会自动续期。{"\n"}
            2. 拉取设备列表，勾选最多 4 个设备，可排序、改名。{"\n"}
            3. 桌面添加 Scripting 小组件 → Script 选「米家」。中号显示大号温湿度 + 开关胶囊：点胶囊主体（图标、名称、功率任意位置）开 / 关设备，点胶囊右端箭头钮进米家 App 设备页；点顶部温湿度进温度计的米家页；小号为简化版。
          </Text>
        </Section>

        <Section
          header={<Text>小米账号</Text>}
          footer={<Text>凭据（serviceToken / ssecurity / userId / passToken）只存本机 Keychain，不保存密码。{hasPassToken() ? "已保存 passToken，可自动续期。" : "未保存 passToken，过期后需重新登录。"}当前区域：{getCountry()}</Text>}
        >
          <HStack spacing={10} alignment="center">
            <Image systemName="circle.fill" font={{ name: "system", size: 8 }} foregroundStyle={loggedIn ? C_GREEN : "#F59E0B"} />
            <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>{loggedIn ? `已登录 · ${shownUserId}${auth ? "" : "（待续期）"}` : "未登录"}</Text>
            <Spacer />
            {busy ? <Text font={12} foregroundStyle={C_SUB}>处理中…</Text> : null}
          </HStack>
          <HStack spacing={8}>
            {loggedIn ? (
              <Button title="退出登录" role="destructive" buttonStyle="bordered" controlSize="mini" action={doLogout} />
            ) : (
              <VStack spacing={8}>
                <Button title="网页登录（推荐）" buttonStyle="borderedProminent" controlSize="mini" disabled={busy} action={doWebLogin} />
                <Button title="账号密码登录" buttonStyle="bordered" controlSize="mini" disabled={busy} action={doPasswordLogin} />
              </VStack>
            )}
            <Spacer />
            <Button title="区域" buttonStyle="bordered" controlSize="mini" action={changeCountry} />
          </HStack>
        </Section>

        <Section
          header={<Text>{`设备选择（${selected.length}/${MAX_SELECTED}）`}</Text>}
          footer={<Text>第一个温湿度传感器显示在顶部（大号温度 + 湿度 + 电量）；其余设备显示为开关胶囊（主体点按开关，右端箭头进米家）。蓝牙温湿度计读不到 miotspec 时自动用云端事件兜底。</Text>}
        >
          <HStack spacing={8}>
            <Button title="拉取设备列表" buttonStyle="bordered" controlSize="mini" action={pullDevices} />
            <Spacer />
            <Text font={11} foregroundStyle={C_SUB}>{devices.length ? `共 ${devices.length} 个设备` : "尚未拉取"}</Text>
          </HStack>
          {selected.map((s, idx) => (
            <HStack key={s.did} spacing={8} alignment="center">
              <Button buttonStyle="plain" action={() => toggleSelect(s.did)}>
                <Image systemName="checkmark.circle.fill" font={{ name: "system", size: 20 }} foregroundStyle={C_GREEN} />
              </Button>
              <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE} lineLimit={1}>{`${idx + 1}. ${s.name}`}</Text>
                <Text font={11} foregroundStyle={C_SUB} lineLimit={1}>{s.model}</Text>
              </VStack>
              <Button title="改名" buttonStyle="bordered" controlSize="mini" action={() => rename(idx)} />
              <Button title="↑" buttonStyle="bordered" controlSize="mini" action={() => move(idx, -1)} />
              <Button title="↓" buttonStyle="bordered" controlSize="mini" action={() => move(idx, 1)} />
            </HStack>
          ))}
          {devices.filter((d) => !selected.some((s) => s.did === d.did)).map((d) => (
            <HStack key={d.did} spacing={8} alignment="center">
              <Button buttonStyle="plain" action={() => toggleSelect(d.did)}>
                <Image systemName="circle" font={{ name: "system", size: 20 }} foregroundStyle={C_SUB} />
              </Button>
              <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                <Text font={14} foregroundStyle={C_TITLE} lineLimit={1}>{d.name}</Text>
                <Text font={11} foregroundStyle={C_SUB} lineLimit={1}>{`${d.model} · ${d.isOnline ? "在线" : "离线"}`}</Text>
              </VStack>
            </HStack>
          ))}
        </Section>

        <Section header={<Text>小组件</Text>} footer={<Text>{`米家 v${APP_VERSION} · 建议刷新间隔 10 分钟 · 支持透明背景`}</Text>}>
          <HStack spacing={8}>
            <Button title="立即刷新数据" buttonStyle="bordered" controlSize="mini" action={refreshNow} />
            <Spacer />
            <Button title="小号预览" buttonStyle="bordered" controlSize="mini" action={() => preview("systemSmall")} />
            <Button title="中号预览" buttonStyle="bordered" controlSize="mini" action={() => preview("systemMedium")} />
          </HStack>
        </Section>

        <Section
          header={<Text>高级</Text>}
          footer={<Text>{`跳转链接默认 ${DEFAULT_DEEPLINK_TPL}（来自 Xiaomi Miot Auto）。米家没有公开文档，新版米家如不认可改格式，占位符 {did} {model} {uid} {server}。`}</Text>}
        >
          <HStack spacing={8} alignment="center">
            <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font={14} foregroundStyle={C_TITLE}>跳转链接格式</Text>
              <Text font={11} foregroundStyle={C_SUB} lineLimit={2}>{getDeepLinkTemplate() || "默认"}</Text>
            </VStack>
            <Button title="修改" buttonStyle="bordered" controlSize="mini" action={editDeepLinkTpl} />
            <Button title="测试跳转" buttonStyle="bordered" controlSize="mini" action={testDeepLink} />
          </HStack>
          <HStack spacing={8} alignment="center">
            <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font={14} foregroundStyle={C_TITLE}>小号小组件点按</Text>
              <Text font={11} foregroundStyle={C_SUB} lineLimit={1}>{getSmallTapMode() === "open" ? "整块跳转米家" : "圆钮开关设备"}</Text>
            </VStack>
            <Button title="选择" buttonStyle="bordered" controlSize="mini" action={chooseSmallTap} />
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