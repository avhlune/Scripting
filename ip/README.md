# IP 小组件

Scripting 桌面小组件：中号左栏代理入口（入口 IP、归属地、运营商），右栏落地 IP、中文归属地、运营商、家宽/机房与原生/广播，支持显示节点名，中号底栏可显示机场流量。

## 网络与流量

流量条统一为绿色，旧数据保留「缓存」提示。网络优先读取 Surge 当前连接；不可用时按接口地址推断，Wi-Fi 优先。右上显示本机网络和本次出口协议，IP 或国家变化时提示一次。两行分别选择机场或公开 Lite-Plus，配置保存在 Keychain。开启 VPS 默认使用 ZONT，使用探针统计、非商家账单。机场按天自动更新，VPS 跟随组件或按钮。

### 机场重置方式

每行单独设置，保存后刷新。默认自动识别，旧版按套餐到期日推测的结果不再自动使用。

- 自动识别读取 `subscription-userinfo` 的 `reset_day`、`traffic_reset_day`、`next_reset_at`、`reset_at`、`next_reset`、`traffic_reset_at`、`reset`，或 `subscription-reset-day`、`x-traffic-reset-day`、`subscription-reset-at`、`x-traffic-reset-at` 响应头。支持每月日号、明确的秒或毫秒时间戳及 ISO 日期。仅有 `expire` 时显示重置未知。
- 跟随到期日按套餐到期日的日号推算，标注“约”。固定日期按每月 1 至 31 日设置。月度规则使用北京时间零点，短月取月末。套餐先到期时优先提示到期。
- 不重置适用于不限时流量包。每次渲染重新计算倒计时，用量请求失败仍保留缓存提示。VPS 沿用探针规则。

## 安装

https://raw.githubusercontent.com/avhlune/Scripting/main/dist/ip.scripting


## 添加到桌面

1. 长按桌面空白处 → 左上角「+」→ 搜索 Scripting → 选小号或中号（推荐中号）。
2. 长按小组件 → 编辑小组件 → Script 选 `IP`。参数不用填。
3. 右上角圆形按钮可手动刷新。

## 可选配置

在 Scripting 里点开 `IP` 进入设置页：

- **代理软件对接**：显示节点名与代理入口（中号左栏：入口 IP、国旗归属地、运营商，按入口缓存 30 分钟）。
  - Surge：开启 HTTP API（`key@127.0.0.1:6171`），填地址与 key。节点名 + 入口 IP。
  - Stash / Clash(Mihomo)：开启外部控制器（默认 `http://127.0.0.1:9090`），填地址与 secret。节点名 + 节点服务器地址（域名自动解析）。
  - Loon MCP：规则模式下读取选中节点，入口映射可选。无入口时中号和大号左栏显示刷新时的 VPN 连接时长、路由模式、总连接数及代理和直连数量。
  - Shadowrocket、圈X、Egern 没有对外接口，读不到节点名，其余信息正常。
- 每次刷新 IP 时检测当前节点延迟，显示在节点名后。Loon 取本次测速最后一个毫秒值，Surge 优先显示本次检测请求到代理入口的 TCP 建连耗时，缺失时尝试策略测速。Clash 系通过客户端测试 gstatic 204。直连、超时或无有效结果时省略。
- **流量来源**：中、大号底栏最多两行，各自选机场或 VPS。关闭 VPS 且订阅链接留空时该行隐藏。支持公开 HTTPS Lite-Plus 的 /api/nodes 和 /api/recent/{uuid}，其他用户请在保存前替换面板地址、UUID 和名称。仅在开启 VPS 后访问选定面板。
- **隐私**：IP 打码（`1.*.*.1`）、隐藏代理入口省市。

密钥和订阅链接只存本机 Keychain。
