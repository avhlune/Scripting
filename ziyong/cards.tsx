import {
  Button,
  Circle,
  GeometryReader,
  HStack,
  Image,
  RoundedRectangle,
  SVG,
  Script,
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

// ── 统一轻量刷新按钮（圆角微胶囊质感，完美复刻原图）──
// serviceId：只刷新当前组件；不传则兼容旧行为
export function RefreshButton({ serviceId }: { serviceId?: string } = {}) {
  return (
    <Button intent={RefreshWidgetIntent(serviceId)} buttonStyle="plain">
      <ZStack frame={{ width: 22, height: 22 }}>
        <Circle
          fill={{ light: "rgba(0,0,0,0.04)", dark: "rgba(255,255,255,0.08)" } as any}
        />
        <Circle
          stroke={{
            shapeStyle: { light: "rgba(0,0,0,0.06)", dark: "rgba(255,255,255,0.12)" } as any,
            strokeStyle: { lineWidth: 0.8 },
          }}
        />
        <Image
          systemName="arrow.triangle.2.circlepath"
          font={{ name: "system", size: 10.5 }}
          foregroundStyle={{ light: "#64748B", dark: "#94A3B8" } as any}
        />
      </ZStack>
    </Button>
  )
}

// ── 胶囊动态进度条 ──
export function ProgressBar({
  value,
  color,
  height = 4.5,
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
        fill={{ light: "#E2E8F0", dark: "#1E293B" } as any}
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

// ── 桥接状态指示（Loon 卡片）：已连接绿点，未连接琥珀点 + 警示三角形 ──


// ═════════════════════════════════════════════════════════════════
// 1. 中号媒体看板：Media Nexus 风格（精确像素级复刻原图）
// ═════════════════════════════════════════════════════════════════

// ═════════════════════════════════════════════════════════════════
// 2. 小号大额度/余额卡片：DeepSeek / WorkBuddy / CPAMP 风格
// ═════════════════════════════════════════════════════════════════
export function MetricBalanceCard({ data }: { data: MetricBalanceData }) {
  const pColor = remainColor(data.progressPct)
  const isWorkBuddy = data.serviceId === "workbuddy"
  const isDeepSeek = data.serviceId === "deepseek"
  const isCpamp = data.serviceId === "cpamp"
  const isMagpie = data.serviceId === "magpie"

  // 主数值颜色：WorkBuddy与DeepSeek原图均为绿色大字，CPAMP为深蓝，Magpie为紫色
  const mainNumColor = isCpamp
    ? ({ light: "#4338CA", dark: "#6366F1" } as any)
    : isMagpie
      ? ({ light: "#7C3AED", dark: "#A78BFA" } as any)
      : THEME.green

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 14, bottom: 12, leading: 14, trailing: 14 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏：字标或 图标+标题 + 纯轻量刷新图标 */}
      <HStack spacing={6} alignment="center" frame={{ height: 18 }}>
        {data.wordmarkImage && !data.iconImage ? (
          <Image
            image={data.wordmarkImage}
            resizable={true}
            frame={{ width: Math.round(19 * (248 / 57)), height: 19 }}
          />
        ) : (
          <HStack spacing={5} alignment="center">
            <BrandHeaderIcon
              iconName={data.iconName}
              iconColor={data.iconColor}
              iconImage={data.iconImage}
              svgCode={data.svgCode}
              size={isWorkBuddy ? 18 : 16}
            />
            {data.brandTitle ? (
              <Text
                font={13}
                fontWeight="bold"
                foregroundStyle={data.brandTitleColor || THEME.text}
                lineLimit={1}
                minScaleFactor={0.8}
                allowsTightening={true}
              >
                {data.brandTitle}
              </Text>
            ) : null}
          </HStack>
        )}
        <Spacer />
        <RefreshButton serviceId={data.serviceId} />
      </HStack>

      <Spacer minLength={7} />

      {/* 标签 */}
      <Text font={10.5} fontWeight="medium" foregroundStyle={THEME.dim}>
        {data.mainLabel}
      </Text>

      {/* 主大数值 */}
      <HStack alignment="lastTextBaseline" spacing={2}>
        {data.prefix ? (
          <Text font={19} fontWeight="bold" foregroundStyle={mainNumColor}>
            {data.prefix}
          </Text>
        ) : null}
        <Text
          font={isWorkBuddy ? 26 : 27}
          fontWeight="bold"
          foregroundStyle={mainNumColor}
          monospacedDigit
          lineLimit={1}
        >
          {data.mainValue}
        </Text>
        {isCpamp && (
          <Text
            font={14}
            fontWeight="bold"
            foregroundStyle={THEME.orange}
            monospacedDigit
          >
            {` ${data.costStr || "$85.06"}`}
          </Text>
        )}
      </HStack>

      <Spacer minLength={isWorkBuddy ? 9 : 7} />

      {/* Magpie：缓存命中单独放到进度条行；其它卡片保持原布局 */}
      <HStack spacing={6} alignment="center">
        {isMagpie ? (
          <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
            缓存命中
          </Text>
        ) : null}
        <ProgressBar value={data.progressPct} color={pColor} height={4.5} />
        <Text font={10.5} fontWeight="bold" foregroundStyle={pColor} monospacedDigit>
          {`${Math.round(data.progressPct * 10) / 10}%`}
        </Text>
      </HStack>

      <Spacer minLength={isWorkBuddy ? 8 : 7} />

      {/* 中间统计行 */}
      <HStack spacing={6} alignment="center">
        {isWorkBuddy ? (
          <>
            <HStack spacing={3} alignment="center">
              <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>{data.subLabel1 || "已签"}</Text>
              <Text font={10.5} fontWeight="bold" foregroundStyle={THEME.green} monospacedDigit lineLimit={1}>
                {data.subValue1}
              </Text>
            </HStack>
            <Spacer />
            <HStack spacing={3} alignment="center">
              <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>{data.subLabel2 || "已用"}</Text>
              <Text font={10.5} fontWeight="bold" foregroundStyle={THEME.orange} monospacedDigit lineLimit={1}>
                {data.subValue2}
              </Text>
            </HStack>
          </>
        ) : isDeepSeek ? (
          <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            <HStack spacing={3} alignment="center">
              <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
                {data.subLabel1 || "状态"}
              </Text>
              <Text font={10} fontWeight="medium" foregroundStyle={THEME.green} lineLimit={1}>
                {data.subValue1 || "正常"}
              </Text>
            </HStack>
            <Spacer />
            <HStack spacing={3} alignment="center">
              <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
                {data.subLabel2 || "近7日消费"}
              </Text>
              <Text
                font={10}
                fontWeight="semibold"
                foregroundStyle={THEME.text}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.75}
              >
                {data.subValue2}
              </Text>
            </HStack>
          </HStack>
        ) : isMagpie ? (
          <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            <HStack spacing={3} alignment="center">
              <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
                {data.subLabel1 || "已用"}
              </Text>
              <Text font={10} fontWeight="bold" foregroundStyle={THEME.orange} monospacedDigit lineLimit={1}>
                {data.subValue1 || "--"}
              </Text>
            </HStack>
            <Spacer />
            <HStack spacing={3} alignment="center">
              <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
                {data.subLabel2 || "重置"}
              </Text>
              <Text font={10} fontWeight="semibold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
                {data.subValue2 || "--"}
              </Text>
            </HStack>
          </HStack>
        ) : (
          <>
            <HStack spacing={3} alignment="center">
              <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>成功</Text>
              <Text font={10.5} fontWeight="bold" foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
                {data.subValue1 || "893"}
              </Text>
            </HStack>
            <Spacer />
            <HStack spacing={3} alignment="center">
              <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>失败</Text>
              <Text font={10.5} fontWeight="bold" foregroundStyle={THEME.red} monospacedDigit lineLimit={1}>
                {data.subValue2 || "63"}
              </Text>
            </HStack>
          </>
        )}
      </HStack>

      <Spacer minLength={isWorkBuddy ? 6 : 0} />

      {/* 底栏 */}
      <HStack spacing={2} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text
          font={8.5}
          fontWeight={isDeepSeek ? "medium" : "regular"}
          foregroundStyle={isDeepSeek ? THEME.green : THEME.dim}
          lineLimit={1}
          minScaleFactor={0.75}
        >
          {data.footerLeft}
        </Text>
        <Spacer minLength={4} />
        <Text
          font={8.5}
          foregroundStyle={THEME.dim}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.8}
        >
          {`更新于 ${formatTime(data.updatedAt)}`}
        </Text>
      </HStack>
    </VStack>
  )
}

