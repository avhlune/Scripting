import {
  Button,
  Capsule,
  HStack,
  Image,
  ProgressView,
  Section,
  Spacer,
  Text,
  TextField,
  useMemo,
  useRef,
  useState,
  VStack,
} from "scripting"
import type {
  APIKeySummary,
  ProviderCredentialEnvelope,
  SubscriptionAccount,
} from "../models/types"
import { localize } from "../utils/localization"
import { formatMoney, formatShortDateTime } from "../utils/quota_formatting"
import { formatCompactTokenCount } from "../utils/token_format"
import {
  normalizeGatewayServerAddress,
  saveEnvelopeToKeychain,
} from "../utils/credential_store"
import { generateDemoAPIKeyUsage } from "../utils/demo_mode"
import { Sub2APIUserKeyUsage, loadSub2APIUserKeyUsage } from "../providers/sub2api_user"

type UsageEntry = {
  status: "loading" | "loaded" | "failed"
  usage?: Sub2APIUserKeyUsage
  error?: string
}

function keyStatusLabel(status: string): string {
  const s = (status || "").toLowerCase()
  if (s === "active") return "启用"
  if (s === "disabled" || s === "inactive" || s === "suspended") return "已停用"
  if (s === "quota_exhausted") return "额度耗尽"
  if (s === "expired") return "已过期"
  return status || "unknown"
}

function keyStatusColor(status: string): "systemGreen" | "systemRed" | "secondaryLabel" {
  const s = (status || "").toLowerCase()
  if (s === "active") return "systemGreen"
  if (s === "quota_exhausted" || s === "expired") return "systemRed"
  return "secondaryLabel"
}

/** 额度：quota=0 显示「不限」，否则展示 quota_used / quota */
function formatKeyQuota(key: APIKeySummary): string {
  if (!(key.quotaUSD > 0)) return localize("不限")
  return `${formatMoney(key.quotaUsedUSD, "USD")} / ${formatMoney(key.quotaUSD, "USD")}`
}

function formatKeyRemaining(key: APIKeySummary): string {
  if (!(key.quotaUSD > 0)) return localize("不限")
  const remaining = key.remainingUSD ?? Math.max(key.quotaUSD - key.quotaUsedUSD, 0)
  return formatMoney(remaining, "USD")
}

function DetailRow(props: { label: string; value: string }) {
  return (
    <HStack
      alignment="firstTextBaseline"
      spacing={6}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
    >
      <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
        {localize(props.label)}
      </Text>
      <Spacer minLength={0} />
      <Text
        font="caption"
        fontWeight="semibold"
        foregroundStyle="label"
        monospacedDigit={true}
        lineLimit={1}
        minScaleFactor={0.8}
      >
        {props.value}
      </Text>
    </HStack>
  )
}

/**
 * sub2api 站长账号：内置「密钥列表」。
 * - 搜索过滤（名称 / 打码密钥 / 分组）
 * - 每行：名称、状态、额度（quota_used/quota，quota=0 显示「不限」）、剩余、最后使用时间
 * - 点行懒加载该 key 的今日 token/费用 + 累计 token/消耗（结果按 keyId 缓存 10 分钟）
 */
