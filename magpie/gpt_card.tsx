import { GPT_ICON_IMAGE } from './types'
import { HStack, VStack, Spacer, Text, Circle } from 'scripting'
import { BrandHeaderIcon, ProgressBar, RefreshButton } from './cards'
import { THEME as T, remainColor, formatTime } from './theme'
import { Limit, Plan, Snapshot, resetLabel, snapshot, valid } from './gpt'

// OpenAI mark via Lobe Icons (lobehub/lobe-icons)
const GPT_LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path fill="#5CE0A8" fill-rule="evenodd" d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"/></svg>'

function Label({ text, width, size = 10, color = T.muted, bold = false }: any) {
  return <Text frame={width ? { width } : undefined} font={size} fontWeight={bold ? 'bold' : 'medium'} foregroundStyle={color} monospacedDigit lineLimit={1} minScaleFactor={0.78}>{text}</Text>
}
function Meter({ limit, now, compact, five }: { limit: Limit | null; now: number; compact?: boolean; five?: boolean }) {
  const value = valid(limit, now)?.left
  const color = value == null ? T.dim : remainColor(value)
  const number = <Label text={value == null ? '—' : `${value}%`} size={compact ? 14 : 17} color={color} bold />
  return <VStack spacing={compact ? 2 : 3} frame={{maxWidth:'infinity'}}>
    {compact ? number : <HStack spacing={3}>
      <Label text={five ? '5h' : '7d'} bold />
      {number}
      <Spacer minLength={0} />
      <Label text={resetLabel(limit, !!five, now)} size={9} />
    </HStack>}
    <ProgressBar value={value ?? 0} height={compact ? 3 : 4} color={color} />
    {compact ? <Label text={resetLabel(limit, !!five, now)} size={8.5} /> : null}
  </VStack>
}
function Row({ plan, now }: { plan: Plan; now: number }) {
  return <HStack spacing={6}>
    <VStack spacing={5} frame={{width:30}}>
      <Label text={plan.name} width={30} size={11} bold color={T.text} />
      <Label text="重置" size={8.5} color={T.dim} />
    </VStack>
    <Meter compact five limit={plan.five} now={now} />
    <Meter compact limit={plan.week} now={now} />
  </HStack>
}
function Column({ plan, now }: { plan: Plan; now: number }) {
  return <VStack alignment="leading" spacing={5} frame={{maxWidth:'infinity'}}>
    <HStack spacing={4}>
      <Label text={plan.name} size={13} bold color={T.text} />
      <Spacer minLength={0} />
      <Label text="重置时间" color={T.dim} size={9} />
    </HStack>
    <Meter five limit={plan.five} now={now} />
    <Meter limit={plan.week} now={now} />
  </VStack>
}
export function GPTCard({ data, status, small }: { data: Snapshot | null; status: string; small: boolean }) {
  const now = Date.now()
  const [a,b] = (data || snapshot([])).plans
  const reads = [a.read,b.read].filter((v): v is number => v != null)
  const oldest = Math.min(...reads, data?.fetched ?? now)
  const stale = now - oldest > 3600000
  const hint = status || (stale ? '旧数据' : data ? formatTime(oldest) : '待更新')
  return <VStack spacing={0} padding={small ? 10 : 13} widgetBackground={T.bg}>
    <HStack spacing={4} frame={{height:20}}>
      <BrandHeaderIcon iconImage={GPT_ICON_IMAGE} svgCode={GPT_ICON_IMAGE ? undefined : GPT_LOGO} size={small ? 17 : 19} />
      <Label text={small ? 'GPT 剩余' : 'GPT · 剩余额度'} size={small ? 12 : 14} color={T.text} bold />
      <Spacer minLength={0} />
      {small ? null : <Circle fill={status || stale ? T.orange : T.green} frame={{width:6,height:6}} />}
      <Label text={hint} size={9} color={status || stale ? T.orange : T.dim} />
      <RefreshButton serviceId="gpt" />
    </HStack>
    <Spacer minLength={4} />
    {small ? <VStack spacing={0}>
      <HStack spacing={6}>
        <Label text="账号" width={30} size={9} color={T.dim} />
        <VStack frame={{maxWidth:'infinity'}}><Label text="5 小时" /></VStack>
        <VStack frame={{maxWidth:'infinity'}}><Label text="周额度" /></VStack>
      </HStack>
      <Spacer minLength={4} />
      <Row plan={a} now={now} />
      <Spacer minLength={6} />
      <Row plan={b} now={now} />
    </VStack> : <HStack spacing={20}>
      <Column plan={a} now={now} />
      <Column plan={b} now={now} />
    </HStack>}
    <Spacer minLength={2} />
  </VStack>
}
