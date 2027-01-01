import {
  Capsule,
  HStack,
  Image,
  Link,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
  type Color,
} from "scripting"
import { BG_IMAGE_PATH, hasCustomBgImage, type WidgetConfig } from "./config"
import type { WidgetModel } from "./weatherService"

function getTextColor(config: WidgetConfig): Color {
  return (config.globalColor || "#FFFFFF") as Color
}

function getBgStyle(model: WidgetModel, config: WidgetConfig): Color {
  return (model.isNight ? config.nightColor : config.dayColor) as Color
}

function withBgModifier(config: WidgetConfig, model: WidgetModel) {
  const customBgExists = config.useCustomBgImage && hasCustomBgImage()
  if (customBgExists) {
    return {
      content: (
        <Image
          filePath={BG_IMAGE_PATH}
          resizable
          scaleToFill
        />
      ),
      alignment: "center" as const,
    }
  }
  return getBgStyle(model, config)
}

function TempRangeBar({
  progress,
  width,
  height,
  fgColor,
}: {
  progress: number
  width: number
  height: number
  fgColor: Color
}) {
  const clamped = Math.max(0.12, Math.min(1, progress))
  const fillWidth = Math.max(height, Math.round(width * clamped))
  return (
    <ZStack alignment="leading" frame={{ width, height }}>
      <Capsule
        fill="rgba(255,255,255,0.22)"
        frame={{ width, height }}
      />
      <Capsule
        fill={fgColor}
        frame={{ width: fillWidth, height }}
      />
    </ZStack>
  )
}

function HourlyBar({
  ratio,
  barColor,
}: {
  ratio: number
  barColor: Color
}) {
  const trackH = 24
  const clamped = Math.max(0.2, Math.min(1, ratio))
  const fillH = Math.max(5, Math.round(trackH * clamped))
  return (
    <ZStack alignment="bottom" frame={{ width: 5, height: trackH }}>
      <Capsule
        fill="rgba(255,255,255,0.22)"
        frame={{ width: 5, height: trackH }}
      />
      <Capsule
        fill={barColor}
        frame={{ width: 5, height: fillH }}
      />
    </ZStack>
  )
}

function TopBar({
  model,
  config,
  compact,
}: {
  model: WidgetModel
  config: WidgetConfig
  compact: boolean
}) {
  const fg = getTextColor(config)
  const district = model.locationArea?.district || "定位中"
  const street = model.locationArea?.street || model.locationArea?.city || ""

  return (
    <HStack alignment="center" spacing={6} frame={{ maxWidth: "infinity" }}>
      {config.isShowLocation ? (
        <VStack alignment="leading" spacing={1} frame={{ width: compact ? 52 : 60, alignment: "leading" }}>
          <Text
            font={compact ? 11 : 12}
            fontWeight="medium"
            foregroundStyle={fg}
            lineLimit={1}
            minScaleFactor={0.75}
          >
            {district}
          </Text>
          <Text
            font={compact ? 10 : 11}
            foregroundStyle={fg}
            opacity={0.85}
            lineLimit={1}
            minScaleFactor={0.75}
          >
            {street || "当前位置"}
          </Text>
        </VStack>
      ) : null}

      <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text
          font={compact ? 11 : 12}
          fontWeight="medium"
          foregroundStyle={fg}
          lineLimit={1}
          minScaleFactor={0.75}
        >
          {model.dateTitle}
        </Text>
        <Text
          font={compact ? 10 : 11}
          foregroundStyle={fg}
          opacity={0.9}
          lineLimit={1}
          minScaleFactor={0.75}
        >
          {model.weekDayText} {model.lunarText}
        </Text>
      </VStack>

      <HStack alignment="center" spacing={6}>
        <Image
          systemName={model.realtimeSymbol}
          resizable
          scaleToFit
          foregroundStyle={fg}
          frame={{ width: compact ? 22 : 26, height: compact ? 22 : 26 }}
        />

        <Text
          font={compact ? 28 : 32}
          fontWeight="regular"
          fontDesign="rounded"
          foregroundStyle={fg}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.7}
        >
          {model.errorMessage ? "--" : model.currentTemp}
        </Text>

        <VStack alignment="center" spacing={2} frame={{ width: compact ? 50 : 56 }}>
          <HStack frame={{ width: compact ? 50 : 56 }}>
            <Text font={10} fontWeight="semibold" foregroundStyle={fg} monospacedDigit>
              {model.errorMessage ? "--" : model.todayMin}
            </Text>
            <Spacer />
            <Text font={10} fontWeight="semibold" foregroundStyle={fg} monospacedDigit>
              {model.errorMessage ? "--" : model.todayMax}
            </Text>
          </HStack>

          <TempRangeBar
            progress={model.tempProgress}
            width={compact ? 50 : 56}
            height={5}
            fgColor={fg}
          />

          <Text
            font={9}
            fontWeight="semibold"
            foregroundStyle="rgba(255,255,255,0.95)"
            lineLimit={1}
            minScaleFactor={0.7}
            frame={{ width: compact ? 50 : 56, height: 13 }}
            background={{
              style: model.aqiColor as Color,
              shape: { type: "rect", cornerRadius: 4, style: "continuous" },
            }}
          >
            {model.errorMessage ? "--" : model.aqiValue} - {model.aqiDesc}
          </Text>
        </VStack>
      </HStack>
    </HStack>
  )
}

