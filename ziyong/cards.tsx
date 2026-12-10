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
  MetricBalanceData,
  IpCardData,
  SubCardData,
} from "./types"
import { flagEmoji, getIpSettings } from "./ipcard"
import { maskIP } from "./ipinfo"
import { fmtGB } from "./sub"
import { buildCalendar, type CalendarData, type DayCell } from "./calendar"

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

function statusDotColor(statusText: string) {
  const s = (statusText || "").trim()
  if (s === "在线" || s === "就绪") return THEME.green
  if (s === "未配置" || s === "已配置" || s === "等待更新") return THEME.dim
  if (s.includes("拦截") || s.includes("无效") || s.includes("失败") || s.includes("错误")) {
    return THEME.orange
  }
  return THEME.yellow
}

function parseFooterRows(data: MetricBalanceData): { label: string; value: string; color?: any }[] {
  const raw = (data.footerLeft || "").trim()
  if (!raw) return []
  const parts = raw.split("·").map((s) => s.trim()).filter(Boolean)

  if (data.serviceId === "magpie") {
    if (parts.length >= 2 && parts[0].startsWith("$")) {
      return [
        { label: "今日费用", value: parts[0], color: THEME.orange },
        { label: "供应商", value: parts[1].replace(/个供应商$/, " 个"), color: THEME.text },
      ]
    }
    return [{ label: "状态", value: raw, color: THEME.dim }]
  }

  // WorkBuddy: "总积分 123,456 · 8/10 启用"
  if (parts.length >= 2 && parts[0].startsWith("总积分")) {
    const totalAll = parts[0].replace(/^总积分\s*/, "").trim()
    const enabled = parts[1].replace(/\s*启用$/, "").trim()
    return [
      { label: "总积分", value: totalAll || "--", color: THEME.text },
      { label: "已启用", value: enabled || "--", color: THEME.blue },
    ]
  }
  return [{ label: "说明", value: raw, color: THEME.dim }]
}

