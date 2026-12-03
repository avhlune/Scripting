# Scripting 小组件（ziyong）

自用 Scripting 小组件合集 DashBoard-Kit 的精简版：天气 / 日历 / Surge / Magpie / WorkBuddy / 机场订阅 / IP 检测。

导入地址（iPhone 上点开，直接调起 Scripting 导入）：

```text
scripting://import_scripts?urls=%5B%22https%3A%2F%2Fraw.githubusercontent.com%2Fyiyu12138%2FScripting%2Fmain%2Fdist%2Fziyong-1.9.0.zip%22%5D
```

订阅地址（Scripting → 订阅 → 添加，`autoUpdateInterval` 建议 86400）：

```text
https://github.com/yiyu12138/Scripting/tree/main/ziyong
```

## 用法

1. 用上面的导入链接装一次，或把订阅地址填进 Scripting 的「订阅」，之后改源码能自动更新。
2. 点开脚本运行，进配置面板填天气城市、Surge API、Magpie 管理台链接、机场订阅地址。
3. 回桌面添加 Scripting 小组件，选中 `ziyong`；长按 → 编辑小组件 → 在「参数」填看板关键字。
4. 参数留空时：中号 / 大号默认 Surge，小号默认 WorkBuddy。

## 看板参数

| 参数 | 看板 |
| :--- | :--- |
| `weather` / 天气 | 实况、高低温、风向、湿度 |
| `calendar` / 日历 | 两周日期 + 农历 / 节日 / 节气 |
| `surge` | 运行模式、实时速率、累计流量、当前节点 |
| `magpie` / 喜鹊 / 网关 | 今日 Token、缓存命中率、请求数、成功率、费用 |
| `workbuddy` / `wb` | 账号池积分（跟随 Magpie 配置） |
| `sub` / 机场 / 订阅流量 | 已用 / 总量 / 剩余 / 到期 |
| `ip` / IP 检测 | 出口 IP、归属地、VPN 状态、风险值 |

详细的配置步骤见 [`ziyong/README.md`](ziyong/README.md)。

## 文件结构

```text
Scripting/
├── ziyong/
│   ├── script.json          # 元信息（名称 / 版本 / 入口 index.tsx）
│   ├── index.tsx            # 入口：配置面板
│   ├── widget.tsx           # 桌面小组件渲染与分发
│   ├── cards.tsx            # 各看板 UI
│   ├── data.ts              # 数据层统一出口
│   ├── weathercn.ts / surge.ts / sub.ts / ipcard.ts / magpie.ts / calendar.ts
│   ├── types.ts / theme.ts / app_intents.tsx
│   └── assets/              # 看板用图
├── dist/
│   ├── ziyong-1.9.0.scripting   # 导入包（.scripting = 源码 zip）
│   └── ziyong-1.9.0.zip         # 同内容，import_scripts 拉的就是它
└── pack.py                  # 读 script.json 版本号，重新打包 dist/
```

## 更新流程

1. 改 `ziyong/` 里的源码，同步更新 `ziyong/README.md`。
2. 递增 `ziyong/script.json` 的 `version`。
3. `python3 pack.py` 重新生成 `dist/` 里两个包，旧的删掉。
4. 提交并推送，订阅端下次自动更新拉新版本。