export function Sub2APIUserKeyListSection(props: {
  account: SubscriptionAccount
  keys: APIKeySummary[]
  envelope: ProviderCredentialEnvelope | null
  isDemoMode: boolean
  serverAddress: string
}) {
  const { account, keys, isDemoMode, serverAddress } = props
  const [searchText, setSearchText] = useState<string>("")
  const [expandedID, setExpandedID] = useState<string | null>(null)
  const [usageMap, setUsageMap] = useState<Record<string, UsageEntry>>({})
  const envelopeRef = useRef<ProviderCredentialEnvelope | null>(props.envelope)
  if (!envelopeRef.current && props.envelope) envelopeRef.current = props.envelope

  const filteredKeys = useMemo(() => {
    const query = searchText.trim().toLowerCase()
    if (!query) return keys
    return keys.filter(
      (key) =>
        key.name.toLowerCase().includes(query) ||
        key.maskedKey.toLowerCase().includes(query) ||
        (key.groupName ?? "").toLowerCase().includes(query)
    )
  }, [keys, searchText])

  const loadUsage = async (keyID: string, force = false) => {
    setUsageMap((prev) => ({
      ...prev,
      [keyID]: { status: "loading", usage: prev[keyID]?.usage },
    }))
    try {
      if (isDemoMode) {
        const usage = generateDemoAPIKeyUsage(keyID) as Sub2APIUserKeyUsage
        setUsageMap((prev) => ({ ...prev, [keyID]: { status: "loaded", usage } }))
        return
      }
      const envelope = envelopeRef.current
      if (!envelope || !envelope.accessToken.trim()) {
        throw new Error(localize("未找到登录凭据，请刷新账号后重试"))
      }
      const base = normalizeGatewayServerAddress(
        serverAddress || envelope.metadata.serverAddress || ""
      )
      const result = await loadSub2APIUserKeyUsage({
        base,
        envelope,
        apiKeyID: keyID,
        force,
      })
      if (result.envelope !== envelope) {
        envelopeRef.current = result.envelope
        saveEnvelopeToKeychain(
          account.credentialKeychainKey,
          result.envelope,
          account.prefersynchronizableKeychain
        )
      }
      setUsageMap((prev) => ({
        ...prev,
        [keyID]: { status: "loaded", usage: result.usage },
      }))
    } catch (err) {
      setUsageMap((prev) => ({
        ...prev,
        [keyID]: {
          status: "failed",
          error: err instanceof Error ? err.message : "请求失败",
        },
      }))
    }
  }

  const handleToggle = (keyID: string) => {
    const next = expandedID === keyID ? null : keyID
    setExpandedID(next)
    HapticFeedback.lightImpact()
    if (next && usageMap[keyID]?.status !== "loaded" && usageMap[keyID]?.status !== "loading") {
      void loadUsage(keyID)
    }
  }

  const renderUsage = (keyID: string) => {
    const entry = usageMap[keyID]
    if (!entry || entry.status === "loading") {
      return (
        <HStack spacing={6} padding={{ top: 4 }}>
          <ProgressView progressViewStyle="circular" controlSize="mini" />
          <Text font="caption2" foregroundStyle="secondaryLabel">
            {localize("正在加载用量…")}
          </Text>
        </HStack>
      )
    }
    if (entry.status === "failed") {
      return (
        <Button buttonStyle="plain" action={() => void loadUsage(keyID, true)}>
          <HStack
            spacing={6}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            padding={{ top: 4 }}
          >
            <Image
              systemName="exclamationmark.triangle.fill"
              font="caption2"
              foregroundStyle="systemOrange"
            />
            <Text font="caption2" foregroundStyle="systemOrange" lineLimit={2}>
              {`${localize("加载失败")}：${localize(entry.error ?? "")} · ${localize("点击重试")}`}
            </Text>
          </HStack>
        </Button>
      )
    }
    const usage = entry.usage
    if (!usage) return null
    return (
      <VStack
        alignment="leading"
        spacing={4}
        padding={{ top: 6 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        <DetailRow
          label="今日 token"
          value={`${formatCompactTokenCount(usage.todayTokens)}${
            usage.todayRequests ? ` · ${usage.todayRequests} ${localize("次")}` : ""
          }`}
        />
        <DetailRow label="今日费用" value={formatMoney(usage.todayCost, "USD")} />
        <DetailRow label="累计 token" value={formatCompactTokenCount(usage.totalTokens)} />
        <DetailRow label="累计消耗" value={formatMoney(usage.totalCost, "USD")} />
      </VStack>
    )
  }

  const renderKeyRow = (key: APIKeySummary) => {
    const expanded = expandedID === key.id
    const lastUsed = key.lastUsedAt
      ? formatShortDateTime(key.lastUsedAt) ?? key.lastUsedAt
      : localize("从未使用")
    const expires = key.expiresAt ? formatShortDateTime(key.expiresAt) ?? key.expiresAt : null
    return (
      <VStack
        key={key.id}
        alignment="leading"
        spacing={6}
        padding={{ vertical: 6 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        <Button buttonStyle="plain" action={() => handleToggle(key.id)}>
          <VStack
            alignment="leading"
            spacing={5}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <HStack alignment="center" spacing={6} frame={{ maxWidth: "infinity" }}>
              <Image
                systemName={expanded ? "chevron.down" : "chevron.right"}
                font="caption2"
                foregroundStyle="tertiaryLabel"
              />
              <Text font="subheadline" fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
                {key.name}
              </Text>
              <Text
                font="caption2"
                fontWeight="medium"
                foregroundStyle={keyStatusColor(key.status)}
                padding={{ horizontal: 6, vertical: 1.5 }}
                background={<Capsule fill="quaternarySystemFill" />}
                lineLimit={1}
              >
                {localize(keyStatusLabel(key.status))}
              </Text>
              <Spacer minLength={0} />
              <Text
                font="caption"
                fontWeight="semibold"
                foregroundStyle="label"
                monospacedDigit={true}
                lineLimit={1}
                minScaleFactor={0.8}
              >
                {formatKeyQuota(key)}
              </Text>
            </HStack>
            <HStack alignment="center" spacing={6} frame={{ maxWidth: "infinity" }}>
              <Text font="caption2" foregroundStyle="secondaryLabel" monospaced={true} lineLimit={1}>
                {key.maskedKey}
              </Text>
              {key.groupName ? (
                <Text font="caption2" foregroundStyle="tertiaryLabel" lineLimit={1}>
                  {`· ${key.groupName}`}
                </Text>
              ) : null}
              <Spacer minLength={0} />
              <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
                {`${localize("剩余")} ${formatKeyRemaining(key)}`}
              </Text>
            </HStack>
            <HStack alignment="center" spacing={6} frame={{ maxWidth: "infinity" }}>
              <Text font="caption2" foregroundStyle="tertiaryLabel" lineLimit={1}>
                {`${localize("最后使用")} ${lastUsed}`}
              </Text>
              <Spacer minLength={0} />
              {expires ? (
                <Text font="caption2" foregroundStyle="tertiaryLabel" lineLimit={1}>
                  {`${localize("到期")} ${expires}`}
                </Text>
              ) : null}
            </HStack>
          </VStack>
        </Button>
        {expanded ? renderUsage(key.id) : null}
      </VStack>
    )
  }

  return (
    <Section
      header={<Text>{`${localize("密钥列表")} (${filteredKeys.length}/${keys.length})`}</Text>}
      footer={<Text>{localize("点击密钥查看今日与累计用量（结果缓存 10 分钟）")}</Text>}
    >
      {keys.length > 0 ? (
        <TextField
          title={localize("搜索密钥")}
          value={searchText}
          prompt={localize("按名称或打码密钥筛选")}
          keyboardType="default"
          textInputAutocapitalization="never"
          autocorrectionDisabled={true}
          onChanged={setSearchText}
        />
      ) : null}
      {keys.length === 0 ? (
        <Text font="caption" foregroundStyle="secondaryLabel">
          {localize("本地未缓存密钥列表，请先刷新该账号")}
        </Text>
      ) : filteredKeys.length === 0 ? (
        <Text font="caption" foregroundStyle="secondaryLabel">
          {localize("该账号暂无密钥")}
        </Text>
      ) : (
        filteredKeys.map(renderKeyRow)
      )}
    </Section>
  )
}
