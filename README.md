# Scripting 小组件仓库

自用 Scripting 小组件，一个组件一个目录。

目前只有一个：`ziyong`（DashBoard-Kit 仪表盘套件，v1.8.8）。

导入地址（iPhone 上点开，直接调起 Scripting 导入）：

```text
scripting://import_scripts?urls=%5B%22https%3A%2F%2Fraw.githubusercontent.com%2Fyiyu12138%2FScripting%2Fmain%2Fdist%2Fziyong-1.8.8.zip%22%5D
```

## 用法

1. 用上面的导入链接装一次；也可以在 Scripting 里「导入脚本」直接填这个地址：
   `https://raw.githubusercontent.com/yiyu12138/Scripting/main/dist/ziyong-1.8.8.zip`
2. 装好后点开脚本运行，进可视化配置面板，按需填各服务的地址和密钥（只存本机 Keychain）。
3. 回桌面添加 Scripting 小组件，选中 `ziyong`；长按 → 编辑小组件 → 在「参数」里填看板关键字。
4. 参数留空会按已配置的服务自动挑：中号默认 Media Nexus，小号默认 WorkBuddy。

## 支持的小组件

| 参数关键字 | 看板 |
| :--- | :--- |
| `cmcc` / `移动` / `10086` | 中国移动：话费余额、通用流量、积分 |
| `unicom` / `联通` / `10010` | 中国联通：话费余额、流量、语音余量 |
| `loon` / `loon_traffic`（`loon2`） | Loon 运行模式切换 + 流量 / 延迟 |
| `qx` / `qx_traffic`（`qx2`） | Quantumult X 运行模式切换 + 流量 / 延迟 |
| `media` / `moviepilot` / `emby` | Media Nexus：近 7 日入库、片单、存储余量 |
| `deepseek` | DeepSeek 账户余额与近 7 日消费 |
| `workbuddy` / `wb` | WorkBuddy 积分池 |
| `codex` | Codex 5 小时 / 周配额 |
| `antigravity` / `ag` | Antigravity 配额 |
| `cpamp` | CPAMP 今日调用与消费 |
| `magpie` / `喜鹊` / `网关` | Magpie 今日 Token / 缓存命中 / 费用 |
| `vpn` / `node` | 公网 IP、节点地区、延迟 |
| `qbittorrent` / `qb` | qBittorrent 上下行速率与任务数 |
| `fuel` / `oil` / `油价` | 今日油价 |

各服务的详细配置说明在包里自带的 `README.md`（装好后脚本目录里那份）。

## 文件结构

```text
Scripting/
├── dist/
│   ├── ziyong-1.8.8.scripting   # 导入包（.scripting = 源码 zip）
│   └── ziyong-1.8.8.zip         # 同内容，import_scripts 拉的就是它
└── README.md
```

## 更新流程

1. 本地改源码，递增 `script.json` 的 `version`。
2. 打包成 `ziyong-<版本>.scripting`（源码平铺，`script.json` 在根）。
3. 旧的 dist 删掉，新的提交推送。

## 为什么仓库里没有源码

包里有 Antigravity 的 Google OAuth client id / secret（授权 Codex、Antigravity 看板要用）。GitHub 的秘密扫描会拦明文源码，二进制 zip 不扫，所以仓库只放包。源码原样留在 `yiyu12138/ziyong` 的 `ziyong.scripting` 里。