// ═════════════════════════════════════════════════════════════════
// IP 检测卡片（对齐 NetworkInfo.sgmodule，支持小号 / 中号尺寸）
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

export function IpCard({ data, family }: { data: IpCardData; family?: string }) {
  const widgetFamily = family || (Widget as any).family || "systemSmall"
  const wide = widgetFamily === "systemMedium" || widgetFamily === "systemLarge"
  const { markIP } = getIpSettings()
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
  const lineColor =
    lineType === "家宽"
      ? THEME.green
      : lineType === "机房"
        ? THEME.orange
        : lineType === "商宽"
          ? THEME.blue
          : THEME.dim
  const originColor =
    originTag === "原生"
      ? THEME.green
      : originTag === "广播" || originTag.includes("VPN") || originTag.includes("代理") || originTag === "出口分流"
        ? THEME.yellow
        : originTag.includes("滥用") || originTag.includes("Tor")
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

  // ── 中号 / 大号卡片：左直连(含入口) + 右落地 + 顶栏策略与纯净度 ──
  if (wide) {
    const directMeta = [
      data.directPlace ? `🇨🇳 ${data.directPlace}` : "",
      data.directIsp,
    ]
      .filter(Boolean)
      .join(" · ")
    const entranceMeta = [data.entrancePlace, data.entranceIsp].filter(Boolean).join(" · ")
    const sourceBadge =
      data.puritySource === "ipapi"
        ? "ipapi.is"
        : data.puritySource === "mismatch"
          ? data.note || "IPPure 出口不同"
          : data.note

    return (
      <VStack
        alignment="leading"
        spacing={0}
        padding={{ top: 12, bottom: 11, leading: 15, trailing: 15 }}
        widgetBackground={THEME.bg}
      >
        {/* 顶栏：代理策略名 + 纯净度状态 + 刷新 */}
        <HStack spacing={6} alignment="center" frame={{ height: 20 }}>
          <Image
            systemName={data.policyName ? "shield.lefthalf.filled" : "globe"}
            font={{ name: "system", size: 12 }}
            foregroundStyle={vpnColor}
          />
          <Text
            font={12.5}
            fontWeight="bold"
            foregroundStyle={data.policyName ? THEME.text : vpnColor}
            lineLimit={1}
            minScaleFactor={0.65}
          >
            {data.policyName ? `代理策略: ${data.policyName}` : fallbackStatus}
          </Text>
          <Spacer minLength={6} />
          <HStack spacing={4} alignment="center">
            <Circle fill={pColor} frame={{ width: 6, height: 6 }} />
            <Text
              font={10.5}
              fontWeight="bold"
              foregroundStyle={pColor}
              monospacedDigit
              lineLimit={1}
              minScaleFactor={0.8}
            >
              {purityText}
            </Text>
          </HStack>
          <RefreshButton serviceId="ip" />
        </HStack>

        <Spacer minLength={7} />

        {/* 主体双栏：左直连/入口，右真实落地 */}
        <HStack spacing={12} alignment="top" frame={{ maxWidth: "infinity" }}>
          {/* 左栏：国内直连 + 入口或状态 */}
          <VStack
            alignment="leading"
            spacing={3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <Text font={9.5} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
              国内直连
            </Text>
            <Text
              font={13.5}
              fontWeight="bold"
              monospacedDigit
              foregroundStyle={THEME.text}
              lineLimit={1}
              minScaleFactor={0.6}
            >
              {data.directIp ? fmtIp(data.directIp) : "--"}
            </Text>
            <Text
              font={10}
              foregroundStyle={THEME.muted}
              lineLimit={1}
              minScaleFactor={0.65}
            >
              {directMeta || "--"}
            </Text>
            {data.entranceIp ? (
              <VStack alignment="leading" spacing={1} padding={{ top: 2 }}>
                <Text
                  font={9.5}
                  foregroundStyle={THEME.blue}
                  monospacedDigit
                  lineLimit={1}
                  minScaleFactor={0.65}
                >
                  {`入口 ${fmtIp(data.entranceIp)}`}
                </Text>
                {entranceMeta ? (
                  <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.7}>
                    {entranceMeta}
                  </Text>
                ) : null}
              </VStack>
            ) : (
              <VStack alignment="leading" spacing={1} padding={{ top: 2 }}>
                <Text font={9.5} fontWeight="medium" foregroundStyle={vpnColor} lineLimit={1}>
                  {`链路 · ${fallbackStatus}`}
                </Text>
                {data.ippureMismatchIp ? (
                  <Text
                    font={8.5}
                    foregroundStyle={THEME.yellow}
                    monospacedDigit
                    lineLimit={1}
                    minScaleFactor={0.65}
                  >
                    {`IPPure ${fmtIp(data.ippureMismatchIp)}`}
                  </Text>
                ) : null}
              </VStack>
            )}
          </VStack>

          {/* 细分隔线 */}
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.5}
            frame={{ width: 1, height: 68 }}
          />

          {/* 右栏：真实落地 IP / 位置 / 运营商(ASN) */}
          <VStack
            alignment="leading"
            spacing={3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <Text font={9.5} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
              代理落地
            </Text>
            <Text
              font={15.5}
              fontWeight="bold"
              monospacedDigit
              foregroundStyle={THEME.text}
              lineLimit={1}
              minScaleFactor={0.55}
            >
              {fmtIp(data.ip)}
            </Text>
            <HStack spacing={4} alignment="center">
              <Text font={11}>{flag || "📍"}</Text>
              <Text
                font={10.5}
                fontWeight="semibold"
                foregroundStyle={THEME.text}
                lineLimit={1}
                minScaleFactor={0.65}
              >
                {place || "--"}
              </Text>
            </HStack>
            <Text
              font={9.5}
              foregroundStyle={THEME.muted}
              lineLimit={1}
              minScaleFactor={0.6}
            >
              {orgAsn}
            </Text>
          </VStack>
        </HStack>

        <Spacer minLength={6} />

        {/* 底栏：属性标签 + 来源提示 + 更新时间 */}
        <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Text font={10} fontWeight="bold" foregroundStyle={lineColor} lineLimit={1}>
            {lineType}
          </Text>
          {originTag && originTag !== "--" ? (
            <>
              <Text font={10} foregroundStyle={THEME.dim}>·</Text>
              <Text
                font={10}
                fontWeight="bold"
                foregroundStyle={originColor}
                lineLimit={1}
                minScaleFactor={0.75}
              >
                {originTag}
              </Text>
            </>
          ) : null}
          {sourceBadge ? (
            <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.7}>
              {`(${sourceBadge})`}
            </Text>
          ) : null}
          <Spacer minLength={4} />
          <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
            {`更新于 ${formatTime(data.updatedAt)}`}
          </Text>
        </HStack>
      </VStack>
    )
  }

  // ── 小号卡片：紧凑展示策略名 / 落地 IP / 归属 / 运营商 / 属性与纯净度 ──
  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 12, bottom: 11, leading: 14, trailing: 14 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={5} alignment="center" frame={{ height: 18 }}>
        <Image
          systemName={data.policyName ? "shield.lefthalf.filled" : "globe"}
          font={{ name: "system", size: 11.5 }}
          foregroundStyle={vpnColor}
        />
        <Text
          font={11.5}
          fontWeight="bold"
          foregroundStyle={data.policyName ? THEME.text : vpnColor}
          lineLimit={1}
          minScaleFactor={0.65}
        >
          {topTitle}
        </Text>
        <Spacer minLength={3} />
        <RefreshButton serviceId="ip" />
      </HStack>

      <Spacer minLength={5} />

      {/* 真实落地 IP */}
      <Text
        font={19}
        fontWeight="bold"
        monospacedDigit
        foregroundStyle={THEME.text}
        lineLimit={1}
        minScaleFactor={0.45}
      >
        {fmtIp(data.ip)}
      </Text>

      <Spacer minLength={4} />

      {/* 归属地 */}
      <HStack spacing={4} alignment="center">
        <Text font={12}>{flag || "📍"}</Text>
        <Text
          font={11}
          fontWeight="semibold"
          foregroundStyle={THEME.text}
          lineLimit={1}
          minScaleFactor={0.6}
        >
          {place || "--"}
        </Text>
      </HStack>

      <Spacer minLength={2} />

      {/* 运营商 + ASN */}
      <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.55}>
        {orgAsn}
      </Text>

      <Spacer minLength={5} />

      {/* 底栏：线路类型 + 来源/标记 + 纯净度 */}
      <HStack spacing={3} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text font={10} fontWeight="bold" foregroundStyle={lineColor} lineLimit={1}>
          {lineType}
        </Text>
        {originTag && originTag !== "--" ? (
          <>
            <Text font={10} foregroundStyle={THEME.dim}>·</Text>
            <Text
              font={10}
              fontWeight="bold"
              foregroundStyle={originColor}
              lineLimit={1}
              minScaleFactor={0.75}
            >
              {originTag}
            </Text>
          </>
        ) : null}
        <Spacer minLength={2} />
        {data.puritySource === "ippure" && data.riskValue >= 0 ? (
          <>
            <Text font={10.5} fontWeight="bold" foregroundStyle={pColor} monospacedDigit>
              {`${Math.round(data.riskValue)}%`}
            </Text>
            <Text font={8} foregroundStyle={THEME.dim}>风险</Text>
          </>
        ) : (
          <Text
            font={9.5}
            fontWeight="bold"
            foregroundStyle={pColor}
            lineLimit={1}
            minScaleFactor={0.75}
          >
            {purityText}
          </Text>
        )}
      </HStack>
    </VStack>
  )
}

