import { Intent } from 'scripting'
import { appReference, readState, findApps } from './prices'
import type { App, Region } from './prices'

export type SharedReference = { id: string; region?: Region; source: string }
export type SharedInput = { hasInput: boolean; reference?: SharedReference }

const linkPattern = /(?:https?:\/\/|itms-apps:\/\/)?(?:apps|itunes)\.apple\.com\/[^\s<>"'`，。；、！？）】]+/i

function cleanLink(value: string) {
  return value.replace(/[.,!?;:，。！？；：、）)\]】]+$/u, '')
}

export function parseSharedText(value: string): SharedReference | undefined {
  const text = value.trim()
  if (!text) return
  const links = text.match(new RegExp(linkPattern.source, 'gi')) ?? []
  for (const raw of links) {
    const link = cleanLink(raw)
    const ref = appReference(link)
    if (ref?.id) return { id: ref.id, region: ref.region, source: link }
  }
  const single = cleanLink(text)
  const ref = appReference(single)
  if (ref?.id && /^(?:https?:\/\/|itms-apps:\/\/)?(?:apps|itunes)\.apple\.com\//i.test(single)) {
    return { id: ref.id, region: ref.region, source: single }
  }
  return
}

function nonEmptyStrings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : []
}

function shortcutInputs(shortcut: unknown) {
  if (typeof shortcut === 'string') return { urls: [] as string[], texts: [shortcut] }
  if (!shortcut || typeof shortcut !== 'object') return { urls: [] as string[], texts: [] as string[] }
  const value = shortcut as { type?: unknown; value?: unknown; urls?: unknown; texts?: unknown }
  const text = value.type === 'text' && typeof value.value === 'string' && value.value.trim() ? [value.value] : []
  return { urls: nonEmptyStrings(value.urls), texts: [...nonEmptyStrings(value.texts), ...text] }
}

export function sharedInputFrom(urlsInput: unknown, textsInput: unknown, shortcut: unknown): SharedInput {
  const shortcutValue = shortcutInputs(shortcut)
  const values = [...nonEmptyStrings(urlsInput), ...shortcutValue.urls, ...nonEmptyStrings(textsInput), ...shortcutValue.texts]
  const hasInput = values.length > 0
  for (const value of values) {
    const reference = parseSharedText(value)
    if (reference) return { hasInput: true, reference }
  }
  return { hasInput }
}

export function readSharedInput(): SharedInput {
  return sharedInputFrom(Intent.urlsParameter, Intent.textsParameter, Intent.shortcutParameter)
}

export async function resolveSharedApp(reference: SharedReference): Promise<App | undefined> {
  const region = reference.region ?? readState().searchRegion
  const found = await findApps(reference.id, region)
  return found.find(app => app.id === reference.id) ?? found[0]
}
