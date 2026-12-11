import {
  Button,
  Circle,
  GeometryReader,
  HStack,
  Image,
  RoundedRectangle,
  SVG,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
} from "scripting"
import { RefreshWidgetIntent } from "./app_intents"
import { THEME, formatTime, remainColor } from "./theme"
import {
  IpCardData,
  SubCardData,
} from "./types"
import { flagEmoji, getIpSettings } from "./ipcard"
import { maskIP } from "./ipinfo"
import { fmtGB } from "./sub"

// ── 品牌图标渲染（支持 SVG、UIImage、本地图片、SF Symbol）──
export function BrandHeaderIcon({
  iconName,
  iconColor,
  iconImage,
  iconPath,
  svgCode,
  size = 16,
}: {
  iconName?: string
  iconColor?: any
  iconImage?: any
  iconPath?: { light: string; dark: string } | string
  svgCode?: string
  size?: number
}) {
  if (svgCode) {
    return (
      <SVG
        code={svgCode}
        resizable={true}
        frame={{ width: size, height: size }}
      />
    )
  }
  if (iconImage) {
    return (
      <Image
        image={iconImage}
        resizable={true}
        frame={{ width: size, height: size }}
      />
    )
  }
  if (iconPath) {
    return (
      <Image
        filePath={iconPath}
        resizable={true}
        frame={{ width: size, height: size }}
      />
    )
  }
  return (
    <Image
      systemName={iconName || "circle.fill"}
      font={{ name: "system", size: size }}
      foregroundStyle={iconColor || THEME.blue}
    />
  )
}

// ── 统一轻量刷新按钮（深底半透明玻璃质感）──
export function RefreshButton({ serviceId }: { serviceId?: string } = {}) {
  return (
    <Button intent={RefreshWidgetIntent(serviceId)} buttonStyle="plain">
      <ZStack frame={{ width: 20, height: 20 }}>
        <Circle
          fill={{ light: "rgba(255,255,255,0.10)", dark: "rgba(255,255,255,0.10)" } as any}
        />
        <Circle
          stroke={{
            shapeStyle: { light: "rgba(255,255,255,0.18)", dark: "rgba(255,255,255,0.16)" } as any,
            strokeStyle: { lineWidth: 0.7 },
          }}
        />
        <Image
          systemName="arrow.triangle.2.circlepath"
          font={{ name: "system", size: 9.5 }}
          foregroundStyle={THEME.muted}
        />
      </ZStack>
    </Button>
  )
}

// ── 胶囊动态进度条 ──
export function ProgressBar({
  value,
  color,
  height = 4,
}: {
  value: number
  color?: any
  height?: number
}) {
  const v = Math.max(0, Math.min(100, value)) / 100
  const barColor = color || remainColor(value)
  const r = height / 2

  return (
    <ZStack alignment="leading" frame={{ maxWidth: "infinity", height }}>
      <RoundedRectangle
        fill={THEME.track}
        cornerRadius={r}
        frame={{ maxWidth: "infinity", height }}
      />
      <GeometryReader>
        {(p: any) =>
          v > 0 ? (
            <RoundedRectangle
              fill={barColor}
              cornerRadius={r}
              frame={{ width: Math.max(height, Math.round(p.size.width * v)), height }}
            />
          ) : (
            <VStack />
          )
        }
      </GeometryReader>
    </ZStack>
  )
}

// ═════════════════════════════════════════════════════════════════
// 2. IP 与订阅卡片（小号纯净 IP + 中号双栏底栏集成机场流量）
// ═════════════════════════════════════════════════════════════════
function purityColor(level: IpCardData["purityLevel"]) {
  if (level === "safe") return THEME.green
  if (level === "warn") return THEME.yellow
  if (level === "orange") return THEME.orange
  if (level === "danger") return THEME.red
  return THEME.dim
}

function formatOrgAsn(isp: string, asn: string): string {
  const o = (isp || "").trim()
  const a = (asn || "").trim()
  if (o && a) return o.toUpperCase().includes(a.toUpperCase()) ? o : `${o} (${a})`
  return o || a || "--"
}

