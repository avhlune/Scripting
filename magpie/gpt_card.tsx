import { HStack, VStack, Spacer, Text, Circle } from 'scripting'
import { BrandHeaderIcon, ProgressBar, RefreshButton } from './cards'
import { THEME as T, remainColor, formatTime } from './theme'
import { Limit, Plan, Snapshot, resetLabel, snapshot, valid } from './gpt'

function Label({ text, width, size = 10, color = T.muted, bold = false }: any) {
  return <Text frame={width ? { width } : undefined} font={size} fontWeight={bold ? 'bold' : 'medium'} foregroundStyle={color} monospacedDigit lineLimit={1} minScaleFactor={0.78}>{text}</Text>
}
function Meter({ limit, now, compact, five }: { limit: Limit | null; now: number; compact?: boolean; five?: boolean }) {
  const value = valid(limit, now)?.left
  const color = value == null ? T.dim : remainColor(value)
  const number = <Label text={value == null ? '—' : `${value}%`} size={compact ? 14 : 17} color={color} bold />
  return <VStack spacing={3} frame={{maxWidth:'infinity'}}>
    {compact ? number : <HStack spacing={3}>
      <Label text={five ? '5h' : '7d'} bold />
      {number}
      <Spacer minLength={0} />
      <Label text={resetLabel(limit, !!five, now)} size={9} />
    </HStack>}
    <ProgressBar value={value ?? 0} height={compact ? 3 : 4} color={color} />
  </VStack>
}
function Row({ plan, now }: { plan: Plan; now: number }) {
  return <HStack spacing={6}>
    <Label text={plan.name} width={30} size={11} bold color={T.text} />
    <Meter compact limit={plan.five} now={now} />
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
  return <VStack spacing={0} padding={small ? 11 : 13} widgetBackground={T.bg}>
    <HStack spacing={4} frame={{height:20}}>
      <BrandHeaderIcon iconName="bubble.left.fill" size={small ? 12 : 15} iconColor={T.green} />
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
