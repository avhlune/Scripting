import { Intent, Navigation, Script } from 'scripting'
import { checkFavorites } from './alerts'
import { readSharedInput } from './share'
import { SharePricePage } from './share-entry'
import type { App } from './prices'

async function run() {
  try {
    const shared = readSharedInput()
    if (!shared.hasInput) {
      Script.exit(Intent.json(await checkFavorites()))
      return
    }
    let opened: App | undefined
    await Navigation.present(<SharePricePage reference={shared.reference} onOpened={app => { opened = app }} />)
    Script.exit(Intent.text(opened ? `已打开 ${opened.name} 的比价` : shared.reference ? '已关闭分享比价' : '未识别到 App Store 应用链接'))
  } catch (error) {
    Script.exit(Intent.json({ error: error instanceof Error ? error.message : String(error) }))
  }
}

void run()
