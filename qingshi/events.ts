import {clock} from './data'
const opt={shared:true}
export const selected=()=>Storage.get<string>('sky.calendar',opt)||''
export const enabled=()=>Storage.get<boolean>('sky.show.events',opt)!==false
export type Entry={start:number,end:number,title:string}
export async function upcoming(now=Date.now(),id=selected()):Promise<Entry[]>{
 const start=new Date(now),stop=new Date(now+7*86400000)
 const all=await CalendarEvent.getAll(start,stop)
 return all.filter(e=>!e.isAllDay&&(!id||e.calendar?.identifier===id)&&+e.startDate<+stop&&+e.endDate>now).map(e=>({start:+e.startDate,end:+e.endDate,title:e.title||'未命名事件'})).sort((a,b)=>a.start-b.start)
}
function day(t:number){const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000}
function dateText(t:number){const d=new Date(t);return `${d.getMonth()+1}/${d.getDate()}`}
export function timing(e:Entry,n:number){const diff=day(e.start)-day(n);return e.start<=n?'进行中':(diff===0?'今天':diff===1?'明天':diff===7?dateText(e.start):'周'+'日一二三四五六'[new Date(e.start).getDay()])+' '+clock(e.start)}
export function range(e:Entry,n:number){return `${dateText(e.start)} ${clock(e.start)} – ${day(e.start)!==day(e.end)?dateText(e.end)+' ':''}${clock(e.end)}`}
