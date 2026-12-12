// ============================================================
// 米家小组件 · 设置页
// 登录（账号密码 / 扫码）→ 勾选设备（最多 4 个、排序、改名）
// 凭据存 Keychain，选择存 Storage（mj_ 前缀），不保存密码
// ============================================================

import {
  AbortController, Button, HStack, Image, List, Navigation, NavigationStack, QRImage, Script,
  Section, Spacer, Text, VStack, Widget, useEffect, useRef, useState,
} from "scripting"
import {
  clearAuth, completeQrLogin, createQrSession, getAuth, getCountry, hasAuth,
  loginWithPassword, runQrPollLoop, setCountry, QrSession,
} from "./mi_cloud"
import {
  MAX_SELECTED, getCachedDevices, getSelected, refreshDeviceList, refreshMijiaData,
  saveSelected, SelectedDevice,
} from "./mijia"
import { resolveMapping } from "./miot_spec"

const APP_VERSION = "1.0.1"
const C_TITLE = { light: "#111827", dark: "#F9FAFB" } as any
const C_SUB = { light: "#6B7280", dark: "#9CA3AF" } as any
const C_GREEN = { light: "#10B981", dark: "#5CE0A8" } as any

// ── 扫码登录页 ──

const QR_HINT = "请用 米家 App「我的 → 扫一扫」或小米账号扫码"
const QR_EXPIRED = "二维码已过期，请点「刷新二维码」"

/** 旧版 Scripting 若没有 AbortController，退化为只靠 generation token 丢弃旧轮询 */
function newAbort(): AbortController | null {
  try { return new AbortController() } catch { return null }
}

function QrLoginView({ session: initial }: { session: QrSession }) {
  const dismiss = Navigation.useDismiss()
  const [session, setSession] = useState<QrSession>(initial)
  const [status, setStatus] = useState(QR_HINT)
  const [expired, setExpired] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [completing, setCompleting] = useState(false)
  // generation token：每次刷新 / 关闭页面 +1，旧轮询看到 gen 变化即丢弃结果
  const gen = useRef(0)
  const abort = useRef<AbortController | null>(null)

  function stopPolling() {
    gen.current += 1
    const c = abort.current
    abort.current = null
    if (c) { try { c.abort() } catch {} }
  }

  function startPolling(s: QrSession) {
    stopPolling()
    const my = gen.current
    const ctrl = newAbort()
    abort.current = ctrl
    const isCurrent = () => gen.current === my
    setExpired(false)
    setStatus(QR_HINT)
    ;(async () => {
      const out = await runQrPollLoop(s, {
        isCurrent,
        signal: ctrl ? ctrl.signal : undefined,
        onStatus: (t) => { if (isCurrent()) setStatus(t) },
      })
      if (!isCurrent()) return
      if (out.kind === "expired") {
        setExpired(true)
        setStatus(QR_EXPIRED)
        return
      }
      if (out.kind !== "success") return
      setCompleting(true)
      setStatus("已确认，正在登录…")
      let ok = false
      try { ok = await completeQrLogin(out.result) } catch {}
      if (!isCurrent()) return
      if (ok) {
        stopPolling()
        dismiss({ ok: true })
        return
      }
      setCompleting(false)
      setExpired(true)
      setStatus("登录确认失败，请点「刷新二维码」重试")
    })()
  }

  async function refreshQr() {
    if (refreshing || completing) return
    stopPolling()
    const my = gen.current
    setRefreshing(true)
    setExpired(false)
    setStatus("正在获取新二维码…")
    try {
      const s = await createQrSession()
      // 等待期间页面已关闭或又点了一次刷新：丢弃这次结果
      if (gen.current !== my) return
      setSession(s)
      startPolling(s)
    } catch (e: any) {
      if (gen.current !== my) return
      setExpired(true)
      setStatus(`获取二维码失败：${e?.message || e}，请重试`)
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    startPolling(initial)
    return () => stopPolling()
  }, [])

  return (
    <NavigationStack>
      <VStack spacing={16} alignment="center" padding={24} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
        <Text font={17} fontWeight="bold" foregroundStyle={C_TITLE}>扫码登录小米账号</Text>
        <QRImage key={session.lp} data={session.loginUrl} size={220} />
        <Text font={13} foregroundStyle={expired ? C_SUB : C_GREEN} multilineTextAlignment="center">{status}</Text>
        <Button
          title={refreshing ? "正在刷新…" : "刷新二维码"}
          buttonStyle={expired ? "borderedProminent" : "bordered"}
          disabled={refreshing || completing}
          action={refreshQr}
        />
        <Text font={11.5} foregroundStyle={C_SUB} multilineTextAlignment="center">
          二维码失效或扫不出来时点「刷新二维码」。扫码后在手机上确认登录。{"\n"}凭据只存本机 Keychain，不保存密码。
        </Text>
        <Button title="取消" role="cancel" buttonStyle="bordered" action={() => { stopPolling(); dismiss({ ok: false }) }} />
      </VStack>
    </NavigationStack>
  )
}