function LeftEventOrQuoteSection({
  model,
  config,
  compact,
}: {
  model: WidgetModel
  config: WidgetConfig
  compact: boolean
}) {
  const fg = getTextColor(config)
  const calUrl = `calshow:${Math.floor(Date.now() / 1000) - 978307200}`

  if (model.showYY || model.events.length === 0) {
    const yyText = model.hitokoto?.hitokoto || (model.events.length === 0 && !model.showYY ? "近期暂无日历日程" : "保持热爱，奔赴山海。")
    const yyFrom = model.hitokoto
      ? [model.hitokoto.from_who, model.hitokoto.from].filter(Boolean).join("   ")
      : ""

    return (
      <Link url={calUrl} buttonStyle="plain">
        <VStack
          alignment="leading"
          spacing={4}
          frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
        >
          <Spacer />
          <Text
            font={compact ? 11 : 12}
            fontWeight="light"
            foregroundStyle={fg}
            lineLimit={4}
            minScaleFactor={0.8}
          >
            {yyText}
          </Text>
          <Spacer />
          {yyFrom ? (
            <HStack frame={{ maxWidth: "infinity" }}>
              <Spacer />
              <Text
                font={9}
                fontWeight="light"
                foregroundStyle={fg}
                opacity={0.78}
                lineLimit={1}
              >
                {yyFrom}
              </Text>
            </HStack>
          ) : null}
        </VStack>
      </Link>
    )
  }

  // ===== 关键修改点：根据日程数量动态调整尺寸，防止把底部文字挤掉 =====
  const count = model.events.length
  const isDense = count >= 3
  
  // 日程越多，单个元素越矮，间距越小
  const rectHeight = count >= 4 ? 14 : count === 3 ? 18 : (compact ? 24 : 26)
  const itemSpacing = count >= 4 ? 1 : count === 3 ? 2 : (compact ? 4 : 6)
  const titleFont = isDense ? 12 : (compact ? 12 : 13)
  const timeFont = isDense ? 9 : 10

  return (
    <Link url={calUrl} buttonStyle="plain">
      <VStack
        alignment="leading"
        spacing={itemSpacing}
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      >
        {model.events.map(ev => (
          <HStack key={ev.id} alignment="center" spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <RoundedRectangle
              fill={(ev.color || "#38BDF8") as Color}
              cornerRadius={2}
              frame={{ width: 3, height: rectHeight }}
            />
            <VStack alignment="leading" spacing={1} frame={{ maxWidth: "infinity", alignment: "leading" }}>
              <Text
                font={titleFont}
                fontWeight="bold"
                foregroundStyle={fg}
                lineLimit={1}
              >
                {ev.title}
              </Text>
              <Text
                font={timeFont}
                fontWeight="medium"
                foregroundStyle={(ev.isSoon ? "#FFFF00" : "rgba(255,255,255,0.68)") as Color}
                lineLimit={1}
              >
                {ev.timeText}
              </Text>
            </VStack>
          </HStack>
        ))}
        <Spacer />
      </VStack>
    </Link>
  )
}

