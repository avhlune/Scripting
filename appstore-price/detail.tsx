import {
  Button, HStack, Image, Link, List, Menu, ProgressView, Section, Spacer, Text, VStack,
  useRef, useState,
} from "scripting"
import {
  changeState, eachLimited, fetchQuote, fetchRates, rawPrice, readState, recordSnapshot,
  regionLabel, savedQuote, storeURL, toCNY,
} from "./prices"
import type { App, Quote, Rates, Region, State } from "./prices"
import { saveAndNotify } from "./alerts"
import { copyReport, createReport } from "./clipboard-report"
import type { ReportRow } from "./clipboard-report"
import { FxTrend } from "./fx-trend"
import type { FxTarget } from "./fx-trend"
import { loadSubscriptions, offerKey, offerLabel } from "./subscriptions"
import type { SubscriptionOffer } from "./subscriptions"

const cny = (amount: number) => `¥${amount.toFixed(2)}`
const dateTime = (at: number) => new Date(at).toLocaleString('zh-CN', { hour12: false })
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

type QueryState<T> = { data?: T; status: 'pending' | 'ready' | 'error'; error?: string }
type OfferBatch = { at: number; offers: SubscriptionOffer[] }
type Row = { region: Region; body: QueryState<Quote>; purchases: QueryState<OfferBatch> }

const bodyKey = 'body'
const offerCacheKey = (app: App, region: Region) => `offers-${app.id}-${region}`

function seededRows(app: App, selected: Region[]): Row[] {
  return selected.map(region => ({
    region,
    body: { data: savedQuote(app.id, region), status: 'pending' },
    purchases: { data: Storage.get<OfferBatch>(offerCacheKey(app, region)) ?? undefined, status: 'pending' },
  }))
}

