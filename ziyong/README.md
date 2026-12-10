# ziyong 小组件合集

基于 [Scripting](https://www.scripting.fun) 的自用桌面小组件合集：日历、Magpie 今日用量、WorkBuddy 积分、机场订阅流量、IP 检测。

## 导入地址

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/ziyong.scripting

## 看板参数

| 参数 | 看板 | 说明 |
| :--- | :--- | :--- |
| `calendar` / 日历 | 日历 | 当月 / 两周日期 + 农历 / 节日 / 节气 |
| `magpie` / 喜鹊 / 网关 | Magpie | 今日 Token、缓存命中率、请求数、成功率、费用 |
| `workbuddy` / `wb` | WorkBuddy | 账号池积分：合计积分、总额度百分比、账号数 |
| `sub` / 机场 / 订阅流量 | 机场订阅 | 已用 / 总量 / 剩余 / 重置日，全从订阅响应头读 |
| `ip` / IP 检测 | IP 检测 | 支持小号 / 中号：真实落地、国内直连、Surge 策略名与入口、IPPure / ipapi.is 互补纯净度 |

参数留空时：中号 / 大号默认 Magpie，小号默认 WorkBuddy。

## 配置

- **Surge API（可选）**：Surge → 通用 → HTTP API，填地址与 key，IP 卡片会自动展示最终代理策略名与入口 IP。
- **IP 检测（可选）**：支持填 `ipapi.is` 免费 Key（仅当 IPPure 出口与真实落地不同或超时时调用，同 IP 缓存 10 分钟）与 IP 打码开关。
- **Magpie / WorkBuddy**：粘贴管理台链接 `http://host:3430/?k=你的密钥`，地址和密钥自动识别。
- **机场订阅**：只填订阅 URL，其余字段从响应头 `subscription-userinfo` 自动读取。

## 刷新与存储

- 系统后台自动唤醒 5 分钟内直接复用缓存，网络刷新硬超时 7 秒并兜底缓存视图，防止小组件超时报错；点击卡片右上角按钮强制走网络刷新。
- 所有密钥仅保存在本机 Keychain，不落明文、不进仓库。