// ── 设置页 ──

export default function ConfigView() {
  const dismiss = Navigation.useDismiss()
  const [, setRev] = useState(0)
  const reload = () => setRev((v) => v + 1)
  const [busy, setBusy] = useState(false)

  const auth = getAuth()
  const selected = getSelected()
  const devices = getCachedDevices()

  async function afterLogin() {
    setBusy(true)
    try {
      await refreshDeviceList().catch(() => null)
      for (const s of getSelected()) {
        await resolveMapping(s.did, s.model).catch(() => null)
      }
      await refreshMijiaData().catch(() => null)
      Widget.reloadAll()
    } finally {
      setBusy(false)
      reload()
    }
  }

  async function doQrLogin(): Promise<boolean> {
    try {
      const session = await createQrSession()
      const result: any = await Navigation.present(<QrLoginView session={session} />)
      if (result?.ok) {
        await afterLogin()
        await Dialog.alert("✓ 登录成功！已拉取设备列表，请在下方勾选要显示的设备。")
        return true
      }
      return false
    } catch (e: any) {
      await Dialog.alert(`扫码登录失败：${e?.message || e}`)
      return false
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
      if (r.needQr) {
        const go = await Dialog.confirm("此账号需要身份验证（验证码 / 两步验证）。\n改用扫码登录？")
        if (go) await doQrLogin()
        return
      }
      await Dialog.alert(r.error || "登录失败")
    } finally {
      setBusy(false)
      reload()
    }
  }

  async function doLogout() {
    const ok = await Dialog.confirm("确定退出登录？将清除本机保存的凭据（设备选择保留）。")
    if (!ok) return
    clearAuth()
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
      list.push({ did: d.did, name: d.name, model: d.model })
      resolveMapping(d.did, d.model).catch(() => null)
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
            1. 登录小米账号（密码登录遇到验证码时改用扫码）。{"\n"}
            2. 拉取设备列表，勾选最多 4 个设备，可排序、改名。{"\n"}
            3. 桌面添加 Scripting 小组件 → Script 选「米家」。中号显示传感器 + 开关磁贴，点按磁贴即可开关；小号为简化版。
          </Text>
        </Section>

        <Section
          header={<Text>小米账号</Text>}
          footer={<Text>凭据（serviceToken / ssecurity / userId）只存本机 Keychain，不保存密码。当前区域：{getCountry()}</Text>}
        >
          <HStack spacing={10} alignment="center">
            <Image systemName="circle.fill" font={{ name: "system", size: 8 }} foregroundStyle={auth ? C_GREEN : "#F59E0B"} />
            <Text font={14} fontWeight="medium" foregroundStyle={C_TITLE}>{auth ? `已登录 · ${auth.userId}` : "未登录"}</Text>
            <Spacer />
            {busy ? <Text font={12} foregroundStyle={C_SUB}>处理中…</Text> : null}
          </HStack>
          <HStack spacing={8}>
            {auth ? (
              <Button title="退出登录" role="destructive" buttonStyle="bordered" controlSize="mini" action={doLogout} />
            ) : (
              <VStack spacing={8}>
                <Button title="账号密码登录" buttonStyle="bordered" controlSize="mini" action={doPasswordLogin} />
                <Button title="扫码登录（推荐）" buttonStyle="bordered" controlSize="mini" action={doQrLogin} />
              </VStack>
            )}
            <Spacer />
            <Button title="区域" buttonStyle="bordered" controlSize="mini" action={changeCountry} />
          </HStack>
        </Section>

        <Section
          header={<Text>{`设备选择（${selected.length}/${MAX_SELECTED}）`}</Text>}
          footer={<Text>第一个温湿度传感器显示在顶部一行；其余设备显示为磁贴。蓝牙温湿度计读不到 miotspec 时自动用云端事件兜底。</Text>}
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
      </List>
    </NavigationStack>
  )
}

async function run() {
  await Navigation.present(<ConfigView />)
  Script.exit()
}

run()