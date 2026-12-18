import {
  Button, FlowLayout, HStack, Image, List, Menu, Navigation, NavigationLink, NavigationStack,
  ProgressView, Script, Section, TabView, Text, TextField, Toggle, VStack,
  useObservable, useRef, useState,
} from 'scripting'
import { changeState, findApps, readState, regions, regionLabel } from './prices'
import type { App, State } from './prices'
import { checkFavorites } from './alerts'
import { ServiceOffers } from './offers'
import { AppDetail } from './detail'
import { HistoryTab } from './history-view'
import { services, searchServices } from './apple-services'
import type { ServiceId } from './apple-services'

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

function Settings({ onChange }: { onChange: (state: State) => void }) {
  const [state, setState] = useState(readState)
  const [message, setMessage] = useState('')
  const [checking, setChecking] = useState(false)

  function update(edit: (previous: State) => State) {
    try {
      const updated = changeState(edit)
      setState(updated)
      onChange(updated)
      setMessage('')
    } catch (error) {
      setMessage(errorText(error))
    }
  }

  async function check() {
    setChecking(true)
    try {
      const result = await checkFavorites()
      setMessage(`已查询 ${result.checked} 条 · 失败 ${result.failed} 条 · 提醒 ${result.notified} 条${result.notificationFailures ? ` · 通知投递失败 ${result.notificationFailures} 条` : ''}`)
    } catch (error) {
      setMessage(errorText(error))
    } finally {
      setChecking(false)
    }
  }

  return <List navigationTitle="设置" navigationBarTitleDisplayMode="inline">
    <Section header={<Text>降价提醒</Text>}>
      <Toggle title="收藏降价提醒" value={state.alerts} onChanged={alerts => update(previous => ({ ...previous, alerts }))} />
      <Text font="footnote" foregroundStyle="secondaryLabel">开启后，在刷新收藏时检测同地区的原币标价。定时检查需配置快捷指令自动化。</Text>
      <Button title={checking ? '正在检查…' : '检查收藏价格'} action={check} disabled={checking || !state.alerts || !state.favorites.length} />
      {message ? <Text font="footnote">{message}</Text> : null}
    </Section>
    <Section header={<Text>比价地区 · {state.regions.length}</Text>}>
      {regions.map(region => <Toggle key={region} title={regionLabel(region)} value={state.regions.includes(region)}
        disabled={state.regions.length === 1 && state.regions[0] === region}
        onChanged={enabled => update(previous => ({ ...previous, regions: enabled
          ? regions.filter(code => code === region || previous.regions.includes(code))
          : previous.regions.filter(code => code !== region) }))} />)}
    </Section>
  </List>
}

function AppIcon({ app }: { app: App }) {
  const [failed, setFailed] = useState(false)
  const placeholder = <Image systemName="app.fill" foregroundStyle="secondaryLabel" frame={{ width: 48, height: 48 }} />
  return app.icon && !failed
    ? <Image imageUrl={app.icon} placeholder={placeholder} onError={() => setFailed(true)}
        resizable scaleToFit frame={{ width: 48, height: 48 }} clipShape={{ type: "rect", cornerRadius: 11 }} accessibilityHidden />
    : placeholder
}

function AppRow({ app, onChange }: { app: App; onChange: (state: State) => void }) {
  return <NavigationLink destination={<AppDetail app={app} onChange={onChange} />}>
    <HStack spacing={12} padding={{ vertical: 5 }} frame={{ minHeight: 52 }}>
      <AppIcon app={app} />
      <VStack alignment="leading" spacing={4}>
        <Text font="headline">{app.name}</Text>
        <Text font="subheadline" foregroundStyle="secondaryLabel">{app.artist || `App ID ${app.id}`}</Text>
      </VStack>
    </HStack>
  </NavigationLink>
}

