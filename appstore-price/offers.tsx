import { Button, HStack, Image, Link, List, Menu, ProgressView, Section, Text, VStack, useRef, useState } from 'scripting'
import { eachLimited, fetchRates, readState, regionLabel, toCNY } from './prices'
import type { Rates, Region } from './prices'
import { offerKey, offerLabel } from './subscriptions'
import type { SubscriptionOffer } from './subscriptions'
import { loadServicePlans, serviceInfo, serviceUnavailableReason } from './apple-services'
import type { ServiceId } from './apple-services'
import { copyReport, createReport } from './clipboard-report'
import type { ReportRow } from './clipboard-report'
import { FxTrend } from './fx-trend'
import type { FxTarget } from './fx-trend'

type Result = { region: Region; offers: SubscriptionOffer[]; error?: string }

export function ServiceOffers({ service = 'applemusic' }: { service?: ServiceId }) {
  const [selectedRegions] = useState(() => readState().regions)
  const [results, setResults] = useState<Result[]>([])
  const [rates, setRates] = useState<Rates | undefined>(() => readState().rates)
  const [selected, setSelected] = useState('')
  const [busy, setBusy] = useState(false)
  const [checkedAt, setCheckedAt] = useState<number | undefined>(undefined)
  const [copying, setCopying] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState('')
  const [copyWarning, setCopyWarning] = useState('')
  const [fxTarget, setFxTarget] = useState<FxTarget | undefined>(undefined)
  const active = useRef(false)
  const started = useRef(false)

  async function refresh(only?: Region) {
    if (active.current) return
    active.current = true
    setBusy(true)
    setCopied(false)
    setCopyError('')
    setCopyWarning('')
    if (!only) setResults([])
    const fx = fetchRates().then(setRates)
    try {
      await eachLimited(only ? [only] : selectedRegions, 3, async region => {
        let result: Result
        try { result = { region, offers: await loadServicePlans(service, region) } }
        catch (error) { result = { region, offers: [], error: error instanceof Error ? error.message : String(error) } }
        setResults(previous => [...previous.filter(row => row.region !== region), result])
      })
      await fx
      setCheckedAt(Date.now())
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  const catalog = new Map<string, SubscriptionOffer>()
  for (const region of selectedRegions) {
    for (const offer of results.find(row => row.region === region)?.offers ?? []) {
      const key = offerKey(offer)
      if (!catalog.has(key)) catalog.set(key, offer)
    }
  }
  const product = catalog.get(selected) ?? catalog.values().next().value
  const rows = selectedRegions.map(region => {
    const result = results.find(row => row.region === region)
    const offer = product && result?.offers.find(item => offerKey(item) === offerKey(product))
    return { region, offer, result, cny: toCNY(offer, rates) }
  }).sort((a, b) => (a.cny ?? Infinity) - (b.cny ?? Infinity))
  const best = product?.isSubscription && !product.period ? undefined : rows[0]?.cny

  function selectPlan(key: string) {
    setSelected(key)
    setCopied(false)
    setCopyError('')
    setCopyWarning('')
  }

  async function copyCurrent() {
    if (!product || copying || busy) return
    setCopying(true)
    setCopyError('')
    setCopyWarning('')
    try {
      const info = serviceInfo(service)
      const entries = rows.map((row): ReportRow => ({
        label: regionLabel(row.region), price: row.offer, cny: row.offer ? row.cny : undefined,
        state: row.result?.error ? `查询失败 · ${row.result.error}` : row.result
          ? (serviceUnavailableReason(service, row.region) ?? '该区未查到公开月费') : '查询中',
        currencyDate: row.offer ? rates?.entries[row.offer.currency]?.date : undefined,
        at: checkedAt,
      }))
      const fxDates = [...new Set(Object.values(rates?.entries ?? {}).filter(entry => entry?.date).map(entry => entry.date))]
      const report = createReport({ title: info.name, subtitle: 'Apple 官方服务', symbol: info.symbol,
        kind: product.isSubscription ? '订阅' : '内购', plan: offerLabel(product), rows: entries,
        footer: [`查询时间：${checkedAt ? new Date(checkedAt).toLocaleString('zh-CN', { hour12: false }) : '未记录'}`,
          `汇率日期：${fxDates.length ? fxDates.join('、') : '无可用记录'}`, '来源：Apple 官方公开页面 · 常规月费',
          '人民币金额按所示日期的 Frankfurter 汇率折算。'] }, rates)
      const copiedReport = await copyReport(report)
      setCopied(true)
      if (copiedReport.historyWarning) setCopyWarning(copiedReport.historyWarning)
    } catch (error) {
      setCopied(false)
      setCopyWarning('')
      setCopyError(error instanceof Error ? error.message : String(error))
    } finally { setCopying(false) }
  }
  return <List navigationTitle={`${serviceInfo(service).name} 套餐`} navigationBarTitleDisplayMode="inline"
    navigationDestination={{ isPresented: fxTarget !== undefined, onChanged: shown => { if (!shown) setFxTarget(undefined) },
      content: fxTarget ? <FxTrend key={`${fxTarget.regionLabel}:${fxTarget.planLabel}:${fxTarget.price.currency}:${fxTarget.price.amount}`} target={fxTarget} /> : <Text>{''}</Text> }}
    onAppear={() => {
      if (started.current) return
      started.current = true
      void refresh()
    }} refreshable={() => refresh()}>
    <Section footer={<Text>来源为 Apple 官方公开页面，显示已确认的常规月费。</Text>}>
      <HStack spacing={8}>
        {product ? <Menu title={offerLabel(product)} systemImage="line.3.horizontal.decrease"
          frame={{ minHeight: 44, maxWidth: 'infinity', alignment: 'leading' }}>
          {[...catalog.entries()].map(([key, offer]) => <Button key={key} title={offerLabel(offer)} action={() => selectPlan(key)} />)}
        </Menu> : <Text foregroundStyle="secondaryLabel" frame={{ maxWidth: 'infinity', alignment: 'leading' }}>选择套餐</Text>}
        <Button action={copyCurrent} buttonStyle="plain" disabled={!product || busy || copying}
          accessibilityLabel={copying ? '正在生成比价长图' : '复制比价结果'}>
          {copying ? <ProgressView frame={{ width: 44, height: 44 }} />
            : <Image systemName={copied ? 'checkmark.circle.fill' : 'doc.on.doc'} foregroundStyle="systemBlue" frame={{ width: 44, height: 44 }} contentShape="rect" />}
        </Button>
        <Button action={() => refresh()} buttonStyle="plain" disabled={busy} accessibilityLabel={busy ? '正在刷新报价' : '刷新报价'}>
          {busy ? <ProgressView frame={{ width: 44, height: 44 }} />
            : <Image systemName="arrow.clockwise" foregroundStyle="systemBlue" frame={{ width: 44, height: 44 }} contentShape="rect" />}
        </Button>
      </HStack>
      {!busy && !product ? <Text foregroundStyle="secondaryLabel">所选地区暂无可比较的公开报价。</Text> : null}
      {copied ? <Text font="footnote" foregroundStyle="systemGreen">完整比价结果已复制</Text> : null}
      {copyWarning ? <Text font="footnote" foregroundStyle="systemOrange">{copyWarning}</Text> : null}
      {copyError ? <Text font="footnote" foregroundStyle="systemRed">复制失败 · {copyError}</Text> : null}
      {checkedAt ? <Text font="footnote" foregroundStyle="secondaryLabel">查询完成 {new Date(checkedAt).toLocaleString('zh-CN', { hour12: false })}</Text> : null}
    </Section>
    <Section header={<Text>地区报价</Text>}>
      {rows.map(row => {
        const isLowest = row.cny !== undefined && best !== undefined && best.toFixed(2) === row.cny.toFixed(2)
        const openFx = () => {
          if (!product || !row.offer || row.offer.amount <= 0) return
          const info = serviceInfo(service)
          setFxTarget({ title: info.name, subtitle: 'Apple 官方服务', symbol: info.symbol,
            regionLabel: regionLabel(row.region), planLabel: offerLabel(product), price: row.offer })
        }
        const content = <VStack alignment="leading" spacing={6} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
          <Text font="headline">{regionLabel(row.region)}</Text>
          {row.offer ? <>
            <Text monospacedDigit>{row.offer.amount} {row.offer.currency}</Text>
            <Text font="footnote" bold={isLowest} foregroundStyle={isLowest ? 'systemRed' : 'secondaryLabel'}>{row.cny === undefined ? '暂无法折算' : `${isLowest ? '最低 · ' : ''}约 ¥${row.cny.toFixed(2)}${rates?.entries[row.offer.currency]?.date ? ` · 汇率 ${rates.entries[row.offer.currency].date}` : ''}`}</Text>
          </> : <Text font="footnote" foregroundStyle="secondaryLabel">{row.result?.error ? `查询失败 · ${row.result.error}` : row.result ? (serviceUnavailableReason(service, row.region) ?? '该区未查到此套餐的官方报价') : '查询中'}</Text>}
          {row.result?.error ? <Button title="重试该地区" buttonStyle="borderless" action={() => refresh(row.region)} disabled={busy} /> : null}
        </VStack>
        return <HStack key={row.region} spacing={8}>
          {row.offer && row.offer.amount > 0
            ? <Button buttonStyle="plain" accessibilityHint="查看汇率折算走势" action={openFx}
                frame={{ maxWidth: 'infinity', alignment: 'leading' }} fixedSize={{ horizontal: false, vertical: true }}>{content}</Button>
            : content}
          {row.offer ? <Link url={row.offer.sourceUrl} buttonStyle="plain" accessibilityLabel={`查看${regionLabel(row.region)} Apple 官方页面`}>
            <Image systemName="arrow.up.right.square" foregroundStyle="systemBlue" frame={{ width: 44, height: 44 }} contentShape="rect" />
          </Link> : null}
        </HStack>
      })}
    </Section>
  </List>
}
