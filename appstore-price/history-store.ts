import type { Report } from './clipboard-report'

export const HISTORY_LIMIT = 50
export type HistoryItem = {
  id: string
  createdAt: number
  title: string
  subtitle?: string
  kind: string
  plan?: string
  text: string
  imageFile: string
  thumbFile: string
  width: number
  height: number
  bytes?: number
  searchText: string
}

const directoryName = 'AppStorePriceHistory'
const indexFile = 'index.json'
const listeners = new Set<() => void>()

function rootDirectory() {
  return `${FileManager.appGroupDocumentsDirectory}/${directoryName}`
}
function indexPath() {
  return `${rootDirectory()}/${indexFile}`
}
function ensureDirectory() {
  const directory = rootDirectory()
  if (!FileManager.existsSync(directory)) FileManager.createDirectorySync(directory, true)
}
export function historyImagePath(item: HistoryItem) {
  return `${rootDirectory()}/${item.imageFile}`
}
export function historyThumbPath(item: HistoryItem) {
  return `${rootDirectory()}/${item.thumbFile}`
}

function isHistoryItem(value: any): value is HistoryItem {
  return !!value && typeof value === 'object'
    && typeof value.id === 'string' && typeof value.createdAt === 'number'
    && typeof value.title === 'string' && typeof value.kind === 'string'
    && typeof value.text === 'string' && typeof value.imageFile === 'string'
    && typeof value.thumbFile === 'string' && typeof value.searchText === 'string'
}

function readIndex(): HistoryItem[] {
  try {
    const path = indexPath()
    if (!FileManager.existsSync(path)) return []
    const parsed = JSON.parse(FileManager.readAsStringSync(path))
    return Array.isArray(parsed) ? parsed.filter(isHistoryItem) : []
  } catch {
    return []
  }
}

function writeIndex(items: HistoryItem[]) {
  ensureDirectory()
  const path = indexPath()
  const temp = `${path}.tmp`
  FileManager.writeAsStringSync(temp, JSON.stringify(items))
  if (FileManager.existsSync(path)) FileManager.removeSync(path)
  FileManager.renameSync(temp, path)
}

function removeFiles(item: HistoryItem) {
  for (const path of [historyImagePath(item), historyThumbPath(item)]) {
    try { if (FileManager.existsSync(path)) FileManager.removeSync(path) } catch { /* keep cleanup best-effort */ }
  }
}

function searchableText(report: Report, text: string, createdAt: number) {
  const date = new Date(createdAt)
  const dateText = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} ${date.toLocaleString('zh-CN', { hour12: false })}`
  return [report.title, report.subtitle, report.kind, report.plan, text, dateText].filter(Boolean).join('\n').toLowerCase()
}

function makeThumbnail(image: UIImage): Data | undefined {
  try {
    if (image.width < 2 || image.height < 2) return
    const cropHeight = Math.min(image.height, Math.max(1, Math.round(image.width * 4 / 3)))
    const cropped = image.croppedTo({ x: 0, y: 0, width: image.width, height: cropHeight }) ?? image
    const width = 200
    const height = Math.max(1, Math.round(width * cropHeight / image.width))
    return cropped.preparingThumbnail({ width, height })?.toJPEGData(0.82) ?? undefined
  } catch { return }
}

export function historyMatches(item: HistoryItem, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return tokens.length === 0 || tokens.every(token => item.searchText.includes(token))
}

export function loadHistory(): HistoryItem[] {
  return readIndex().slice().sort((a, b) => b.createdAt - a.createdAt)
}

export function subscribeHistory(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function notifyHistoryChanged() {
  for (const listener of [...listeners]) {
    try { listener() } catch { /* keep other views notified */ }
  }
}

export function saveCopyToHistory(report: Report, text: string, png: Data, image: UIImage): HistoryItem {
  ensureDirectory()
  const createdAt = Date.now()
  const id = `${createdAt}-${Math.random().toString(36).slice(2, 8)}`
  const imageFile = `history-${id}.png`
  const candidateThumb = `thumb-${id}.jpg`
  const base = rootDirectory()
  let thumbFile = imageFile
  let thumbWritten = false
  try {
    FileManager.writeAsDataSync(`${base}/${imageFile}`, png)
    const thumbnail = makeThumbnail(image)
    if (thumbnail) {
      try {
        FileManager.writeAsDataSync(`${base}/${candidateThumb}`, thumbnail)
        thumbFile = candidateThumb
        thumbWritten = true
      } catch { /* full image can still act as its own preview */ }
    }
    const item: HistoryItem = {
      id, createdAt, title: report.title, subtitle: report.subtitle, kind: report.kind, plan: report.plan,
      text, imageFile, thumbFile, width: image.width, height: image.height, bytes: png.length,
      searchText: searchableText(report, text, createdAt),
    }
    const all = [item, ...readIndex()].sort((a, b) => b.createdAt - a.createdAt)
    writeIndex(all.slice(0, HISTORY_LIMIT))
    for (const removed of all.slice(HISTORY_LIMIT)) removeFiles(removed)
    notifyHistoryChanged()
    return item
  } catch (error) {
    for (const name of [imageFile, ...(thumbWritten ? [candidateThumb] : [])]) {
      try {
        const path = `${base}/${name}`
        if (FileManager.existsSync(path)) FileManager.removeSync(path)
      } catch { /* best-effort rollback */ }
    }
    throw error
  }
}

export function deleteHistoryItem(id: string): HistoryItem[] {
  const all = readIndex()
  const target = all.find(item => item.id === id)
  if (target) {
    writeIndex(all.filter(item => item.id !== id))
    removeFiles(target)
    notifyHistoryChanged()
  }
  return loadHistory()
}
