# Magpie 小组件

Scripting 桌面小组件：自建 Magpie 网关今日用量、GPT 双号剩余额度、WorkBuddy / 商汤小浣熊账号积分（小号与中号）。

## 安装

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/magpie.scripting

## 使用

1. 点开 `Magpie`，粘贴管理台链接 `http://地址:3430/?k=密钥`。
2. 桌面添加 Scripting 小组件 → 编辑小组件 → Script 选 `Magpie`。
3. Parameter 填 `gpt`、`magpie`、`workbuddy` 或 `raccoon`（小浣熊）；留空时中号显示 Magpie，小号显示 WorkBuddy。

| 参数 | 看板 | 内容 |
| :--- | :--- | :--- |
| `gpt` | GPT | Plus 和 Team 的 5 小时及 7 天剩余比例，小号和中号均附各自的重置时间 |
| `magpie` | Magpie | 今日 Tokens、缓存命中率、请求数、成功率、费用 |
| `workbuddy` | WorkBuddy | 剩余积分、今日消耗、已用、启用数 |
| `raccoon` | 小浣熊 | 商汤小浣熊剩余积分、今日消耗、已用、启用数 |

GPT 使用网关的 Codex 额度快照。小号按行、中号按列排列 Plus 和 Team。时间采用手机时区，顶栏显示两号中较早的读取时间。每种套餐只匹配一个账号。缺失、同套餐多号或窗口已到期时显示「—」。刷新失败时标记缓存。点右上角可重新读取网关，自动刷新由 iOS 调度。

地址与密钥只存本机 Keychain。
