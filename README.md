# Scripting 小组件

## 作品来源与致谢

这里收录了我自己开发的脚本和在他人作品基础上修改的版本。感谢各位原作者。二改版本的主要改动列在下表。

| 脚本 | 类型 | 来源与本仓库改动 |
| --- | --- | --- |
| [晴时](qingshi/) | 自制 | 和风天气与 Apple 天气，七天日程和节日倒计时。节日日期参考[香港天文台公历与农历对照表](https://www.hko.gov.hk/sc/gts/time/conversion.htm)。 |
| [米家](mijia/) | 自制 | 自行开发多设备小组件，支持温湿度显示和开关控制。蓝牙数据读取及设备跳转参考 [Xiaomi Miot Auto](https://github.com/al-one/hass-xiaomi-miot)，详见[米家说明](mijia/README.md)。 |
| [IP/流量](ip/) | 二改 | 源自 [SylvanRoe 的 DashBoard-Kit][dashboard]，从自用版 `ziyong` 拆出，新增 Surge 监控、异常提醒和双行机场及 VPS 流量显示。 |
| [Magpie](magpie/) | 二改 | 同样源自 [SylvanRoe 的 DashBoard-Kit][dashboard]，由 `ziyong` 精简而来，扩展了网关用量统计、GPT 双号额度和积分看板。 |

[dashboard]: https://github.com/SylvanRoe/Scripting/tree/main/DashBoard-Kit

## IP/流量

代理节点与落地信息、两行机场或 Lite-Plus VPS 流量。Surge 支持右上角五项监控与异常提醒；Loon、Stash 支持基础卡片与流量。内部名称保持 IP，兼容原有小组件与安装链接；默认不含任何个人面板或节点配置。

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/ip.scripting

## Magpie

Magpie 网关今日用量、GPT 双号剩余额度、WorkBuddy 与商汤小浣熊积分。

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/magpie.scripting

## 米家

米家多设备小组件：温湿度传感器 + 可点按开关磁贴（小号与中号），直连小米云 API。

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/mijia.scripting

## 晴时

[固定下载链接](https://raw.githubusercontent.com/avhlune/Scripting/main/dist/qingshi.scripting) · [源代码](qingshi/)

导入后运行「晴时」，允许定位。可在「和风天气」填写[控制台设置](https://console.qweather.com/setting)里的专属 API Host 和 API Key，保存并检测。凭据仅存本机钥匙串。和风天气请求会携带保留两位小数的经纬度，未配置时使用 Apple 天气。预警与分钟降水来自[和风天气](https://developer.qweather.com/attribution.html)，以当地官方预警为准。

- 中号左侧显示天气、日出或日落及预报温度。右侧默认展示未来七天最近三条定时日程，每空一行补两个节日，最多六个。
- 小号显示天气、公历、农历与今日定时事件圆点。
- 在「七天日程」选择日历并授予日历访问权限。中号默认会在桌面显示日程标题，可关闭。日程仅在本机读取。
- 桌面添加 Scripting 小组件并选择「晴时」，无需参数。运行 `python3 pack.py qingshi` 可重新打包。