export function AppDetail({ app, onChange, onClose }: { app: App; onChange: (state: State) => void; onClose?: () => void }) {
  const [local, setLocal] = useState(readState)
  const [rows, setRows] = useState<Row[]>(() => seededRows(app, readState().regions))
  const [rates, setRates] = useState<Rates | undefined>(() => readState().rates)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [selectedKey, setSelectedKey] = useState('')
  const [fxTarget, setFxTarget] = useState<FxTarget | undefined>(undefined)
  const [copying, setCopying] = useState(false)
  const [copied, setCopied] = useState(false)
  const active = useRef(false)
  const started = useRef(false)
  const favorite = local.favorites.some(item => item.id === app.id)

  async function refresh(force = false, only?: Region) {
    if (active.current) return
    active.current = true
    setBusy(true)
    setCopied(false)
    setMessage('')
    const settings = readState()
    setLocal(settings)
    const selected = only ? [only] : settings.regions
    const seeded = seededRows(app, selected)
    setRows(previous => only ? previous.map(row => row.region === only ? seeded[0] : row) : seeded)
    const rateRequest = fetchRates(force).then(value => { setRates(value); return value })
    const updateRow = (region: Region, update: (row: Row) => Row) => {
      setRows(previous => previous.map(row => row.region === region ? update(row) : row))
    }
    try {
      const requests = selected.flatMap(region => [
        async () => {
          try {
            const quote = await fetchQuote(app, region)
            const notified = await saveAndNotify(app, quote, await rateRequest)
            updateRow(region, row => ({ ...row, body: { status: 'ready', data: quote } }))
            if (notified === false) setMessage('已检测到降价，但通知投递失败。请检查 Scripting 的系统通知权限。')
          } catch (error) {
            updateRow(region, row => ({ ...row, body: { ...row.body, status: 'error', error: errorText(error) } }))
          }
        },
        async () => {
          try {
            const offers = await loadSubscriptions(app.id, region, { timeoutSeconds: 10 })
            const at = Date.now()
            const fx = await rateRequest
            const batch = { at, offers }
            for (const offer of offers) recordSnapshot(app.id, { region, at, price: offer }, fx, offerKey(offer))
            const key = offerCacheKey(app, region)
            if ((Storage.get<OfferBatch>(key)?.at ?? 0) < at) Storage.set(key, batch)
            updateRow(region, row => ({ ...row, purchases: { status: 'ready', data: batch } }))
          } catch (error) {
            updateRow(region, row => ({ ...row, purchases: { ...row.purchases, status: 'error', error: errorText(error) } }))
          }
        },
      ])
      await eachLimited(requests, 4, run => run())
      await rateRequest
    } finally {
      active.current = false
      setBusy(false)
    }
  }

  function appear() {
    if (started.current) return
    started.current = true
    try {
      const updated = changeState(state => ({ ...state, recent: [app, ...state.recent.filter(item => item.id !== app.id)].slice(0, 20) }))
      setLocal(updated)
      onChange(updated)
    } catch (error) {
      setMessage(errorText(error))
    }
    void refresh()
  }

  function toggleFavorite() {
    try {
      const updated = changeState(state => ({ ...state, favorites: favorite
        ? state.favorites.filter(item => item.id !== app.id) : [app, ...state.favorites.filter(item => item.id !== app.id)] }))
      setLocal(updated)
      onChange(updated)
    } catch (error) {
      setMessage(errorText(error))
    }
  }

  const products = new Map<string, SubscriptionOffer>()
  for (const row of rows) {
    for (const offer of row.purchases.data?.offers ?? []) {
      const key = offerKey(offer)
      if (!products.has(key)) products.set(key, offer)
    }
  }
  const hasPaidBody = rows.some(row => (row.body.data?.price?.amount ?? 0) > 0)
  const productOrder = [...products.entries()].sort(([, a], [, b]) => Number(b.isSubscription) - Number(a.isSubscription))
  const defaultKey = hasPaidBody ? bodyKey : productOrder[0]?.[0]
  const currentKey = (selectedKey === bodyKey ? hasPaidBody : products.has(selectedKey)) ? selectedKey : defaultKey
  const isBody = currentKey === bodyKey
  const selectedOffer = currentKey ? products.get(currentKey) : undefined
  const productLabel = selectedOffer ? offerLabel(selectedOffer) : '本体'
  const sorted = rows.map(row => {
    const state = isBody ? row.body : row.purchases
    const bodyPrice = row.body.data?.price
    const offer = row.purchases.data?.offers.find(item => offerKey(item) === currentKey)
    const price = isBody ? (bodyPrice && bodyPrice.amount > 0 ? bodyPrice : undefined) : offer
    return { region: row.region, at: state.data?.at, status: state.status, error: state.error, price, converted: toCNY(price, rates) }
  }).sort((a, b) => {
    const rank = (row: typeof a) => row.status === 'ready' && row.converted !== undefined ? 0 : row.price ? 1 : 2
    return rank(a) - rank(b) || (a.converted ?? Infinity) - (b.converted ?? Infinity)
  })
  const live = sorted.filter(row => row.status === 'ready' && row.price)
  const ranked = live.filter(row => row.converted !== undefined)
  const lowest = selectedOffer?.isSubscription && !selectedOffer.period ? undefined : ranked[0]?.converted
  const failed = rows.filter(row => row.body.status === 'error' || row.purchases.status === 'error')

  function selectProduct(key: string) {
    setSelectedKey(key)
    setCopied(false)
  }

  async function copyCurrent() {
    if (!currentKey || copying || busy) return
    setCopying(true)
    try {
      const entries = sorted.map((row): ReportRow => {
        const fxDate = row.price ? rates?.entries[row.price.currency]?.date : undefined
        return { label: regionLabel(row.region), price: row.price ?? undefined,
          cny: row.price ? row.converted : undefined,
          state: row.status === 'pending' ? '查询中' : row.status === 'error' ? '查询失败' : isBody ? '该区未查到付费本体报价' : '该区未查到此套餐',
          note: row.price && row.status === 'pending' ? '查询中 · 显示缓存' : row.price && row.status === 'error' ? '查询失败 · 显示缓存' : undefined,
          currencyDate: fxDate, at: row.at }
      })
      const quotes = sorted.map(row => row.at).filter((value): value is number => value !== undefined)
      const observed = quotes.length ? Math.max(...quotes) : Date.now()
      const fx = [...new Set(Object.values(rates?.entries ?? {}).filter(entry => entry?.date).map(entry => entry.date))]
      const report = createReport({ title: app.name, subtitle: app.artist, iconURL: app.icon, symbol: 'app.fill',
        kind: isBody ? '本体' : '内购', plan: selectedOffer ? offerLabel(selectedOffer) : undefined, rows: entries,
        footer: [`查询时间：${dateTime(observed)}`, `汇率日期：${fx.length ? fx.join('、') : '无可用记录'}`, '来源：Apple App Store · 公开报价接口', '人民币金额按所示日期的 Frankfurter 汇率折算。'] }, rates)
      const copiedReport = await copyReport(report)
      setCopied(true)
      if (copiedReport.historyWarning) setMessage(copiedReport.historyWarning)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally { setCopying(false) }
  }

  return <List navigationTitle="应用比价" navigationBarTitleDisplayMode="inline"
    refreshable={onClose ? undefined : () => refresh(true)} onAppear={appear}
    toolbar={onClose ? { cancellationAction: <Button title="关闭" action={onClose} /> } : undefined}
    navigationDestination={{ isPresented: fxTarget !== undefined, onChanged: shown => { if (!shown) setFxTarget(undefined) },
      content: fxTarget ? <FxTrend key={`${fxTarget.regionLabel}:${fxTarget.planLabel}:${fxTarget.price.currency}:${fxTarget.price.amount}`} target={fxTarget} /> : <Text>{''}</Text> }}>
    <Section>
      <HStack alignment="top" spacing={8}>
        <VStack alignment="leading" spacing={6} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
          <Text font="title2" fontWeight="bold">{app.name}</Text>
          {app.artist ? <Text font="subheadline" foregroundStyle="secondaryLabel">{app.artist}</Text> : null}
        </VStack>
        <Button action={toggleFavorite} buttonStyle="plain" accessibilityLabel={favorite ? '取消收藏' : '收藏应用'}>
          <Image systemName={favorite ? 'star.fill' : 'star'} foregroundStyle="systemBlue"
            frame={{ width: 44, height: 44 }} contentShape="rect" />
        </Button>
        <Button action={copyCurrent} buttonStyle="plain" disabled={!currentKey || copying || busy}
          accessibilityLabel={copying ? '正在生成比价长图' : '复制比价结果'}>
          {copying ? <ProgressView frame={{ width: 44, height: 44 }} />
            : <Image systemName={copied ? 'checkmark.circle.fill' : 'doc.on.doc'} foregroundStyle="systemBlue" frame={{ width: 44, height: 44 }} contentShape="rect" />}
        </Button>
        <Button action={() => refresh(true)} buttonStyle="plain" disabled={busy} accessibilityLabel={busy ? '正在查询价格' : '刷新价格'}>
          {busy ? <ProgressView frame={{ width: 44, height: 44 }} />
            : <Image systemName="arrow.clockwise" foregroundStyle="systemBlue" frame={{ width: 44, height: 44 }} contentShape="rect" />}
        </Button>
      </HStack>
      {message ? <Text font="footnote">{message}</Text> : null}
    </Section>
    <Section header={<Text>地区报价</Text>} footer={<Text>折算以所示日期的 Frankfurter 汇率为准。</Text>}>
      {currentKey ? <Menu title={productLabel} systemImage="slider.horizontal.3" accessibilityLabel={`比价项目，${productLabel}`} frame={{ minHeight: 44 }}>
        {hasPaidBody ? <Button title="本体" action={() => selectProduct(bodyKey)} /> : null}
        {productOrder.map(([key, offer]) => <Button key={key} title={offerLabel(offer)} action={() => selectProduct(key)} />)}
      </Menu> : busy ? <ProgressView /> : <Text foregroundStyle="secondaryLabel">{failed.length ? '暂未查到可比价项目，部分报价查询失败。' : '暂无可比价项目'}</Text>}
      {copied ? <Text font="footnote" foregroundStyle="systemGreen">完整比价结果已复制</Text> : null}
      {currentKey ? <HStack spacing={0}>
        <Text font="footnote" foregroundStyle="secondaryLabel">已查到 {live.length}/{rows.length} 区</Text>
        {lowest !== undefined ? <Text font="footnote" bold foregroundStyle="systemRed"> · 最低 {cny(lowest)}</Text> : null}
      </HStack> : null}
      {currentKey ? sorted.map(row => {
        const { price } = row
        const fx = price && price.amount > 0 && price.currency !== 'CNY' ? rates?.entries[price.currency]?.date : undefined
        const minimum = row.status === 'ready' && lowest !== undefined && row.converted !== undefined && cny(row.converted) === cny(lowest)
        const regionName = regionLabel(row.region)
        const openFx = () => {
          if (!price || price.amount <= 0) return
          setFxTarget({ title: app.name, subtitle: app.artist, iconURL: app.icon, symbol: 'app.fill',
            regionLabel: regionName, planLabel: productLabel, price })
        }
        const rowContent = <HStack spacing={8} frame={{ minHeight: 44, maxWidth: 'infinity', alignment: 'leading' }} contentShape="rect">
          <VStack alignment="leading" spacing={4}>
            <Text font="headline">{regionName}</Text>
            {price ? <Text monospacedDigit>{rawPrice(price)}</Text> : null}
            {price ? <Text font="footnote" bold={minimum} foregroundStyle={minimum ? 'systemRed' : 'secondaryLabel'}>{row.converted === undefined ? '暂无法折算' : `${minimum ? '最低 · ' : ''}约 ${cny(row.converted)}`}{fx ? ` · 汇率 ${fx}` : ''}</Text> : null}
            {row.status === 'pending' ? <Text font="footnote" foregroundStyle="secondaryLabel">{price ? '查询中 · 显示缓存' : '查询中'}</Text> : null}
            {row.status === 'ready' && !price ? <Text font="footnote" foregroundStyle="secondaryLabel">{isBody ? '该区未查到付费本体报价' : '该区未查到此套餐'}</Text> : null}
            {row.status === 'error' ? <Text font="footnote" foregroundStyle="secondaryLabel">{price ? '查询失败 · 显示缓存' : '查询失败'}</Text> : null}
            {price && row.at ? <Text font="caption" foregroundStyle="secondaryLabel">{dateTime(row.at)}</Text> : null}
          </VStack>
          <Spacer minLength={0} />
          {price ? <Text font="caption" foregroundStyle="secondaryLabel" fixedSize>{isBody ? '本体' : '内购'}</Text> : null}
        </HStack>
        return <VStack key={row.region} alignment="leading" spacing={6}>
          <HStack spacing={8}>
            {price && price.amount > 0
              ? <Button buttonStyle="plain" accessibilityHint="查看汇率折算走势" action={openFx}>{rowContent}</Button>
              : rowContent}
            <Link url={storeURL(app.id, row.region)} buttonStyle="plain" accessibilityLabel={`在${regionName} App Store 打开`}>
              <Image systemName="arrow.up.right.square" foregroundStyle="systemBlue" frame={{ width: 44, height: 44 }} contentShape="rect" />
            </Link>
          </HStack>
          {row.status === 'error' ? <Button title="重试该地区" buttonStyle="borderless" action={() => refresh(false, row.region)} disabled={busy} /> : null}
        </VStack>
      }) : null}
      {!currentKey && !busy ? failed.map(row => <Button key={row.region} title={`重试${regionLabel(row.region)}`} action={() => refresh(false, row.region)} />) : null}
    </Section>
  </List>
}