function shortSubName(name: string): string {
  const s = (name || "").trim() || "订阅"
  return s.length > 8 ? s.slice(0, 8) + "…" : s
}

function tagPillBg(tone: "green" | "orange" | "yellow" | "blue" | "red" | "dim") {
  if (tone === "green") return "rgba(92,224,168,0.18)" as any
  if (tone === "orange" || tone === "yellow") return "rgba(255,198,97,0.18)" as any
  if (tone === "blue") return "rgba(37,99,235,0.18)" as any
  if (tone === "red") return "rgba(255,138,128,0.20)" as any
  return "rgba(255,255,255,0.12)" as any
}

function TagPill({
  text,
  fg,
  bg,
  font = 8.5,
}: {
  text: string
  fg: any
  bg: any
  font?: number
}) {
  return (
    <Text
      font={font}
      fontWeight="bold"
      foregroundStyle={fg}
      lineLimit={1}
      minScaleFactor={0.75}
      padding={{ top: 1.5, bottom: 1.5, leading: 4.5, trailing: 4.5 }}
      background={{
        style: bg,
        shape: { type: "rect", cornerRadius: 4.5, style: "continuous" },
      }}
    >
      {text}
    </Text>
  )
}

export function IpCard({
  data,
  sub,
  family,
}: {
  data: IpCardData
  sub?: SubCardData | null
  family?: string
}) {
  const widgetFamily = family || (Widget as any).family || "systemSmall"
  const wide = widgetFamily === "systemMedium" || widgetFamily === "systemLarge"
  const { markIP, hideDirectPlace } = getIpSettings()
  const fmtIp = (ip: string) => (markIP ? maskIP(ip) : ip)

  const vpnColor = data.vpnOn ? THEME.green : THEME.dim
  const lineType = data.lineType || data.isNative || "--"
  const originTag = data.originTag || data.isHomeBroadband || "--"
  const pLevel: IpCardData["purityLevel"] =
    data.purityLevel && data.purityLevel !== "muted"
      ? data.purityLevel
      : data.riskValue >= 0
        ? data.riskValue > 70
          ? "danger"
          : data.riskValue > 50
            ? "orange"
            : data.riskValue > 40
              ? "warn"
              : "safe"
        : "muted"
  const pColor = purityColor(pLevel)
  const lineTone: "green" | "orange" | "blue" | "dim" =
    lineType === "家宽"
      ? "green"
      : lineType === "机房"
        ? "orange"
        : lineType === "商宽" || lineType === "移动网络" || lineType === "移动"
          ? "blue"
          : "dim"
  const lineColor =
    lineTone === "green"
      ? THEME.green
      : lineTone === "orange"
        ? THEME.orange
        : lineTone === "blue"
          ? THEME.blue
          : THEME.dim
  const originTone: "green" | "yellow" | "red" | "dim" =
    originTag === "原生"
      ? "green"
      : originTag === "广播" ||
          originTag.includes("VPN") ||
          originTag.includes("代理") ||
          originTag === "出口分流"
        ? "yellow"
        : originTag.includes("滥用") || originTag.includes("Tor")
          ? "red"
          : "dim"
  const originColor =
    originTone === "green"
      ? THEME.green
      : originTone === "yellow"
        ? THEME.yellow
        : originTone === "red"
          ? THEME.red
          : THEME.dim

  const flag = flagEmoji(data.countryCode)
  const place = [data.country, data.city].filter(Boolean).join(" · ")
  const orgAsn = formatOrgAsn(data.isp, data.asn)
  const fallbackStatus =
    data.vpnStatus === "已连接"
      ? "VPN 已连接"
      : data.vpnStatus === "未连接"
        ? "VPN 未连接"
        : data.vpnStatus || "检测中"
  const topTitle = data.policyName || fallbackStatus
  const purityText =
    data.purityLabel && data.purityLabel !== "--"
      ? data.purityLabel
      : data.riskValue >= 0
        ? `${Math.round(data.riskValue)}% 风险`
        : "未评分"
  const refreshTime = formatTime(data.updatedAt)
  const sourceBadge =
    data.puritySource === "ipapi"
      ? data.note || "ipapi.is"
      : data.puritySource === "mismatch"
        ? data.note || "出口不同"
        : data.puritySource === "ippure"
          ? "IPPure"
          : data.note || ""

  // ── 中号 / 大号卡片：左右对称双栏 + 居中更新时间分隔带 + 底栏集成机场流量条 ──
  if (wide) {
    const directFlag = data.directPlace || data.directIp ? "🇨🇳" : "📍"
    const directPlaceText = hideDirectPlace
      ? data.directIsp || (data.directIp ? "中国" : "--")
      : [data.directPlace, data.directIsp].filter(Boolean).join(" · ") || "--"

    const hasSubBar = Boolean(sub)
    const subPct = sub ? Math.round(sub.pct * 10) / 10 : 0
    const subColor = sub ? remainColor(100 - sub.pct) : THEME.blue
    const subRemain = sub && sub.totalBytes > 0 ? `剩 ${fmtGB(sub.remainBytes)}G` : "待更新"
    const subRight =
      sub && sub.daysToReset > 0
        ? `${sub.daysToReset}天重置`
        : sub && sub.expireText
          ? `到期 ${sub.expireText.slice(5)}`
          : sub && sub.totalBytes > 0
            ? `总 ${fmtGB(sub.totalBytes)}G`
            : ""

    return (
      <VStack
        alignment="leading"
        spacing={0}
        padding={{ top: 10, bottom: 9, leading: 14, trailing: 14 }}
        widgetBackground={THEME.bg}
      >
        {/* 顶栏：策略名 + 纯净度 + 刷新 */}
        <HStack spacing={6} alignment="center" frame={{ height: 20 }}>
          <Image
            systemName={data.policyName ? "shield.lefthalf.filled" : "globe"}
            font={{ name: "system", size: 12 }}
            foregroundStyle={vpnColor}
          />
          <Text
            font={11.5}
            fontWeight="bold"
            foregroundStyle={THEME.text}
            lineLimit={1}
            minScaleFactor={0.65}
          >
            {topTitle}
          </Text>
          <Spacer minLength={6} />
          <HStack spacing={4} alignment="center">
            <Circle fill={pColor} frame={{ width: 6, height: 6 }} />
            <Text
              font={10}
              fontWeight="bold"
              foregroundStyle={pColor}
              monospacedDigit
              lineLimit={1}
              minScaleFactor={0.78}
            >
              {purityText}
            </Text>
          </HStack>
          <RefreshButton serviceId="ip" />
        </HStack>

        <Spacer minLength={5} />

        {/* 主体双栏（左右严格 4 行等字号等高度对称） */}
        <HStack spacing={12} alignment="center" frame={{ maxWidth: "infinity" }}>
          {/* 左栏：国内直连 + IP + 地区/运营商 + 入口/链路 */}
          <VStack
            alignment="leading"
            spacing={3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity", height: 15 }}>
              <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
                国内直连
              </Text>
              <Spacer minLength={0} />
            </HStack>
            <Text
              font={markIP ? 18 : 14.5}
              fontWeight="bold"
              monospacedDigit
              foregroundStyle={THEME.text}
              lineLimit={1}
              minScaleFactor={0.55}
            >
              {data.directIp ? fmtIp(data.directIp) : "--"}
            </Text>
            <HStack spacing={4} alignment="center">
              <Text font={10.5}>{directFlag}</Text>
              <Text
                font={10.5}
                fontWeight="semibold"
                foregroundStyle={THEME.text}
                lineLimit={1}
                minScaleFactor={0.62}
              >
                {directPlaceText}
              </Text>
            </HStack>
            {data.entranceIp ? (
              <Text
                font={9.5}
                foregroundStyle={THEME.muted}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.58}
              >
                {`入口 ${fmtIp(data.entranceIp)}${data.entrancePlace ? ` · ${data.entrancePlace}` : ""}`}
              </Text>
            ) : data.ippureMismatchIp ? (
              <Text
                font={9.5}
                foregroundStyle={THEME.muted}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.58}
              >
                {`IPPure ${fmtIp(data.ippureMismatchIp)}`}
              </Text>
            ) : (
              <Text
                font={9.5}
                foregroundStyle={THEME.muted}
                lineLimit={1}
                minScaleFactor={0.58}
              >
                {`链路 · ${fallbackStatus}`}
              </Text>
            )}
          </VStack>

          {/* 细竖分隔线 */}
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.5}
            frame={{ width: 1, height: 62 }}
          />

          {/* 右栏：代理落地 + 胶囊标签 + IP + 地区 + 运营商(ASN) */}
          <VStack
            alignment="leading"
            spacing={3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <HStack spacing={3.5} alignment="center" frame={{ maxWidth: "infinity", height: 15 }}>
              <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
                代理落地
              </Text>
              <Spacer minLength={2} />
              {lineType && lineType !== "--" ? (
                <TagPill text={lineType} fg={lineColor} bg={tagPillBg(lineTone)} font={8.5} />
              ) : null}
              {originTag && originTag !== "--" ? (
                <TagPill text={originTag} fg={originColor} bg={tagPillBg(originTone)} font={8.5} />
              ) : null}
            </HStack>
            <Text
              font={markIP ? 18 : 14.5}
              fontWeight="bold"
              monospacedDigit
              foregroundStyle={THEME.text}
              lineLimit={1}
              minScaleFactor={0.55}
            >
              {fmtIp(data.ip)}
            </Text>
            <HStack spacing={4} alignment="center">
              <Text font={10.5}>{flag || "📍"}</Text>
              <Text
                font={10.5}
                fontWeight="semibold"
                foregroundStyle={THEME.text}
                lineLimit={1}
                minScaleFactor={0.62}
              >
                {place || "--"}
              </Text>
            </HStack>
            <Text
              font={9.5}
              foregroundStyle={THEME.muted}
              lineLimit={1}
              minScaleFactor={0.58}
            >
              {orgAsn}
            </Text>
          </VStack>
        </HStack>

        <Spacer minLength={4} />

        {/* 分隔带：中间竖线与机场订阅正中展示更新时间 */}
        <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity", height: 12 }}>
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.25}
            frame={{ maxWidth: "infinity", height: 0.6 }}
          />
          <HStack spacing={2.5} alignment="center">
            <Image
              systemName="clock"
              font={{ name: "system", size: 8 }}
              foregroundStyle={THEME.dim}
            />
            <Text
              font={8.5}
              foregroundStyle={THEME.dim}
              monospacedDigit
              lineLimit={1}
            >
              {refreshTime}
            </Text>
          </HStack>
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.25}
            frame={{ maxWidth: "infinity", height: 0.6 }}
          />
        </HStack>

        {/* 底栏：已配机场则展示集成流量条，未配则展示数据来源 */}
        {hasSubBar && sub ? (
          <HStack
            spacing={6}
            alignment="center"
            padding={{ top: 3 }}
            frame={{ maxWidth: "infinity" }}
          >
            <Image
              systemName="paperplane.fill"
              font={{ name: "system", size: 9.5 }}
              foregroundStyle={THEME.purple}
            />
            <Text
              font={9.5}
              fontWeight="semibold"
              foregroundStyle={THEME.text}
              lineLimit={1}
              minScaleFactor={0.7}
            >
              {shortSubName(sub.name)}
            </Text>
            <Text
              font={9.5}
              fontWeight="bold"
              foregroundStyle={THEME.purple}
              monospacedDigit
              lineLimit={1}
              minScaleFactor={0.75}
            >
              {subRemain}
            </Text>
            <ProgressBar value={sub.pct} color={subColor} height={4} />
            <Text
              font={9}
              fontWeight="bold"
              foregroundStyle={subColor}
              monospacedDigit
              lineLimit={1}
            >
              {`${Math.round(subPct)}%`}
            </Text>
            {subRight ? (
              <Text
                font={8.5}
                foregroundStyle={THEME.dim}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.75}
              >
                {subRight}
              </Text>
            ) : null}
          </HStack>
        ) : (
          <HStack
            spacing={5}
            alignment="center"
            padding={{ top: 3 }}
            frame={{ maxWidth: "infinity" }}
          >
            <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.7}>
              {sourceBadge ? `来源 ${sourceBadge}` : "IP 与纯净度检测"}
            </Text>
            <Spacer minLength={4} />
            <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>
              {fallbackStatus}
            </Text>
          </HStack>
        )}
      </VStack>
    )
  }

  // ── 小号卡片：紧凑纯净 + 胶囊属性 + 底部刷新时间 ──
  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 10, bottom: 9, leading: 13, trailing: 13 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={5} alignment="center" frame={{ height: 19 }}>
        <Image
          systemName={data.policyName ? "shield.lefthalf.filled" : "globe"}
          font={{ name: "system", size: 11 }}
          foregroundStyle={vpnColor}
        />
        <Text
          font={11.5}
          fontWeight="bold"
          foregroundStyle={data.policyName ? THEME.text : vpnColor}
          lineLimit={1}
          minScaleFactor={0.62}
        >
          {topTitle}
        </Text>
        <Spacer minLength={3} />
        <RefreshButton serviceId="ip" />
      </HStack>

      <Spacer minLength={4} />

      {/* 真实落地 IP */}
      <Text
        font={markIP ? 22 : 17.5}
        fontWeight="bold"
        monospacedDigit
        foregroundStyle={THEME.text}
        lineLimit={1}
        minScaleFactor={0.45}
      >
        {fmtIp(data.ip)}
      </Text>

      <Spacer minLength={3} />

      {/* 归属地 */}
      <HStack spacing={4} alignment="center">
        <Text font={11}>{flag || "📍"}</Text>
        <Text
          font={10.5}
          fontWeight="semibold"
          foregroundStyle={THEME.text}
          lineLimit={1}
          minScaleFactor={0.62}
        >
          {place || "--"}
        </Text>
      </HStack>

      <Spacer minLength={2} />

      {/* 运营商 + ASN */}
      <Text font={9} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.55}>
        {orgAsn}
      </Text>

      <Spacer minLength={4.5} />

      {/* 属性胶囊 + 纯净度 */}
      <HStack spacing={3.5} alignment="center" frame={{ maxWidth: "infinity" }}>
        {lineType && lineType !== "--" ? (
          <TagPill text={lineType} fg={lineColor} bg={tagPillBg(lineTone)} font={8.5} />
        ) : null}
        {originTag && originTag !== "--" ? (
          <TagPill text={originTag} fg={originColor} bg={tagPillBg(originTone)} font={8.5} />
        ) : null}
        <Spacer minLength={3} />
        {data.puritySource === "ippure" && data.riskValue >= 0 ? (
          <HStack spacing={1.5} alignment="lastTextBaseline">
            <Text
              font={10}
              fontWeight="bold"
              foregroundStyle={pColor}
              monospacedDigit
              lineLimit={1}
              minScaleFactor={0.78}
            >
              {`${Math.round(data.riskValue)}%`}
            </Text>
            <Text font={8} foregroundStyle={THEME.dim} lineLimit={1}>
              风险
            </Text>
          </HStack>
        ) : (
          <Text
            font={9}
            fontWeight="bold"
            foregroundStyle={pColor}
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {purityText}
          </Text>
        )}
      </HStack>

      <Spacer minLength={3.5} />

      {/* 底栏：来源简注 + 刷新时间 */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text
          font={8}
          foregroundStyle={THEME.dim}
          lineLimit={1}
          minScaleFactor={0.65}
        >
          {sourceBadge || "--"}
        </Text>
        <Spacer minLength={4} />
        <Text
          font={8}
          foregroundStyle={THEME.dim}
          monospacedDigit
          lineLimit={1}
        >
          {`更新 ${refreshTime}`}
        </Text>
      </HStack>
    </VStack>
  )
}

