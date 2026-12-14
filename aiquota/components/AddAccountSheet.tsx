import { getDashboardLanguage, localize } from "../utils/localization"
import {
  Button,
  Capsule,
  DisclosureGroup,
  Divider,
  EmptyView,
  Form,
  FlowLayout,
  HStack,
  Image,
  LabeledContent,
  List,
  NavigationStack,
  Picker,
  Section,
  SecureField,
  Spacer,
  Text,
  TextField,
  useEffect,
  useMemo,
  useState,
  VStack,
} from "scripting"
import { supportsDeviceLogin } from "../services/provider_auth"
import { loginSub2APIUser } from "../providers/sub2api_user"
import {
  ProviderCredentialEnvelope,
  ProviderId,
  ProviderMeta,
  ProviderRouteCategory,
  SubscriptionAccount,
} from "../models/types"
import {
  buildCredentialEnvelope,
  generateAccountKeychainKey,
  loadStoredAccounts,
  saveEnvelopeToKeychain,
} from "../utils/credential_store"
import {
  getProviderMeta,
  groupProvidersAlphabetically,
  searchProviders,
} from "../utils/providers_catalog"
import {
  adaptiveProminentButtonStyle,
  adaptiveSecondaryButtonStyle,
  loginMethodBadgeText,
  routeCategoryTitle,
} from "../utils/theme"
import { glassCardSurface } from "./GlassCardSurface"
import { providerCardFill } from "./ProviderCardBackground"
import { ProviderIconView } from "./ProviderIconView"
import { DeviceCodeLoginSheet } from "./DeviceCodeLoginSheet"
import { ProviderWidgetPreviewSection, ProviderWidgetStyleSection, useProviderWidgetStyleDraft } from "./ProviderWidgetStyleSection"
import type { WidgetStyleSelection } from "../utils/widget_progress_style"


