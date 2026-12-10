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
  SurgeCardData,
  WeatherCardData,
} from "./types"
import { flagEmoji } from "./ipcard"
import { fmtGB } from "./sub"
import { fmtRate, fmtSize } from "./surge"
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
// IP 检测卡片（集成自 ip-check）：出口 IP / 归属 / VPN / 风险
// ═════════════════════════════════════════════════════════════════
export function IpCard({ data }: { data: IpCardData }) {
  const vpnColor = data.vpnOn ? THEME.green : THEME.dim
  // 风险档次：低绿 / 中黄 / 高红
  const riskColor =
    data.riskValue > 60 ? THEME.red : data.riskValue >= 20 ? THEME.yellow : THEME.green
  // 线路类型：家宽绿 / 机房橙 / 未知灰
  const lineColor =
    data.isNative === "家宽" ? THEME.green : data.isNative === "机房" ? THEME.orange : THEME.dim
  // 原生/广播：原生绿 / 广播黄
  const originColor =
    data.isHomeBroadband === "原生"
      ? THEME.green
      : data.isHomeBroadband === "广播"
        ? THEME.yellow
        : THEME.dim
  const flag = flagEmoji(data.countryCode)
  const place = [data.country, data.city].filter(Boolean).join(" · ")

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 14, bottom: 12, leading: 14, trailing: 14 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏：VPN 状态 + 刷新 */}
      <HStack spacing={6} alignment="center" frame={{ height: 18 }}>
        <Image
          systemName="globe"
          font={{ name: "system", size: 13 }}
          foregroundStyle={vpnColor}
        />
        <Text font={13} fontWeight="bold" foregroundStyle={vpnColor} lineLimit={1}>
          {data.vpnStatus === "已连接" ? "VPN 已连接" : data.vpnStatus === "未连接" ? "VPN 未连接" : data.vpnStatus}
        </Text>
        <Spacer />
        <RefreshButton serviceId="ip" />
      </HStack>

      <Spacer minLength={9} />

      {/* 出口 IP */}
      <Text
        font={20}
        fontWeight="bold"
        monospacedDigit
        foregroundStyle={THEME.text}
        lineLimit={1}
        minScaleFactor={0.45}
      >
        {data.ip}
      </Text>

      <Spacer minLength={5} />

      {/* 归属地 */}
      <HStack spacing={5} alignment="center">
        <Text font={13}>{flag || "📍"}</Text>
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

      <Spacer minLength={3} />

      {/* 入口（国内家宽出口）/ 落地（代理出口）国家 */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        {data.entranceCountry ? (
          <>
            <Text font={9} foregroundStyle={THEME.dim} lineLimit={1}>入口</Text>
            <Text
              font={10.5}
              fontWeight="semibold"
              foregroundStyle={THEME.blue}
              lineLimit={1}
              minScaleFactor={0.7}
            >
              {data.entranceCountry}
            </Text>
          </>
        ) : null}
        <Text font={9} foregroundStyle={THEME.dim} lineLimit={1}>落地</Text>
        <Text
          font={10.5}
          fontWeight="semibold"
          foregroundStyle={THEME.green}
          lineLimit={1}
          minScaleFactor={0.7}
        >
          {data.landingCountry || "--"}
        </Text>
        <Spacer />
      </HStack>

      <Spacer minLength={7} />

      {/* 状态汇总 */}
      <HStack spacing={4} alignment="center">
        <Text
          font={10}
          fontWeight="bold"
          foregroundStyle={lineColor}
          lineLimit={1}
        >
          {data.isNative}
        </Text>
        <Text font={10} foregroundStyle={THEME.dim}>·</Text>
        <Text
          font={10}
          fontWeight="bold"
          foregroundStyle={originColor}
          lineLimit={1}
          minScaleFactor={0.8}
        >
          {data.isHomeBroadband}
        </Text>
        <Spacer />
        <Text font={10.5} fontWeight="bold" foregroundStyle={riskColor} monospacedDigit>
          {`${Math.round(data.riskValue)}%`}
        </Text>
        <Text font={8.5} foregroundStyle={THEME.dim}>风险</Text>
      </HStack>
    </VStack>
  )
}

// ═════════════════════════════════════════════════════════════════
// 机场订阅卡片：剩余流量 / 已用比例 / 今日用量 / 到期时间
// ═════════════════════════════════════════════════════════════════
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

