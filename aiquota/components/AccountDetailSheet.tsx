import { getDashboardLanguage, localize } from "../utils/localization"
import {
  Button,
  EmptyView,
  Form,
  HStack,
  Image,
  Label,
  LabeledContent,
  NavigationStack,
  Section,
  SecureField,
  Spacer,
  Text,
  TextField,
  Toggle,
  useEffect,
  useState,
  VirtualNode,
  VStack,
  ZStack,
} from "scripting"
import {
  AccountQuotaState,
  ProviderCredentialEnvelope,
  ProviderId,
  SubscriptionAccount,
} from "../models/types"
import { supportsDeviceLogin } from "../services/provider_auth"
import {
  buildCredentialEnvelope,
  computeCredentialFingerprint,
  generateAccountKeychainKey,
  loadEnvelopeFromKeychain,
  loadStoredAccounts,
  normalizeGatewayServerAddress,
  removeEnvelopeFromKeychain,
  saveEnvelopeToKeychain,
} from "../utils/credential_store"
import { getProviderMeta, localizeAccountName } from "../utils/providers_catalog"
import {
  adaptiveProminentButtonStyle,
  adaptiveSecondaryButtonStyle,
  computeAccountOverallQuota,
  loginMethodBadgeText,
  routeCategoryTitle,
} from "../utils/theme"
import { ProviderWidgetPreviewSection, ProviderWidgetStyleSection, useProviderWidgetStyleDraft } from "./ProviderWidgetStyleSection"
import type { WidgetStyleSelection } from "../utils/widget_progress_style"
import { AccountDetailQuotaSection } from "./AccountDetailQuotaSection"
import { ProviderCardBackground } from "./ProviderCardBackground"
import { ProviderIconView } from "./ProviderIconView"
import { DeviceCodeLoginSheet } from "./DeviceCodeLoginSheet"
import { Sub2APIUserKeyListSection } from "./Sub2APIUserKeyListSection"
import { loginSub2APIUser } from "../providers/sub2api_user"
import { formatMoney } from "../utils/quota_formatting"
import { formatCompactTokenCount } from "../utils/token_format"


function getDemoApiKey(provider: ProviderId): string {
  switch (provider) {
    case "newAPI":
      return "demo-newapi-gateway-sample-token"
    case "sub2api":
      return "demo-sub2api-gateway-sample-token"
    case "sub2apiUser":
      return "demo-sub2api-user-sample-jwt"
    case "alibabaTokenPlan":
      return "demo-accesskey-id:demo-accesskey-secret"
    default:
      return "demo-mock-oauth-sample-token"
  }
}

function maskApiKey(key: string): string {
  const trimmed = key.trim()
  if (!trimmed) return "••••••••"
  if (trimmed.length <= 8) {
    return "••••••••"
  }
  if (trimmed.length <= 16) {
    return `${trimmed.slice(0, 3)}••••••••${trimmed.slice(-3)}`
  }
  const prefix = trimmed.slice(0, 4)
  const suffix = trimmed.slice(-4)
  return `${prefix}${"•".repeat(12)}${suffix}`
}

/**
 * 包装 Form / List 内的居中操作按钮行：
 * SwiftUI Form 在计算行分割线（listRowSeparatorLeading）时，默认会依据行内首个文字／内容元素的 leading 对齐。
 * 居中按钮若未在行首提供 leading 锚点，会导致分割线从屏幕中央甚至按钮文字处才开始绘制（左侧缺失一半）。
 * 通过 ZStack leading 对齐并在行首放置尺寸为 0 的隐式锚点，使分割线恢复与表单标准间距一致的完整显示。
 */
function FormActionButtonRow(props: { children: VirtualNode }): JSX.Element {
  return (
    <ZStack
      alignment="leading"
      frame={{ maxWidth: "infinity" }}
      alignmentGuide={{ alignment: "leading", value: 0 }}
    >
      <Text font="subheadline" opacity={0} frame={{ width: 0, height: 0 }}>
        {" "}
      </Text>
      {props.children}
    </ZStack>
  )
}

