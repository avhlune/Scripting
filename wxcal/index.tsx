import {
  Button,
  ColorPicker,
  Form,
  Navigation,
  NavigationStack,
  Picker,
  Script,
  Section,
  Text,
  TextField,
  Toggle,
  Widget,
  useState,
  type Color,
} from "scripting"
import {
  BG_IMAGE_PATH,
  DEFAULT_CONFIG,
  cacheDel,
  hasCustomBgImage,
  loadConfig,
  removeCustomBgImage,
  saveConfig,
  type WidgetConfig,
} from "./src/config"

function SettingsView() {
  const dismiss = Navigation.useDismiss()
  const [config, setConfig] = useState<WidgetConfig>(() => loadConfig())
  const [hasBg, setHasBg] = useState<boolean>(() => hasCustomBgImage())

  function update<K extends keyof WidgetConfig>(key: K, value: WidgetConfig[K]) {
    setConfig(prev => ({ ...prev, [key]: value }))
  }

  async function handleSaveAndRefresh() {
    saveConfig(config)
    Widget.reloadAll()
    await Dialog.alert({
      title: "已保存",
      message: "配置已保存并触发小组件刷新。",
    })
  }

  async function handlePickBgImage() {
    try {
      const results = await Photos.pick({
        filter: PHPickerFilter.images(),
        limit: 1,
      })
      const first = results?.[0]
      if (!first) return
      const img = await first.uiImage()
      if (!img) {
        await Dialog.alert({ title: "读取失败", message: "无法读取所选图片。" })
        return
      }
      const jpeg = img.toJPEGData(0.85)
      if (!jpeg) {
        await Dialog.alert({ title: "转换失败", message: "图片压缩失败。" })
        return
      }
      FileManager.writeAsDataSync(BG_IMAGE_PATH, jpeg)
      const next = { ...config, useCustomBgImage: true }
      setConfig(next)
      setHasBg(true)
      saveConfig(next)
      Widget.reloadAll()
      await Dialog.alert({ title: "背景已更新", message: "已保存到 App Group 共享目录并刷新小组件。" })
    } catch (e: any) {
      await Dialog.alert({ title: "选择图片失败", message: String(e?.message || e) })
    }
  }

  async function handleClearBgImage() {
    removeCustomBgImage()
    const next = { ...config, useCustomBgImage: false }
    setConfig(next)
    setHasBg(false)
    saveConfig(next)
    Widget.reloadAll()
    await Dialog.alert({ title: "已清理", message: "已移除自定义背景图片。" })
  }

  async function handleRequestPermissions() {
    try {
      const granted = await Script.requestAccess(["location", "calendar", "photos"])
      await Dialog.alert({
        title: "权限状态",
        message: `已授权：${granted.length > 0 ? granted.join("、") : "无（请在系统设置中检查）"}`,
      })
    } catch (e: any) {
      await Dialog.alert({ title: "请求权限失败", message: String(e?.message || e) })
    }
  }

  async function handleClearCache() {
    cacheDel("CaiyunCache")
    cacheDel("mylocation")
    cacheDel("areaCache")
    cacheDel("yiyan")
    Widget.reloadAll()
    await Dialog.alert({ title: "缓存已清理", message: "天气、定位、地理逆编码和一言缓存已清除。" })
  }

  async function handlePreviewMedium() {
    saveConfig(config)
    await Widget.preview({ family: "systemMedium" })
  }

  async function handlePreviewSmall() {
    saveConfig(config)
    await Widget.preview({ family: "systemSmall" })
  }

  async function handlePreviewLarge() {
    saveConfig(config)
    await Widget.preview({ family: "systemLarge" })
  }

  return (
    <NavigationStack>
      <Form
        navigationTitle="天气日程小组件"
        toolbar={{
          cancellationAction: <Button title="完成" action={dismiss} />,
          confirmationAction: <Button title="保存" action={handleSaveAndRefresh} />,
        }}
      >
        <Section header={<Text>预览与权限</Text>}>
          <Button title="预览中号小组件（推荐）" action={handlePreviewMedium} />
          <Button title="预览小号小组件" action={handlePreviewSmall} />
          <Button title="预览大号小组件" action={handlePreviewLarge} />
          <Button title="请求定位 / 日历 / 相册权限" action={handleRequestPermissions} />
          <Button title="立即刷新桌面小组件" action={() => { saveConfig(config); Widget.reloadAll() }} />
        </Section>

        <Section header={<Text>API 与定位设置</Text>}>
          <TextField
            title="彩云天气 Key"
            value={config.caiyunApiKey}
            prompt="请输入彩云天气 API Key"
            onChanged={v => update("caiyunApiKey", v)}
          />
          <TextField
            title="百度地图 AK"
            value={config.baiduApiKey}
            prompt="请输入百度位置服务 AK"
            onChanged={v => update("baiduApiKey", v)}
          />
          <Toggle
            title="显示位置信息"
            value={config.isShowLocation}
            onChanged={v => update("isShowLocation", v)}
          />
          <Toggle
            title="锁定坐标"
            value={config.lockLocation}
            onChanged={v => update("lockLocation", v)}
          />
          <TextField
            title="锁定经纬度"
            value={config.lockLocationData}
            prompt="格式: 经度,纬度 (如 116.40,39.90)"
            onChanged={v => update("lockLocationData", v)}
          />
        </Section>

        <Section header={<Text>日程与一言</Text>}>
          <Toggle
            title="仅显示一言（隐藏日程）"
            value={config.showYY}
            onChanged={v => update("showYY", v)}
          />
          <TextField
            title="显示日程数量"
            value={String(config.numberOfEvents)}
            prompt="0-5（设为 0 自动显示一言）"
            onChanged={v => {
              const n = Number(v)
              if (!Number.isNaN(n)) update("numberOfEvents", n)
            }}
          />
          <TextField
            title="未来日程天数"
            value={String(config.targetDate)}
            prompt="例如 360"
            onChanged={v => {
              const n = Number(v)
              if (!Number.isNaN(n)) update("targetDate", n)
            }}
          />
          <TextField
            title="忽略的日历名称"
            value={config.ignoreCal}
            prompt="多个用英文逗号分隔，如: 中国节假日,生日"
            onChanged={v => update("ignoreCal", v)}
          />
        </Section>

        <Section header={<Text>显示与颜色</Text>}>
          <Picker
            title="空气质量标准"
            value={config.aqiStandard}
            onChanged={v => update("aqiStandard", v as "chn" | "usa")}
          >
            <Text tag="chn">国标 AQI</Text>
            <Text tag="usa">美标 AQI</Text>
          </Picker>
          <ColorPicker
            title="白天背景色"
            value={config.dayColor as Color}
            onChanged={v => update("dayColor", String(v))}
          />
          <ColorPicker
            title="夜间背景色"
            value={config.nightColor as Color}
            onChanged={v => update("nightColor", String(v))}
          />
          <ColorPicker
            title="全局文字颜色"
            value={config.globalColor as Color}
            onChanged={v => update("globalColor", String(v))}
          />
          <TextField
            title="刷新间隔（分钟）"
            value={String(config.refreshMinutes)}
            prompt="建议 15-60"
            onChanged={v => {
              const n = Number(v)
              if (!Number.isNaN(n)) update("refreshMinutes", n)
            }}
          />
        </Section>

        <Section header={<Text>背景图片</Text>}>
          <Toggle
            title="启用自定义背景图"
            value={config.useCustomBgImage}
            onChanged={v => update("useCustomBgImage", v)}
          />
          <Button title={hasBg ? "更换背景图片" : "从相册选择背景图片"} action={handlePickBgImage} />
          {hasBg ? (
            <Button title="清除自定义背景图片" role="destructive" action={handleClearBgImage} />
          ) : null}
        </Section>

        <Section header={<Text>维护</Text>}>
          <Button title="清除数据缓存" action={handleClearCache} />
          <Button
            title="恢复默认配置"
            role="destructive"
            action={() => {
              setConfig({ ...DEFAULT_CONFIG })
              saveConfig({ ...DEFAULT_CONFIG })
            }}
          />
        </Section>
      </Form>
    </NavigationStack>
  )
}

async function main() {
  await Navigation.present({
    element: <SettingsView />,
  })
  Script.exit()
}

void main()
