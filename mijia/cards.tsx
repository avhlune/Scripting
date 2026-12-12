// ============================================================
// 米家小组件 · 卡片 UI（中号多设备 + 小号简化版）
// 顶部传感器一行，下方开关磁贴（2 个左右排，3–4 个 2×2）
// 点按磁贴 → AppIntent 取反开关 → Widget 刷新
// ============================================================

import {
  Button, Circle, HStack, Image, RoundedRectangle, Spacer, Text, VStack, Widget, ZStack,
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

function switchStatusText(t: TileState): { text: string; color: any } {
  if (t.error === "离线" || !t.online) return { text: "离线", color: THEME.orange }
  if (t.on === null || t.on === undefined) return { text: "读取中", color: THEME.dim }
  if (t.on) {
    const p = fmtPower(t.power)
    return { text: p ? `已开 · ${p}` : "已开", color: THEME.green }
  }
  return { text: "已关", color: THEME.dim }
}

function sensorStatusText(t: TileState): string {
  const parts: string[] = []
  if (t.temperature !== null && t.temperature !== undefined) parts.push(`${fmtTemp(t.temperature)}°`)
  if (t.humidity !== null && t.humidity !== undefined) parts.push(`${fmtHum(t.humidity)}%`)
  return parts.length ? parts.join(" · ") : (t.error || "无数据")
}

// ── 开关磁贴（可点按） ──

function SwitchTile({ tile, compact, height }: { tile: TileState; compact?: boolean; height?: number }) {
  const on = tile.on === true
  const st = switchStatusText(tile)
  const iconColor = !tile.online ? THEME.dim : on ? THEME.green : THEME.muted
  const fill = on ? THEME.tileOn : THEME.tile
  const body = compact ? (
    <HStack spacing={8} alignment="center" padding={{ top: 6, bottom: 6, leading: 10, trailing: 8 }} frame={{ maxWidth: "infinity", height, alignment: "leading" }}>
      <Image systemName={tile.icon} font={{ name: "system", size: 15 }} foregroundStyle={iconColor} />
      <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font={11} fontWeight="medium" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.7}>{tile.name}</Text>
        <Text font={9.5} fontWeight="medium" foregroundStyle={st.color} lineLimit={1} minScaleFactor={0.7}>{st.text}</Text>
      </VStack>
    </HStack>
  ) : (
    <VStack alignment="leading" spacing={4} padding={{ top: 10, bottom: 10, leading: 12, trailing: 12 }} frame={{ maxWidth: "infinity", height, alignment: "leading" }}>
      <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Image systemName={tile.icon} font={{ name: "system", size: 18 }} foregroundStyle={iconColor} />
        <Spacer minLength={4} />
        <Circle fill={st.color} frame={{ width: 6, height: 6 }} />
      </HStack>
      <Spacer minLength={2} />
      <Text font={12} fontWeight="medium" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.7}>{tile.name}</Text>
      <Text font={10.5} fontWeight="semibold" foregroundStyle={st.color} monospacedDigit lineLimit={1} minScaleFactor={0.7}>{st.text}</Text>
    </VStack>
  )
  return (
    <Button intent={ToggleDeviceIntent(tile.did)} buttonStyle="plain">
      <ZStack frame={{ maxWidth: "infinity", height }}>
        <RoundedRectangle fill={fill} cornerRadius={12} frame={{ maxWidth: "infinity", height }} />
        {body}
      </ZStack>
    </Button>
  )
}

// ── 传感器磁贴（第二个传感器时占磁贴位） ──

function SensorTile({ tile, compact, height }: { tile: TileState; compact?: boolean; height?: number }) {
  const text = sensorStatusText(tile)
  const inner = compact ? (
    <HStack spacing={8} alignment="center" padding={{ top: 6, bottom: 6, leading: 10, trailing: 8 }} frame={{ maxWidth: "infinity", height, alignment: "leading" }}>
      <Image systemName="thermometer.medium" font={{ name: "system", size: 15 }} foregroundStyle={THEME.accent} />
      <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font={11} fontWeight="medium" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.7}>{tile.name}</Text>
        <Text font={9.5} fontWeight="medium" foregroundStyle={THEME.muted} monospacedDigit lineLimit={1}>{text}</Text>
      </VStack>
    </HStack>
  ) : (
    <VStack alignment="leading" spacing={4} padding={{ top: 10, bottom: 10, leading: 12, trailing: 12 }} frame={{ maxWidth: "infinity", height, alignment: "leading" }}>
      <Image systemName="thermometer.medium" font={{ name: "system", size: 18 }} foregroundStyle={THEME.accent} />
      <Spacer minLength={2} />
      <Text font={12} fontWeight="medium" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.7}>{tile.name}</Text>
      <Text font={10.5} fontWeight="semibold" foregroundStyle={THEME.muted} monospacedDigit lineLimit={1}>{text}</Text>
    </VStack>
  )
  return (
    <ZStack frame={{ maxWidth: "infinity", height }}>
      <RoundedRectangle fill={THEME.tile} cornerRadius={12} frame={{ maxWidth: "infinity", height }} />
      {inner}
    </ZStack>
  )
}

function Tile({ tile, compact, height }: { tile: TileState; compact?: boolean; height?: number }) {
  if (tile.kind === "switch") return <SwitchTile tile={tile} compact={compact} height={height} />
  return <SensorTile tile={tile} compact={compact} height={height} />
}

