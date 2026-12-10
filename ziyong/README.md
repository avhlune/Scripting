# ziyong 小组件合集

基于 [Scripting](https://www.scripting.fun) 的自用桌面小组件合集：日历、Magpie 今日用量、WorkBuddy 积分、IP 与订阅（全部支持小号 / 中号双尺寸布局）。

## 导入地址

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/ziyong.scripting

## 看板参数

| 参数 | 看板 | 说明 |
| :--- | :--- | :--- |
| `calendar` / 日历 | 日历 | 小号当月（6 行月自适应防裁底）/ 中号两周 + 农历、节日与节气 |
| `magpie` / 喜鹊 / 网关 | Magpie | 小号紧凑 / 中号双栏：今日 Tokens、缓存命中率、请求数、成功率与费用 |
| `workbuddy` / `wb` | WorkBuddy | 小号紧凑 / 中号双栏：账号池剩余积分、今日消耗、已用与启用数 |
| `ip` / IP 检测 / IP 与订阅 | IP 与订阅 | 小号纯净 IP（纯中文地名）/ 中号双栏直连与落地 + 底栏集成机场剩余流量、进度条与重置天数 |

参数留空时：中号 / 大号默认 Magpie，小号默认 WorkBuddy；旧参数 `sub` / `机场` 自动兼容路由到「IP 与订阅」。

## 配置

- **Surge API（可选）**：Surge → 通用 → HTTP API，填地址与 key，IP 卡片自动展开最终策略名与入口 IP。
- **IP 检测（可选）**：支持填 `ipapi.is` 免费 Key（仅在 IPPure 出口与真实落地不同或超时时补查，同 IP 缓存 10 分钟）与 IP 打码开关；地名离线全中文化，冷门未命中英文段自动省略。
- **机场订阅（可选）**：填订阅 URL 后，自动集成到 IP 中号卡片底栏，无需单独占用一块桌面组件。
- **Magpie / WorkBuddy**：粘贴管理台链接 `http://host:3430/?k=你的密钥`，地址和密钥自动识别。

## 刷新与存储

- 系统后台自动唤醒 5 分钟内直接复用缓存，网络刷新硬超时 7 秒并兜底缓存视图；点击卡片右上角刷新按钮强制并行刷新。
- 所有密钥仅保存在本机 Keychain，不落明文、不进仓库。
