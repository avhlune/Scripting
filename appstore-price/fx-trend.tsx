import {
  Button, Chart, DatePicker, HStack, Image, LineChart, List, Menu, ProgressView,
  Section, Spacer, Text, VStack, useRef, useState,
} from 'scripting'
import type { Price } from './prices'
import {
  formatFxDate, fxMinDate, fxPresets, loadFxSeries, parseFxDate, presetRange, startOfDay, todayStart,
  validateFxRange,
} from './fx-history'
import type { FxPoint, FxPreset, FxRange, FxSeries } from './fx-history'

export type FxTarget = {
  title: string
  subtitle?: string
  iconURL?: string
  symbol: string
  regionLabel: string
  planLabel: string
  price: Price
}
type RangeKey = FxPreset | 'custom'

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)
const formatRate = (rate: number) => rate >= 0.01 ? rate.toFixed(4) : rate.toPrecision(4)

function sampleForChart(points: FxPoint[], limit = 12) {
  if (points.length <= limit) return points
  const step = (points.length - 1) / (limit - 1)
  return Array.from({ length: limit }, (_, index) => points[Math.round(index * step)])
}

function chartLabels(points: FxPoint[]) {
  const shorts = points.map(point => {
    const [, month, day] = point.date.split('-')
    return `${Number(month)}/${Number(day)}`
  })
  const counts = new Map<string, number>()
  for (const label of shorts) counts.set(label, (counts.get(label) ?? 0) + 1)
  return points.map((point, index) => {
    const label = shorts[index]
    if ((counts.get(label) ?? 0) === 1) return label
    const [year, month, day] = point.date.split('-')
    return `${year.slice(2)}/${Number(month)}/${Number(day)}`
  })
}

function FxIcon({ target }: { target: FxTarget }) {
  const [failed, setFailed] = useState(false)
  const placeholder = <Image systemName={target.symbol} foregroundStyle="systemBlue" frame={{ width: 48, height: 48 }} />
  return target.iconURL && !failed
    ? <Image imageUrl={target.iconURL} placeholder={placeholder} onError={() => setFailed(true)}
        resizable scaleToFit frame={{ width: 48, height: 48 }} clipShape={{ type: 'rect', cornerRadius: 11 }} accessibilityHidden />
    : placeholder
}

function shortRange(from: string, to: string) {
  const sameYear = from.slice(0, 4) === to.slice(0, 4)
  return sameYear ? `${from.slice(5)}–${to.slice(5)}` : `${from.slice(2)}–${to.slice(2)}`
}

function StatCell({ label, point, highlight = false }: { label: string; point: FxPoint; highlight?: boolean }) {
  return <VStack alignment="leading" spacing={4} frame={{ maxWidth: 'infinity', minWidth: 0, alignment: 'leading' }}>
    <Text font="subheadline" bold={highlight} foregroundStyle={highlight ? 'systemRed' : 'secondaryLabel'}>{label}</Text>
    <Text font="headline" bold={highlight} monospacedDigit foregroundStyle={highlight ? 'systemRed' : undefined}
      lineLimit={1} minScaleFactor={0.7} accessibilityLabel={`${label} ${point.cny.toFixed(2)} 元人民币`}>
      ¥{point.cny.toFixed(2)}
    </Text>
    <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.75}>{point.date}</Text>
  </VStack>
}