// ═════════════════════════════════════════════════════════════════
// Surge 面板卡片：累计上下行 / 策略组数 / 节点延迟 / 剩余流量 / 运行模式
// ═════════════════════════════════════════════════════════════════
export function SurgeCard({ data, sub, ip }: { data: SurgeCardData; sub?: SubCardData; ip?: IpCardData }) {
  const on = data.ok
  const family = (Widget as any).family || "systemSmall"
  const wide = family === "systemMedium" || family === "systemLarge"

  const downTxt = fmtSize(data.totalDown)
  const upTxt = fmtSize(data.totalUp)
  const remainTxt = sub && sub.totalBytes > 0 ? `${fmtGB(sub.remainBytes)} GB` : "--"
  const delayTxt = data.delay > 0 ? `${data.delay} ms` : "--"
  const totalTxt = sub && sub.totalBytes > 0 ? `总额 ${fmtGB(sub.totalBytes)} GB` : ""

  const remainPct =
    sub && sub.totalBytes > 0 ? Math.max(0, 100 - Math.round(sub.pct)) : 0
  const daysLeft = (() => {
    if (!sub || !sub.expireText) return 0
    const t = Date.parse(sub.expireText.replace(/-/g, "/"))
    if (!t) return 0
    return Math.max(0, Math.ceil((t - Date.now()) / 86400000))
  })()

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 13, bottom: 11, leading: 14, trailing: 14 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={5} alignment="center" frame={{ height: 16 }}>
        <Image
          systemName="bolt.horizontal.circle.fill"
          font={{ name: "system", size: 13 }}
          foregroundStyle={THEME.blue}
        />
        <Text font={13} fontWeight="bold" foregroundStyle={THEME.text} lineLimit={1}>
          Surge
        </Text>
        <Circle fill={on ? THEME.green : THEME.orange} frame={{ width: 5, height: 5 }} />
        <Spacer />
        <Text font={8} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
          {`更新于 ${formatTime(data.updatedAt)}`}
        </Text>
        <RefreshButton serviceId="surge" />
      </HStack>

      <Spacer minLength={6} />

      {/* 两列大数字 */}
      <HStack spacing={0} alignment="top" frame={{ maxWidth: "infinity" }}>
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
          <HStack spacing={3} alignment="center">
            <Image
              systemName="arrow.down.circle.fill"
              font={{ name: "system", size: 9 }}
              foregroundStyle={THEME.green}
            />
            <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
              累计下行
            </Text>
          </HStack>
          <Text font={wide ? 24 : 20} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
            {downTxt}
          </Text>
        </VStack>
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
          <HStack spacing={3} alignment="center">
            <Image
              systemName="arrow.up.circle.fill"
              font={{ name: "system", size: 9 }}
              foregroundStyle={THEME.orange}
            />
            <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
              累计上行
            </Text>
          </HStack>
          <Text font={wide ? 24 : 20} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
            {upTxt}
          </Text>
        </VStack>
      </HStack>

      <Spacer minLength={6} />

      {/* 四指标 */}
      <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
          <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>策略组数</Text>
          <Text font={11} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1}>
            {data.groupCount > 0 ? String(data.groupCount) : "--"}
          </Text>
        </VStack>
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
          <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>出口位置</Text>
          <Text font={10.5} fontWeight="bold" foregroundStyle={THEME.blue} lineLimit={1} minScaleFactor={0.6}>
            {ip && ip.country ? (ip.city && ip.city !== ip.country ? `${ip.country} · ${ip.city}` : ip.country) : "--"}
          </Text>
        </VStack>
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
          <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>剩余流量</Text>
          <Text font={11} fontWeight="bold" foregroundStyle={THEME.green} monospacedDigit lineLimit={1} minScaleFactor={0.7}>
            {remainTxt}
          </Text>
        </VStack>
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
          <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>运行模式</Text>
          <Text font={10.5} fontWeight="bold" foregroundStyle={THEME.blue} lineLimit={1} minScaleFactor={0.7}>
            {data.mode}
          </Text>
        </VStack>
      </HStack>

      <Spacer minLength={4} />

      {/* 底栏 */}
      <HStack spacing={2} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text font={8} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.8}>
          {`Surge${totalTxt ? ` · ${totalTxt}` : ""}`}
        </Text>
        <Spacer minLength={4} />
        <Text font={8} fontWeight="medium" foregroundStyle={THEME.green} lineLimit={1} minScaleFactor={0.8}>
          {sub && sub.totalBytes > 0 ? `剩 ${remainPct}%${daysLeft > 0 ? ` · ${daysLeft} 天后到期` : ""}` : ""}
        </Text>
      </HStack>
    </VStack>
  )
}


// ═════════════════════════════════════════════════════════════════
// 日历卡片：两周日期 + 农历 / 节日 / 节气
// ═════════════════════════════════════════════════════════════════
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

