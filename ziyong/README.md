# DashBoard-Kit 精简版（ziyong）

基于 [Scripting](https://www.scripting.fun) 的桌面小组件合集。只留自用的几块：天气、日历、Surge、Magpie、WorkBuddy、机场订阅、IP 检测。

## 安装

1. 在 Scripting 里导入 `ziyong-1.9.0.zip`（或点仓库里的导入链接）。
2. 点开脚本运行一次，进配置面板填各项。
3. 回桌面加 Scripting 小组件，选中 `ziyong`，长按 → 编辑小组件 → 在「参数」里填下表的关键字。

## 看板参数

| 参数 | 看板 | 说明 |
| :--- | :--- | :--- |
| `weather` / 天气 | 天气 | 实况、高低温、风向、湿度；城市留空就按 IP 定位 |
| `calendar` / 日历 | 日历 | 两周日期 + 农历 / 节日 / 节气 |
| `surge` | Surge | 运行模式、实时速率、累计流量、当前节点 |
| `magpie` / 喜鹊 / 网关 | Magpie | 今日 Token、缓存命中率、请求数、成功率、费用、供应商数 |
| `workbuddy` / `wb` | WorkBuddy | 账号池积分：合计积分、总额度百分比、账号数 |
| `sub` / 机场 / 订阅流量 | 机场订阅 | 已用 / 总量 / 剩余 / 到期，全从订阅响应头读 |
| `ip` / IP 检测 | IP 检测 | 出口 IP、归属地、VPN 状态、风险值 |

参数留空时：中号 / 大号默认 Surge，小号默认 WorkBuddy。

## 配置

- **天气**：不用填；想固定城市就在配置面板里写城市名。
- **Surge**：Surge → 通用 → HTTP API，把 `key` 和端口填进配置面板（如 `http://127.0.0.1:6171`）。
- **Magpie**：直接粘贴管理台链接 `http://host:3430/?k=你的密钥`，地址和密钥自动识别，只存本机 Keychain。
- **WorkBuddy**：跟随 Magpie 配置，不用单独填。
- **机场订阅**：只填订阅 URL，机场名 / 总量 / 已用 / 到期都从响应头 `subscription-userinfo` 自动读。
- **IP 检测 / 日历**：无需配置。

## 刷新

- 跟随 iOS 系统后台轮询（脚本里设定最小间隔 30 分钟），缓存 10 分钟内不重复打网络。
- 每张卡片右上角有刷新按钮，点击走 AppIntent 后台抓取后重绘。
- 涉及内网服务（Surge / Magpie）时，设备要在家里的网络或已连 VPN。

## 存储

所有密钥只写 iOS Keychain（首次解锁本机可用），不落明文文件；数据缓存放 App Group 沙盒，脚本卸载后可一并清掉。
