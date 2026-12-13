import { getDashboardLanguage, localize } from "../utils/localization"
import {
  Button,
  Divider,
  Form,
  HStack,
  Image,
  NavigationStack,
  Picker,
  ProgressView,
  Section,
  Text,
  useEffect,
  useRef,
  useState,
  VStack,
} from "scripting"
import {
  beginDeviceOrPollLogin,
  clearPendingDeviceLogin,
  loadPendingDeviceLogin,
  pollDeviceOrPollLogin,
  savePendingDeviceLogin,
} from "../services/provider_auth"
import {
  ProviderCredentialEnvelope,
  ProviderId,
  ProviderLoginSession,
} from "../models/types"
import type { KiroSocialProvider } from "../providers/kiro_core"
import { getProviderMeta } from "../utils/providers_catalog"
import { ProviderCardBackground } from "./ProviderCardBackground"
import { ProviderIconView } from "./ProviderIconView"
import {
  adaptiveProminentButtonStyle,
  adaptiveSecondaryButtonStyle,
} from "../utils/theme"

/**
 * 设备码登录（Codex / Kiro 共用）
 * - 明文显示并可复制 verification URL 与 userCode
 * - 「打开浏览器」用 Safari.openURL 交给系统默认浏览器（不使用 App 内浏览器）
 * - 前台按 interval 自动轮询（处理 slow_down / 过期 / 取消）
 * - 会话持久化到 Storage：切到浏览器后脚本被挂起，回来重新进入本页会自动恢复轮询
 */
