import {
  Button,
  Circle,
  GeometryReader,
  HStack,
  Image,
  RoundedRectangle,
  SVG,
  Spacer,
  Text,
  VStack,
  Widget,
  ZStack,
} from "scripting"
import { RefreshWidgetIntent, NextPanelIntent } from "./app_intents"
import { THEME, formatTime, remainColor } from "./theme"
import {
  IpCardData,
  SubCardData,
} from "./types"
import { flagEmoji, getIpSettings } from "./ipcard"
import { getProxySettings, hasProxyConfigured, proxyToday } from "./proxy"
import { maskIP } from "./ipinfo"
import { fmtGB } from "./sub"

// ── 品牌图标渲染（支持 SVG、UIImage、本地图片、SF Symbol）──
export function BrandHeaderIcon({
  iconName,
  iconColor,
  iconImage,
  iconPath,
  svgCode,
  size = 16,
}: {
  iconName?: string
  iconColor?: any
  iconImage?: any
  iconPath?: { light: string; dark: string } | string
  svgCode?: string
  size?: number
}) {
  if (svgCode) {
    return (
      <SVG
        code={svgCode}
        resizable={true}
        frame={{ width: size, height: size }}
      />
    )
  }
  if (iconImage) {
    return (
      <Image
        image={iconImage}
        resizable={true}
        frame={{ width: size, height: size }}
      />
    )
  }
  if (iconPath) {
    return (
      <Image
        filePath={iconPath}
        resizable={true}
        frame={{ width: size, height: size }}
      />
    )
  }
  return (
    <Image
      systemName={iconName || "circle.fill"}
      font={{ name: "system", size: size }}
      foregroundStyle={iconColor || THEME.blue}
    />
  )
}

// ── 统一轻量刷新按钮（深底半透明玻璃质感）──
export function RefreshButton({ serviceId }: { serviceId?: string } = {}) {
  return (
    <Button intent={RefreshWidgetIntent(serviceId)} buttonStyle="plain">
      <ZStack frame={{ width: 20, height: 20 }}>
        <Circle
          fill={{ light: "rgba(255,255,255,0.10)", dark: "rgba(255,255,255,0.10)" } as any}
        />
        <Circle
          stroke={{
            shapeStyle: { light: "rgba(255,255,255,0.18)", dark: "rgba(255,255,255,0.16)" } as any,
            strokeStyle: { lineWidth: 0.7 },
          }}
        />
        <Image
          systemName="arrow.triangle.2.circlepath"
          font={{ name: "system", size: 9.5 }}
          foregroundStyle={THEME.muted}
        />
      </ZStack>
    </Button>
  )
}

// ── 胶囊动态进度条 ──
export function ProgressBar({
  value,
  color,
  height = 4,
}: {
  value: number
  color?: any
  height?: number
}) {
  const v = Math.max(0, Math.min(100, value)) / 100
  const barColor = color || remainColor(value)
  const r = height / 2

  return (
    <ZStack alignment="leading" frame={{ maxWidth: "infinity", height }}>
      <RoundedRectangle
        fill={THEME.track}
        cornerRadius={r}
        frame={{ maxWidth: "infinity", height }}
      />
      <GeometryReader>
        {(p: any) =>
          v > 0 ? (
            <RoundedRectangle
              fill={barColor}
              cornerRadius={r}
              frame={{ width: Math.max(height, Math.round(p.size.width * v)), height }}
            />
          ) : (
            <VStack />
          )
        }
      </GeometryReader>
    </ZStack>
  )
}

// ═════════════════════════════════════════════════════════════════
// 2. IP 与订阅卡片（小号纯净 IP + 中号双栏底栏集成机场流量）
// ═════════════════════════════════════════════════════════════════

function formatOrgAsn(isp: string, asn: string): string {
  const o = (isp || "").trim()
  const a = (asn || "").trim()
  if (o && a) return o.toUpperCase().includes(a.toUpperCase()) ? o : `${o} (${a})`
  return o || a || "--"
}

