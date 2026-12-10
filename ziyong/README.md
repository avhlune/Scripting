# ziyong 小组件合集

基于 iOS [Scripting](https://www.scripting.fun) 的桌面小组件合集，内置 4 个看板：**日历、IP 与订阅、Magpie、WorkBuddy**（全部支持小号 / 中号双尺寸布局）。

## 一、导入安装

- 固定地址（支持远程更新）：
  https://raw.githubusercontent.com/avhlune/Scripting/main/dist/ziyong.scripting
- jsDelivr 备用地址：
  https://cdn.jsdelivr.net/gh/avhlune/Scripting@main/dist/ziyong.scripting
- Safari 一键导入深链：
  `scripting://import_scripts?urls=%5B%22https%3A%2F%2Fraw.githubusercontent.com%2Favhlune%2FScripting%2Fmain%2Fdist%2Fziyong.scripting%22%5D`

## 二、安装后三步添加到桌面

1. **添加组件**：长按手机桌面空白处 → 点左上角「+」→ 搜索 **Scripting** → 选择 **小号** 或 **中号** 添加到桌面。
2. **绑定脚本**：长按刚放上桌面的小组件 → 点「编辑小组件」→ 将 **Script** 选为 **`ziyong`**。
3. **填写参数**：在 **Parameter（参数）** 栏填入下表对应参数（也可先在 Scripting 里点开 `ziyong`，点击各看板的「参数」按钮一键复制后粘贴），点空白处退出即生效。

> Parameter 留空时：中号默认显示 `Magpie`，小号默认显示 `WorkBuddy`。建议显式填写对应参数（如 `ip` 或 `calendar`）。

## 三、看板参数与尺寸对照

| Parameter 参数（支持中英文） | 看板 | 推荐尺寸 | 展示内容 |
| :--- | :--- | :--- | :--- |
| `ip` / `IP 检测` / `IP 与订阅` | **IP 与订阅** | **中号**（小号也支持） | 小号看落地 IP、纯中文归属地与纯净度；中号双栏显示国内直连 + 入口 IP + 代理落地 + 家宽/机房/原生/广播胶囊，配了机场订阅后底栏自动集成剩余流量、进度条与重置天数 |
| `calendar` / `日历` | **日历** | 小号 / 中号 | 小号当月月历（6 行月自适应不裁底）；中号两周视图 + 农历、节日与节气 |
| `magpie` / `喜鹊` / `网关` | **Magpie** | 中号（小号也支持） | 自建 Magpie 网关今日 Tokens、缓存命中率、请求数、成功率与费用 |
| `workbuddy` / `wb` | **WorkBuddy** | 小号 / 中号 | 跟随 Magpie 网关，展示 WorkBuddy 账号池剩余积分、今日消耗、已用与启用数 |

兼容旧参数：`sub` / `机场` 会自动路由到「IP 与订阅」。

## 四、配置项说明（免配 vs 可选）

打开 Scripting 点击运行 **`ziyong`** 即可进入设置页（页面内也内置了完整的「使用说明」与各看板实时预览）：

- **开箱即用（免配置）**：`日历`、`IP 基础检测` 不填任何配置项即可直接使用，默认自动获取国内直连、代理落地 IP、纯中文地名与 IPPure 纯净度。
- **机场订阅（可选）**：填入机场订阅 URL（响应头含 `subscription-userinfo` 即可），自动识别机场名、总量、已用与重置/到期时间，并集成显示在 **IP 中号卡片底栏**，不额外占用桌面空间。
- **Surge API（可选）**：在 `Surge → 通用 → HTTP API` 开启（例如 `key@0.0.0.0:6171`），回到脚本填 `http://127.0.0.1:6171` 与对应 `key`，IP 卡片顶栏与左栏即可自动展开最终节点名与入口 IP。
- **IP 检测与隐私设置（可选）**：
  - **ipapi.is 互补 Key**：若节点将 `my.ippure.com` 单独分流导致出口与真实落地不同，可在 [ipapi.is](https://ipapi.is/) 申请免费 Key（1,000 次/天）填入。出口一致时仍走 IPPure 不耗额度；出口不同或超时时自动用 `ipapi.is` 补查真实落地风险与原生/广播属性（同 IP 缓存 10 分钟）。
  - **IP 打码显示**：开启后自动把 IP 中间两段隐藏为星号（如 `1.*.*.1`、`240e:*:*:358b`）。
  - **隐藏国内直连地址（省市）**：开启后中号卡片直连行隐藏省市地名，仅保留国旗与运营商（如 `🇨🇳 中国电信`），方便截图分享。
- **Magpie / WorkBuddy（自建可选）**：仅自建 Magpie 网关用户需要，粘贴管理台链接 `http://host:3430/?k=你的密钥` 自动识别地址和密钥；无自建直接忽略即可。

## 五、刷新机制与隐私安全

- **手动刷新**：点击卡片右上角圆形刷新按钮立即强制刷新（IP 中号同步并行刷新机场流量）。
- **自动刷新与防白屏**：系统后台唤醒约每 30 分钟一次，5 分钟内优先复用缓存，单次刷新硬超时 7 秒并兜底旧缓存，不出现白屏超时。
- **数据安全**：所有 API Key、订阅链接仅保存在本机系统 Keychain / 本地存储，不上传任何第三方服务器。