export function DeviceCodeLoginSheet(props: {
  provider: ProviderId
  region?: string
  /** 会话归属，用于持久化恢复：新增账号用 "add"，重新授权用 "reauth:<accountId>" */
  context?: string
  embedded?: boolean
  navigationTransition?: { type: "zoom"; sourceID: string | number; namespace: any }
  onCancel: () => void
  onCompleted: (envelope: ProviderCredentialEnvelope) => void
}) {
  const { provider, onCancel, onCompleted } = props
  const context = props.context ?? "add"
  const meta = getProviderMeta(provider)
  const isKiro = provider === "kiro"
  const isEnglish = getDashboardLanguage() === "en"
  const [kiroProvider, setKiroProvider] = useState<KiroSocialProvider>("Google")
  const [session, setSession] = useState<ProviderLoginSession | null>(null)
  const [statusText, setStatusText] = useState<string>(isKiro ? "选择登录方式后申请设备码" : "正在申请授权会话…")
  const [isRequesting, setIsRequesting] = useState<boolean>(false)
  const [isPolling, setIsPolling] = useState<boolean>(false)
  const [autoPolling, setAutoPolling] = useState<boolean>(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  const timerRef = useRef<number | null>(null)
  const aliveRef = useRef<boolean>(true)
  const sessionRef = useRef<ProviderLoginSession | null>(null)
  const pollingRef = useRef<boolean>(false)
  const doneRef = useRef<boolean>(false)

  const stopTimer = () => {
    if (timerRef.current != null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const applySession = (s: ProviderLoginSession | null) => {
    sessionRef.current = s
    setSession(s)
  }

  const scheduleNext = (seconds: number) => {
    stopTimer()
    if (!aliveRef.current || doneRef.current) return
    timerRef.current = setTimeout(() => {
      void pollOnce(true)
    }, Math.max(1, seconds) * 1000)
  }

  const pollOnce = async (fromTimer: boolean) => {
    const active = sessionRef.current
    if (!active || pollingRef.current || doneRef.current) return
    pollingRef.current = true
    setIsPolling(true)
    if (!fromTimer) setErrorText(null)
    try {
      const progress = await pollDeviceOrPollLogin(active)
      if (!aliveRef.current) return
      if (progress.status === "completed") {
        doneRef.current = true
        stopTimer()
        clearPendingDeviceLogin(provider, context)
        setAutoPolling(false)
        onCompleted(JSON.parse(progress.credential) as ProviderCredentialEnvelope)
        return
      }
      if (progress.retryAfter > active.pollingInterval) {
        // slow_down：放慢并持久化新间隔
        const slowed = { ...active, pollingInterval: progress.retryAfter }
        applySession(slowed)
        savePendingDeviceLogin(slowed, context)
      }
      setStatusText("等待你在浏览器中输入授权码并确认…")
      setAutoPolling(true)
      scheduleNext(progress.retryAfter)
    } catch (err) {
      if (!aliveRef.current) return
      const msg = err instanceof Error ? err.message : "验证授权状态失败"
      const fatal = /过期|超时|无效|拒绝|expired|invalid|denied/i.test(msg)
      setErrorText(msg)
      if (fatal) {
        stopTimer()
        setAutoPolling(false)
        clearPendingDeviceLogin(provider, context)
        applySession(null)
        setStatusText("授权会话已结束，请重新申请设备码")
      } else {
        // 网络抖动等瞬时错误：继续按间隔重试
        scheduleNext(active.pollingInterval)
      }
    } finally {
      pollingRef.current = false
      if (aliveRef.current) setIsPolling(false)
    }
  }

  const requestSession = async () => {
    if (isRequesting) return
    setIsRequesting(true)
    setErrorText(null)
    stopTimer()
    try {
      const created = await beginDeviceOrPollLogin(provider, UUID.string(), {
        kiroLoginProvider: kiroProvider,
      })
      if (!aliveRef.current) return
      applySession(created)
      savePendingDeviceLogin(created, context)
      setStatusText("已生成设备授权码：复制授权码，在任意浏览器打开下方网址完成授权")
      scheduleNext(created.pollingInterval)
      setAutoPolling(true)
    } catch (err) {
      if (!aliveRef.current) return
      setErrorText(err instanceof Error ? err.message : "发起授权失败")
    } finally {
      if (aliveRef.current) setIsRequesting(false)
    }
  }

  useEffect(() => {
    aliveRef.current = true
    // 进入页面：优先恢复未完成的会话
    const pending = loadPendingDeviceLogin(provider, context)
    if (pending) {
      applySession(pending)
      if (pending.metadata.loginProvider === "Github") setKiroProvider("Github")
      setStatusText("已恢复上次未完成的授权，正在继续检测…")
      void pollOnce(false)
    } else if (!isKiro) {
      void requestSession()
    }
    return () => {
      aliveRef.current = false
      stopTimer()
    }
  }, [provider, context])

  const handleCancel = () => {
    stopTimer()
    doneRef.current = true
    clearPendingDeviceLogin(provider, context)
    onCancel()
  }

  const copy = async (text: string, label: string) => {
    await Pasteboard.setString(text)
    HapticFeedback.lightImpact()
    setStatusText(`已复制${label}`)
  }

  const handleOpenBrowser = async () => {
    const s = sessionRef.current
    if (!s?.authorizationURL) return
    if (s.userCode) await Pasteboard.setString(s.userCode)
    const opened = await Safari.openURL(s.authorizationURL)
    if (!opened) setErrorText("无法打开系统浏览器，请复制网址手动打开")
    else setStatusText("授权码已复制。完成授权后回到 Scripting，本页会自动继续检测")
  }

  const verificationText = session
    ? session.metadata.verificationUri && session.metadata.verificationUri !== session.authorizationURL
      ? session.metadata.verificationUri
      : session.authorizationURL
    : ""

  const buttonRow = (icon: string, title: string, style: "primary" | "secondary", action: () => void, disabled?: boolean) => (
    <Button
      buttonStyle={style === "primary" ? adaptiveProminentButtonStyle() : adaptiveSecondaryButtonStyle()}
      frame={{ maxWidth: "infinity", alignment: "center" }}
      disabled={disabled}
      action={action}
    >
      <HStack frame={{ maxWidth: "infinity", alignment: "center" }} alignment="center" spacing={6} padding={{ vertical: 4 }}>
        <Image systemName={icon} font="subheadline" />
        <Text font="subheadline" fontWeight={style === "primary" ? "semibold" : "medium"} lineLimit={isEnglish ? undefined : 1} multilineTextAlignment="center">
          {localize(title)}
        </Text>
      </HStack>
    </Button>
  )

  const content = (
    <Form
      tint="systemIndigo"
      navigationTransition={props.navigationTransition}
      navigationTitle={localize(`${meta.displayName} 设备码授权`)}
      navigationBarTitleDisplayMode="inline"
      toolbar={{
        cancellationAction: props.embedded ? undefined : (
          <Button title={localize("取消")} action={handleCancel} />
        ),
      }}
    >
      <Section>
        <HStack alignment="center" spacing={10} listRowInsets={0} padding={12}
          listRowBackground={<ProviderCardBackground provider={provider} />}>
          <ProviderIconView provider={provider} size={46} />
          <VStack alignment="leading" spacing={2}>
            <Text font="title3" fontWeight="semibold">{localize(meta.displayName)}</Text>
            <Text font="caption" foregroundStyle="secondaryLabel">{localize(statusText)}</Text>
          </VStack>
        </HStack>
      </Section>

      {isKiro && !session ? (
        <Section header={<Text>{localize("登录方式")}</Text>}
          footer={<Text>{localize("仅支持 Google / GitHub 社交账号设备码登录（不支持 Builder ID / IAM Identity Center）")}</Text>}>
          <Picker title={localize("账号类型")} value={kiroProvider} onChanged={(v: string) => setKiroProvider(v === "Github" ? "Github" : "Google")}>
            <Text tag="Google">Google</Text>
            <Text tag="Github">GitHub</Text>
          </Picker>
          {buttonRow("qrcode.viewfinder", isRequesting ? "正在申请设备码…" : "申请设备码", "primary", () => void requestSession(), isRequesting)}
        </Section>
      ) : null}

      {session ? (
        <Section header={<Text>{localize("设备授权码与验证网址")}</Text>}
          footer={<Text>{localize("可在任意设备的任意浏览器打开网址并输入授权码。切换应用后脚本可能暂停，回到本页会自动恢复检测。")}</Text>}>
          <VStack alignment="leading" spacing={10} listRowSeparator="hidden" frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <VStack spacing={5} padding={{ vertical: 8 }} frame={{ maxWidth: "infinity" }}>
              <Text font="caption" foregroundStyle="secondaryLabel">{localize("设备授权码")}</Text>
              <Text font="title" fontWeight="semibold" monospaced={true} foregroundStyle="label"
                multilineTextAlignment="center" textSelection={true}
                fixedSize={{ horizontal: false, vertical: true }}>
                {session.userCode ?? ""}
              </Text>
            </VStack>
            <VStack spacing={4} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font="caption" foregroundStyle="secondaryLabel">{localize("验证网址")}</Text>
              <Text font="footnote" monospaced={true} textSelection={true}
                fixedSize={{ horizontal: false, vertical: true }}>
                {verificationText}
              </Text>
            </VStack>
            <Divider />
            <HStack spacing={8}>
              {buttonRow("doc.on.doc", "复制授权码", "secondary", () => void copy(session.userCode ?? "", "授权码"))}
              {buttonRow("link", "复制网址", "secondary", () => void copy(session.authorizationURL, "网址"))}
            </HStack>
            {buttonRow("safari", "打开浏览器", "primary", () => void handleOpenBrowser())}
            <Divider />
            {autoPolling ? (
              <HStack spacing={8}>
                <ProgressView progressViewStyle="circular" />
                <Text font="caption" foregroundStyle="secondaryLabel">
                  {localize(`自动检测中（每 ${Math.round(session.pollingInterval)} 秒）`)}
                </Text>
              </HStack>
            ) : null}
            {buttonRow("checkmark.seal.fill", isPolling ? "正在核对授权结果…" : "已完成授权，立即验证", "secondary", () => void pollOnce(false), isPolling)}
            {buttonRow("arrow.clockwise", "重新申请设备码", "secondary", () => {
              clearPendingDeviceLogin(provider, context)
              stopTimer()
              setAutoPolling(false)
              applySession(null)
              if (!isKiro) void requestSession()
            }, isRequesting)}
          </VStack>
        </Section>
      ) : !isKiro ? (
        <Section>
          <HStack spacing={10}>
            <ProgressView progressViewStyle="circular" />
            <Text foregroundStyle="secondaryLabel">{localize(statusText)}</Text>
          </HStack>
        </Section>
      ) : null}

      {errorText ? (
        <Section header={<Text>{localize("错误详情")}</Text>}>
          <Text foregroundStyle="systemRed">{localize(errorText)}</Text>
        </Section>
      ) : null}
    </Form>
  )

  if (props.embedded) return content
  return <NavigationStack>{content}</NavigationStack>
}
