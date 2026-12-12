# 米家小组件（Scripting · iOS）

直连小米云 API 的米家多设备小组件：中号显示温湿度传感器 + 可点按开关磁贴，小号为简化版。

## 导入

Scripting App → 导入脚本：

```
https://raw.githubusercontent.com/avhlune/Scripting/main/dist/mijia.scripting
```

## 功能

- **登录**（设置页 `index.tsx`）
  - 账号密码登录：`serviceLogin` → `serviceLoginAuth2`（密码 MD5 大写）→ `location` 换 `serviceToken`，`sid=xiaomiio`。
  - 遇到 `notificationUrl`（验证码 / 两步验证）时提示改用**扫码登录**：`account.xiaomi.com/longPolling/loginUrl` 二维码流程，脚本内用 `QRImage` 显示二维码并长轮询等待确认；二维码失效时点「刷新二维码」重新生成，旧轮询会被取消并忽略。
  - 凭据（`serviceToken` / `ssecurity` / `userId`）只存 **Keychain**，**不保存密码**。
- **小米云请求**：`https://api.io.mi.com/app`，RC4 加密签名（`signed_nonce = sha256(b64decode(ssecurity)+nonce)`，`_nonce` / `rc4_hash__` / `signature`），算法与 micloud / homebridge-miot 一致。RC4 / SHA1 / SHA256 / MD5 / Base64 全部纯 TS 实现（`crypto.ts`），不依赖运行时 crypto。
  - 接口：`/home/device_list`、`/miotspec/prop/get`、`/miotspec/prop/set`。
  - 设备 siid/piid 按 model 从 `miot-spec.org` 拉取并缓存（`instances?status=released` → `instance?type=<urn>`）。
  - 自动识别：温湿度传感器的 temperature / relative-humidity / battery；灯与插座的可写 `on`；插座支持时附带 electric-power。
- **设备选择**：登录后拉取设备列表，勾选最多 **4** 个、上下移排序、改显示名，存 Storage（键前缀 `mj_`）。
- **蓝牙兜底**：蓝牙温湿度计（经小爱音箱等网关上云）miotspec 读不到时，自动改用 `/user/get_user_device_data` 读事件 `prop.temperature` / `prop.humidity`（参考 Xiaomi Miot Auto），命中的键名会缓存。
- **小组件**
  - 中号：顶部一行 🌡 名称 / 温度 / 💧 湿度 / 🔋 电量 + 更新时间 HH:MM；下方开关磁贴（2 个左右排，3–4 个 2×2），显示图标、名称、开关状态与功率；**点按磁贴通过 AppIntent 调 `prop/set` 取反**，随后 `Widget.reloadAll()`。
  - 小号：传感器一行 + 最多 2 个开关磁贴（无传感器时最多 4 个 2×2）。
  - 支持透明 / 模糊背景小组件（自动不铺底色）；配色与 ip / magpie 的 `theme.ts` 一致，开态绿色 `#5CE0A8`。
  - 未登录 / token 失效显示「打开脚本重新登录」。刷新间隔 10 分钟。

## 使用

1. 导入后打开脚本「米家」→ 登录小米账号（推荐扫码）。
2. 「拉取设备列表」→ 勾选设备（第一个温湿度传感器显示在顶部一行）。
3. 桌面添加 Scripting 小组件 → Script 选「米家」。中号 / 小号均可，无需 Parameter。
4. 点按磁贴开关灯 / 插座；右上角按钮手动刷新。

## 文件

| 文件 | 说明 |
| --- | --- |
| `index.tsx` | 设置页：登录、设备选择、预览 |
| `widget.tsx` | 小组件入口（缓存优先 + 7s 限时刷新） |
| `cards.tsx` | 中号 / 小号卡片 UI |
| `app_intents.tsx` | ToggleMijiaDevice / RefreshMijiaWidget |
| `mi_cloud.ts` | 登录 + RC4 加密请求 |
| `crypto.ts` | 纯 TS MD5 / SHA1 / SHA256 / Base64 / RC4 |
| `miot_spec.ts` | spec 拉取缓存 + 设备能力自动识别 |
| `mijia.ts` | 选择 / 状态缓存 / 刷新 / 开关 |
| `theme.ts` | 与 ip / magpie 一致的柔和色板 |

## 打包

```
python3 pack.py mijia
```

产出 `dist/mijia-1.0.1.scripting` 与 `dist/mijia.scripting`。

## 已知限制

- 密码登录碰到风控（验证码 / 两步验证）时只能改用扫码登录，脚本内不做短信 / 邮箱验证。
- 扫码登录需要用**米家 App**（我的 → 扫一扫）或小米账号 App 扫码确认。
- 蓝牙设备的事件兜底读取的是最近一条上报，可能滞后几分钟；十六进制原始值的精度（0.1 / 0.01）按量程启发式判断，个别固件可能偏差。
- 插座功率依赖设备 spec 暴露 `electric-power`，不支持时只显示开关状态。
- 仅支持 miotspec 设备；老的 miio 协议设备（无 spec）不会出现在可开关磁贴里。
- 服务器区域默认 cn，可在设置页修改（de / us / sg / tw / ru / in / i2），改后需重新登录。
- 小组件刷新受 WidgetKit 调度限制，10 分钟为建议值，实际由系统决定。