function shortSubName(name: string): string {
  const s = (name || "").trim() || "订阅"
  return s.length > 8 ? s.slice(0, 8) + "…" : s
}

function subRemainText(sub: SubCardData): string {
  return sub.totalBytes > 0 ? `剩 ${fmtGB(sub.remainBytes)}G` : sub.vps && sub.ok ? `用 ${fmtGB(sub.usedBytes)}G` : "待更新"
}

function subRightText(sub: SubCardData): string {
  if (!sub.ok) return "无数据"
  if (!sub.vps && sub.resetLabel) {
    return sub.stale ? `缓存·${sub.resetLabel}` : sub.resetLabel
  }
  if (sub.stale) return "缓存"
  if(sub.devices?.some(d=>!d.limit))return sub.totalBytes?`额度${sub.devices.filter(d=>d.limit).length}/${sub.devices.length}`:'未设额度'
  return sub.daysToReset > 0
    ? (sub.mixedReset ? `${sub.daysToReset}天首重` : `${sub.daysToReset}天重置`)
    : sub.expireText
      ? `到期 ${sub.expireText.slice(5)}`
      : sub.totalBytes > 0
        ? `总 ${fmtGB(sub.totalBytes)}G`
        : ""
}

/** 双订阅时的紧凑订阅行：字号比单条小 0.5-1pt，列宽固定让两行进度条对齐 */
function SubCompactRow({ sub }: { sub: SubCardData }) {
  const color = !sub.ok ? THEME.dim : sub.pace === 'critical' ? THEME.red : sub.pace === 'fast' ? THEME.orange : THEME.green
  const right = subRightText(sub)
  return (
    <HStack spacing={5} alignment="center" frame={{ maxWidth: "infinity", height: 11 }}>
      <Image
        systemName={sub.vps?"server.rack":"paperplane.fill"}
        font={{ name: "system", size: 8.5 }}
        foregroundStyle={color}
      />
      <Text
        font={8.5}
        fontWeight="semibold"
        foregroundStyle={THEME.text}
        lineLimit={1}
        minScaleFactor={0.7}
        frame={{ width: 60, alignment: "leading" }}
      >
        {shortSubName(sub.name)}
      </Text>
      <Text
        font={8.5}
        fontWeight="bold"
        foregroundStyle={color}
        monospacedDigit
        lineLimit={1}
        minScaleFactor={0.7}
        frame={{ width: 48, alignment: "leading" }}
      >
        {subRemainText(sub)}
      </Text>
      <ProgressBar value={sub.ok && sub.totalBytes>0 ? Math.max(0, 100 - sub.pct) : 0} color={color} height={3} />
      <Text
        font={8.5}
        fontWeight="bold"
        foregroundStyle={color}
        monospacedDigit
        lineLimit={1}
        minScaleFactor={0.8}
        frame={{ width: 24, alignment: "trailing" }}
      >
        {sub.ok && sub.totalBytes>0 ? `${Math.round(Math.max(0, 100 - sub.pct))}%` : "—"}
      </Text>
      {right ? (
        <Text
          font={8}
          foregroundStyle={THEME.dim}
          monospacedDigit
          lineLimit={1}
          minScaleFactor={0.7}
          frame={{ width: sub.stale && !sub.vps ? 53 : 40, alignment: "trailing" }}
        >
          {right}
        </Text>
      ) : null}
    </HStack>
  )
}

