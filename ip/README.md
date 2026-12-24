# IP 小组件

Scripting 桌面小组件：中号左栏代理入口（入口 IP、归属地、运营商），右栏落地 IP、中文归属地、运营商、纯净度、家宽/机房与原生/广播，支持显示节点名，中号底栏可显示机场流量。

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
  - Loon、Shadowrocket、圈X、Egern 没有对外接口，读不到节点名，其余信息正常。
- **机场订阅**：填订阅链接，中号底栏显示剩余流量和重置天数；支持第二条订阅（可选），两条时底栏显示两行。
- **纯净度多源交叉**：直接对目标落地 IP 并行查 proxycheck / ipquery / vpndetection / ip-api 等源加权投票，IPPure 仅作旁证，不再因 IPPure 分流不同提示「出口不同」。
- **ipapi.is Key（可选）**：填了会作为高权重主源参与交叉评分并优先判定原生/广播，免费申请 https://ipapi.is/ 。
- **隐私**：IP 打码（`1.*.*.1`）、隐藏代理入口省市。

密钥和订阅链接只存本机 Keychain。
