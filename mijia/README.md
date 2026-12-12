# 米家小组件（Scripting · iOS）

直连小米云 API 的米家多设备小组件：中号显示温湿度传感器 + 可点按开关磁贴，小号为简化版。

## 导入

Scripting App → 导入脚本：

```
https://raw.githubusercontent.com/avhlune/Scripting/main/dist/mijia.scripting
```

## 功能

- **登录**（设置页 `index.tsx`）
  - **网页登录（推荐，`web_login.ts`）**：用 `WebViewController` 打开小米官方登录页 `account.xiaomi.com/pass/serviceLogin?sid=xiaomiio&_json=false`，手机号、短信验证码、滑块都在网页里由你自己完成。脚本同时用两种方式检测登录完成，任一命中即可：
    - `shouldAllowRequest` 截获跳转到 `sts.api.io.mi.com/sts` 的回调；回调里带 `ssecurity` 时直接跟随它换 `serviceToken`；
    - 每 1.5 秒用 `getCookies` 读 `account.xiaomi.com` 的 `passToken` / `userId`。
    拿到 `passToken` 后，带 cookie `passToken` + `userId` + `deviceId` 请求 `serviceLogin?sid=xiaomiio&_json=true`（同 micloud `_login_step1`），取 `ssecurity` / `nonce` / `location`，再跟随 `location` 换 `serviceToken`（拿不到时补 `clientSign`），随后自动关闭网页。
  - 账号密码登录：`serviceLogin` → `serviceLoginAuth2`（密码 MD5 大写）→ `location` 换 `serviceToken`。遇到验证码 / 两步验证（`notificationUrl` / `captchaUrl`）时提示改用网页登录。
  - **自动续期**：`passToken` / `userId` / `deviceId` 存 Keychain（`mj_pass_token` / `mj_user_id` / `mj_device_id`）。请求遇到 HTTP 401/403 或 `code` 2/3 时，先用 `passToken` 静默换新 `serviceToken` 并重试一次，失败才显示「打开脚本重新登录」。设置页、小组件、磁贴 AppIntent 都走这条路径；同一进程内并发续期合并为一次，跨进程用 Storage 锁（`mj_renew_lock`）避免重复续期。`passToken` 被服务端判定失效后会被删除，不再反复请求。
  - 退出登录会清除 Keychain 里的全部凭据（含 `passToken`），并删除 WebView 里 `xiaomi.com` / `mi.com` 域名的 cookie。
  - 凭据只存 **Keychain**，**不保存密码**；日志只输出「有 / 无」，不输出任何 token 或 cookie 值。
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

1. 导入后打开脚本「米家」→「网页登录（推荐）」，在小米官方页面里完成手机号 + 短信验证码登录，页面会自动关闭。
2. 「拉取设备列表」→ 勾选设备（第一个温湿度传感器显示在顶部一行）。
3. 桌面添加 Scripting 小组件 → Script 选「米家」。中号 / 小号均可，无需 Parameter。
4. 点按磁贴开关灯 / 插座；右上角按钮手动刷新。

## 文件

| 文件 | 说明 |
| --- | --- |
| `index.tsx` | 设置页：登录、设备选择、预览 |
| `web_login.ts` | 网页登录：WebView 抓 passToken / 截获 sts 回调、退出时清 cookie |
| `widget.tsx` | 小组件入口（缓存优先 + 7s 限时刷新） |
| `cards.tsx` | 中号 / 小号卡片 UI |
| `app_intents.tsx` | ToggleMijiaDevice / RefreshMijiaWidget |
| `mi_cloud.ts` | 登录、passToken 静默续期、RC4 加密请求 |
| `crypto.ts` | 纯 TS MD5 / SHA1 / SHA256 / Base64 / RC4 |
| `miot_spec.ts` | spec 拉取缓存 + 设备能力自动识别 |
| `mijia.ts` | 选择 / 状态缓存 / 刷新 / 开关 |
| `theme.ts` | 与 ip / magpie 一致的柔和色板 |

## 打包

```
python3 pack.py mijia
```

产出 `dist/mijia-1.0.2.scripting` 与 `dist/mijia.scripting`。

## 已知限制

- 密码登录碰到风控（验证码 / 两步验证）时需改用网页登录，脚本内不做短信 / 邮箱验证。1.0.2 起移除了扫码登录（实测手机端提示「二维码已过期」）。
- `passToken` 也会过期（改密码、在小米账号里移除设备、长期不用等），此时小组件显示「打开脚本重新登录」，重新网页登录即可。
- 蓝牙设备的事件兜底读取的是最近一条上报，可能滞后几分钟；十六进制原始值的精度（0.1 / 0.01）按量程启发式判断，个别固件可能偏差。
- 插座功率依赖设备 spec 暴露 `electric-power`，不支持时只显示开关状态。
- 仅支持 miotspec 设备；老的 miio 协议设备（无 spec）不会出现在可开关磁贴里。
- 服务器区域默认 cn，可在设置页修改（de / us / sg / tw / ru / in / i2），改后需重新登录。
- 小组件刷新受 WidgetKit 调度限制，10 分钟为建议值，实际由系统决定。