export function FxTrend({ target }: { target: FxTarget }) {
  const initialRange = presetRange(30)
  const [rangeKey, setRangeKey] = useState<RangeKey>(30)
  const [customFrom, setCustomFrom] = useState(() => parseFxDate(initialRange.from))
  const [customTo, setCustomTo] = useState(() => parseFxDate(initialRange.to))
  const [requested, setRequested] = useState<FxRange>(initialRange)
  const [series, setSeries] = useState<FxSeries | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(0)
  const started = useRef(false)
  const validAmount = Number.isFinite(target.price.amount) && target.price.amount > 0
  const currentPreset = fxPresets.find(item => item.days === rangeKey)

  async function loadRange(from: string, to: string) {
    const id = ++requestId.current
    setRequested({ from, to })
    setError('')
    const invalid = validateFxRange(from, to)
    if (invalid) {
      setLoading(false)
      setError(invalid)
      return
    }
    setLoading(true)
    try {
      const next = await loadFxSeries(target.price.amount, target.price.currency, from, to)
      if (id !== requestId.current) return
      setSeries(next)
    } catch (loadError) {
      if (id === requestId.current) setError(errorText(loadError))
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }

  function choosePreset(days: FxPreset) {
    setRangeKey(days)
    const range = presetRange(days)
    void loadRange(range.from, range.to)
  }

  function chooseCustom() {
    if (rangeKey === 'custom') return
    setCustomFrom(parseFxDate(requested.from))
    setCustomTo(parseFxDate(requested.to))
    setRangeKey('custom')
    setError('')
  }

  function changeFrom(value: number) {
    const next = startOfDay(value)
    const end = next > customTo ? next : customTo
    setRangeKey('custom')
    setCustomFrom(next)
    setCustomTo(end)
    void loadRange(formatFxDate(next), formatFxDate(end))
  }

  function changeTo(value: number) {
    const next = startOfDay(value)
    const start = next < customFrom ? next : customFrom
    setRangeKey('custom')
    setCustomFrom(start)
    setCustomTo(next)
    void loadRange(formatFxDate(start), formatFxDate(next))
  }

  function appear() {
    if (started.current) return
    started.current = true
    if (!validAmount) {
      setError('该地区暂无可用原价')
      return
    }
    void loadRange(initialRange.from, initialRange.to)
  }

  const hasChart = series !== undefined && series.points.length > 1
  const chartPoints = series ? sampleForChart(series.points) : []
  const labels = chartLabels(chartPoints)
  const chartAccessibility = series
    ? `${target.regionLabel} ${target.planLabel} 折算人民币价格走势，${series.from} 至 ${series.to}，最低 ${series.stats.low.cny.toFixed(2)} 元，最高 ${series.stats.high.cny.toFixed(2)} 元`
    : '折算人民币价格走势'
  const rangeTitle = currentPreset ? currentPreset.label : '自定义日期'

  return <List navigationTitle="汇率折算走势" navigationBarTitleDisplayMode="inline" onAppear={appear}>
    <Section>
      <HStack spacing={12}>
        <FxIcon target={target} />
        <VStack alignment="leading" spacing={4} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
          <Text font="title2" fontWeight="bold">{target.title}</Text>
          {target.subtitle ? <Text font="subheadline" foregroundStyle="secondaryLabel">{target.subtitle}</Text> : null}
          <Text font="subheadline" foregroundStyle="secondaryLabel">{target.regionLabel} · {target.planLabel}</Text>
        </VStack>
      </HStack>
      <HStack alignment="firstTextBaseline">
        <Text font="subheadline" foregroundStyle="secondaryLabel">当地原价</Text>
        <Spacer />
        <Text font="headline" monospacedDigit>{target.price.amount} {target.price.currency}</Text>
      </HStack>
    </Section>

    <Section header={<Text>时间范围</Text>} footer={<Text>汇率来自 Frankfurter 每日参考汇率。自定义范围最长 1 年。</Text>}>
      <Menu title={`时间范围 · ${rangeTitle}`} systemImage="calendar" frame={{ minHeight: 44, maxWidth: 'infinity', alignment: 'leading' }}
        accessibilityLabel={`时间范围，当前 ${rangeTitle}`}>
        {fxPresets.map(preset => <Button key={preset.days} title={preset.label} action={() => choosePreset(preset.days)} />)}
        <Button title="自定义日期" action={chooseCustom} />
      </Menu>
      {rangeKey === 'custom' ? <>
        <DatePicker title="开始日期" value={customFrom} onChanged={changeFrom} displayedComponents={['date']}
          startDate={fxMinDate()} endDate={todayStart()} />
        <DatePicker title="结束日期" value={customTo} onChanged={changeTo} displayedComponents={['date']}
          startDate={customFrom} endDate={todayStart()} />
      </> : null}
      <Text font="footnote" foregroundStyle="secondaryLabel">所选区间：{requested.from} 至 {requested.to}</Text>
      {loading ? <HStack spacing={8}><ProgressView /><Text font="footnote" foregroundStyle="secondaryLabel">正在读取历史汇率…</Text></HStack> : null}
    </Section>

    <Section header={<Text>折算人民币价格走势</Text>}
      footer={<Text>{`按当前当地原价 × 每日历史汇率估算，并非历史实际扣款价格。${target.price.currency === 'CNY' ? '人民币地区按 1:1 折算。' : ''}`}</Text>}>
      {hasChart && series ? <>
        <Chart frame={{ height: 220 }} accessibilityLabel={chartAccessibility}>
          <LineChart marks={chartPoints.map((point, index) => ({
            label: labels[index], value: point.cny,
            symbol: 'circle', lineStyle: { lineWidth: 2 },
          }))} />
        </Chart>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.75}>
          {`折算 CNY · ${shortRange(series.from, series.to)} · 最新 1 ${series.currency}=${formatRate(series.stats.current.rate)} CNY · ${chartPoints.length < series.points.length ? `抽样 ${chartPoints.length}/${series.points.length} 点` : `${series.points.length} 点`}`}
        </Text>
      </> : null}
      {!hasChart && series ? <Text foregroundStyle="secondaryLabel">
        所选区间仅有 1 个有效汇率点，数据不足，暂无法绘制走势。
      </Text> : null}
      {!series && loading ? <Text foregroundStyle="secondaryLabel">正在读取汇率数据…</Text> : null}
      {!series && !loading && !error ? <Text foregroundStyle="secondaryLabel">暂无可用汇率数据</Text> : null}
      {error ? <VStack alignment="leading" spacing={8}>
        <Text foregroundStyle="systemRed">加载失败 · {error}</Text>
        {series ? <Text font="footnote" foregroundStyle="secondaryLabel">图中仍显示上次成功结果：{series.from} 至 {series.to}。</Text> : null}
        <Button title="重试" systemImage="arrow.clockwise" action={() => void loadRange(requested.from, requested.to)} />
      </VStack> : null}
    </Section>

    {series ? <Section header={<Text>按汇率折算的价格</Text>}>
      <HStack alignment="top" spacing={12}>
        <StatCell label="最低价" point={series.stats.low} highlight />
        <StatCell label="当前价" point={series.stats.current} />
        <StatCell label="最高价" point={series.stats.high} />
      </HStack>
      <Text font="footnote" foregroundStyle="secondaryLabel">
        当地原价固定为 {target.price.amount} {series.currency}；以上金额按所选区间的历史汇率折算为人民币。
      </Text>
    </Section> : null}
  </List>
}
