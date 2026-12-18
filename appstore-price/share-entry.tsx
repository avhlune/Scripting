import {
  Button, HStack, Image, List, Navigation, NavigationStack, ProgressView, Section, Text, VStack,
  useRef, useState,
} from 'scripting'
import { readState } from './prices'
import type { App } from './prices'
import { AppDetail } from './detail'
import { resolveSharedApp } from './share'
import type { SharedReference } from './share'

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; app: App }
  | { status: 'error'; message: string }

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

export function SharePricePage({ reference, onOpened }: {
  reference?: SharedReference
  onOpened?: (app: App) => void
}) {
  const dismiss = Navigation.useDismiss()
  const [, setState] = useState(readState)
  const [load, setLoad] = useState<LoadState>(() => reference
    ? { status: 'loading' }
    : { status: 'error', message: '未识别到 App Store 应用链接' })
  const requestId = useRef(0)
  const started = useRef(false)

  async function resolve() {
    if (!reference) return
    const id = ++requestId.current
    setLoad({ status: 'loading' })
    try {
      const app = await resolveSharedApp(reference)
      if (id !== requestId.current) return
      if (!app) {
        setLoad({ status: 'error', message: '未找到该 App Store 应用，可能已下架或地区不匹配。' })
        return
      }
      setLoad({ status: 'ready', app })
      onOpened?.(app)
    } catch (error) {
      if (id === requestId.current) setLoad({ status: 'error', message: errorText(error) })
    }
  }

  function appear() {
    if (started.current || !reference) return
    started.current = true
    void resolve()
  }

  if (load.status === 'ready') {
    return <NavigationStack>
      <AppDetail app={load.app} onChange={setState} onClose={dismiss} />
    </NavigationStack>
  }

  return <NavigationStack>
    <List navigationTitle="App Store 比价" navigationBarTitleDisplayMode="inline" onAppear={appear}
      toolbar={{ cancellationAction: <Button title="关闭" action={dismiss} /> }}>
      <Section>
        {load.status === 'loading'
          ? <VStack alignment="leading" spacing={12} frame={{ minHeight: 120, maxWidth: 'infinity', alignment: 'leading' }}>
              <HStack spacing={10}>
                <ProgressView />
                <Text font="headline">正在识别 App Store 应用…</Text>
              </HStack>
              <Text font="footnote" foregroundStyle="secondaryLabel">正在读取分享链接中的应用信息，请稍候。</Text>
            </VStack>
          : <VStack alignment="leading" spacing={12} frame={{ minHeight: 120, maxWidth: 'infinity', alignment: 'leading' }}>
              <HStack spacing={10}>
                <Image systemName="exclamationmark.triangle.fill" foregroundStyle="systemOrange" frame={{ width: 28, height: 28 }} />
                <Text font="headline">无法打开分享的应用</Text>
              </HStack>
              <Text font="subheadline" foregroundStyle="secondaryLabel">{load.message}</Text>
              {reference ? <Button title="重试" systemImage="arrow.clockwise" action={() => void resolve()} /> : null}
            </VStack>}
      </Section>
    </List>
  </NavigationStack>
}