export function AccountDetailSheet(props: {
  account: SubscriptionAccount
  state: AccountQuotaState
  isDemoMode: boolean
  animationsEnabled: boolean
  embedded?: boolean
  zoomNamespace?: any
  navigationTransition?: { type: "zoom"; sourceID: string | number; namespace: any }
  onClose: () => void
  onUpdateAccount: (
    updated: SubscriptionAccount,
    newEnvelope?: ProviderCredentialEnvelope,
    widgetStyle?: WidgetStyleSelection,
  ) => void
  onDeleteAccount: (accountId: string) => void
  onRefreshAccount: (account: SubscriptionAccount) => void
}) {
  const {
    account,
    state,
    isDemoMode,
    onClose,
    onUpdateAccount,
    onDeleteAccount,
    onRefreshAccount,
  } = props

  const widgetStyle = useProviderWidgetStyleDraft(account.provider)
  const isEnglish = getDashboardLanguage() === "en"
  const meta = getProviderMeta(account.provider)
  const existingEnvelope = !isDemoMode
    ? loadEnvelopeFromKeychain(
        account.credentialKeychainKey,
        account.preferssynchronizableKeychain
      )
    : null

  const isSessionAccount = meta.credentialKind === "session"
  const isApiKeyAccount =
    !isSessionAccount &&
    (meta.credentialKind === "apiKey" ||
      meta.loginMethod === "apiKey" ||
      meta.routeCategory === "direct_api" ||
      meta.routeCategory === "gateway" ||
      (existingEnvelope && existingEnvelope.kind === "apiKey"))

  const apiKeyToDisplay =
    existingEnvelope?.accessToken ||
    (isDemoMode && isApiKeyAccount ? getDemoApiKey(account.provider) : "")

  const [displayName, setDisplayName] = useState<string>(account.displayName)
  const [widgetOrder, setWidgetOrder] = useState<string>(
    account.widgetOrder !== undefined ? String(account.widgetOrder) : ""
  )
  const [isEnabled, setIsEnabled] = useState<boolean>(account.isEnabled)
  const [serverAddress, setServerAddress] = useState<string>(
    account.serverAddress ?? existingEnvelope?.metadata.serverAddress ?? ""
  )
  const [newCredentialInput, setNewCredentialInput] = useState<string>("")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isDeleteConfirmPresented, setIsDeleteConfirmPresented] =
    useState<boolean>(false)
  const [isDeviceLoginPresented, setIsDeviceLoginPresented] =
    useState<boolean>(false)
  const [isApiKeyRevealed, setIsApiKeyRevealed] = useState<boolean>(false)
  const [isToastPresented, setIsToastPresented] = useState<boolean>(false)
  const [toastMessage, setToastMessage] = useState<string>(
    "已复制 API 凭据到剪贴板"
  )
  // sub2api 站长账号（session 凭据）：邮箱 + 密码重新登录
  const [reloginEmail, setReloginEmail] = useState<string>(
    existingEnvelope?.metadata.email ?? ""
  )
  const [reloginPassword, setReloginPassword] = useState<string>("")
  const [isReloginBusy, setIsReloginBusy] = useState<boolean>(false)

  // 当切换查看不同账号时，立即同步表单字段，防止沿用上一个查看过的账号名称（如 Cursor）
  useEffect(() => {
    setDisplayName(account.displayName)
    setWidgetOrder(account.widgetOrder !== undefined ? String(account.widgetOrder) : "")
    setIsEnabled(account.isEnabled)
    setServerAddress(
      account.serverAddress ?? existingEnvelope?.metadata.serverAddress ?? ""
    )
    setNewCredentialInput("")
    setErrorMessage(null)
    setIsDeleteConfirmPresented(false)
    setIsApiKeyRevealed(false)
    setIsToastPresented(false)
    setIsDeviceLoginPresented(false)
    setReloginEmail(
      loadEnvelopeFromKeychain(account.credentialKeychainKey, account.preferssynchronizableKeychain)?.metadata.email ?? ""
    )
    setReloginPassword("")
    setIsReloginBusy(false)
  }, [account.id, account.displayName, account.widgetOrder, account.isEnabled, account.serverAddress])

  const handleCopyApiKey = async () => {
    if (!apiKeyToDisplay) return
    await Pasteboard.setString(apiKeyToDisplay)
    HapticFeedback.lightImpact()
    setToastMessage("已复制 API 凭据到剪贴板")
    setIsToastPresented(true)
    setTimeout(() => {
      setIsToastPresented(false)
    }, 2000)
  }

  const handleImportFromKeychain = async () => {
    try {
      const picked = await Keychain.pick({
        title: localize("从钥匙串导入"),
        prompt: localize(`选择要更新到 ${meta.displayName} 的新凭据或 API 密钥`),
      })
      if (!picked || !picked.trim()) return
      const trimmed = picked.trim()

      try {
        const parsed = JSON.parse(trimmed) as Partial<ProviderCredentialEnvelope>
        if (
          parsed &&
          typeof parsed.accessToken === "string" &&
          parsed.accessToken.trim()
        ) {
          setNewCredentialInput(parsed.accessToken.trim())
          if (parsed.metadata?.serverAddress && meta.requiresGatewayAddress) {
            setServerAddress(parsed.metadata.serverAddress)
          }
          HapticFeedback.notificationSuccess()
          setToastMessage("已从钥匙串导入新凭证")
          setIsToastPresented(true)
          setTimeout(() => setIsToastPresented(false), 2000)
          setErrorMessage(null)
          return
        }
      } catch {
        // 非 JSON
      }

      setNewCredentialInput(trimmed)
      HapticFeedback.notificationSuccess()
      setToastMessage("已从钥匙串导入新凭证")
      setIsToastPresented(true)
      setTimeout(() => setIsToastPresented(false), 2000)
      setErrorMessage(null)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "从钥匙串导入失败")
      HapticFeedback.notificationError()
    }
  }

  const snapshot =
    state.type === "loaded"
      ? state.snapshot
      : state.type === "idle"
        ? undefined
        : state.previous

  const overall = computeAccountOverallQuota(snapshot)
  const usageSummary = snapshot?.usageSummary

  const fingerprintPreview =
    existingEnvelope?.metadata.sourceCredentialFingerprint?.slice(0, 16) ??
    snapshot?.sourceCredentialFingerprint?.slice(0, 16) ??
    localize("未生成")

  const handleSaveChanges = () => {
    try {
      setErrorMessage(null)
      let updatedEnvelope: ProviderCredentialEnvelope | undefined

      if (!isDemoMode && newCredentialInput.trim()) {
        updatedEnvelope = buildCredentialEnvelope({
          provider: account.provider,
          rawInput: newCredentialInput.trim(),
          serverAddress: meta.requiresGatewayAddress ? serverAddress : undefined,
          region: existingEnvelope?.metadata.region,
        })
      } else if (!isDemoMode && meta.requiresGatewayAddress) {
        const nextAddress = normalizeGatewayServerAddress(serverAddress)
        if (nextAddress !== existingEnvelope?.metadata.serverAddress) {
          if (!existingEnvelope) throw new Error("原登录凭据不可读取，请先重新登录")
          updatedEnvelope = {
            ...existingEnvelope,
            metadata: { ...existingEnvelope.metadata, serverAddress: nextAddress },
          }
          updatedEnvelope.metadata.sourceCredentialFingerprint =
            computeCredentialFingerprint(updatedEnvelope)
        }
      }

      const existingAccounts = loadStoredAccounts()
      const newDisplayName = displayName.trim() || meta.displayName
      const activeEnvelope = updatedEnvelope || existingEnvelope

      let targetKey = account.credentialKeychainKey
      if (!isDemoMode) {
        targetKey = generateAccountKeychainKey({
          provider: account.provider,
          accountId: account.id,
          displayName: newDisplayName,
          envelope: activeEnvelope || undefined,
          existingAccounts,
        })

        if (targetKey !== account.credentialKeychainKey) {
          if (!activeEnvelope) throw new Error("原登录凭据不可读取，请先重新登录")
          if (!saveEnvelopeToKeychain(targetKey, activeEnvelope, account.preferssynchronizableKeychain) ||
            Keychain.get(targetKey, { synchronizable: account.preferssynchronizableKeychain }) !== JSON.stringify(activeEnvelope)) {
            throw new Error("新账号凭据写入失败，原登录凭据已保留")
          }
        } else if (updatedEnvelope) {
          if (!saveEnvelopeToKeychain(targetKey, updatedEnvelope, account.preferssynchronizableKeychain) ||
            Keychain.get(targetKey, { synchronizable: account.preferssynchronizableKeychain }) !== JSON.stringify(updatedEnvelope)) {
            throw new Error("登录凭据写入失败，请重试")
          }
        }
      }

      const parsedOrder = widgetOrder.trim() ? parseInt(widgetOrder.trim(), 10) : undefined
      const updatedAccount: SubscriptionAccount = {
        ...account,
        displayName: newDisplayName,
        credentialKeychainKey: targetKey,
        isEnabled,
        serverAddress: meta.requiresGatewayAddress
          ? activeEnvelope?.metadata.serverAddress
          : account.serverAddress,
        widgetOrder: parsedOrder !== undefined && !isNaN(parsedOrder) && parsedOrder > 0 ? parsedOrder : undefined,
      }

      onUpdateAccount(updatedAccount, updatedEnvelope, widgetStyle.change)
      if (!isDemoMode) {
        if (targetKey !== account.credentialKeychainKey) {
          removeEnvelopeFromKeychain(account.credentialKeychainKey, account.preferssynchronizableKeychain)
        }
      }
      HapticFeedback.notificationSuccess()
      onClose()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "保存修改失败")
      HapticFeedback.notificationError()
    }
  }

  const supportsDeviceOrPollFlow = supportsDeviceLogin(account.provider)

  /** session 凭据（sub2api 站长账号）用邮箱 + 密码重新登录并覆盖钥匙串凭据 */
  const handlePasswordRelogin = async () => {
    try {
      setErrorMessage(null)
      const email = reloginEmail.trim()
      const password = reloginPassword || existingEnvelope?.metadata.password || ""
      if (!email) throw new Error("请输入站长账号邮箱")
      if (!password) throw new Error("请输入站长账号密码")
      const base = serverAddress.trim() || existingEnvelope?.metadata.serverAddress || ""
      setIsReloginBusy(true)
      const result = await loginSub2APIUser(base, email, password)
      setIsReloginBusy(false)
      handleEnvelopeUpdated(result.envelope)
    } catch (err) {
      setIsReloginBusy(false)
      setErrorMessage(err instanceof Error ? err.message : "重新登录失败")
      HapticFeedback.notificationError()
    }
  }

  const handleEnvelopeUpdated = (newEnvelope: ProviderCredentialEnvelope) => {
    if (!saveEnvelopeToKeychain(
      account.credentialKeychainKey,
      newEnvelope,
      account.preferssynchronizableKeychain
    ) || Keychain.get(account.credentialKeychainKey, { synchronizable: account.preferssynchronizableKeychain }) !== JSON.stringify(newEnvelope)) {
      setErrorMessage("登录凭据写入失败，请重试")
      HapticFeedback.notificationError()
      return
    }
    try {
      onUpdateAccount(account, newEnvelope, widgetStyle.change)
      HapticFeedback.notificationSuccess()
      onClose()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "保存修改失败")
      HapticFeedback.notificationError()
    }
  }

  const formContent = (
    <Form
      tint="systemIndigo"
      navigationTitle={localize("账号详情与设置")}
      navigationBarTitleDisplayMode="inline"
      navigationTransition={props.navigationTransition}
      toast={{
        isPresented: isToastPresented,
        onChanged: setIsToastPresented,
        message: localize(toastMessage),
        duration: 2,
        position: "bottom",
      }}
      toolbar={{
        cancellationAction: props.embedded ? undefined : <Button title={localize("关闭")} action={onClose} />,
        confirmationAction: (
          <Button title={localize("保存")} action={handleSaveChanges} />
        ),
      }}
      confirmationDialog={{
        title: localize(`确认删除「${localizeAccountName(account.provider, account.displayName)}」？`),
        titleVisibility: "visible",
        isPresented: isDeleteConfirmPresented,
        onChanged: setIsDeleteConfirmPresented,
        message: <Text>{localize("删除后将同时清除钥匙串中的凭证与本地缓存快照。")}</Text>,
        actions: (
          <Button
            title={localize("删除账号")}
            role="destructive"
            action={() => {
              setIsDeleteConfirmPresented(false)
              onDeleteAccount(account.id)
              onClose()
            }}
          />
        ),
      }}
      navigationDestination={
        props.embedded
          ? {
              isPresented: isDeviceLoginPresented,
              onChanged: setIsDeviceLoginPresented,
              content: (
                <DeviceCodeLoginSheet
                  provider={account.provider}
                  context={`reauth:${account.id}`}
                  region={existingEnvelope?.metadata.region}
                  embedded={true}
                  navigationTransition={
                    props.zoomNamespace
                      ? {
                          type: "zoom",
                          sourceID: `account-reauth-${account.id}`,
                          namespace: props.zoomNamespace,
                        }
                      : undefined
                  }
                  onCancel={() => setIsDeviceLoginPresented(false)}
                  onCompleted={(envelope) => {
                    setIsDeviceLoginPresented(false)
                    handleEnvelopeUpdated(envelope)
                  }}
                />
              ),
            }
          : undefined
      }
      sheet={
        props.embedded
          ? undefined
          : {
              isPresented: isDeviceLoginPresented,
              onChanged: setIsDeviceLoginPresented,
              content: (
                <DeviceCodeLoginSheet
                  provider={account.provider}
                  context={`reauth:${account.id}`}
                  region={existingEnvelope?.metadata.region}
                  onCancel={() => setIsDeviceLoginPresented(false)}
                  onCompleted={(envelope) => {
                    setIsDeviceLoginPresented(false)
                    handleEnvelopeUpdated(envelope)
                  }}
                />
              ),
            }
      }
    >
        <Section>
          <HStack
            alignment="center"
            spacing={10}
            padding={12}
            listRowInsets={0}
            listRowBackground={<ProviderCardBackground provider={account.provider} />}
          >
            <ProviderIconView provider={account.provider} size={42} />
            <VStack alignment="leading" spacing={3} layoutPriority={1}>
              <Text font="headline" fixedSize={{ horizontal: false, vertical: true }}>
                {localizeAccountName(account.provider, account.displayName || meta.displayName)}
              </Text>
              <Text font="caption" foregroundStyle="secondaryLabel" fixedSize={{ horizontal: false, vertical: true }}>
                {localize(snapshot?.providerPlanName) || localize(loginMethodBadgeText(meta.loginMethod))}
              </Text>
            </VStack>
            <Spacer minLength={0} />
            {snapshot ? (
              <VStack alignment="trailing" spacing={2}>
                <Text font="caption" fontWeight="semibold" foregroundStyle="label" multilineTextAlignment="trailing"
                  fixedSize={{ horizontal: false, vertical: true }}
                >
                  {localize(overall.label)}
                </Text>
                <Text font="caption2" foregroundStyle="secondaryLabel" multilineTextAlignment="trailing"
                  fixedSize={{ horizontal: false, vertical: true }}
                >
                  {localize(isDemoMode
                    ? "演示内存沙箱"
                    : account.preferssynchronizableKeychain
                      ? "iCloud 钥匙串"
                      : "本机钥匙串 (Keychain)")}
                </Text>
              </VStack>
            ) : null}
          </HStack>
        </Section>

        {snapshot ? (
          <AccountDetailQuotaSection snapshot={snapshot} animationsEnabled={props.animationsEnabled} />
        ) : null}

        {usageSummary ? (
          <Section header={<Text>{localize("今日与累计用量")}</Text>}>
            {usageSummary.todayTokens !== undefined ? (
              <LabeledContent
                title={localize("今日 token")}
                value={formatCompactTokenCount(usageSummary.todayTokens)}
              />
            ) : null}
            {usageSummary.todayCost !== undefined ? (
              <LabeledContent
                title={localize("今日费用")}
                value={formatMoney(usageSummary.todayCost, "USD")}
              />
            ) : null}
            {usageSummary.todayRequests !== undefined ? (
              <LabeledContent
                title={localize("今日请求")}
                value={String(usageSummary.todayRequests)}
              />
            ) : null}
            {usageSummary.totalTokens !== undefined ? (
              <LabeledContent
                title={localize("累计 token")}
                value={formatCompactTokenCount(usageSummary.totalTokens)}
              />
            ) : null}
            {usageSummary.totalCost !== undefined ? (
              <LabeledContent
                title={localize("累计消耗")}
                value={formatMoney(usageSummary.totalCost, "USD")}
              />
            ) : null}
            {usageSummary.keyCount !== undefined ? (
              <LabeledContent
                title={localize("密钥数量")}
                value={
                  usageSummary.activeKeyCount !== undefined
                    ? `${usageSummary.activeKeyCount}/${usageSummary.keyCount}`
                    : String(usageSummary.keyCount)
                }
              />
            ) : null}
          </Section>
        ) : null}

        {account.provider === "sub2apiUser" ? (
          <Sub2APIUserKeyListSection
            account={account}
            keys={snapshot?.apiKeys ?? []}
            envelope={existingEnvelope}
            isDemoMode={isDemoMode}
            serverAddress={serverAddress}
          />
        ) : null}

        <Section header={<Text>{localize("基本资料")}</Text>}>
          <TextField
            title={localize("显示名称")}
            value={displayName}
            prompt={localize(meta.displayName)}
            keyboardType="default"
            onChanged={setDisplayName}
          />

          <TextField
            title={localize("小组件序号")}
            value={widgetOrder}
            prompt={localize("可选排序数字 (用于同供应商合并展示，如 1, 2...)")}
            keyboardType="numberPad"
            onChanged={setWidgetOrder}
          />

          <Toggle
            title={localize("参与全局一键刷新")}
            value={isEnabled}
            onChanged={setIsEnabled}
          />

          <Text font="caption" foregroundStyle="secondaryLabel" textSelection={true}>
            {`${localize("小组件参数（绑定本账号）")}: id:${account.id}`}
          </Text>
        </Section>

        <ProviderWidgetStyleSection
          value={widgetStyle.value}
          onChanged={widgetStyle.onChanged}
          previewFamily={widgetStyle.previewFamily}
          onPreviewFamilyChanged={widgetStyle.setPreviewFamily}
        />
        <ProviderWidgetPreviewSection
          account={account}
          snapshot={snapshot}
          isDemoMode={isDemoMode}
          value={widgetStyle.value}
          family={widgetStyle.previewFamily}
        />

        {meta.requiresGatewayAddress ? (
          <Section header={<Text>{localize("网关地址")}</Text>}>
            <TextField
              title={localize("服务器地址")}
              value={serverAddress}
              prompt="https://api.example.com"
              keyboardType="URL"
              textInputAutocapitalization="never"
              autocorrectionDisabled={true}
              onChanged={setServerAddress}
            />
          </Section>
        ) : null}

        {isApiKeyAccount && apiKeyToDisplay ? (
          <Section
            header={<Text>{localize("API 凭据")}</Text>}
            footer={
              <Text>
                {localize("点击密钥区域即可复制完整密钥；默认以掩码保护，点击右侧按钮可切换明文")}</Text>
            }
          >
            <HStack alignment="center" spacing={8}>
              <Button
                buttonStyle="plain"
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                action={handleCopyApiKey}
              >
                <HStack alignment="center" spacing={10}>
                  <Image
                    systemName="key.fill"
                    font="subheadline"
                    foregroundStyle="accentColor"
                  />
                  <VStack alignment="leading" spacing={3}>
                    <HStack alignment="center" spacing={4}>
                      <Text font="caption2" foregroundStyle="secondaryLabel">
                        {localize(meta.credentialLabel || "API 密钥")}
                      </Text>
                      <Text font="caption2" foregroundStyle="accentColor">
                        {localize("(点击复制)")}</Text>
                    </HStack>
                    <Text
                      font="subheadline"
                      monospaced={true}
                      foregroundStyle={
                        isApiKeyRevealed ? "label" : "secondaryLabel"
                      }
                      lineLimit={isApiKeyRevealed ? 4 : 1}
                      truncationMode="middle"
                    >
                      {isApiKeyRevealed
                        ? apiKeyToDisplay
                        : maskApiKey(apiKeyToDisplay)}
                    </Text>
                  </VStack>
                </HStack>
              </Button>

              <Spacer />

              <Button
                buttonStyle="borderless"
                action={() => {
                  setIsApiKeyRevealed((prev) => !prev)
                  HapticFeedback.lightImpact()
                }}
              >
                <HStack
                  alignment="center"
                  spacing={4}
                  padding={{ vertical: 4, horizontal: 8 }}
                >
                  <Image
                    systemName={
                      isApiKeyRevealed ? "eye.slash.fill" : "eye.fill"
                    }
                    font="subheadline"
                    foregroundStyle="accentColor"
                  />
                  <Text font="caption" foregroundStyle="accentColor">
                    {localize(isApiKeyRevealed ? "隐藏" : "查看")}
                  </Text>
                </HStack>
              </Button>
            </HStack>
          </Section>
        ) : null}

        <Section
          header={<Text>{localize("安全信封与凭证指纹")}</Text>}
          footer={
            <Text>
              {localize("当旋转密钥或变更网关地址时，SHA-256 指纹会自动更新并立即淘汰旧额度快照")}</Text>
          }
        >
          <LabeledContent
            title={localize("接入分类")}
            value={localize(routeCategoryTitle(meta.routeCategory))}
          />
          <LabeledContent
            title={localize("认证机制")}
            value={localize(loginMethodBadgeText(meta.loginMethod))}
          />
          <LabeledContent
            title={localize("凭证存储位置")}
            value={
              localize(isDemoMode
                ? "演示内存沙箱"
                : account.preferssynchronizableKeychain
                  ? "iCloud 钥匙串"
                  : "本机钥匙串 (Keychain)")
            }
          />
          {!isDemoMode ? (
            <LabeledContent
              title={localize("钥匙串 UID (键名)")}
              value={account.credentialKeychainKey}
            />
          ) : null}
          <LabeledContent title={localize("SHA-256 指纹前缀")} value={fingerprintPreview} />
          {snapshot?.accountIdentity ? (
            <LabeledContent
              title={localize("远端身份标识")}
              value={isDemoMode ? localize(snapshot.accountIdentity) : snapshot.accountIdentity}
            />
          ) : null}
          {snapshot?.providerPlanName ? (
            <LabeledContent
              title={localize("订阅套餐层级")}
              value={localize(snapshot.providerPlanName)}
            />
          ) : null}
        </Section>

        {!isDemoMode ? (
          <Section
            header={<Text>{localize("更新 / 重新获取凭证 (可选)")}</Text>}
            footer={<Text>{localize(isSessionAccount
              ? "站长账号使用邮箱 + 密码登录；密码留空则沿用钥匙串里已保存的密码"
              : "留空则保留当前钥匙串中的原凭证不变")}</Text>}
          >
            {isSessionAccount ? (
              <>
                <TextField
                  title={localize("站长账号邮箱")}
                  value={reloginEmail}
                  prompt="admin@example.com"
                  keyboardType="emailAddress"
                  textInputAutocapitalization="never"
                  autocorrectionDisabled={true}
                  onChanged={setReloginEmail}
                />
                <SecureField
                  title={localize("站长账号密码")}
                  value={reloginPassword}
                  prompt={localize("留空则沿用已保存的密码")}
                  onChanged={setReloginPassword}
                />
                <FormActionButtonRow>
                  <Button
                    buttonStyle={adaptiveProminentButtonStyle()}
                    frame={{ maxWidth: "infinity", alignment: "center" }}
                    alignmentGuide={{ alignment: "leading", value: 0 }}
                    disabled={isReloginBusy}
                    action={handlePasswordRelogin}
                  >
                    <HStack
                      frame={{ maxWidth: "infinity", alignment: "center" }}
                      alignment="center"
                      spacing={8}
                      padding={{ vertical: 2 }}
                    >
                      <Image systemName="person.badge.key.fill" font="subheadline" />
                      <Text
                        font="subheadline"
                        fontWeight="semibold"
                        lineLimit={isEnglish ? undefined : 1}
                        multilineTextAlignment="center"
                      >
                        {localize(isReloginBusy ? "正在登录…" : "登录并保存")}
                      </Text>
                    </HStack>
                  </Button>
                </FormActionButtonRow>
              </>
            ) : (
              <>
            {supportsDeviceOrPollFlow ? (
              <FormActionButtonRow>
                <Button
                  buttonStyle={adaptiveProminentButtonStyle()}
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  alignmentGuide={{ alignment: "leading", value: 0 }}
                  matchedTransitionSource={
                    props.zoomNamespace
                      ? { id: `account-reauth-${account.id}`, namespace: props.zoomNamespace }
                      : undefined
                  }
                  action={() => setIsDeviceLoginPresented(true)}
                >
                  <HStack
                    frame={{ maxWidth: "infinity", alignment: "center" }}
                    alignment="center"
                    spacing={8}
                    padding={{ vertical: 2 }}
                  >
                    <Image systemName="qrcode.viewfinder" font="subheadline" />
                    <Text
                      font="subheadline"
                      fontWeight="semibold"
                      lineLimit={isEnglish ? undefined : 1}
                      multilineTextAlignment="center"
                    >
                      {localize("设备码重新授权登录")}
                    </Text>
                  </HStack>
                </Button>
              </FormActionButtonRow>
            ) : null}

            <FormActionButtonRow>
              <Button
                buttonStyle={adaptiveSecondaryButtonStyle()}
                frame={{ maxWidth: "infinity", alignment: "center" }}
                alignmentGuide={{ alignment: "leading", value: 0 }}
                action={handleImportFromKeychain}
              >
                <HStack
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  alignment="center"
                  spacing={8}
                  padding={{ vertical: 2 }}
                >
                  <Image systemName="key.fill" font="subheadline" />
                  <Text
                    font="subheadline"
                    fontWeight="medium"
                    lineLimit={isEnglish ? undefined : 1}
                    multilineTextAlignment="center"
                  >
                    {localize("从钥匙串导入新凭据")}</Text>
                </HStack>
              </Button>
            </FormActionButtonRow>

            <TextField
              title={localize(meta.credentialLabel)}
              value={newCredentialInput}
              prompt={localize("输入新密钥或令牌以覆盖旧凭证")}
              keyboardType="default"
              autocorrectionDisabled={true}
              textInputAutocapitalization="never"
              onChanged={setNewCredentialInput}
            />

            <Button
              title={localize("从剪贴板粘贴新凭证")}
              systemImage="doc.on.clipboard"
              buttonStyle="borderless"
              action={async () => {
                const clip = await Pasteboard.getString()
                if (clip && clip.trim()) {
                  setNewCredentialInput(clip.trim())
                  HapticFeedback.lightImpact()
                }
              }}
            />
              </>
            )}
          </Section>
        ) : null}

        {errorMessage ? (
          <Section header={<Text>{localize("提示")}</Text>}>
            <Text foregroundStyle="systemRed">{localize(errorMessage)}</Text>
          </Section>
        ) : null}

        <Section>
          <VStack spacing={8} listRowInsets={0} listRowSeparator="hidden" listRowBackground={<EmptyView />}>
            <Button
              buttonStyle="bordered"
              buttonBorderShape="roundedRectangle"
              tint="systemBlue"
              action={() => {
                onRefreshAccount(account)
                onClose()
              }}
            >
              <Label title={localize("立即刷新此账号额度")} systemImage="arrow.clockwise"
                frame={{ maxWidth: "infinity", minHeight: 34 }}
              />
            </Button>
            <Button
              buttonStyle="bordered"
              buttonBorderShape="roundedRectangle"
              role="destructive"
              tint="systemRed"
              action={() => setIsDeleteConfirmPresented(true)}
            >
              <Label title={localize("删除此账号")} systemImage="trash"
                frame={{ maxWidth: "infinity", minHeight: 34 }}
              />
            </Button>
          </VStack>
        </Section>
      </Form>
  )

  if (props.embedded) {
    return formContent
  }

  return (
    <NavigationStack
      overlay={
        isToastPresented ? (
          <VStack
            frame={{
              maxWidth: "infinity",
              maxHeight: "infinity",
              alignment: "bottom",
            }}
            padding={{ bottom: 28 }}
          >
            <HStack
              alignment="center"
              spacing={8}
              padding={{ horizontal: 16, vertical: 10 }}
              background={{
                style: "regularMaterial",
                shape: { type: "capsule", style: "continuous" },
              }}
              shadow={{ color: "black", radius: 8, y: 2 }}
            >
              <Image
                systemName="checkmark.circle.fill"
                font="subheadline"
                foregroundStyle="systemGreen"
              />
              <Text
                font="subheadline"
                fontWeight="medium"
                foregroundStyle="label"
              >
                {localize(toastMessage)}
              </Text>
            </HStack>
          </VStack>
        ) : undefined
      }
    >
      {formContent}
    </NavigationStack>
  )
}