function PanelBadge({ panel, small, fallback }: { panel:any; small:boolean; fallback:string }) {
  if(getProxySettings().client!=='surge')return <Text font={10} fontWeight="semibold" foregroundStyle={THEME.accent} lineLimit={1} minScaleFactor={0.65}>{getProxySettings().client==='loon'?'Loon 基础模式':getProxySettings().client==='clash'?'Stash 基础模式':'基础模式'}</Text>
  const alert = !!panel?.alert && !panel?.stale
  const color = alert ? (panel.level === 'danger' ? THEME.red : THEME.orange) : panel?.stale ? THEME.dim : THEME.accent
  const text = panel?.stale ? `缓存 ${String(panel?.title || fallback).replace(/^今日(?:代理)? /,'')}` : (panel?.alert || panel?.title || fallback)
  return (
    <Button intent={NextPanelIntent()} buttonStyle="plain">
      {panel?.page === 'speed' && panel?.bars?.length ? (
        <HStack spacing={5} alignment="center">
          {!small ? <HStack spacing={1.5} alignment="bottom" frame={{ height:16 }}>
            {panel.bars.slice(-14).map((v:number,i:number)=><RoundedRectangle key={i} fill={THEME.green} frame={{ width:2.2,height:Math.max(2,v) }} cornerRadius={0.5} />)}
          </HStack> : null}
          <Text font={10.5} fontWeight="semibold" foregroundStyle={color} monospacedDigit lineLimit={1} minScaleFactor={0.6}>{small ? text.replace('60s 下载  ','') : `60s ${panel?.peak || text}`}</Text>
        </HStack>
      ) : (
        <Text font={small?10:10.5} fontWeight="semibold" foregroundStyle={color} lineLimit={1} minScaleFactor={0.56}>{text}</Text>
      )}
    </Button>
  )
}

function TagText({
  text,
  fg,
  font = 9.5,
}: {
  text: string
  fg: any
  font?: number
}) {
  return (
    <Text
      font={font}
      fontWeight="bold"
      foregroundStyle={fg}
      lineLimit={1}
      minScaleFactor={0.75}
    >
      {text}
    </Text>
  )
}