// ── 顶部传感器行 ──

function SensorHeader({ tile }: { tile: TileState }) {
  return (
    <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font={11} lineLimit={1}>🌡</Text>
      <Text font={11.5} fontWeight="medium" foregroundStyle={THEME.muted} lineLimit={1} minScaleFactor={0.6}>{tile.name}</Text>
      <Text font={13} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1}>{fmtTemp(tile.temperature)}°</Text>
      <Text font={10} lineLimit={1}>💧</Text>
      <Text font={12} fontWeight="semibold" foregroundStyle={THEME.accent} monospacedDigit lineLimit={1}>{fmtHum(tile.humidity)}%</Text>
      {tile.battery !== null && tile.battery !== undefined ? (
        <Text font={9} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>{`🔋${Math.round(tile.battery)}%`}</Text>
      ) : null}
    </HStack>
  )
}

// ── 错误 / 空状态 ──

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
  const shown = small ? gridTiles.slice(0, firstSensor ? 2 : 4) : gridTiles.slice(0, 4)

  // ── 小号 ──
  if (small) {
    const twoCols = shown.length > 1
    return (
      <VStack alignment="leading" spacing={0} padding={{ top: 12, bottom: 12, leading: 12, trailing: 12 }} {...bgProps()}>
        <HStack spacing={4} alignment="center" frame={{ height: 18, maxWidth: "infinity" }}>
          {firstSensor ? (
            <HStack spacing={3} alignment="center" frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text font={10} lineLimit={1}>🌡</Text>
              <Text font={14} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1}>{fmtTemp(firstSensor.temperature)}°</Text>
              <Text font={9} lineLimit={1}>💧</Text>
              <Text font={11} fontWeight="semibold" foregroundStyle={THEME.accent} monospacedDigit lineLimit={1}>{fmtHum(firstSensor.humidity)}%</Text>
            </HStack>
          ) : (
            <HStack spacing={4} alignment="center">
              <Image systemName="house.fill" font={{ name: "system", size: 11 }} foregroundStyle={THEME.green} />
              <Text font={12} fontWeight="bold" foregroundStyle={THEME.text}>米家</Text>
            </HStack>
          )}
          <Spacer minLength={2} />
          <Text font={8.5} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>{formatTime(data.updatedAt)}</Text>
        </HStack>
        <Spacer minLength={8} />
        {shown.length === 0 ? (
          <Text font={10} foregroundStyle={THEME.dim}>打开脚本选择设备</Text>
        ) : twoCols ? (
          <HStack spacing={8} alignment="top" frame={{ maxWidth: "infinity" }}>
            {shown.slice(0, 2).map((t) => (
              <VStack key={t.did} frame={{ maxWidth: "infinity" }}>
                <Tile tile={t} height={firstSensor ? 84 : 44} compact={!firstSensor} />
              </VStack>
            ))}
          </HStack>
        ) : (
          <Tile tile={shown[0]} height={96} />
        )}
        {shown.length > 2 ? (
          <VStack spacing={8} padding={{ top: 8 }}>
            <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
              {shown.slice(2, 4).map((t) => (
                <VStack key={t.did} frame={{ maxWidth: "infinity" }}>
                  <Tile tile={t} compact height={44} />
                </VStack>
              ))}
              {shown.length === 3 ? <VStack frame={{ maxWidth: "infinity" }} /> : null}
            </HStack>
          </VStack>
        ) : null}
        <Spacer minLength={0} />
      </VStack>
    )
  }

  // ── 中号 ──
  const rows: TileState[][] = []
  if (shown.length <= 2) {
    rows.push(shown)
  } else {
    rows.push(shown.slice(0, 2))
    rows.push(shown.slice(2, 4))
  }
  const compact = shown.length > 2
  const tileH = compact ? 47 : 96

  return (
    <VStack alignment="leading" spacing={0} padding={{ top: 12, bottom: 12, leading: 14, trailing: 14 }} {...bgProps()}>
      <HStack spacing={6} alignment="center" frame={{ height: 20, maxWidth: "infinity" }}>
        {firstSensor ? (
          <SensorHeader tile={firstSensor} />
        ) : (
          <HStack spacing={5} alignment="center">
            <Image systemName="house.fill" font={{ name: "system", size: 13 }} foregroundStyle={THEME.green} />
            <Text font={13} fontWeight="bold" foregroundStyle={THEME.text}>米家</Text>
            {data.status === "error" ? (
              <Text font={9.5} foregroundStyle={THEME.orange} lineLimit={1}>刷新失败</Text>
            ) : null}
          </HStack>
        )}
        <Spacer minLength={4} />
        <Text font={9} foregroundStyle={THEME.dim} monospacedDigit lineLimit={1}>{formatTime(data.updatedAt)}</Text>
        <RefreshButton />
      </HStack>
      <Spacer minLength={8} />
      {shown.length === 0 ? (
        <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "leading" }}>
          <Text font={11} foregroundStyle={THEME.dim}>打开脚本勾选更多设备</Text>
        </VStack>
      ) : (
        <VStack spacing={8} frame={{ maxWidth: "infinity" }}>
          {rows.map((row, ri) => (
            <HStack key={String(ri)} spacing={8} alignment="top" frame={{ maxWidth: "infinity" }}>
              {row.map((t) => (
                <VStack key={t.did} frame={{ maxWidth: "infinity" }}>
                  <Tile tile={t} compact={compact} height={tileH} />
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