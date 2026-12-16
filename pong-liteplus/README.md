# Pong Lite-Plus — Lite-Plus 探针面板

参照 vPings 实现的 Scripting (iOS) 应用：在 3D 世界地图上展示 **Lite-Plus** 探针的节点实时状态、负载指标与地理分布。本版由 Pong（Komari 版）适配而来，默认按 Lite-Plus 0.2.x 的接口行为工作（同时也兼容 Komari 的相同接口）。

## 功能

- **地图视图**：按节点 GeoIP 地区（Lite-Plus 的旗帜 emoji 或 ISO 代码）在 3D 卫星地图上打点，在线绿色、离线灰色，同地区节点自动散开避免重叠。
- **实时数据**：每 3 秒通过 `GET /api/recent/:uuid` 拉取每个节点的最新上报；公开面板无需登录，私有面板携带 API Key 或 `session_token`。
- **节点列表**：在线优先排序，行内显示 CPU / 内存、上下行速率与负载 sparkline。
- **节点详情**：实时负载仪表（CPU/内存/磁盘/交换）、网络速率、连接数、进程数、运行时间，以及硬件与计费信息；未配置延迟监测任务时自动隐藏「网络延迟」区块。
- **多探针管理**：在设置里添加/编辑/删除/切换多个面板地址，支持「测试连接」（读取 `/api/version`）。
- **节点管理**：已登录管理员可新增/删除节点、查看 Token，并生成 **Lite-Plus-agent** 安装命令。

## Lite-Plus API 契约与适配点

| 用途 | 端点 |
|---|---|
| 静态节点列表 | `GET {baseUrl}/api/nodes` → `{status, data: NodeBasicInfo[]}` |
| 实时数据 | `GET {baseUrl}/api/recent/{uuid}` → `{status, data: LiveRecord[]}`（取最新一条，3 秒轮询一次） |
| 历史负载 | `GET {baseUrl}/api/records/load?uuid=&load_type=&hours=`，**`hours` 必须为整数**（0.5 会返回 HTTP 400） |
| 延迟记录 | `GET {baseUrl}/api/records/ping?uuid=&hours=`（无任务时返回空，界面自动隐藏该区块） |
| 版本探测 | `GET {baseUrl}/api/version` |
| 登录 | `POST {baseUrl}/api/login` → `Set-Cookie: session_token=...`（请求体 `username` / `password` / 可选 `2fa_code`） |
| 管理节点 | `GET/POST /api/admin/client/*`（需管理员会话） |

适配说明：

- **为什么不用 WebSocket**：Lite-Plus 的 `/api/clients` WebSocket 启用了 Origin 校验（无 `Origin` 或跨源会 403），而 Scripting 的 `WebSocket` 不能自定义 `Origin` 请求头；因此统一改用 HTTP 轮询 `/api/recent/:uuid`，公开与登录状态都可用。
- **上传字段差异**：`/api/nodes` 不返回 `version`，空闲节点的 `gpu_name` 为字符串 `"None"`，`expired_at` 可为 `null`，界面均已兼容。
- **在线判定**：Lite-Plus 默认 3 秒上报一次，服务端 `/api/recent` 只保留约 1 分钟缓存；在线窗口设为 60 秒。全部节点离线时额外探测 `/api/version` 以区分「面板不可达」和「节点全离线」。
- **安装命令**：改为 Lite-Plus-agent 官方脚本与参数（`--endpoint` / `--token` / `--enable-remote-control=false`）。

## 架构（S.U.P.E.R）

```
index.tsx                 入口：Navigation.present(<View/>)
page/
  index.tsx               根布局：MonitorProvider > MapSelectionProvider > ZStack(Map + Sheet)
  map.tsx                 地图 + Marker
  sheet.tsx               悬浮控件：状态总览 + 选中节点入口
  list.tsx                节点列表（在线优先，行内仪表）
  detail.tsx              单节点详情（实时仪表 + 历史曲线 + 硬件/计费）
  settings.tsx            探针 CRUD + 测试连接
  addnode.tsx             节点管理（新增/删除/接入命令）
  groups.tsx              本地自定义分组
context/
  Monitor.tsx             唯一数据源：节点列表 + 实时记录 + 连接状态
  MapSelection.tsx        地图选中态绑定
class/                    纯逻辑层
  types.ts                数据契约
  server.ts               Lite-Plus 数据访问：fetchNodes / fetchRecentRecord / fetchLoadRecords / LiveClient(HTTP 轮询)
  config.ts               探针配置持久化（Storage）
  geo.ts / coords_data.ts 地区解析与质心坐标
  format.ts               纯展示格式化
  loadchart.ts / ping.ts  历史曲线转换
  filter.ts / groups.ts   搜索、分类与本地分组
  ui.ts                   设备适配
```

## 导入方式

将 `Pong-LitePlus.scripting` 用 Scripting App 打开导入。首次运行进入「设置」→ 右上角 `+`，填写 Lite-Plus 面板地址（例如 `https://avh.cc.cd`）即可；公开面板认证方式选「无（公开）」。