export function IpCard({
  data,
  sub,
  sub2,
  family,
}: {
  data: IpCardData
  sub?: SubCardData | null
  sub2?: SubCardData | null
  family?: string
}) {
  const widgetFamily = family || (Widget as any).family || "systemSmall"
  const wide = widgetFamily === "systemMedium" || widgetFamily === "systemLarge"
  const { markIP, hideEntrancePlace } = getIpSettings()
  const fmtIp = (ip: string) => (markIP ? maskIP(ip) : ip)

  const vpnColor = data.vpnOn ? THEME.green : THEME.dim
  const lineType = data.lineType || data.isNative || "--"
  const originTag = data.originTag || data.isHomeBroadband || "--"
  const lineTone: "green" | "orange" | "blue" | "dim" =
    lineType === "家宽"
      ? "green"
      : lineType === "机房"
        ? "orange"
        : lineType === "商宽" || lineType === "移动网络" || lineType === "移动"
          ? "blue"
          : "dim"
  const lineColor =
    lineTone === "green"
      ? THEME.green
      : lineTone === "orange"
        ? THEME.orange
        : lineTone === "blue"
          ? THEME.blue
          : THEME.dim
  const originTone: "green" | "yellow" | "red" | "dim" =
    originTag === "原生"
      ? "green"
      : originTag === "广播" ||
          originTag.includes("VPN") ||
          originTag.includes("代理") ||
          originTag === "出口分流"
        ? "yellow"
        : originTag.includes("滥用") || originTag.includes("Tor")
          ? "red"
          : "dim"
  const originColor =
    originTone === "green"
      ? THEME.green
      : originTone === "yellow"
        ? THEME.yellow
        : originTone === "red"
          ? THEME.red
          : THEME.dim

  const flag = flagEmoji(data.countryCode)
  const place = [data.country, data.city].filter(Boolean).join(" · ")
  const orgAsn = formatOrgAsn(data.isp, data.asn)
  const fallbackStatus =
    data.vpnStatus === "已连接"
      ? "VPN 已连接"
      : data.vpnStatus === "未连接"
        ? "VPN 未连接"
        : data.vpnStatus || "检测中"
  const topTitle = data.policyName && data.delayMs ? `${data.policyName} · ${data.delayMs} ms` : data.policyName || fallbackStatus
  const old=data.note==='刷新失败'||(data.ok&&Date.now()-Date.parse(data.updatedAt)>45*60000)
  const traffic=proxyToday()
  const label=traffic || (data.ok ? data.ip.includes(':')?'IPv6':'IPv4' : '')
  const badge=data.change&&!old ? data.change : traffic ? ((old||data.usageFailed) ? label.replace('今日代理','代理缓存') : label) : old?'上次结果':!data.ok?'待检测':label
  const refreshTime = `${old ? "缓存 " : ""}${formatTime(data.updatedAt)}`

  // ── 中号 / 大号卡片：左右对称双栏 + 居中更新时间分隔带 + 底栏集成机场流量条 ──
  if (wide) {
    // 左栏：代理入口（未对接 / 直连 / 拿不到入口时显示灰色占位）
    const proxyReady = hasProxyConfigured()
    const entranceRaw = data.entranceIp || ""
    const showLoon = !entranceRaw && getProxySettings().client === "loon"
    const l = data.loon
    const seconds = l?.seconds ?? 0
    const minutes = Math.floor(seconds / 60)
    const duration = minutes >= 60 ? `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`
      : minutes > 0 ? `${minutes} 分 ${seconds % 60} 秒` : `${seconds} 秒`
    const entranceIsDomain = /[a-z]/i.test(entranceRaw)
    const entranceFlag = flagEmoji(data.entranceCountryCode) || "📍"
    const entrancePlaceText = hideEntrancePlace
      ? data.entranceCountry || data.entranceIsp || "--"
      : data.entrancePlace || "归属地未知"
    const entranceHint = !proxyReady
      ? "未配置代理 API"
      : !data.vpnOn
        ? "当前直连 · 未经过代理"
        : "未获取到入口"

    const hasSubBar = Boolean(sub)
    // 两条订阅且第二条可用：底栏两行，分隔带整体上移
    const dualSub = Boolean(sub && sub2)
    const subPct = sub ? Math.round(sub.pct * 10) / 10 : 0
    const subColor = sub?.ok ? (sub.pace === 'critical' ? THEME.red : sub.pace === 'fast' ? THEME.orange : THEME.green) : THEME.dim
    const subRemain = sub ? subRemainText(sub) : ''
    const subRight = sub ? subRightText(sub) : ''

    const compact = !hasSubBar && widgetFamily === 'systemMedium'
    const sameIp = data.ok && !!entranceRaw && /^[0-9a-f:.]+$/i.test(data.ip) && /[.:]/.test(data.ip)
      && entranceRaw.trim().toLowerCase() === data.ip.trim().toLowerCase()
    const header = (
      <HStack spacing={6} alignment="center" frame={{ height: 20 }}>
          <Image
            systemName={data.policyName ? "shield.lefthalf.filled" : "globe"}
            font={{ name: "system", size: 12 }}
            foregroundStyle={vpnColor}
          />
          <Text
            font={11.5}
            fontWeight="bold"
            foregroundStyle={THEME.text}
            lineLimit={1}
            minScaleFactor={0.65}
          >
            {topTitle}
          </Text>
          <Spacer minLength={6} />
          <PanelBadge panel={old ? { ...data.panel, stale:true } : data.change && data.panel ? { ...data.panel, alert:data.change, level:'warn', title:data.panel.title } : data.panel} small={false} fallback={badge} />
          <RefreshButton serviceId="ip" />
        </HStack>
    )
    const merged = compact && sameIp
    const content = merged ? (
      <VStack alignment="leading" spacing={5} frame={{ maxWidth:'infinity', alignment:'leading' }}>
        <Text font={data.ip.includes(':') ? 21 : 31} fontWeight="bold" foregroundStyle={THEME.text} monospacedDigit lineLimit={1} minScaleFactor={0.45}>
          {fmtIp(data.ip)}
        </Text>
        <HStack spacing={7} alignment="center">
          <Text font={12.5} fontWeight="semibold" foregroundStyle={THEME.text} lineLimit={1} minScaleFactor={0.65}>{[flag,place].filter(Boolean).join('  ') || '地区未知'}</Text>
          {lineType !== '--' ? <TagText text={lineType} fg={lineColor} font={10.5}/> : null}
          {originTag !== '--' ? <TagText text={originTag} fg={originColor} font={10.5}/> : null}
        </HStack>
      </VStack>
    ) : (
      <HStack spacing={12} alignment="center" frame={{ maxWidth: "infinity" }}>
          {/* 左栏：代理入口（标题 + 入口 IP + 国旗归属地 + 运营商 ASN），与右栏 4 行对称 */}
          <VStack
            alignment="leading"
            spacing={compact ? 5 : 3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity", height: 15 }}>
              <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
                {showLoon ? "Loon 连接" : "代理入口"}
              </Text>
              <Spacer minLength={0} />
            </HStack>
            <Text
              font={showLoon ? 14.5 : markIP ? 18 : entranceIsDomain ? 12 : 14.5}
              fontWeight="bold"
              monospacedDigit
              foregroundStyle={showLoon || entranceRaw ? THEME.text : THEME.dim}
              lineLimit={1}
              minScaleFactor={0.5}
            >
              {showLoon ? (l ? duration : "暂未连接") : entranceRaw ? fmtIp(entranceRaw) : "--"}
            </Text>
            <HStack spacing={4} alignment="center">
              {entranceRaw ? <Text font={10.5}>{entranceFlag}</Text> : null}
              <Text
                font={10.5}
                fontWeight="semibold"
                foregroundStyle={showLoon || (entranceRaw && data.entrancePlace) ? THEME.text : THEME.dim}
                lineLimit={1}
                minScaleFactor={0.62}
              >
                {showLoon ? (l ? `${l.mode} · ${l.total} 个连接` : "检查 VPN 与 MCP") : entranceRaw ? entrancePlaceText : entranceHint}
              </Text>
            </HStack>
            {showLoon ? (
              <Text font={9.5} foregroundStyle={THEME.muted} lineLimit={1} minScaleFactor={0.58}>
                {l ? `代理 ${l.proxy}  ·  直连 ${l.direct}` : "点右上角刷新"}
              </Text>
            ) : entranceRaw ? (
              <Text
                font={9.5}
                foregroundStyle={THEME.muted}
                lineLimit={1}
                minScaleFactor={0.58}
              >
                {formatOrgAsn(data.entranceIsp, data.entranceAsn)}
              </Text>
            ) : data.ippureMismatchIp ? (
              <Text
                font={9.5}
                foregroundStyle={THEME.muted}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.58}
              >
                {`IPPure ${fmtIp(data.ippureMismatchIp)}`}
              </Text>
            ) : (
              <Text
                font={9.5}
                foregroundStyle={THEME.muted}
                lineLimit={1}
                minScaleFactor={0.58}
              >
                {`链路 · ${fallbackStatus}`}
              </Text>
            )}
          </VStack>

          {/* 细竖分隔线 */}
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.5}
            frame={{ width: 1, height: 62 }}
          />

          {/* 右栏：代理落地（直连时为当前出口） + 胶囊标签 + IP + 地区 + 运营商(ASN) */}
          <VStack
            alignment="leading"
            spacing={compact ? 5 : 3}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
          >
            <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity", height: 15 }}>
              <Text font={9} fontWeight="medium" foregroundStyle={THEME.dim} lineLimit={1}>
                {data.vpnOn ? "代理落地" : "当前出口"}
              </Text>
              <Spacer minLength={2} />
              {lineType && lineType !== "--" ? (
                <TagText text={lineType} fg={lineColor} font={9.5} />
              ) : null}
              {originTag && originTag !== "--" ? (
                <TagText text={originTag} fg={originColor} font={9.5} />
              ) : null}
            </HStack>
            <Text
              font={markIP ? 18 : 14.5}
              fontWeight="bold"
              monospacedDigit
              foregroundStyle={THEME.text}
              lineLimit={1}
              minScaleFactor={0.55}
            >
              {fmtIp(data.ip)}
            </Text>
            <HStack spacing={4} alignment="center">
              <Text font={10.5}>{flag || "📍"}</Text>
              <Text
                font={10.5}
                fontWeight="semibold"
                foregroundStyle={THEME.text}
                lineLimit={1}
                minScaleFactor={0.62}
              >
                {place || "--"}
              </Text>
            </HStack>
            <Text
              font={9.5}
              foregroundStyle={THEME.muted}
              lineLimit={1}
              minScaleFactor={0.58}
            >
              {orgAsn}
            </Text>
          </VStack>
        </HStack>
    )
    if(compact)return (
      <VStack alignment="leading" spacing={0} padding={{top:12,bottom:12,leading:15,trailing:15}} widgetBackground="rgba(12,19,37,0.46)">
        {header}
        <Spacer minLength={4}/>
        {content}
        <Spacer minLength={4}/>
        <HStack spacing={5} alignment="center" frame={{maxWidth:'infinity'}}>
          {merged ? <Text font={10.5} foregroundStyle={THEME.muted} lineLimit={1} minScaleFactor={0.6}>{orgAsn || formatOrgAsn(data.entranceIsp,data.entranceAsn)}</Text> : null}
          <Spacer minLength={3}/>
          <Image systemName="clock" font={9} foregroundStyle={THEME.dim}/>
          <Text font={9.5} foregroundStyle={old ? THEME.orange : THEME.muted} monospacedDigit lineLimit={1}>{refreshTime}</Text>
        </HStack>
      </VStack>
    )
    return (
      <VStack
        alignment="leading"
        spacing={0}
        padding={{ top: 10, bottom: 9, leading: 14, trailing: 14 }}
        widgetBackground={THEME.bg}
      >
        {/* 顶栏：策略名 + 刷新 */}
        {header}
        <Spacer minLength={dualSub ? 3 : 5} />
        {content}
        <Spacer minLength={dualSub ? 1 : 4} />

        {/* 分隔带：中间竖线与机场订阅正中展示更新时间 */}
        <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity", height: dualSub ? 10 : 12 }}>
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.25}
            frame={{ maxWidth: "infinity", height: 0.6 }}
          />
          <HStack spacing={2.5} alignment="center">
            <Image
              systemName="clock"
              font={{ name: "system", size: 8 }}
              foregroundStyle={THEME.dim}
            />
            <Text
              font={8.5}
              foregroundStyle={THEME.dim}
              monospacedDigit
              lineLimit={1}
            >
              {refreshTime}
            </Text>
          </HStack>
          <RoundedRectangle
            fill={THEME.border}
            cornerRadius={0.25}
            frame={{ maxWidth: "infinity", height: 0.6 }}
          />
        </HStack>

        {/* 底栏：已配机场则展示集成流量条，未配则展示数据来源 */}
        {dualSub && sub && sub2 ? (
          <VStack
            alignment="leading"
            spacing={2.5}
            padding={{ top: 2 }}
            frame={{ maxWidth: "infinity" }}
          >
            <SubCompactRow sub={sub} />
            <SubCompactRow sub={sub2} />
          </VStack>
        ) : hasSubBar && sub ? (
          <HStack
            spacing={6}
            alignment="center"
            padding={{ top: 3 }}
            frame={{ maxWidth: "infinity" }}
          >
            <Image
              systemName={sub.vps?"server.rack":"paperplane.fill"}
              font={{ name: "system", size: 9.5 }}
              foregroundStyle={subColor}
            />
            <Text
              font={9.5}
              fontWeight="semibold"
              foregroundStyle={THEME.text}
              lineLimit={1}
              minScaleFactor={0.7}
            >
              {shortSubName(sub.name)}
            </Text>
            <Text
              font={9.5}
              fontWeight="bold"
              foregroundStyle={subColor}
              monospacedDigit
              lineLimit={1}
              minScaleFactor={0.75}
            >
              {subRemain}
            </Text>
            <ProgressBar value={sub.ok && sub.totalBytes>0 ? Math.max(0, 100 - subPct) : 0} color={subColor} height={4} />
            <Text
              font={9}
              fontWeight="bold"
              foregroundStyle={subColor}
              monospacedDigit
              lineLimit={1}
            >
              {sub.ok && sub.totalBytes>0 ? `${Math.round(Math.max(0, 100 - subPct))}%` : "—"}
            </Text>
            {subRight ? (
              <Text
                font={8.5}
                foregroundStyle={THEME.dim}
                monospacedDigit
                lineLimit={1}
                minScaleFactor={0.75}
              >
                {subRight}
              </Text>
            ) : null}
          </HStack>
        ) : (
          <HStack
            spacing={5}
            alignment="center"
            padding={{ top: 3 }}
            frame={{ maxWidth: "infinity" }}
          >
            <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.7}>
              落地 IP
            </Text>
            <Spacer minLength={4} />
            <Text font={8.5} foregroundStyle={THEME.dim} lineLimit={1}>
              {fallbackStatus}
            </Text>
          </HStack>
        )}
      </VStack>
    )
  }

  // ── 小号卡片：紧凑纯净 + 胶囊属性 + 底部刷新时间 ──
  return (
    <VStack
      alignment="leading"
      spacing={0}
      padding={{ top: 10, bottom: 9, leading: 13, trailing: 13 }}
      widgetBackground={THEME.bg}
    >
      {/* 顶栏 */}
      <HStack spacing={5} alignment="center" frame={{ height: 19 }}>
        <Image
          systemName={data.policyName ? "shield.lefthalf.filled" : "globe"}
          font={{ name: "system", size: 11 }}
          foregroundStyle={vpnColor}
        />
        <Text
          font={11.5}
          fontWeight="bold"
          foregroundStyle={data.policyName ? THEME.text : vpnColor}
          lineLimit={1}
          minScaleFactor={0.62}
        >
          {topTitle}
        </Text>
        <Spacer minLength={3} />
        <PanelBadge panel={old||data.note==='刷新失败' ? {...data.panel,stale:true} : data.change&&data.panel?{...data.panel,alert:data.change,level:'warn'}:data.panel} small={true} fallback={traffic} />
        <RefreshButton serviceId="ip" />
      </HStack>

      <Spacer minLength={4} />

      {/* 真实落地 IP */}
      <Text
        font={markIP ? 22 : 17.5}
        fontWeight="bold"
        monospacedDigit
        foregroundStyle={THEME.text}
        lineLimit={1}
        minScaleFactor={0.45}
      >
        {fmtIp(data.ip)}
      </Text>

      <Spacer minLength={3} />

      {/* 归属地 */}
      <HStack spacing={4} alignment="center">
        <Text font={11}>{flag || "📍"}</Text>
        <Text
          font={10.5}
          fontWeight="semibold"
          foregroundStyle={THEME.text}
          lineLimit={1}
          minScaleFactor={0.62}
        >
          {place || "--"}
        </Text>
      </HStack>

      <Spacer minLength={2} />

      {/* 运营商 + ASN */}
      <Text font={9} foregroundStyle={THEME.dim} lineLimit={1} minScaleFactor={0.55}>
        {orgAsn}
      </Text>

      <Spacer minLength={4.5} />

      {/* 属性标签 */}
      <HStack spacing={5} alignment="center" frame={{ maxWidth: "infinity" }}>
        {lineType && lineType !== "--" ? (
          <TagText text={lineType} fg={lineColor} font={9.5} />
        ) : null}
        {originTag && originTag !== "--" ? (
          <TagText text={originTag} fg={originColor} font={9.5} />
        ) : null}
        <Spacer minLength={3} />
      </HStack>

      <Spacer minLength={3.5} />

      {/* 底栏：来源简注 + 刷新时间 */}
      <HStack spacing={4} alignment="center" frame={{ maxWidth: "infinity" }}>
        <Text
          font={8}
          foregroundStyle={THEME.dim}
          lineLimit={1}
          minScaleFactor={0.65}
        >
          {badge}
        </Text>
        <Spacer minLength={4} />
        <Text
          font={8}
          foregroundStyle={THEME.dim}
          monospacedDigit
          lineLimit={1}
        >
          {`更新 ${refreshTime}`}
        </Text>
      </HStack>
    </VStack>
  )
}