// ═════════════════════════════════════════════════════════════════
// 天气卡片：当前天气 + 指标 + 五日预报
// ═════════════════════════════════════════════════════════════════
export function WeatherCard({ data }: { data: WeatherCardData }) {
  const family = (Widget as any).family || "systemSmall"
  const large = family === "systemLarge"
  const wide = large || family === "systemMedium"
  const now = new Date()
  const dateLabel = `${now.getMonth() + 1}月${now.getDate()}日·周${["日", "一", "二", "三", "四", "五", "六"][now.getDay()]}`

  const metric = (label: string, value: string, color?: any) => (
    <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
      <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>{label}</Text>
      <Text
        font={10}
        fontWeight="semibold"
        foregroundStyle={color || THEME.text}
        lineLimit={1}
        minScaleFactor={0.7}
      >
        {value}
      </Text>
    </VStack>
  )

  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: large ? 16 : 14, bottom: large ? 14 : 12, leading: 15, trailing: 15 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={6} alignment="center" frame={{ height: 18 }}>
        <Image
          systemName="location.fill"
          font={{ name: "system", size: 11 }}
          foregroundStyle={THEME.blue}
        />
        <Text font={13} fontWeight="bold" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.7}>
          {data.city || "定位中"}
        </Text>
        <Spacer />
        <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
          {formatTime(data.updatedAt)}
        </Text>
        <RefreshButton serviceId="weather" />
      </HStack>

      <Spacer minLength={large ? 10 : 7} />

      {/* 温度 + 天气 */}
      <HStack spacing={large ? 12 : 9} alignment="center" frame={{ maxWidth: "infinity" }}>
        <HStack alignment="lastTextBaseline" spacing={1}>
          <Text font={large ? 44 : 34} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1}>
            {data.temp}
          </Text>
          <Text font={large ? 18 : 14} fontWeight="bold" foregroundStyle={THEME.dim}>°</Text>
        </HStack>
        <Image
          systemName={data.symbolName || "cloud.sun.fill"}
          font={{ name: "system", size: large ? 30 : 22 }}
          foregroundStyle={THEME.orange}
        />
        <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity" }}>
          <Text font={large ? 11 : 9.5} foregroundStyle={THEME.dim} lineLimit={1}>
            {large ? dateLabel : data.condition}
          </Text>
          <Text font={large ? 13 : 11} fontWeight="semibold" foregroundStyle={THEME.text} lineLimit={1}>
            {large ? data.condition : `高 ${data.high}° 低 ${data.low}°`}
          </Text>
          {large ? (
            <Text font={10} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
              {`高 ${data.high}°  低 ${data.low}°`}
            </Text>
          ) : null}
        </VStack>
      </HStack>

      {large ? (
        <>
          <Spacer minLength={10} />
          <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            {metric("风向", data.wind)}
            {metric("湿度", data.humidity, THEME.blue)}
            {metric("AQI", data.aqiText ? `${data.aqiText} ${data.aqi}` : data.aqi, THEME.green)}
          </HStack>
          <Spacer minLength={6} />
          <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            {metric("能见度", data.visibility)}
            {metric("降水", data.rain)}
            {metric("更新", formatTime(data.updatedAt))}
          </HStack>
        </>
      ) : (
        <>
          <Spacer minLength={6} />
          <HStack spacing={0} alignment="center" frame={{ maxWidth: "infinity" }}>
            {metric("风", data.wind)}
            {metric("湿度", data.humidity, THEME.blue)}
            {metric("AQI", data.aqiText ? data.aqiText : data.aqi, THEME.green)}
          </HStack>
        </>
      )}

      {/* 五日预报 */}
      {large && data.days.length > 0 ? (
        <>
          <Spacer minLength={8} />
          <HStack spacing={0} alignment="top" frame={{ maxWidth: "infinity" }}>
            {data.days.slice(0, 5).map((d, i) => (
              <VStack key={String(i)} alignment="center" spacing={3} frame={{ maxWidth: "infinity" }}>
                <Text font={9} foregroundStyle={THEME.dim} lineLimit={1}>{d.week}</Text>
                <Image
                  systemName={d.icon}
                  font={{ name: "system", size: 15 }}
                  foregroundStyle={THEME.orange}
                />
                <Text font={9.5} fontWeight="semibold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1}>
                  {`${d.high}°`}
                </Text>
                <Text font={9} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>
                  {`${d.low}°`}
                </Text>
              </VStack>
            ))}
          </HStack>
        </>
      ) : null}
    </VStack>
  )
}
