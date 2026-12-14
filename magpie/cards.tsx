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
} from "./types"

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

      {/* 统计行：WorkBuddy 有「新增」时三列，否则两列 */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        {isWorkBuddy && typeof data.gain === "number" ? (
          <HStack spacing={3} alignment="center">
            <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>新增</Text>
            <Text
              font={9.5}
              fontWeight="bold"
              foregroundStyle={THEME.green}
              monospacedDigit
              lineLimit={1}
              minScaleFactor={0.7}
            >
              {`+${(data.gain || 0).toLocaleString("en-US")}`}
            </Text>
          </HStack>
        ) : null}
        {isWorkBuddy && typeof data.gain === "number" ? <Spacer minLength={4} /> : null}
        <HStack spacing={3} alignment="center">
          <Text font={9.5} foregroundStyle={THEME.dim} lineLimit={1}>
            {data.subLabel1 || (isWorkBuddy ? "今日" : "请求")}
          </Text>
          <Text
            font={isWorkBuddy && typeof data.gain === "number" ? 9.5 : 10}
            fontWeight="bold"
            foregroundStyle={
              isWorkBuddy && typeof data.gain === "number" ? THEME.yellow : isWorkBuddy ? THEME.green : THEME.blue
            }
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
            font={isWorkBuddy && typeof data.gain === "number" ? 9.5 : 10}
            fontWeight="bold"
            foregroundStyle={isWorkBuddy ? THEME.muted : THEME.green}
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

