# Magpie 小组件

Scripting 桌面小组件：自建 Magpie 网关今日用量、WorkBuddy / 商汤小浣熊账号积分（小号与中号）。

## 安装

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/magpie.scripting

## 使用

1. 点开 `Magpie`，粘贴管理台链接 `http://地址:3430/?k=密钥`。
2. 桌面添加 Scripting 小组件 → 编辑小组件 → Script 选 `Magpie`。
3. Parameter 填 `magpie`、`workbuddy` 或 `raccoon`（小浣熊）；留空时中号显示 Magpie，小号显示 WorkBuddy。

| 参数 | 看板 | 内容 |
| :--- | :--- | :--- |
| `magpie` | Magpie | 今日 Tokens、缓存命中率、请求数、成功率、费用 |
| `workbuddy` | WorkBuddy | 剩余积分、今日消耗、已用、启用数 |
| `raccoon` | 小浣熊 | 商汤小浣熊剩余积分、今日消耗、已用、启用数 |

地址与密钥只存本机 Keychain。