export function SubCard({ data }: { data: SubCardData }) {
  const pColor = remainColor(100 - data.pct)
  const remainTxt = data.totalBytes > 0 ? fmtGB(data.remainBytes) : "--"
  const dailyTxt = data.ok ? `${fmtGB(data.dailyBytes)} GB` : "--"
  const expireTxt = data.expireText || "--"

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 14, bottom: 12, leading: 14, trailing: 14 }}
      widgetBackground={THEME.bg}
    >
      <HStack spacing={6} alignment="center" frame={{ height: 18 }}>
        <Image
          systemName="paperplane.fill"
          font={{ name: "system", size: 14 }}
          foregroundStyle={THEME.blue}
        />
        <Text
          font={13}
          fontWeight="bold"
          foregroundStyle={THEME.text}
          lineLimit={1}
          minScaleFactor={0.6}
        >
          {data.name || "机场订阅"}
        </Text>
        <Spacer minLength={4} />
        <Text font={8} foregroundStyle={THEME.dim} lineLimit={1} monospacedDigit>
          {`更新于 ${formatTime(data.updatedAt)}`}
        </Text>
        <RefreshButton serviceId="sub" />
      </HStack>

      <Spacer minLength={9} />

      <Text font={10.5} fontWeight="medium" foregroundStyle={THEME.dim}>
        剩余流量
      </Text>
      <HStack alignment="lastTextBaseline" spacing={2}>
        <Text font={30} fontWeight="bold" foregroundStyle={THEME.blue} monospacedDigit lineLimit={1}>
          {remainTxt}
        </Text>
        <Text font={13} fontWeight="bold" foregroundStyle={THEME.blue}>GB</Text>
      </HStack>

      <Spacer minLength={9} />

      <HStack spacing={6} alignment="center">
        <ProgressBar value={data.pct} color={pColor} height={4.5} />
        <Text font={10.5} fontWeight="bold" foregroundStyle={pColor} monospacedDigit>
          {`${Math.round(data.pct * 10) / 10}%`}
        </Text>
      </HStack>

      <Spacer minLength={7} />

      <HStack spacing={4} alignment="center">
        <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>日均</Text>
        <Text font={10} fontWeight="bold" foregroundStyle={THEME.green} monospacedDigit lineLimit={1} minScaleFactor={0.8}>
          {dailyTxt}
        </Text>
        <Spacer />
        <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>重置</Text>
        <Text font={10} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1}>
          {data.daysToReset > 0 ? `${data.daysToReset}` : "--"}
        </Text>
      </HStack>

      <Spacer minLength={4} />

      <HStack spacing={2} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>
          {data.totalBytes > 0 ? `总量 ${fmtGB(data.totalBytes)} GB · 已用 ${Math.round(data.pct)}%` : "等待订阅数据"}
        </Text>
        <Spacer minLength={4} />
        <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
          {data.expireText ? `到期 ${data.expireText}` : ""}
        </Text>
      </HStack>
    </VStack>
  )
}