export function Home() {
  const dismiss = Navigation.useDismiss()
  const query = useObservable('')
  const [state, setState] = useState(readState)
  const [results, setResults] = useState<App[]>([])
  const [serviceResults, setServiceResults] = useState<ServiceId[]>([])
  const [recentApp, setRecentApp] = useState<App | undefined>(undefined)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const searchActive = useRef(false)

  async function search() {
    const text = query.value.trim()
    if (!text || searchActive.current) return
    searchActive.current = true
    setBusy(true)
    setMessage('')
    setResults([])
    const matchedServices = searchServices(text)
    setServiceResults(matchedServices.map(service => service.id))
    if (matchedServices.some(service => service.aliases.some(alias => alias.toLowerCase().replace(/\s+/g, '') === text.toLowerCase().replace(/\s+/g, '')))) {
      searchActive.current = false
      setBusy(false)
      return
    }
    try {
      const found = await findApps(text, state.searchRegion)
      setResults(found)
      if (!found.length && !matchedServices.length) setMessage('未找到应用。可以切换搜索地区或粘贴商店链接。')
    } catch (error) {
      setMessage(`查询失败 · ${errorText(error)}`)
    } finally {
      searchActive.current = false
      setBusy(false)
    }
  }

  return <TabView>
    <NavigationStack tabItem={<VStack><Image systemName="magnifyingglass" /><Text>主页</Text></VStack>}>
    <List navigationTitle="App Store 比价"
      navigationDestination={{ isPresented: recentApp !== undefined, onChanged: shown => { if (!shown) setRecentApp(undefined) },
        content: recentApp ? <AppDetail key={recentApp.id} app={recentApp} onChange={setState} /> : <Text>{''}</Text> }}
      toolbar={{
      cancellationAction: <Button title="关闭" action={dismiss} />,
      topBarTrailing: <NavigationLink destination={<Settings onChange={setState} />} accessibilityLabel="设置">
        <Image systemName="gearshape" frame={{ width: 44, height: 44 }} />
      </NavigationLink>,
    }}>
      <Section header={<Text>查询应用</Text>}>
        <VStack alignment="leading" spacing={0} listRowSeparator="hidden"
          listRowInsets={{ top: 4, leading: 16, bottom: 4, trailing: 12 }}>
          <HStack spacing={8}>
            <TextField title="搜索应用" prompt="应用名称、App Store 链接或 ID" value={query} onSubmit={search}
              submitLabel="search" autocorrectionDisabled textInputAutocapitalization="never" accessibilityLabel="应用名称、App Store 链接或 ID"
              textFieldStyle="plain" frame={{ maxWidth: 'infinity', minHeight: 44 }} />
            <Button title={busy ? '搜索中' : '搜索'} action={search} buttonStyle="plain" foregroundStyle="systemBlue"
              frame={{ minWidth: 44, minHeight: 44 }} fixedSize disabled={busy || !query.value.trim()} />
          </HStack>
          <Menu title={`搜索地区 · ${regionLabel(state.searchRegion)}`} systemImage="globe"
            font="subheadline" foregroundStyle="secondaryLabel" buttonStyle="plain" frame={{ minHeight: 44 }}>
            {regions.map(region => <Button key={region} title={regionLabel(region)} action={() => {
              try { setState(changeState(previous => ({ ...previous, searchRegion: region }))) }
              catch (error) { setMessage(errorText(error)) }
            }} />)}
          </Menu>
          {busy ? <ProgressView padding={{ vertical: 6 }} /> : null}
          {message ? <Text font="footnote" foregroundStyle="secondaryLabel" padding={{ bottom: 6 }}>{message}</Text> : null}
        </VStack>
      </Section>
      {serviceResults.length ? <Section header={<Text>官方服务搜索结果</Text>}>
        {services.filter(service => serviceResults.includes(service.id)).map(service => <NavigationLink key={service.id} destination={<ServiceOffers service={service.id} />}>
          <HStack spacing={12} padding={{ vertical: 5 }}>
            <Image systemName={service.symbol} foregroundStyle="systemBlue" frame={{ width: 48, height: 48 }} />
            <VStack alignment="leading" spacing={4}><Text font="headline">{service.name}</Text><Text font="subheadline" foregroundStyle="secondaryLabel">Apple 官方服务 · 套餐比价</Text></VStack>
          </HStack>
        </NavigationLink>)}
      </Section> : null}
      {results.length ? <Section header={<Text>搜索结果</Text>}>
        {results.map(app => <AppRow key={app.id} app={app} onChange={setState} />)}
      </Section> : null}
      {state.recent.length ? <Section header={<Text>最近查询</Text>}>
        <FlowLayout horizontalSpacing={8} verticalSpacing={4}
          frame={{ maxHeight: 92, alignment: 'topLeading' }} clipped listRowSeparator="hidden">
          {state.recent.map(app => <Button key={app.id} action={() => setRecentApp(app)}
            buttonStyle="plain" accessibilityLabel={`查询 ${app.name}`} fixedSize={{ horizontal: true, vertical: false }} padding={{ vertical: 7 }}>
            <Text font={11} lineLimit={1} truncationMode="tail" padding={{ horizontal: 10 }}
              frame={{ minWidth: 44, maxWidth: 108, minHeight: 30 }}
              background={{ style: 'tertiarySystemFill', shape: 'capsule' }}>
              {app.name}
            </Text>
          </Button>)}
        </FlowLayout>
      </Section> : null}
      <Section header={<Text>Apple 官方服务</Text>}>
        {services.map(service => <NavigationLink key={service.id} destination={<ServiceOffers service={service.id} />}>
          <HStack spacing={12} frame={{ minHeight: 44 }}>
            <Image systemName={service.symbol} foregroundStyle="systemBlue" frame={{ width: 28 }} />
            <Text>{service.name}</Text>
          </HStack>
        </NavigationLink>)}
      </Section>
    </List>
    </NavigationStack>
    <NavigationStack tabItem={<VStack><Image systemName="star.fill" /><Text>收藏</Text></VStack>}>
      <List navigationTitle="收藏" toolbar={{ cancellationAction: <Button title="关闭" action={dismiss} /> }}>
        {state.favorites.length
          ? state.favorites.map(app => <AppRow key={app.id} app={app} onChange={setState} />)
          : <VStack alignment="leading" spacing={8} padding={{ vertical: 12 }}>
              <Text font="headline">还没有收藏</Text>
              <Text font="subheadline" foregroundStyle="secondaryLabel">在应用详情中点击星标，即可添加到这里。</Text>
            </VStack>}
      </List>
    </NavigationStack>
    <HistoryTab onClose={dismiss} />
  </TabView>
}

async function main() {
  try {
    await Navigation.present(<Home />)
  } finally {
    Script.exit()
  }
}

void main()
