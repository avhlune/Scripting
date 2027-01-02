import {clock,limit} from './data'
const opt={shared:true}
export const selected=()=>Storage.get<string>('sky.calendar',opt)||''
export const enabled=()=>Storage.get<boolean>('sky.show.events',opt)!==false
export const remindersOn=()=>Storage.get<boolean>('sky.reminders',opt)!==false
export type Entry={start:number,end:number,title:string,reminder?:boolean,dateOnly?:boolean}
async function events(now:number,stop:Date,id:string):Promise<Entry[]>{
 const all=await CalendarEvent.getAll(new Date(now),stop)
 return all.filter(e=>!e.isAllDay&&(!id||e.calendar?.identifier===id)&&+e.startDate<+stop&&+e.endDate>now).map(e=>({start:+e.startDate,end:+e.endDate,title:e.title||'未命名事件'}))
}
export async function reminders(now:number):Promise<Entry[]>{
 const start=new Date(now);start.setHours(0,0,0,0)
 const stop=new Date(now+7*86400000)
 const all=await Reminder.getIncompletes({startDate:new Date(+start-1000),endDate:stop})
 const rows:Entry[]=[]
 for(const r of all){
  if(r.isCompleted)continue
  const c=r.dueDateComponents,due=c?.date??r.dueDate
  if(!due)continue
  const t=+due;if(!isFinite(t)||t<+start||t>=+stop)continue
  const dateOnly=c?(c.hour==null||c.minute==null):r.dueDateIncludesTime===false
  const end=new Date(t);end.setHours(24,0,0,0)
  rows.push({start:t,end:+end,reminder:true,dateOnly,title:r.title||'未命名提醒'})
 }
 return rows
}
export async function load(now=Date.now(),id=selected(),show=remindersOn(),ms=2000){
 const [ev,rem]=await Promise.all([limit(events(now,new Date(now+7*86400000),id),ms),show?limit(reminders(now),ms):Promise.resolve([])])
 const rows=[...(ev||[]),...(rem||[])].sort((a,b)=>a.start-b.start)
 return {rows,calendarError:!ev,reminderError:!rem}
}
export async function upcoming(now=Date.now(),id=selected()){return (await load(now,id)).rows}
export async function dots(){const n=Date.now(),i=(new Date(n).getDay()+6)%7,rows=await upcoming(n);return Array.from({length:7},(_,j)=>j===i&&rows.some(e=>day(e.start)<=day(n)))}
function day(t:number){const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000}
function dateText(t:number){const d=new Date(t);return `${d.getMonth()+1}/${d.getDate()}`}
export function timing(e:Entry,n:number){const diff=day(e.start)-day(n);const tag=diff===0?'今天':diff===1?'明天':diff===7?dateText(e.start):'周'+'日一二三四五六'[new Date(e.start).getDay()];if(e.dateOnly)return tag+' 到期';if(e.start<=n)return e.reminder?'到期 '+clock(e.start):'进行中';return tag+' '+clock(e.start)}
export function range(e:Entry,n:number){if(e.reminder)return '提醒 · '+dateText(e.start)+' '+timing(e,n);return `${dateText(e.start)} ${clock(e.start)} – ${day(e.start)!==day(e.end)?dateText(e.end)+' ':''}${clock(e.end)}`}
