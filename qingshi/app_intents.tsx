import {AppIntentManager,AppIntentProtocol,Widget} from 'scripting'
import {refresh,limit} from './data'
export const ReloadSky=AppIntentManager.register({name:'RefreshQingShi13',protocol:AppIntentProtocol.AppIntent,perform:async()=>{try{await limit(refresh(false,true),6200)}finally{Widget.reloadAll()}}})