// ═════════════════════════════════════════════════════════════════
// 1. Magpie / WorkBuddy 指标卡片（小号紧凑 + 中号左右双栏）
// ═════════════════════════════════════════════════════════════════
export function MetricBalanceCard({
  data,
  family,
}: {
  data: MetricBalanceData
  family?: string
}) {
  const widgetFamily = family || (Widget as any).family || "systemSmall"
  const wide = widgetFamily === "systemMedium" || widgetFamily === "systemLarge"
  const pColor = remainColor(data.progressPct)
  const isWorkBuddy = data.serviceId === "workbuddy"
  const isMagpie = data.serviceId === "magpie"
  const mainNumColor = isMagpie ? THEME.purple : THEME.green
  const pctText = `${Math.round(data.progressPct * 10) / 10}%`
  const dotColor = statusDotColor(data.statusText)

  // ── 中号 / 大号：左主指标 + 进度条，右明细键值表 ──
  if (wide) {
    const extraRows = parseFooterRows(data)
    const detailRows: { label: string; value: string; color?: any }[] = [
      {
        label: data.subLabel1 || (isWorkBuddy ? "今日" : "请求"),
        value: data.subValue1 || "--",
        color: isWorkBuddy ? THEME.green : THEME.blue,
      },
      {
        label: data.subLabel2 || (isWorkBuddy ? "已用" : "成功率"),
        value: data.subValue2 || "--",
        color: isWorkBuddy ? THEME.orange : THEME.green,
      },
      ...extraRows,
    ]

    return (
      <VStack
        alignment="leading"
        spacing={0}
        padding={{ top: 12, bottom: 11, leading: 15, trailing: 15 }}
        widgetBackground={THEME.bg}
      >
        {/* 顶栏：图标 + 标题 + 状态 + 更新时间 + 刷新 */}
        <HStack spacing={6} alignment="center" frame={{ height: 20 }}>
          <BrandHeaderIcon
            iconName={data.iconName}
            iconColor={data.iconColor}
            iconImage={data.iconImage}
            svgCode={data.svgCode}
            size={isWorkBuddy ? 17 : 15}
          />
          <Text
            font={13}
            fontWeight="bold"
            foregroundStyle={data.brandTitleColor || THEME.text}
            lineLimit={1}
            minScaleFactor={0.8}
          >
            {data.brandTitle}
          </Text>
          {data.statusText ? (
            <HStack spacing={4} alignment="center" padding={{ leading: 2 }}>
              <Circle fill={dotColor} frame={{ width: 6, height: 6 }} />
              <Text font={10} fontWeight="medium" foregroundStyle={dotColor} lineLimit={1}>
                {data.statusText}
              </Text>
            </HStack>
          ) : null}
          <Spacer minLength={6} />
          <Text font={9} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
            {`更新于 ${formatTime(data.updatedAt)}`}
          </Text>
          <RefreshButton serviceId={data.serviceId} />
        </HStack>

        <Spacer minLength={8} />

        {/* 主体双栏 */}
        <HStack spacing={14} alignment="center" frame={{ maxWidth: "infinity" }}>
          {/* 左栏：主数值 + 进度条 */}
          <VStack
            alignment="leading"
            spacing={0}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <Text font={10.5} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
              {data.mainLabel}
            </Text>
            <Spacer minLength={3} />
            <HStack alignment="lastTextBaseline" spacing={2}>
              {data.prefix ? (
                <Text font={18} fontWeight="bold" foregroundStyle={mainNumColor} lineLimit={1}>
                  {data.prefix}
                </Text>
              ) : null}
              <Text
                font={29}
                fontWeight="bold"
                foregroundStyle={mainNumColor}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.5}
              >
                {data.mainValue}
              </Text>
            </HStack>
            <Spacer minLength={8} />
            <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
              <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
                {isMagpie ? "缓存命中" : "剩余比例"}
              </Text>
              <ProgressBar value={data.progressPct} color={pColor} height={4.5} />
              <Text
                font={10}
                fontWeight="bold"
                foregroundStyle={pColor}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.8}
              >
                {pctText}
              </Text>
            </HStack>
          </VStack>

          {/* 细竖分隔线 */}
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.5}
            frame={{ width: 1, height: 70 }}
          />

          {/* 右栏：关键指标明细 */}
          <VStack
            alignment="leading"
            spacing={5}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            {detailRows.map((row, idx) => (
              <HStack key={String(idx)} spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
                <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>
                  {row.label}
                </Text>
                <Spacer minLength={4} />
                <Text
                  font={11}
                  fontWeight="semibold"
                  foregroundStyle={row.color || THEME.text}
                  monospacedDigit
                  lineLimit={1}
                  minScaleFactor={0.68}
                >
                  {row.value}
                </Text>
              </HStack>
            ))}
          </VStack>
        </HStack>

        <Spacer minLength={0} />
      </VStack>
    )
  }

  // ── 小号：紧凑防截断布局 ──
  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 12, bottom: 11, leading: 13, trailing: 13 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={5} alignment="center" frame={{ height: 20 }}>
        <BrandHeaderIcon
          iconName={data.iconName}
          iconColor={data.iconColor}
          iconImage={data.iconImage}
          svgCode={data.svgCode}
          size={isWorkBuddy ? 16 : 15}
        />
        <Text
          font={12.5}
          fontWeight="bold"
          foregroundStyle={data.brandTitleColor || THEME.text}
          lineLimit={1}
          minScaleFactor={0.75}
          allowsTightening={true}
        >
          {data.brandTitle}
        </Text>
        <Spacer minLength={3} />
        <RefreshButton serviceId={data.serviceId} />
      </HStack>

      <Spacer minLength={5} />

      {/* 标签 */}
      <Text font={10} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
        {data.mainLabel}
      </Text>

      {/* 主大数值 */}
      <HStack alignment="lastTextBaseline" spacing={2}>
        {data.prefix ? (
          <Text font={17} fontWeight="bold" foregroundStyle={mainNumColor} lineLimit={1}>
            {data.prefix}
          </Text>
        ) : null}
        <Text
          font={25}
          fontWeight="bold"
          foregroundStyle={mainNumColor}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.5}
        >
          {data.mainValue}
        </Text>
      </HStack>

      <Spacer minLength={6} />

      {/* 进度条行 */}
      <HStack spacing={5} alignment="center" frame={{ maxWidth: "infinity" }}>
        {isMagpie ? (
          <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
            缓存
          </Text>
        ) : null}
        <ProgressBar value={data.progressPct} color={pColor} height={4} />
        <Text
          font={10}
          fontWeight="bold"
          foregroundStyle={pColor}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.8}
        >
          {pctText}
        </Text>
      </HStack>

      <Spacer minLength={6} />

      {/* 统计双项行 */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        <HStack spacing={3} alignment="center">
          <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
            {data.subLabel1 || (isWorkBuddy ? "今日" : "请求")}
          </Text>
          <Text
            font={10}
            fontWeight="bold"
            foregroundStyle={isWorkBuddy ? THEME.green : THEME.blue}
            monospacedDigit
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {data.subValue1 || "--"}
          </Text>
        </HStack>
        <Spacer minLength={4} />
        <HStack spacing={3} alignment="center">
          <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
            {data.subLabel2 || (isWorkBuddy ? "已用" : "成功率")}
          </Text>
          <Text
            font={10}
            fontWeight="bold"
            foregroundStyle={isWorkBuddy ? THEME.orange : THEME.green}
            monospacedDigit
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {data.subValue2 || "--"}
          </Text>
        </HStack>
      </HStack>

      <Spacer minLength={5} />

      {/* 底栏：精简时间格式，留出充足宽度给摘要 */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text
          font={8.5}
          foregroundStyle={THEME.dim}
          lineLimit={1}
          minScaleFactor={0.62}
        >
          {data.footerLeft || "--"}
        </Text>
        <Spacer minLength={4} />
        <Text
          font={8.5}
          foregroundStyle={THEME.dim}
          monospacedDigit
          lineLimit={1}
        >
          {formatTime(data.updatedAt)}
        </Text>
      </HStack>
    </VStack>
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
  if (tone === "blue") return "rgba(126,200,255,0.18)" as any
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
              font={14.5}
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
              font={14.5}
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
              foregroundStyle={THEME.blue}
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
              foregroundStyle={THEME.blue}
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
        font={17.5}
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

// ═════════════════════════════════════════════════════════════════
// 3. 日历卡片（小号按 5/6 行自适应防裁底 + 中号两周带农历/节日）
// ═════════════════════════════════════════════════════════════════
export function CalendarCard({ family }: { family?: string } = {}) {
  const data: CalendarData = buildCalendar()
  const widgetFamily = family || (Widget as any).family || "systemSmall"
  const wide = widgetFamily === "systemMedium" || widgetFamily === "systemLarge"
  const weekNames = ["日", "一", "二", "三", "四", "五", "六"]
  const rows = wide ? data.weeks : data.monthGrid
  const sixRows = !wide && rows.length >= 6
  const fiveRows = !wide && rows.length === 5

  const subColor = (c: DayCell) =>
    c.kind === "holiday" ? THEME.red : c.kind === "term" ? THEME.blue : THEME.dim

  const cell = (c: DayCell, showSub: boolean) => {
    if (c.empty) {
      return <VStack spacing={0} frame={{ maxWidth: "infinity" }} />
    }
    const dayFont = wide ? 15.5 : sixRows ? 11 : fiveRows ? 12 : 13
    return (
      <VStack
        spacing={wide ? 1 : 0}
        alignment="center"
        frame={{ maxWidth: "infinity" }}
      >
        {c.isToday ? (
          <ZStack frame={{ width: wide ? 24 : sixRows ? 16 : 18, height: wide ? 21 : sixRows ? 14 : 16 }}>
            <RoundedRectangle
              fill={{ light: "rgba(255,138,128,0.22)", dark: "rgba(255,138,128,0.24)" } as any}
              cornerRadius={6}
            />
            <Text
              font={dayFont}
              fontWeight="bold"
              foregroundStyle={THEME.red}
              monospacedDigit
              lineLimit={1}
            >
              {String(c.day)}
            </Text>
          </ZStack>
        ) : (
          <Text
            font={dayFont}
            fontWeight="regular"
            foregroundStyle={c.isWeekend ? THEME.dim : THEME.text}
            monospacedDigit
            lineLimit={1}
          >
            {String(c.day)}
          </Text>
        )}
        {showSub && c.sub ? (
          <Text
            font={9}
            foregroundStyle={c.isToday ? THEME.red : subColor(c)}
            lineLimit={1}
            minScaleFactor={0.7}
          >
            {c.sub}
          </Text>
        ) : null}
      </VStack>
    )
  }

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={
        wide
          ? { top: 12, bottom: 11, leading: 15, trailing: 15 }
          : sixRows
            ? { top: 9, bottom: 8, leading: 10, trailing: 10 }
            : { top: 11, bottom: 10, leading: 12, trailing: 12 }
      }
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={6} alignment="center" frame={{ height: sixRows ? 15 : 17 }}>
        <Text
          font={wide ? 17 : sixRows ? 14.5 : 16}
          fontWeight="bold"
          foregroundStyle={THEME.blue}
          lineLimit={1}
        >
          {data.monthLabel}
        </Text>
        <Spacer minLength={4} />
        <Text
          font={wide ? 10 : sixRows ? 9 : 9.5}
          foregroundStyle={THEME.dim}
          lineLimit={1}
          minScaleFactor={0.72}
        >
          {wide ? `${data.lunarFull} · ${data.year} · 第${data.weekNo}周` : data.lunarFull}
        </Text>
      </HStack>

      <Spacer minLength={wide ? 6 : sixRows ? 3 : 5} />

      {/* 星期表头 */}
      <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
        {weekNames.map((w, i) => (
          <VStack key={w} spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            <Text
              font={wide ? 10.5 : sixRows ? 9 : 9.5}
              fontWeight="medium"
              foregroundStyle={i === 0 || i === 6 ? THEME.blue : THEME.dim}
              lineLimit={1}
            >
              {w}
            </Text>
          </VStack>
        ))}
      </HStack>

      <Spacer minLength={wide ? 6 : sixRows ? 2 : 3} />

      {/* 日期网格 */}
      <VStack
        spacing={wide ? 7 : sixRows ? 1 : fiveRows ? 2.5 : 4}
        alignment="leading"
        frame={{ maxWidth: "infinity" }}
      >
        {rows.map((row, ri) => (
          <HStack key={String(ri)} spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            {row.map((c, ci) => (
              <VStack key={String(ci)} spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
                {cell(c, wide)}
              </VStack>
            ))}
          </HStack>
        ))}
      </VStack>

      <Spacer minLength={0} />
    </VStack>
  )
}
