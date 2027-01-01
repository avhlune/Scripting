import { Widget } from "scripting"
import { loadConfig } from "./src/config"
import { buildWidgetModel } from "./src/weatherService"
import { WeatherWidgetView } from "./src/WidgetView"

async function run() {
  const config = loadConfig()
  const model = await buildWidgetModel(config)
  const refreshMinutes = model.errorMessage || model.weatherStale ? 5 : Math.max(5, config.refreshMinutes || 30)

  Widget.present(
    <WeatherWidgetView model={model} config={config} />,
    {
      policy: "after",
      date: new Date(Date.now() + refreshMinutes * 60 * 1000),
    }
  )
}

void run()
