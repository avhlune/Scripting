// ============================================================
// 米家小组件 · 卡片 UI（中号 + 小号）
// 上半：传感器名小字 + 大号粗体温度 / 柔和蓝湿度 / 电量徽标
// 下半：可点按开关胶囊（开态绿底深字，关态半透明白底），
//       3–4 个设备排 2×2；小号下半为圆形图标开关（最多 2 个）
// 点按 → AppIntent 取反开关 → Widget 刷新；全程 SF Symbols
// ============================================================

import {
  Button, Capsule, Circle, HStack, Image, RoundedRectangle, Spacer, Text, VStack, Widget, ZStack,
} from "scripting"
import { RefreshMijiaIntent, ToggleDeviceIntent } from "./app_intents"
import { MijiaData, TileState } from "./mijia"
import { THEME, fmtHum, fmtPower, fmtTemp, formatTime } from "./theme"

function isTransparent(): boolean {
  const w = Widget as any
  return !!(w.isTransparentMode || w.isBlurMode || w.isTransparentBackground)
}

function bgProps(): any {
  return isTransparent() ? {} : { widgetBackground: THEME.bg }
}

function RefreshButton() {
  return (
    <Button intent={RefreshMijiaIntent(undefined)} buttonStyle="plain">
      <ZStack frame={{ width: 20, height: 20 }}>
        <Circle fill={{ light: "rgba(255,255,255,0.10)", dark: "rgba(255,255,255,0.10)" } as any} />
        <Circle
          stroke={{
            shapeStyle: { light: "rgba(255,255,255,0.18)", dark: "rgba(255,255,255,0.16)" } as any,
            strokeStyle: { lineWidth: 0.7 },
          }}
        />
        <Image systemName="arrow.triangle.2.circlepath" font={{ name: "system", size: 9.5 }} foregroundStyle={THEME.muted} />
      </ZStack>
    </Button>
  )
}

// ── 传感器指标小组件 ──

function batterySymbol(v: number): string {
  if (v >= 60) return "battery.100"
  if (v >= 30) return "battery.50"
  return "battery.25"
}

function BatteryBadge({ value, small }: { value: number; small?: boolean }) {
  const low = value < 20
  const color = low ? THEME.orange : THEME.dim
  return (
    <HStack spacing={3} alignment="center">
      {small ? null : <Text font={10} foregroundStyle={THEME.dim} lineLimit={1}>电量</Text>}
      <Image systemName={batterySymbol(value)} font={{ name: "system", size: small ? 10 : 12 }} foregroundStyle={color} />
      <Text font={small ? 9.5 : 10.5} fontWeight="medium" foregroundStyle={color} monospacedDigit lineLimit={1}>{`${Math.round(value)}%`}</Text>
    </HStack>
  )
}

function HumidityStat({ value, size }: { value: number; size: number }) {
  return (
    <HStack spacing={3} alignment="lastTextBaseline">
      <Image systemName="drop.fill" font={{ name: "system", size: size * 0.7 }} foregroundStyle={THEME.accent} />
      <Text font={size} fontWeight="semibold" foregroundStyle={THEME.accent} monospacedDigit lineLimit={1} minScaleFactor={0.7}>{`${fmtHum(value)}%`}</Text>
    </HStack>
  )
}

// 大号温度 + 湿度 + 电量（参照 Magpie 主数值层级：bold，不用 heavy）
function SensorHero({ tile, compact }: { tile: TileState; compact?: boolean }) {
  const hasHum = tile.humidity !== null && tile.humidity !== undefined
  const hasBat = tile.battery !== null && tile.battery !== undefined
  return (
    <HStack spacing={10} alignment="lastTextBaseline" frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <HStack spacing={4} alignment="lastTextBaseline">
        <Image systemName="thermometer.medium" font={{ name: "system", size: compact ? 15 : 17 }} foregroundStyle={THEME.muted} />
        <Text font={compact ? 28 : 32} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1} minScaleFactor={0.6}>{`${fmtTemp(tile.temperature)}°`}</Text>
      </HStack>
      {hasHum ? <HumidityStat value={tile.humidity as number} size={compact ? 15 : 16} /> : null}
      <Spacer minLength={6} />
      {hasBat ? <BatteryBadge value={tile.battery as number} /> : null}
    </HStack>
  )
}// ── 开关胶囊（整个胶囊可点按） ──

