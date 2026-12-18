import {
  Button, HStack, Image, LazyVGrid, List, NavigationStack, Section, Spacer, Text, VStack,
  useObservable, useRef, useState,
} from 'scripting'
import {
  deleteHistoryItem, historyImagePath, historyMatches, historyThumbPath, loadHistory, subscribeHistory,
} from './history-store'
import type { HistoryItem } from './history-store'

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)
const dateTime = (value: number) => new Date(value).toLocaleString('zh-CN', { hour12: false })
const noop = () => {}

function Thumbnail({ item, height }: { item: HistoryItem; height: number }) {
  const path = height === 170 ? historyThumbPath(item) : historyImagePath(item)
  const [missing, setMissing] = useState(() => !FileManager.existsSync(path))
  if (missing) {
    return <VStack alignment="center" frame={{ height, maxWidth: 'infinity' }} background="secondarySystemBackground"
      clipShape={{ type: 'rect', cornerRadius: 10 }}>
      <Image systemName="photo" foregroundStyle="secondaryLabel" frame={{ width: 36, height: 36 }} accessibilityHidden />
    </VStack>
  }
  return <Image filePath={path} resizable scaleToFit
    frame={{ height, maxWidth: 'infinity' }} background="secondarySystemBackground"
    clipShape={{ type: 'rect', cornerRadius: 10 }}
    accessibilityLabel={`${item.title} 比价长图`} />
}

function HistoryCard({ item, onOpen }: { item: HistoryItem; onOpen: () => void }) {
  const label = `${item.title}${item.plan ? `，${item.plan}` : `，${item.kind}`}，复制于 ${dateTime(item.createdAt)}`
  return <Button action={onOpen} buttonStyle="plain" accessibilityLabel={label} accessibilityHint="打开历史详情并复制图片或文字"
    frame={{ maxWidth: 'infinity', alignment: 'topLeading' }}>
    <VStack alignment="leading" spacing={6} frame={{ maxWidth: 'infinity', alignment: 'leading' }} padding={{ bottom: 8 }}>
      <Thumbnail item={item} height={170} />
      <Text font="headline" lineLimit={2}>{item.title}</Text>
      <Text font="footnote" foregroundStyle="secondaryLabel" lineLimit={2}>{item.plan ? `${item.kind} · ${item.plan}` : item.kind}</Text>
      <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>{dateTime(item.createdAt)}</Text>
    </VStack>
  </Button>
}

function HistoryDetail({ item, onDelete }: { item: HistoryItem; onDelete: (id: string) => void }) {
  const [feedback, setFeedback] = useState('')
  const [copyingImage, setCopyingImage] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [imageMissing, setImageMissing] = useState(() => !FileManager.existsSync(historyImagePath(item)))

  async function copyImage() {
    if (copyingImage || imageMissing) return
    setCopyingImage(true)
    setFeedback('')
    try {
      const image = UIImage.fromFile(historyImagePath(item))
      if (!image) {
        setImageMissing(true)
        setFeedback('原图文件已丢失，仍可复制文字。')
        return
      }
      await Pasteboard.setImage(image)
      setFeedback('图片已复制，可粘贴到其他应用。')
    } catch (error) {
      setFeedback(`复制图片失败 · ${errorText(error)}`)
    } finally {
      setCopyingImage(false)
    }
  }

  async function copyText() {
    setFeedback('')
    try {
      await Pasteboard.setString(item.text)
      setFeedback('文字已复制，可粘贴到其他应用。')
    } catch (error) {
      setFeedback(`复制文字失败 · ${errorText(error)}`)
    }
  }

  function row(label: string, value: string) {
    return <HStack alignment="firstTextBaseline">
      <Text font="subheadline" foregroundStyle="secondaryLabel">{label}</Text>
      <Spacer />
      <Text font="subheadline" multilineTextAlignment="trailing">{value}</Text>
    </HStack>
  }

  return <List navigationTitle="历史详情" navigationBarTitleDisplayMode="inline"
    confirmationDialog={{
      isPresented: confirmDelete,
      onChanged: setConfirmDelete,
      title: '删除这条历史记录？',
      message: <Text>图片和文字记录会一并移除，且无法恢复。</Text>,
      actions: <>
        <Button title="删除" action={() => { setConfirmDelete(false); onDelete(item.id) }} />
        <Button title="取消" action={() => setConfirmDelete(false)} />
      </>,
    }}>
    <Section header={<Text>{item.title}</Text>}>
      {item.subtitle ? row('开发者', item.subtitle) : null}
      {row('类型', item.kind)}
      {item.plan ? row('套餐', item.plan) : null}
      {row('复制时间', dateTime(item.createdAt))}
    </Section>
    <Section header={<Text>复制操作</Text>}>
      <HStack spacing={10}>
        <Button title={copyingImage ? '正在复制…' : '复制图片'} systemImage="photo.on.rectangle"
          action={copyImage} disabled={copyingImage || imageMissing} frame={{ maxWidth: 'infinity' }} />
        <Button title="复制文字" systemImage="doc.on.doc" action={copyText}
          frame={{ maxWidth: 'infinity' }} />
      </HStack>
      {imageMissing ? <Text font="footnote" foregroundStyle="systemOrange">完整长图文件已丢失，仍可复制文字。</Text> : null}
      {feedback ? <Text font="footnote" foregroundStyle="secondaryLabel">{feedback}</Text> : null}
    </Section>
    <Section header={<Text>完整长图</Text>}>
      {imageMissing ? <VStack alignment="leading" spacing={8}>
        <Image systemName="photo" foregroundStyle="secondaryLabel" frame={{ width: 40, height: 40 }} accessibilityHidden />
        <Text font="subheadline" foregroundStyle="secondaryLabel">原图文件已丢失，暂时无法预览图片。</Text>
      </VStack>
        : <Thumbnail item={item} height={Math.max(220, item.height * 0.62)} />}
    </Section>
    <Section>
      <Button title="删除这条历史记录" action={() => setConfirmDelete(true)} />
    </Section>
  </List>
}