export function CalendarCard() {
  const data: CalendarData = buildCalendar()
  const family = (Widget as any).family || "systemSmall"
  const wide = family === "systemMedium" || family === "systemLarge"
  const weekNames = ["日", "一", "二", "三", "四", "五", "六"]
  // 小号放当月网格，6 行时会挤，字号跟着行数收一点
  const smallTight = !wide && data.monthGrid.length >= 5

  const subColor = (c: DayCell) =>
    c.kind === "holiday" ? THEME.red : c.kind === "term" ? THEME.blue : THEME.dim

  const cell = (c: DayCell, showSub: boolean) => {
    if (c.empty) {
      return <VStack spacing={0} frame={{ maxWidth: "infinity" }} />
    }
    return (
      <VStack spacing={wide ? 1 : 0} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text
          font={wide ? 16 : smallTight ? 12 : 13}
          fontWeight={c.isToday ? "bold" : "regular"}
          foregroundStyle={c.isToday ? THEME.red : c.isWeekend ? THEME.dim : THEME.text}
          monospacedDigit
          lineLimit={1}
        >
          {String(c.day)}
        </Text>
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

  const rows = wide ? data.weeks : data.monthGrid

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 13, bottom: 11, leading: 14, trailing: 14 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={6} alignment="center" frame={{ height: 16 }}>
        <Text font={17} fontWeight="bold" foregroundStyle={THEME.blue} lineLimit={1}>
          {data.monthLabel}
        </Text>
        <Spacer />
        <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.75}>
          {wide ? `${data.lunarFull}  ·  ${data.year}  ·  第${data.weekNo}周` : data.lunarFull}
        </Text>
      </HStack>

      <Spacer minLength={6} />

      {/* 星期表头 */}
      <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
        {weekNames.map((w, i) => (
          <VStack key={w} spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            <Text
              font={10}
              fontWeight="medium"
              foregroundStyle={i === 0 || i === 6 ? THEME.blue : THEME.dim}
              lineLimit={1}
            >
              {w}
            </Text>
          </VStack>
        ))}
      </HStack>

      <Spacer minLength={wide ? 5 : 4} />

      {/* 日期网格 */}
      <VStack spacing={wide ? 6 : smallTight ? 1.5 : 2.5} alignment="leading" frame={{ maxWidth: "infinity" }}>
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