function capsuleStatus(t: TileState): { text: string; color: any } | null {
  if (t.error === "离线" || !t.online) return { text: "离线", color: THEME.orange }
  if (t.error) return { text: t.error, color: THEME.orange }
  if (t.on === null || t.on === undefined) return { text: "…", color: THEME.dim }
  if (t.on) {
    const p = fmtPower(t.power)
    if (p) return { text: p, color: THEME.onCapsule }
  }
  return null
}

function SwitchCapsule({ tile, height }: { tile: TileState; height: number }) {
  const on = tile.on === true
  const offline = tile.error === "离线" || !tile.online
  const st = capsuleStatus(tile)
  const fg = on ? THEME.onCapsule : THEME.muted
  const iconColor = on ? THEME.onCapsule : offline ? THEME.dim : THEME.muted
  return (
    <Button intent={ToggleDeviceIntent(tile.did)} buttonStyle="plain">
      <ZStack frame={{ maxWidth: "infinity", height }}>
        <Capsule fill={on ? THEME.capsuleOn : THEME.capsuleOff} frame={{ maxWidth: "infinity", height }} />
        <HStack spacing={6} alignment="center" padding={{ leading: 12, trailing: 12 }} frame={{ maxWidth: "infinity", height }}>
          <Image systemName={tile.icon} font={{ name: "system", size: 13 }} foregroundStyle={iconColor} />
          <Text font={12} fontWeight="medium" foregroundStyle={offline ? THEME.dim : fg} lineLimit={1} minScaleFactor={0.7}>{tile.name}</Text>
          <Spacer minLength={4} />
          {st ? (
            <Text font={10.5} fontWeight="semibold" foregroundStyle={st.color} monospacedDigit lineLimit={1} minScaleFactor={0.7}>{st.text}</Text>
          ) : null}
        </HStack>
      </ZStack>
    </Button>
  )
}

// 非开关设备（第二个传感器 / 未识别）：同样式胶囊，仅展示，不可点
function InfoCapsule({ tile, height }: { tile: TileState; height: number }) {
  const parts: string[] = []
  if (tile.temperature !== null && tile.temperature !== undefined) parts.push(`${fmtTemp(tile.temperature)}°`)
  if (tile.humidity !== null && tile.humidity !== undefined) parts.push(`${fmtHum(tile.humidity)}%`)
  const value = parts.length ? parts.join(" ") : (tile.error || "无数据")
  return (
    <ZStack frame={{ maxWidth: "infinity", height }}>
      <Capsule fill={THEME.capsuleOff} frame={{ maxWidth: "infinity", height }} />
      <HStack spacing={6} alignment="center" padding={{ leading: 12, trailing: 12 }} frame={{ maxWidth: "infinity", height }}>
        <Image systemName="thermometer.medium" font={{ name: "system", size: 13 }} foregroundStyle={THEME.accent} />
        <Text font={12} fontWeight="medium" foregroundStyle={THEME.muted} lineLimit={1} minScaleFactor={0.7}>{tile.name}</Text>
        <Spacer minLength={4} />
        <Text font={10.5} fontWeight="semibold" foregroundStyle={parts.length ? THEME.muted : THEME.dim} monospacedDigit lineLimit={1} minScaleFactor={0.7}>{value}</Text>
      </HStack>
    </ZStack>
  )
}

function CapsuleTile({ tile, height }: { tile: TileState; height: number }) {
  if (tile.kind === "switch") return <SwitchCapsule tile={tile} height={height} />
  return <InfoCapsule tile={tile} height={height} />
}

// ── 小号圆形开关（只放图标，开态填绿） ──