function RightWeatherForecastSection({
  model,
  config,
  compact,
}: {
  model: WidgetModel
  config: WidgetConfig
  compact: boolean
}) {
  const fg = getTextColor(config)
  const rainColor = "#FFFFFF" as Color

  return (
    <Link url="https://caiyunapp.com/weather/" buttonStyle="plain">
      <VStack
        alignment="center"
        spacing={compact ? 4 : 6}
        frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "center" }}
      >
        {/* 逐小时预报 */}
        <HStack alignment="center" spacing={compact ? 4 : 6} frame={{ maxWidth: "infinity" }}>
          {model.hourly.map((item, idx) => {
            const c = item.isRain ? rainColor : fg
            return (
              <VStack key={`${item.label}-${idx}`} alignment="center" spacing={2} frame={{ maxWidth: "infinity" }}>
                <Text font={9} foregroundStyle={c} lineLimit={1} minScaleFactor={0.7}>
                  {item.label}
                </Text>
                <HourlyBar ratio={item.ratio} barColor={c} />
                <Text font={9} foregroundStyle={c} monospacedDigit lineLimit={1}>
                  {item.temp}
                </Text>
              </VStack>
            )
          })}
        </HStack>

        {/* 未来三天预报 */}
        <HStack alignment="center" spacing={6} frame={{ maxWidth: "infinity" }}>
          {model.daily.map((d, idx) => (
            <VStack key={`${d.weekday}-${idx}`} alignment="center" spacing={2} frame={{ maxWidth: "infinity" }}>
              <HStack alignment="center" spacing={3}>
                <Text font={9} fontWeight="bold" fontDesign="rounded" foregroundStyle={fg} lineLimit={1}>
                  {d.weekday}
                </Text>
                <Image
                  systemName={d.symbol}
                  resizable
                  scaleToFit
                  foregroundStyle={fg}
                  frame={{ width: 14, height: 14 }}
                />
              </HStack>
              <Capsule
                fill="rgba(255,255,255,0.75)"
                frame={{ maxWidth: "infinity", height: 2 }}
              />
              <HStack frame={{ maxWidth: "infinity" }}>
                <Text font={10} foregroundStyle={fg} monospacedDigit>
                  {d.min}
                </Text>
                <Spacer />
                <Text font={10} foregroundStyle={fg} monospacedDigit>
                  {d.max}
                </Text>
              </HStack>
            </VStack>
          ))}
        </HStack>
      </VStack>
    </Link>
  )
}

function SmallWeatherWidget({
  model,
  config,
}: {
  model: WidgetModel
  config: WidgetConfig
}) {
  const fg = getTextColor(config)
  const district = model.locationArea?.district || model.locationArea?.city || "天气"
  return (
    <VStack
      alignment="leading"
      spacing={6}
      padding={12}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}
      widgetBackground={withBgModifier(config, model)}
    >
      <HStack alignment="center">
        <VStack alignment="leading" spacing={1}>
          <Text font={12} fontWeight="semibold" foregroundStyle={fg} lineLimit={1}>
            {district}
          </Text>
          <Text font={10} foregroundStyle={fg} opacity={0.85} lineLimit={1}>
            {model.weekDayText} {model.lunarText}
          </Text>
        </VStack>
        <Spacer />
        <Image
          systemName={model.realtimeSymbol}
          resizable
          scaleToFit
          foregroundStyle={fg}
          frame={{ width: 22, height: 22 }}
        />
      </HStack>

      <HStack alignment="firstTextBaseline" spacing={6}>
        <Text font={34} fontDesign="rounded" foregroundStyle={fg} monospacedDigit>
          {model.errorMessage ? "--" : model.currentTemp}°
        </Text>
        <Spacer />
        <VStack alignment="trailing" spacing={2}>
          <Text
            font={9}
            fontWeight="semibold"
            foregroundStyle="#FFFFFF"
            padding={{ horizontal: 6, vertical: 2 }}
            background={{
              style: model.aqiColor as Color,
              shape: { type: "rect", cornerRadius: 4, style: "continuous" },
            }}
          >
            {model.errorMessage ? "--" : model.aqiValue} {model.aqiDesc}
          </Text>
          <Text font={10} foregroundStyle={fg} opacity={0.9} monospacedDigit>
            {model.errorMessage ? "--" : model.todayMin}° / {model.errorMessage ? "--" : model.todayMax}°
          </Text>
        </VStack>
      </HStack>

      <Spacer />

      <Text font={10} foregroundStyle={fg} opacity={0.9} lineLimit={2}>
        {model.bottomText}
      </Text>
    </VStack>
  )
}

