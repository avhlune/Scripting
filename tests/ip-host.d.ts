// Scripting host surface stub for local TypeScript checking only
interface Storage {
  get<T=unknown>(key:string,o?:{shared?:boolean}): T | null
  set(key:string,value:unknown,o?:{shared?:boolean}): void
}
declare const FileManager: { appGroupDocumentsDirectory:string; existsSync(p:string):boolean; readAsStringSync(p:string):string; writeAsStringSync(p:string, s:string):void }
declare const Dialog: {alert(s:string):Promise<void>;confirm(s:string):Promise<boolean>}
declare const Keychain: { contains(k:string):boolean; get(k:string):string|null; remove(k:string):void; set(k:string,v:string,o?:any):void }
declare function setTimeout(fn:()=>void,ms:number):number
declare function clearTimeout(timer:number):void
declare const console:{ log(...args:unknown[]):void }
declare module 'scripting' {
 export const Widget:any,Button:any,Script:any,Circle:any, GeometryReader:any,HStack:any, Image:any, RoundedRectangle:any, SVG:any, Spacer:any,Text:any,VStack:any,ZStack:any,List:any,Navigation:any,NavigationStack:any,Section:any,SecureField:any,TextField:any,Toggle:any,Device:any
 export const AppIntentProtocol: {AppIntent:0}
 export const AppIntentManager:{register<T=undefined>(o:{name:string,protocol:number,perform:(params:T)=>Promise<void>}):(params?:T)=>unknown}
 export function fetch(url:string,options?:any):Promise<any>
 export function useState<T>(value:T):[T,(newValue:T|((prev:T)=>T))=>void]
}
declare const Storage:Storage