export function HistoryTab({ onClose }: { onClose?: () => void }) {
  const [items, setItems] = useState<HistoryItem[]>(() => loadHistory())
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined)
  const searchQuery = useObservable('')
  const unsubscribe = useRef<(() => void) | undefined>(undefined)

  function refresh() {
    setItems(loadHistory())
  }

  function appear() {
    refresh()
    if (!unsubscribe.current) {
      unsubscribe.current = subscribeHistory(refresh)
    }
  }

  function disappear() {
    unsubscribe.current?.()
    unsubscribe.current = undefined
  }

  function removeItem(id: string) {
    const next = deleteHistoryItem(id)
    setItems(next)
    setSelectedId(undefined)
  }

  const selected = selectedId ? items.find(item => item.id === selectedId) : undefined
  const filtered = items.filter(item => historyMatches(item, searchQuery.value))
  const searching = searchQuery.value.trim().length > 0

  return <NavigationStack tabItem={<VStack><Image systemName="clock.arrow.circlepath" /><Text>历史</Text></VStack>}>
    <List navigationTitle="历史" navigationBarTitleDisplayMode="inline"
      searchable={{ value: searchQuery, prompt: '搜索应用、套餐、地区或日期' }}
      toolbar={onClose ? { cancellationAction: <Button title="关闭" action={onClose} /> } : undefined}
      navigationDestination={{
        isPresented: selectedId !== undefined,
        onChanged: shown => { if (!shown) setSelectedId(undefined) },
        content: selected
          ? <HistoryDetail key={selected.id} item={selected} onDelete={removeItem} />
          : <Text>{''}</Text>,
      }}
      onAppear={appear} onDisappear={disappear}>
      {!items.length
        ? <Section>
            <VStack alignment="leading" spacing={8} padding={{ vertical: 12 }}>
              <Image systemName="clock.arrow.circlepath" foregroundStyle="secondaryLabel" frame={{ width: 42, height: 42 }} accessibilityHidden />
              <Text font="headline">还没有复制历史</Text>
              <Text font="subheadline" foregroundStyle="secondaryLabel">在应用或 Apple 官方服务比价页复制结果后，会以图片保存在这里。</Text>
            </VStack>
          </Section>
        : !filtered.length
          ? <Section>
              <VStack alignment="leading" spacing={8} padding={{ vertical: 12 }}>
                <Image systemName="magnifyingglass" foregroundStyle="secondaryLabel" frame={{ width: 36, height: 36 }} accessibilityHidden />
                <Text font="headline">没有匹配的历史记录</Text>
                <Text font="subheadline" foregroundStyle="secondaryLabel">试试搜索应用或服务名称、当前套餐、国家地区或复制日期。</Text>
              </VStack>
            </Section>
          : <Section>
              <LazyVGrid spacing={12} columns={[{ size: { type: 'adaptive', min: 140 }, spacing: 12 }]}>
                {filtered.map(item => <HistoryCard key={item.id} item={item} onOpen={() => setSelectedId(item.id)} />)}
              </LazyVGrid>
            </Section>}
    </List>
  </NavigationStack>
}
