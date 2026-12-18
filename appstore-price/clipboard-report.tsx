import { ImageRenderer, Text, VStack, HStack, Image, Spacer, fetch } from 'scripting'
import { saveCopyToHistory } from './history-store'
import { rawPrice, toCNY } from './prices'
import type { Price, Rates, Region } from './prices'

export type ReportRow = {
  label: string
  price?: Price
  cny?: number
  state?: string
  note?: string
  at?: number
  currencyDate?: string
  minimum?: boolean
}
export type Report = {
  title: string
  subtitle?: string
  iconURL?: string
  symbol: string
  kind: string
  plan?: string
  rows: ReportRow[]
  footer: string[]
}
type ExportRow = { label: string; price: Price; converted?: number; minimum?: boolean }

export function createReport(input: Omit<Report, 'rows'> & { rows: (ReportRow & { price?: Price | null })[] }, rates?: Rates): Report {
  const convertedRows = input.rows.map(row => {
    const price = row.price ?? undefined
    return { ...row, price, cny: price && toCNY(price, rates) !== undefined ? toCNY(price, rates) : (row.cny ?? (price && price.amount === 0 ? 0 : undefined)) }
  })
  const hasKnownPeriod = !(input.plan?.includes('周期未公开') || input.plan?.includes('未公开'))
  const knownPrices = convertedRows.filter(row => row.price && row.price.amount > 0 && row.cny !== undefined && hasKnownPeriod)
  const lowest = knownPrices.reduce((min, row) => Math.min(min, row.cny!), Infinity)
  return {
    ...input,
    rows: convertedRows.map((row, index) => ({
      ...row,
      originalNote: input.rows[index].note,
      cny: row.cny,
      minimum: row.cny !== undefined && row.cny === lowest && hasKnownPeriod,
    })),
  }
}

export function reportText(report: Report) {
  const lines = [report.title]
  if (report.subtitle) lines.push(report.subtitle)
  lines.push(`${report.kind}${report.plan ? ` · ${report.plan}` : ''}`, '', '地区价格对比')
  for (const row of report.rows) {
    if (row.price) {
      lines.push(`${row.label}：${row.price.amount === 0 ? '免费' : rawPrice(row.price)}${row.cny === undefined ? ' · 暂无法折算' : ` · 约 ¥${row.cny.toFixed(2)}`}${row.minimum ? ' · 最低' : ''}${row.note ? ` · ${row.note}` : ''}`)
    } else {
      lines.push(`${row.label}：${row.state ?? '未查到报价'}`)
    }
  }
  lines.push('', ...report.footer)
  return lines.join('\n')
}

async function iconData(url: string): Promise<Data | undefined> {
  try {
    const response = await fetch(url, { timeout: 8 })
    if (!response.ok) return
    const data = await response.data()
    const image = UIImage.fromData(data)
    if (!image || image.width < 2 || image.height < 2) return
    return data
  } catch { return }
}

export async function copyReport(report: Report) {
  const text = reportText(report)
  const imageRows = report.rows.map(row => row.price
    ? { label: row.label, price: row.price, converted: row.cny, minimum: row.minimum, note: row.note }
    : { label: row.label, missing: row.state ?? (row.note || '未查到') })
  const valid = report.rows.filter(row => row.price?.amount && row.price.amount > 0 && row.cny !== undefined)
  const validLabel = valid.length ? `${valid.length} 区可比价` : ''
  const icon = report.iconURL ? await iconData(report.iconURL) : undefined
  const iconImage = icon ? UIImage.fromData(icon) : undefined
  const logo = iconImage ? <Image image={iconImage} resizable scaleToFit frame={{ width: 64, height: 64 }} clipShape={{ type: 'rect', cornerRadius: 14 }} />
    : <Image systemName={report.symbol} foregroundStyle="#475569" frame={{ width: 52, height: 52 }} />
  const view = <VStack alignment="leading" spacing={0} frame={{ width: 430 }} padding={{ horizontal: 26, top: 26, bottom: 22 }}
    background="#FFFFFF" preferredColorScheme="light">
    <HStack spacing={14} alignment="top">
      {logo}
      <VStack alignment="leading" spacing={5} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
        <Text font={22} fontWeight="bold" foregroundStyle="#0F172A">{report.title}</Text>
        {report.subtitle ? <Text font={12} foregroundStyle="#64748B">{report.subtitle}</Text> : null}
        <Text font={12} fontWeight="semibold" foregroundStyle="#0369A1">{report.kind}{report.plan ? ` · ${report.plan}` : ''}</Text>
      </VStack>
    </HStack>
    <Text font={11} foregroundStyle="#475569" padding={{ top: 20, bottom: 7 }}>地区价格对比{validLabel ? ` · ${validLabel}` : ''}</Text>
    <VStack spacing={0} background="#F8FAFC" clipShape={{ type: 'rect', cornerRadius: 12 }}>
      {imageRows.map((row, index) => <HStack key={`${row.label}-${index}`} spacing={8} padding={{ horizontal: 12, top: 10, bottom: 10 }} alignment="center">
        <VStack alignment="leading" spacing={3} frame={{ maxWidth: 'infinity', alignment: 'leading' }}>
          <Text font={13} fontWeight="semibold" foregroundStyle="#0F172A">{row.label}</Text>
          {'price' in row && row.price ? <Text font={12} monospacedDigit foregroundStyle="#334155">{row.price.amount === 0 ? '免费' : rawPrice(row.price)}</Text>
            : null}
          {'note' in row && row.note ? <Text font={10} foregroundStyle="#475569">{row.note}</Text> : null}
          {!('price' in row && row.price) ? <Text font={11} foregroundStyle="#475569">{'missing' in row ? row.missing : '未查到报价'}</Text> : null}
        </VStack>
        {'price' in row && row.price ? <Text font={12} monospacedDigit fontWeight={row.minimum ? 'bold' : 'medium'} foregroundStyle={row.minimum ? '#DC2626' : '#0F172A'}>{row.converted === undefined ? '暂无法折算' : `${row.minimum ? '最低 · ' : ''}约 ¥${row.converted.toFixed(2)}`}</Text> : null}
      </HStack>)}
    </VStack>
    {report.footer.map((line, index) => <Text key={index} font={10} foregroundStyle="#475569" lineSpacing={2} padding={{ top: index === 0 ? 14 : 2 }}>{line}</Text>)}
  </VStack>
  const image = await ImageRenderer.toUIImage(view, { scale: 2, opaque: true, background: '#FFFFFF' })
  const png = image?.toPNGData()
  if (!png) throw new Error('无法生成比价长图')
  try {
    await Pasteboard.setItems([{ 'public.utf8-plain-text': text, 'public.png': png }] as Pasteboard.Item[])
  } catch (error) {
    await Pasteboard.setString(text)
    throw new Error('长图写入失败，已复制文字版本。')
  }
  let historyWarning: string | undefined
  try {
    saveCopyToHistory(report, text, png, image)
  } catch (error) {
    historyWarning = `已复制，但未保存到历史：${error instanceof Error ? error.message : String(error)}`
  }
  return { text, image, width: image.width, height: image.height, bytes: png.length, historyWarning }
}