function CircleSwitch({ tile }: { tile: TileState }) {
  const on = tile.on === true
  const offline = tile.error === "离线" || !tile.online
  const isSwitch = tile.kind === "switch"
  const icon = isSwitch ? tile.icon : "thermometer.medium"
  const iconColor = on ? THEME.onCapsule : offline ? THEME.orange : isSwitch ? THEME.muted : THEME.accent
  const body = (
    <ZStack frame={{ width: 44, height: 44 }}>
      <Circle fill={on ? THEME.capsuleOn : THEME.capsuleOff} frame={{ width: 44, height: 44 }} />
      <Image systemName={icon} font={{ name: "system", size: 17 }} foregroundStyle={iconColor} />
    </ZStack>
  )
  if (!isSwitch) return body
  return (
    <Button intent={ToggleDeviceIntent(tile.did)} buttonStyle="plain">
      {body}
    </Button>
  )
}// ── 错误 / 空状态 ──

function StatusCard({ data, small }: { data: MijiaData; small?: boolean }) {
  const needLogin = data.status === "unauthenticated" || data.status === "token_expired"
  const icon = needLogin ? "person.crop.circle.badge.exclamationmark" : data.status === "empty" ? "square.grid.2x2" : "exclamationmark.triangle"
  const title = needLogin ? "打开脚本重新登录" : data.status === "empty" ? "尚未选择设备" : "刷新失败"
  const sub = needLogin ? "米家登录已失效" : data.status === "empty" ? "打开脚本登录并勾选设备" : (data.message || "点右上角刷新重试")
  return (
    <VStack spacing={small ? 6 : 8} alignment="center" padding={16} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} {...bgProps()}>
      <Image systemName={icon} font={{ name: "system", size: small ? 22 : 26 }} foregroundStyle={needLogin ? THEME.orange : THEME.dim} />
      <Text font={small ? 12.5 : 14} fontWeight="semibold" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.7}>{title}</Text>
      <Text font={small ? 10 : 11} foregroundStyle={THEME.dim} lineLimit={2} minScaleFactor={0.8}>{sub}</Text>
      {needLogin ? null : <RefreshButton />}
    </VStack>
  )
}

// ── 主卡片 ──

