# Scripting 小组件

## 作品来源与致谢

这里收录了我自己开发的脚本和在他人作品基础上修改的版本。感谢各位原作者。二改版本的主要改动列在下表。

| 脚本 | 类型 | 来源与本仓库改动 |
| --- | --- | --- |
| [米家](mijia/) | 自制 | 自行开发多设备小组件，支持温湿度显示和开关控制。蓝牙数据读取及设备跳转参考 [Xiaomi Miot Auto](https://github.com/al-one/hass-xiaomi-miot)，详见[米家说明](mijia/README.md)。 |
| [IP/流量](ip/) | 二改 | 源自 [SylvanRoe 的 DashBoard-Kit][dashboard]，从自用版 `ziyong` 拆出，新增 Surge 监控、异常提醒和双行机场及 VPS 流量显示。 |
| [Magpie](magpie/) | 二改 | 同样源自 [SylvanRoe 的 DashBoard-Kit][dashboard]，由 `ziyong` 精简而来，扩展了网关用量统计、GPT 双号额度和积分看板。 |
| [AI Quota](aiquota/) | 二改 | 基于 [BlackCCCat 的 AI Dashboard](https://github.com/BlackCCCat/Scripting-Scripts/tree/main/AI-Dashboard) v2.3.6，精简到五家服务，调整登录和额度查询。见[上游说明](aiquota/UPSTREAM.md)及 [MIT 许可](aiquota/LICENSE)。 |
| [天气日程](wxcal/) | 二改 | 基于已有的 Scriptable 移植版，原作者及原始链接待核实。本仓库修复了底部文字裁切、天气缓存和农历日期问题。 |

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

## AI Quota

Codex、Kiro、阿里百炼 Token Plan、New API、sub2api 额度看板，设备码登录 + 系统浏览器授权。

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/aiquota.scripting

## 天气日程

显示实时天气、逐小时和未来三天预报、农历日期及近期日程。

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/wxcal.scripting