export function AddAccountSheet(props: {
  initialProviderId?: ProviderId
  defaultSynchronizable: boolean
  startWithPicker?: boolean
  embedded?: boolean
  isPushed?: boolean
  zoomNamespace?: any
  navigationTransition?: { type: "zoom"; sourceID: string | number; namespace: any }
  onCancel: () => void
  onAccountCreated: (
    account: SubscriptionAccount,
    envelope: ProviderCredentialEnvelope,
    widgetStyle?: WidgetStyleSelection,
  ) => void
}) {
  const {
    initialProviderId,
    defaultSynchronizable,
    startWithPicker = false,
    onCancel,
    onAccountCreated,
  } = props

  const isEnglish = getDashboardLanguage() === "en"
  const [isPickingProvider, setIsPickingProvider] =
    useState<boolean>(startWithPicker)
  const [selectedProviderId, setSelectedProviderId] =
    useState<ProviderId>(initialProviderId ?? "codex")
  const widgetStyle = useProviderWidgetStyleDraft(selectedProviderId)
  const [hasUserSelectedProvider, setHasUserSelectedProvider] =
    useState<boolean>(Boolean(initialProviderId && !startWithPicker))
  const meta = useMemo(
    () => getProviderMeta(selectedProviderId),
    [selectedProviderId]
  )

  const [displayName, setDisplayName] = useState<string>("")
  const [serverAddress, setServerAddress] = useState<string>("")
  const [selectedRegion, setSelectedRegion] = useState<string>(
    meta.regions?.[0]?.id ?? "cn"
  )
  const [rawCredential, setRawCredential] = useState<string>("")
  const [showPlainCredential, setShowPlainCredential] = useState<boolean>(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  // 百炼：AccessKey 模式（默认）或手动粘贴 CLI token
  const [bailianMode, setBailianMode] = useState<string>("aksk")
  const [akId, setAkId] = useState<string>("")
  const [akSecret, setAkSecret] = useState<string>("")
  // New API：额度折算单位与币种
  const [quotaPerUnit, setQuotaPerUnit] = useState<string>("500000")
  const [quotaCurrency, setQuotaCurrency] = useState<string>("USD")
  // sub2api 站长账号：邮箱 + 密码登录
  const [siteEmail, setSiteEmail] = useState<string>("")
  const [sitePassword, setSitePassword] = useState<string>("")
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false)
  const isBailian = selectedProviderId === "alibabaTokenPlan"
  const isBailianAksk = isBailian && bailianMode === "aksk"
  const isSub2APIUser = selectedProviderId === "sub2apiUser"

  // 子 Sheet 控制：设备码登录
  const [isDeviceLoginPresented, setIsDeviceLoginPresented] =
    useState<boolean>(false)
  const isEmbeddedPickerFlow = Boolean(props.embedded && startWithPicker)

  useEffect(() => {
    if (initialProviderId) {
      setSelectedProviderId(initialProviderId)
      setHasUserSelectedProvider(true)
      const nextMeta = getProviderMeta(initialProviderId)
      if (nextMeta.regions && nextMeta.regions.length > 0) {
        setSelectedRegion(nextMeta.regions[0].id)
      }
    }
    setDisplayName("")
    setServerAddress("")
    setRawCredential("")
    setSiteEmail("")
    setSitePassword("")
    setIsLoggingIn(false)
    setErrorMessage(null)
  }, [initialProviderId])

  useEffect(() => {
    setIsPickingProvider(startWithPicker)
  }, [startWithPicker])

  const defaultDisplayName = meta.displayName

  const handlePasteClipboard = async () => {
    const text = await Pasteboard.getString()
    if (text && text.trim()) {
      setRawCredential(text.trim())
      HapticFeedback.lightImpact()
    }
  }

  const handleImportFromKeychain = async () => {
    try {
      const picked = await Keychain.pick({
        title: localize("从钥匙串导入"),
        prompt: localize(`选择已保存在钥匙串中的 ${meta.displayName} 凭据或 API 密钥`),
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
          if (parsed.provider !== selectedProviderId) {
            throw new Error(`所选凭据不属于 ${meta.displayName}，请重新选择`)
          }
          // 保留 OAuth refreshToken、有效期与账号标识，供保存时完整复用。
          setRawCredential(trimmed)
          if (parsed.metadata?.serverAddress && meta.requiresGatewayAddress) {
            setServerAddress(parsed.metadata.serverAddress)
          }
          if (parsed.metadata?.region && meta.requiresRegion) {
            setSelectedRegion(parsed.metadata.region)
          }
          if (parsed.metadata?.displayName && !displayName.trim()) {
            setDisplayName(parsed.metadata.displayName)
          }
          HapticFeedback.notificationSuccess()
          setErrorMessage(null)
          return
        }
      } catch (err) {
        if (err instanceof Error && err.message.startsWith("所选凭据不属于")) {
          throw err
        }
        // 非 JSON 格式，直接按原生 API Key / Token 填入
      }

      setRawCredential(trimmed)
      HapticFeedback.notificationSuccess()
      setErrorMessage(null)
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "从钥匙串导入失败")
      HapticFeedback.notificationError()
    }
  }

  const finalizeAccountWithEnvelope = (
    envelope: ProviderCredentialEnvelope
  ) => {
    const accountId = UUID.string()
    const effectiveRegion = meta.requiresRegion
      ? selectedRegion
      : envelope.metadata.region
    const fallbackName = defaultDisplayName
    const finalName =
      displayName.trim() ||
      (envelope.metadata.displayName
        ? `${fallbackName} (${envelope.metadata.displayName})`
        : fallbackName)

    const existingAccounts = loadStoredAccounts()
    const keychainKey = generateAccountKeychainKey({
      provider: selectedProviderId,
      accountId,
      displayName: finalName,
      envelope,
      existingAccounts,
    })

    const saved = saveEnvelopeToKeychain(keychainKey, envelope, defaultSynchronizable)
    if (!saved || Keychain.get(keychainKey, { synchronizable: defaultSynchronizable }) !== JSON.stringify(envelope)) {
      setErrorMessage("写入系统钥匙串 (Keychain) 后无法回读，请检查权限")
      HapticFeedback.notificationError()
      return
    }
    const newAccount: SubscriptionAccount = {
      id: accountId,
      provider: selectedProviderId,
      displayName: finalName,
      credentialKeychainKey: keychainKey,
      createdAt: new Date().toISOString(),
      isEnabled: true,
      preferssynchronizableKeychain: defaultSynchronizable,
      serverAddress: envelope.metadata.serverAddress,
      region: effectiveRegion,
    }
    try {
      onAccountCreated(newAccount, envelope, widgetStyle.change)
      HapticFeedback.notificationSuccess()
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "账号信息保存失败，原登录凭据已保留")
      HapticFeedback.notificationError()
    }
  }

  const canSave = isSub2APIUser
    ? Boolean(rawCredential.trim()) || Boolean(siteEmail.trim() && sitePassword)
    : isBailianAksk
      ? Boolean(akId.trim() && akSecret.trim())
      : Boolean(rawCredential.trim())

  const handleSaveManual = async () => {
    try {
      setErrorMessage(null)
      // sub2api 站长账号：邮箱 + 密码登录换取 JWT（信封写入钥匙串，密码不落 Storage）
      if (isSub2APIUser && !rawCredential.trim()) {
        setIsLoggingIn(true)
        try {
          const result = await loginSub2APIUser(serverAddress, siteEmail, sitePassword)
          finalizeAccountWithEnvelope(result.envelope)
        } finally {
          setIsLoggingIn(false)
        }
        return
      }
      const extraMetadata: Record<string, string> = {}
      let rawInput = rawCredential
      if (isBailian) {
        extraMetadata.authMode = bailianMode === "aksk" ? "aksk" : "cliToken"
        if (bailianMode === "aksk") {
          if (!/^[A-Za-z0-9]{8,128}$/.test(akId.trim())) {
            throw new Error("AccessKey ID 格式不正确")
          }
          rawInput = `${akId.trim()}:${akSecret.trim()}`
        }
      }
      if (selectedProviderId === "newAPI") {
        const n = Number(quotaPerUnit.trim())
        if (!Number.isFinite(n) || n <= 0) throw new Error("quota_per_unit 必须为正数")
        extraMetadata.quotaPerUnit = String(n)
        extraMetadata.quotaCurrency = (quotaCurrency.trim() || "USD").toUpperCase()
      }
      const envelope = buildCredentialEnvelope({
        provider: selectedProviderId,
        rawInput,
        serverAddress: meta.requiresGatewayAddress ? serverAddress : undefined,
        region: meta.requiresRegion ? selectedRegion : undefined,
        extraMetadata,
      })
      finalizeAccountWithEnvelope(envelope)
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "凭证校验未通过，请检查输入格式"
      )
      HapticFeedback.notificationError()
    }
  }

  const supportsDeviceOrPollFlow = supportsDeviceLogin(selectedProviderId)
  const hasAnyOnlineFlow = supportsDeviceOrPollFlow

  if (isEmbeddedPickerFlow) {
    return (
      <ProviderPickerSheet
        selectedId={selectedProviderId}
        defaultSynchronizable={defaultSynchronizable}
        embedded={true}
        zoomNamespace={props.zoomNamespace}
        navigationTransition={props.navigationTransition}
        onAccountCreated={onAccountCreated}
        onClose={onCancel}
      />
    )
  }

  if (isPickingProvider) {
    return (
      <ProviderPickerSheet
        selectedId={hasUserSelectedProvider ? selectedProviderId : null}
        defaultSynchronizable={defaultSynchronizable}
        embedded={props.embedded}
        zoomNamespace={props.zoomNamespace}
        navigationTransition={props.navigationTransition}
        onAccountCreated={onAccountCreated}
        onClose={onCancel}
      />
    )
  }

  const formContent = (
    <Form
      tint="systemIndigo"
      navigationTitle={localize("添加 AI 供应商")}
      navigationBarTitleDisplayMode="inline"
      navigationTransition={props.navigationTransition}
      toolbar={{
        cancellationAction: (props.embedded || props.isPushed) ? undefined : (
          <Button
            title={localize(startWithPicker ? "选择供应商" : "取消")}
            systemImage={startWithPicker ? "chevron.left" : undefined}
            action={
              startWithPicker
                ? () => {
                    setIsPickingProvider(true)
                    setHasUserSelectedProvider(false)
                  }
                : onCancel
            }
          />
        ),
        confirmationAction: (
          <Button
            title={localize(isLoggingIn ? "正在登录…" : isSub2APIUser && !rawCredential.trim() ? "登录并保存" : "保存")}
            disabled={!canSave || isLoggingIn}
            action={handleSaveManual}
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
                  provider={selectedProviderId}
                  region={selectedRegion}
                  embedded={true}
                  navigationTransition={
                    props.zoomNamespace
                      ? {
                          type: "zoom",
                          sourceID: "add-account-device-oauth",
                          namespace: props.zoomNamespace,
                        }
                      : undefined
                  }
                  onCancel={() => setIsDeviceLoginPresented(false)}
                  onCompleted={(envelope) => {
                    setIsDeviceLoginPresented(false)
                    finalizeAccountWithEnvelope(envelope)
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
                  provider={selectedProviderId}
                  region={selectedRegion}
                  onCancel={() => setIsDeviceLoginPresented(false)}
                  onCompleted={(envelope) => {
                    setIsDeviceLoginPresented(false)
                    finalizeAccountWithEnvelope(envelope)
                  }}
                />
              ),
            }
      }
    >
        <Section header={<Text>{localize("服务提供商")}</Text>}>
          <VStack
            alignment="leading"
            spacing={0}
            listRowInsets={0}
            listRowSeparator="hidden"
            listRowBackground={<EmptyView />}
            padding={{ top: 12, horizontal: 14, bottom: 2 }}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            {...glassCardSurface(providerCardFill(selectedProviderId), 16)}
          >
            <HStack alignment="center" spacing={10} padding={{ bottom: 10 }}>
              <ProviderIconView provider={selectedProviderId} size={46} />
              <VStack
                alignment="leading"
                spacing={3}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
              >
                <Text font="title3" fontWeight="semibold" foregroundStyle="label" fixedSize={{ horizontal: false, vertical: true }}>
                  {localize(meta.displayName)}
                </Text>
                <Text
                  font="caption"
                  foregroundStyle="secondaryLabel"
                  fixedSize={{ horizontal: false, vertical: true }}
                >
                  {`${localize(routeCategoryTitle(meta.routeCategory))} · ${localize(loginMethodBadgeText(meta.loginMethod))}`}
                </Text>
              </VStack>
              {!props.embedded ? (
                <Button
                  buttonStyle="plain"
                  action={() => setIsPickingProvider(true)}
                >
                  <HStack spacing={4} frame={{ minHeight: 44 }} contentShape="rect">
                    <Text font="subheadline" foregroundStyle="secondaryLabel" fixedSize={{ horizontal: true, vertical: false }}>
                      {localize("更换")}</Text>
                    <Image systemName="chevron.right" foregroundStyle="tertiaryLabel" />
                  </HStack>
                </Button>
              ) : null}
            </HStack>
            <Divider />
            <TextField
              title={localize("备注名称")}
              value={displayName}
              prompt={localize(`默认：${defaultDisplayName}`)}
              onChanged={setDisplayName}
              frame={{ maxWidth: "infinity", minHeight: 44, alignment: "leading" }}
            />
          </VStack>
        </Section>

        {meta.requiresGatewayAddress ? (
          <Section
            header={<Text>{localize("网关地址")}</Text>}
            footer={
              <Text>
                {localize("公网网关要求 HTTPS；localhost / 10.x / 172.16-31.x / 192.168.x / 100.64-127.x 内网地址允许 HTTP")}</Text>
            }
          >
            <TextField
              title={localize("服务器地址")}
              value={serverAddress}
              prompt={`https://api.example.com:${meta.gatewayDefaultPort ?? "3000"}`}
              keyboardType="URL"
              textInputAutocapitalization="never"
              autocorrectionDisabled={true}
              onChanged={setServerAddress}
            />
          </Section>
        ) : null}

        {isSub2APIUser ? (
          <Section
            header={<Text>{localize("站长账号登录")}</Text>}
            footer={
              <Text>
                {localize("使用站长账号的邮箱与密码登录站点；JWT 会在到期前自动续期，密码仅保存在系统钥匙串")}</Text>
            }
          >
            <TextField
              title={localize("邮箱")}
              value={siteEmail}
              prompt="admin@example.com"
              keyboardType="emailAddress"
              textInputAutocapitalization="never"
              autocorrectionDisabled={true}
              onChanged={setSiteEmail}
            />
            <SecureField
              title={localize("密码")}
              value={sitePassword}
              prompt={localize("登录密码")}
              onChanged={setSitePassword}
            />
          </Section>
        ) : null}

        {selectedProviderId === "newAPI" ? (
          <Section
            header={<Text>{localize("额度折算")}</Text>}
            footer={<Text>{localize("New API 内部 quota 除以该值得到金额；默认 500000 = 1 USD，按站点 QuotaPerUnit 设置修改")}</Text>}
          >
            <TextField
              title="quota_per_unit"
              value={quotaPerUnit}
              prompt="500000"
              keyboardType="numberPad"
              onChanged={setQuotaPerUnit}
            />
            <TextField
              title={localize("币种")}
              value={quotaCurrency}
              prompt="USD"
              textInputAutocapitalization="characters"
              autocorrectionDisabled={true}
              onChanged={setQuotaCurrency}
            />
          </Section>
        ) : null}

        {isBailian ? (
          <Section
            header={<Text>{localize("百炼凭据方式")}</Text>}
            footer={<Text>{localize(isBailianAksk
              ? "使用阿里云 AccessKey 调用 GenerateCLIAccessToken 换取控制台 CLI token（自动缓存与续期）。建议使用仅授权百炼的 RAM 子账号 AccessKey。"
              : "手动粘贴 bl auth login 得到的控制台 CLI token；失效后需重新粘贴。")}</Text>}
          >
            <Picker title={localize("方式")} value={bailianMode} onChanged={setBailianMode}>
              <Text tag="aksk">{localize("AccessKey ID + Secret")}</Text>
              <Text tag="cliToken">{localize("手动粘贴 CLI token")}</Text>
            </Picker>
            {isBailianAksk ? (
              <TextField
                title="AccessKey ID"
                value={akId}
                prompt="LTAI..."
                textInputAutocapitalization="never"
                autocorrectionDisabled={true}
                onChanged={setAkId}
              />
            ) : null}
            {isBailianAksk ? (
              <SecureField
                title="AccessKey Secret"
                value={akSecret}
                prompt="AccessKey Secret"
                onChanged={setAkSecret}
              />
            ) : null}
          </Section>
        ) : null}

        {meta.requiresRegion && meta.regions ? (
          <Section header={<Text>{localize("服务地域")}</Text>}>
            <Picker
              title={localize("接入地域")}
              value={selectedRegion}
              onChanged={setSelectedRegion}
            >
              {meta.regions.map((reg) => (
                <Text key={reg.id} tag={reg.id}>
                  {localize(reg.label)}
                </Text>
              ))}
            </Picker>
          </Section>
        ) : null}

        <ProviderWidgetStyleSection
          value={widgetStyle.value}
          onChanged={widgetStyle.onChanged}
          previewFamily={widgetStyle.previewFamily}
          onPreviewFamilyChanged={widgetStyle.setPreviewFamily}
        />
        <ProviderWidgetPreviewSection provider={selectedProviderId} value={widgetStyle.value} family={widgetStyle.previewFamily} />

        {hasAnyOnlineFlow ? (
          <Section header={<Text>{localize("在线登录授权")}</Text>}>
            <VStack
              alignment="leading"
              spacing={10}
              listRowSeparator="hidden"
              frame={{ maxWidth: "infinity", alignment: "leading" }}
            >
              <Button
                buttonStyle={adaptiveProminentButtonStyle()}
                frame={{ maxWidth: "infinity", alignment: "center" }}
                matchedTransitionSource={
                  props.zoomNamespace
                    ? { id: "add-account-device-oauth", namespace: props.zoomNamespace }
                    : undefined
                }
                action={() => setIsDeviceLoginPresented(true)}
              >
                <HStack
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  alignment="center"
                  spacing={8}
                  padding={{ vertical: 4 }}
                >
                  <Image systemName="qrcode.viewfinder" font="subheadline" />
                  <Text
                    font="subheadline"
                    fontWeight="semibold"
                    lineLimit={isEnglish ? undefined : 1}
                    multilineTextAlignment="center"
                  >
                    {localize("设备码登录（系统浏览器授权）")}
                  </Text>
                </HStack>
              </Button>

              <Divider />

              <Button
                buttonStyle={adaptiveSecondaryButtonStyle()}
                frame={{ maxWidth: "infinity", alignment: "center" }}
                action={handleImportFromKeychain}
              >
                <HStack
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  alignment="center"
                  spacing={8}
                  padding={{ vertical: 4 }}
                >
                  <Image systemName="key.fill" font="subheadline" />
                  <Text
                    font="subheadline"
                    fontWeight="medium"
                    lineLimit={isEnglish ? undefined : 1}
                    multilineTextAlignment="center"
                  >
                    {localize("从钥匙串导入凭据")}</Text>
                </HStack>
              </Button>
            </VStack>
          </Section>
        ) : (
          <Section header={<Text>{localize("登录与凭据导入")}</Text>}>
            <VStack
              alignment="leading"
              spacing={10}
              listRowSeparator="hidden"
              frame={{ maxWidth: "infinity", alignment: "leading" }}
            >
              <Button
                buttonStyle={adaptiveSecondaryButtonStyle()}
                frame={{ maxWidth: "infinity", alignment: "center" }}
                action={handleImportFromKeychain}
              >
                <HStack
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  alignment="center"
                  spacing={8}
                  padding={{ vertical: 4 }}
                >
                  <Image systemName="key.fill" font="subheadline" />
                  <Text
                    font="subheadline"
                    fontWeight="medium"
                    lineLimit={isEnglish ? undefined : 1}
                    multilineTextAlignment="center"
                  >
                    {localize("从钥匙串导入凭据")}</Text>
                </HStack>
              </Button>
            </VStack>
          </Section>
        )}

        {isBailianAksk || isSub2APIUser ? null : <Section
          header={<Text>{localize(meta.credentialLabel)}</Text>}
          footer={
            meta.credentialHelp ? <Text>{localize(meta.credentialHelp)}</Text> : undefined
          }
        >
          {showPlainCredential ? (
            <TextField
              title={localize(meta.credentialLabel)}
              value={rawCredential}
              prompt={localize(meta.credentialPrompt)}
              textInputAutocapitalization="never"
              autocorrectionDisabled={true}
              onChanged={setRawCredential}
            />
          ) : (
            <SecureField
              title={localize(meta.credentialLabel)}
              value={rawCredential}
              prompt={localize(meta.credentialPrompt)}
              onChanged={setRawCredential}
            />
          )}

          <HStack>
            <Button
              title={localize("粘贴剪贴板")}
              systemImage="doc.on.clipboard"
              buttonStyle="borderless"
              action={handlePasteClipboard}
            />
            <Spacer />
            <Button
              title={localize(showPlainCredential ? "隐藏明文" : "显示明文")}
              systemImage={showPlainCredential ? "eye.slash" : "eye"}
              buttonStyle="borderless"
              action={() => setShowPlainCredential(!showPlainCredential)}
            />
          </HStack>
        </Section>}

        {errorMessage ? (
          <Section header={<Text>{localize("提示")}</Text>}>
            <Text foregroundStyle="systemRed">{localize(errorMessage)}</Text>
          </Section>
        ) : null}
      </Form>
  )

  if (props.embedded || props.isPushed) {
    return formContent
  }

  return <NavigationStack>{formContent}</NavigationStack>
}

export function ProviderPickerSheet(props: {
  selectedId?: ProviderId | null
  defaultSynchronizable: boolean
  embedded?: boolean
  zoomNamespace?: any
  navigationTransition?: { type: "zoom"; sourceID: string | number; namespace: any }
  onAccountCreated: (
    account: SubscriptionAccount,
    envelope: ProviderCredentialEnvelope,
    widgetStyle?: WidgetStyleSelection,
  ) => void
  onClose: () => void
}) {
  const { selectedId, onClose, onAccountCreated, embedded = false } = props
  const [searchText, setSearchText] = useState<string>("")
  const [routeFilter, setRouteFilter] = useState<
    ProviderRouteCategory | "all"
  >("all")
  const [selectedProviderForForm, setSelectedProviderForForm] = useState<{
    provider: ProviderId
    nonce: number
  } | null>(null)

  const isEnglish = getDashboardLanguage() === "en"
  const HeadingLayout = isEnglish ? FlowLayout : HStack
  const filteredProviders = useMemo(
    () => searchProviders(searchText, routeFilter),
    [searchText, routeFilter, getDashboardLanguage()]
  )
  const grouped = useMemo(
    () => groupProvidersAlphabetically(filteredProviders),
    [filteredProviders]
  )

  const handleAddProvider = (providerId: ProviderId) => {
    setSelectedProviderForForm({
      provider: providerId,
      nonce: Date.now(),
    })
  }

  const listContent = (
    <List
      navigationTitle={localize(`选择供应商 (${filteredProviders.length})`)}
      tint="systemIndigo"
      navigationBarTitleDisplayMode="inline"
      navigationTransition={embedded ? props.navigationTransition : undefined}
      listStyle="insetGroup"
      listSectionIndexVisibility="automatic"
      searchable={{
        value: searchText,
        onChanged: setSearchText,
        prompt: localize("搜索供应商名称或域名"),
      }}
      toolbar={{
        cancellationAction: embedded ? undefined : (
          <Button title={localize("关闭")} action={onClose} />
        ),
      }}
      navigationDestination={{
        isPresented: Boolean(selectedProviderForForm),
        onChanged: (open) => {
          if (!open) setSelectedProviderForForm(null)
        },
        content: selectedProviderForForm ? (
          <AddAccountSheet
            key={`add-form-${selectedProviderForForm.provider}-${selectedProviderForForm.nonce}`}
            initialProviderId={selectedProviderForForm.provider}
            defaultSynchronizable={props.defaultSynchronizable}
            startWithPicker={false}
            embedded={embedded}
            isPushed={true}
            zoomNamespace={props.zoomNamespace}
            navigationTransition={
              embedded && props.zoomNamespace
                ? {
                    type: "zoom",
                    sourceID: `picker-add-${selectedProviderForForm.provider}`,
                    namespace: props.zoomNamespace,
                  }
                : undefined
            }
            onCancel={() => setSelectedProviderForForm(null)}
            onAccountCreated={(account, envelope, style) => {
              onAccountCreated(account, envelope, style)
              setSelectedProviderForForm(null)
            }}
          />
        ) : (
          <Text> </Text>
        ),
      }}
    >
      <Section>
        <Picker
          title={localize("接入路径筛选")}
          value={routeFilter}
          onChanged={(v: string) =>
            setRouteFilter(v as ProviderRouteCategory | "all")
          }
        >
          <Text tag="all">{localize("全部路径 (6)")}</Text>
          <Text tag="direct_api">{localize("直连 API 密钥 (1)")}</Text>
          <Text tag="gateway">{localize("自建/聚合网关 (3)")}</Text>
          <Text tag="device_oauth">{localize("OAuth 设备码与轮询 (2)")}</Text>
        </Picker>
      </Section>

      {grouped.map((group) => (
        <Section
          key={group.letter}
          header={<Text>{group.letter}</Text>}
          sectionIndexLabel={group.letter}
        >
          {group.items.map((item: ProviderMeta) => (
            <DisclosureGroup
              key={item.id}
              label={
                <HStack alignment="center" spacing={12}>
                  <ProviderIconView provider={item.id} size={38} />
                  <VStack alignment="leading" spacing={3}>
                    <HeadingLayout spacing={6}>
                      <Text font={isEnglish ? "subheadline" : "headline"} lineLimit={isEnglish ? undefined : 1}>
                        {localize(item.displayName)}
                      </Text>
                      <Text
                        font="caption2"
                        fontWeight="medium"
                        foregroundStyle="secondaryLabel"
                        padding={{ horizontal: 6, vertical: 1 }}
                        background={<Capsule fill="quaternarySystemFill" />}
                        lineLimit={isEnglish ? undefined : 1}
                      >
                        {localize(loginMethodBadgeText(item.loginMethod))}
                      </Text>
                    </HeadingLayout>
                    <Text
                      font="caption"
                      foregroundStyle="secondaryLabel"
                      lineLimit={isEnglish ? 2 : 1}
                    >
                      {localize(item.endpointSummary)}
                    </Text>
                  </VStack>
                  <Spacer />
                  {selectedId === item.id ? (
                    <Image
                      systemName="checkmark"
                      font="subheadline"
                      fontWeight="semibold"
                      foregroundStyle="accentColor"
                    />
                  ) : null}
                </HStack>
              }
            >
              <VStack
                alignment="leading"
                spacing={10}
                padding={{ top: 8, bottom: 4 }}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
              >
                <LabeledContent
                  title={localize("接入分类")}
                  value={localize(routeCategoryTitle(item.routeCategory))}
                />
                <LabeledContent
                  title={localize("凭证类型")}
                  value={localize(item.credentialLabel)}
                />
                <LabeledContent
                  title={localize("认证机制")}
                  value={localize(item.authSummary)}
                />
                <LabeledContent
                  title={localize("直连端点")}
                  value={localize(item.endpointSummary)}
                />

                <Button
                  buttonStyle={adaptiveProminentButtonStyle()}
                  frame={{ maxWidth: "infinity", alignment: "center" }}
                  matchedTransitionSource={
                    embedded && props.zoomNamespace
                      ? {
                          id: `picker-add-${item.id}`,
                          namespace: props.zoomNamespace,
                        }
                      : undefined
                  }
                  action={() => handleAddProvider(item.id)}
                >
                  <HStack
                    frame={{ maxWidth: "infinity", alignment: "center" }}
                    alignment="center"
                    spacing={6}
                    padding={{ vertical: 2 }}
                  >
                    <Image systemName="plus.circle.fill" font="subheadline" />
                    <Text
                      font="subheadline"
                      fontWeight="semibold"
                      lineLimit={isEnglish ? undefined : 1}
                      multilineTextAlignment="center"
                    >
                      {localize(`添加 ${item.displayName} 账号`)}
                    </Text>
                  </HStack>
                </Button>
              </VStack>
            </DisclosureGroup>
          ))}
        </Section>
      ))}
    </List>
  )

  if (embedded) {
    return listContent
  }

  return <NavigationStack>{listContent}</NavigationStack>
}