export function MijiaCard({ data, family }: { data: MijiaData; family?: string }) {
  const widgetFamily = family || (Widget as any).family || "systemMedium"
  const small = widgetFamily === "systemSmall"

  if (data.status === "unauthenticated" || data.status === "token_expired" || data.status === "empty" || !data.tiles.length) {
    return <StatusCard data={data} small={small} />
  }

  const firstSensor = data.tiles.find((t) => t.kind === "sensor") || null
  const gridTiles = firstSensor ? data.tiles.filter((t) => t.did !== firstSensor.did) : data.tiles.slice()
  const shown = small ? gridTiles.slice(0, 2) : gridTiles.slice(0, 4)
  const failed = data.status === "error"

  // ── 小号：名称小字 + 大号温湿度，下方最多 2 个圆形开关 ──
  if (small) {
    return (
      <VStack alignment="leading" spacing={0} padding={{ top: 12, bottom: 12, leading: 13, trailing: 13 }} {...bgProps()}>
        {firstSensor ? (
          <VStack alignment="leading" spacing={0} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <Text font={10.5} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.7}>{firstSensor.name}</Text>
            <Spacer minLength={2} />
            <HStack spacing={6} alignment="lastTextBaseline" frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font={28} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1} minScaleFactor={0.55}>{`${fmtTemp(firstSensor.temperature)}°`}</Text>
              {firstSensor.humidity !== null && firstSensor.humidity !== undefined ? (
                <HumidityStat value={firstSensor.humidity} size={14} />
              ) : null}
            </HStack>
            <Spacer minLength={3} />
            <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
              {firstSensor.battery !== null && firstSensor.battery !== undefined ? (
                <BatteryBadge value={firstSensor.battery} small />
              ) : null}
              {failed ? <Text font={8.5} foregroundStyle={THEME.orange} lineLimit={1}>刷新失败</Text> : null}
              <Spacer minLength={2} />
              <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>{formatTime(data.updatedAt)}</Text>
            </HStack>
          </VStack>
        ) : (
          <HStack spacing={4} alignment="center" frame={{ height: 18, maxWidth: "infinity" }}>
            <Image systemName="house.fill" font={{ name: "system", size: 11 }} foregroundStyle={THEME.green} />
            <Text font={12.5} fontWeight="bold" foregroundStyle={THEME.text}>米家</Text>
            {failed ? <Text font={8.5} foregroundStyle={THEME.orange} lineLimit={1}>刷新失败</Text> : null}
            <Spacer minLength={2} />
            <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>{formatTime(data.updatedAt)}</Text>
          </HStack>
        )}
        <Spacer minLength={6} />
        {shown.length === 0 ? (
          <Text font={10} foregroundStyle={THEME.dim}>打开脚本勾选更多设备</Text>
        ) : (
          <HStack spacing={12} alignment="center" frame={{ maxWidth: "infinity", alignment: "leading" }}>
            {shown.map((t) => <CircleSwitch key={t.did} tile={t} />)}
          </HStack>
        )}
        <Spacer minLength={0} />
      </VStack>
    )
  }

  // ── 中号：传感器主指标 + 分隔线 + 开关胶囊（≤2 一排，3–4 个 2×2） ──
  const compact = !!firstSensor && shown.length > 2
  const capsuleH = compact ? 30 : 40
  const rowSpacing = compact ? 6 : 8
  const rows: TileState[][] = []
  if (shown.length <= 2) {
    rows.push(shown)
  } else {
    rows.push(shown.slice(0, 2))
    rows.push(shown.slice(2, 4))
  }

  return (
    <VStack alignment="leading" spacing={0} padding={{ top: 12, bottom: compact ? 10 : 12, leading: 14, trailing: 14 }} {...bgProps()}>
      <HStack spacing={6} alignment="center" frame={{ height: 16, maxWidth: "infinity" }}>
        {firstSensor ? (
          <Text font={11.5} fontWeight="medium" foregroundStyle={THEME.muted} lineLimit={1} minScaleFactor={0.7}>{firstSensor.name}</Text>
        ) : (
          <HStack spacing={5} alignment="center">
            <Image systemName="house.fill" font={{ name: "system", size: 12 }} foregroundStyle={THEME.green} />
            <Text font={12.5} fontWeight="bold" foregroundStyle={THEME.text}>米家</Text>
          </HStack>
        )}
        {failed ? <Text font={9.5} foregroundStyle={THEME.orange} lineLimit={1}>刷新失败</Text> : null}
        <Spacer minLength={4} />
        <Text font={9.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>{formatTime(data.updatedAt)}</Text>
        <RefreshButton />
      </HStack>
      {firstSensor ? (
        <VStack alignment="leading" spacing={0} frame={{ maxWidth: "infinity" }}>
          <Spacer minLength={compact ? 2 : 6} />
          <SensorHero tile={firstSensor} compact={compact} />
          <Spacer minLength={compact ? 4 : 8} />
          <RoundedRectangle fill={THEME.border} cornerRadius={0.5} frame={{ maxWidth: "infinity", height: 1 }} />
          <Spacer minLength={compact ? 6 : 8} />
        </VStack>
      ) : (
        <Spacer minLength={8} />
      )}
      {shown.length === 0 ? (
        <Text font={11} foregroundStyle={THEME.dim}>打开脚本勾选更多设备</Text>
      ) : (
        <VStack spacing={rowSpacing} frame={{ maxWidth: "infinity" }}>
          {rows.map((row, ri) => (
            <HStack key={String(ri)} spacing={8} alignment="center" frame={{ maxWidth: "infinity" }}>
              {row.map((t) => (
                <VStack key={t.did} frame={{ maxWidth: "infinity" }}>
                  <CapsuleTile tile={t} height={capsuleH} />
                </VStack>
              ))}
              {row.length === 1 ? <VStack frame={{ maxWidth: "infinity" }} /> : null}
            </HStack>
          ))}
        </VStack>
      )}
      <Spacer minLength={0} />
    </VStack>
  )
}