function MediumOrLargeWeatherWidget({
  model,
  config,
  isLarge,
}: {
  model: WidgetModel
  config: WidgetConfig
  isLarge: boolean
}) {
  const fg = getTextColor(config)
  const compact = Widget.displaySize.width < 340

  return (
    <VStack
      alignment="leading"
      spacing={isLarge ? 8 : 6}
      padding={{ horizontal: compact ? 12 : 14, vertical: compact ? 10 : 12 }}
      frame={{
        width: Widget.displaySize.width,
        maxHeight: Widget.displaySize.height,
        alignment: "topLeading",
      }}
      widgetBackground={withBgModifier(config, model)}
    >
      <TopBar model={model} config={config} compact={compact} />

      <HStack alignment="top" spacing={10} frame={{ maxWidth: "infinity" }}>
        <VStack frame={{ width: Math.round((Widget.displaySize.width - (compact ? 24 : 28) - 10) * 0.54), maxHeight: "infinity" }}>
          <LeftEventOrQuoteSection model={model} config={config} compact={compact} />
        </VStack>
        <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <RightWeatherForecastSection model={model} config={config} compact={compact} />
        </VStack>
      </HStack>

      {isLarge ? (
        <Capsule fill="rgba(255,255,255,0.22)" frame={{ maxWidth: "infinity", height: 1 }} />
      ) : null}

      <VStack frame={{ maxWidth: "infinity", height: 16 }} alignment="center">
        <Text
          font={11}
          foregroundStyle={model.isAlert ? "#FDE047" : fg}
          lineLimit={1}
          minScaleFactor={0.7}
          frame={{ maxWidth: "infinity", alignment: "center" }}
        >
          {model.bottomText}
        </Text>
      </VStack>
    </VStack>
  )
}

function AccessoryWeatherWidget({
  model,
}: {
  model: WidgetModel
}) {
  return (
    <HStack alignment="center" spacing={6}>
      <Image
        systemName={model.realtimeSymbol}
        resizable
        scaleToFit
        frame={{ width: 20, height: 20 }}
      />
      <VStack alignment="leading" spacing={1}>
        <Text font={13} fontWeight="semibold" lineLimit={1}>
          {model.errorMessage ? "--" : model.currentTemp}° · {model.errorMessage ? "--" : model.aqiValue} {model.aqiDesc}
        </Text>
        <Text font={10} lineLimit={1}>
          {model.errorMessage || model.weatherStale ? model.bottomText : (model.events[0]?.title || model.bottomText)}
        </Text>
      </VStack>
    </HStack>
  )
}

export function WeatherWidgetView({
  model,
  config,
}: {
  model: WidgetModel
  config: WidgetConfig
}) {
  const family = Widget.family
  if (family === "systemSmall") {
    return <SmallWeatherWidget model={model} config={config} />
  }
  if (family === "accessoryRectangular" || family === "accessoryCircular" || family === "accessoryInline") {
    return <AccessoryWeatherWidget model={model} />
  }
  const isLarge =
    family === "systemLarge" ||
    family === "systemExtraLarge" ||
    family === "systemExtraLargePortrait"
  return <MediumOrLargeWeatherWidget model={model} config={config} isLarge={isLarge} />
}