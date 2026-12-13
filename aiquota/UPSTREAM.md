# AI Quota 上游与协议来源

## 上游脚本

- **AI Dashboard v2.3.6**（BlackCCCat，MIT）：<https://github.com/BlackCCCat/Scripting-Scripts/tree/main/AI-Dashboard>
  - 本脚本从该版本裁剪：保留看板 / 小组件 / 钥匙串 / 刷新调度框架，以及 Codex、New API、sub2api 适配器（均有修改）。
  - 已删除：其余 73 个供应商适配器与图标、WebView / Cookie 网页登录、Google / Trae / Copilot / Kimi 等登录协议、Codex 第三方重置预告流（codex-resets.com）与重置卡兑换。
  - 不再从上游远程自动更新（script.json 的 `remoteResource` 为 null）。

## 协议参考（只读参考，未复制代码）

| 供应商 | 参考实现 | 版本 | 用到的部分 |
| --- | --- | --- | --- |
| 阿里百炼 Token Plan | modelstudioai/cli（官方百炼 CLI） | `cd3cf94` | `packages/core/src/client/acs.ts`（ACS3 签名）、`auth/refresh-token.ts`（GenerateCLIAccessToken）、`console/gateway.ts`（网关 / form 信封）、`console/models.ts`（解包）、`commands/usage/token-plan.ts`（动态窗口字段） |
| Kiro | kirodotdev/KiroCrew | `186043c` | `auth/login/device.py`、`endpoints.py`（社交设备码）、`auth/refresh.py`（refreshToken）、`dashboard/handlers/kiro_usage_api.py`（GetUsageLimits 与 CREDIT 解析） |
| sub2api | Wei-Shaw/sub2api | `b0d9717` | `backend/internal/handler/gateway_handler.go` `Usage()`（/v1/usage 响应结构）、`server/middleware/api_key_auth.go`（鉴权头） |
| Codex | 上游 AI Dashboard 已有实现 | v2.3.6 | `auth.openai.com` deviceauth 设备码 + refresh_token、`chatgpt.com/backend-api/wham/usage` |

## 同步上游时

1. 只关注上述 5 家适配器与公共框架（`components/`、`widgets/`、`utils/`）的修复。
2. 新增内容一律使用 `aiq_` 前缀的 Storage / Keychain 键，避免与原脚本混读。
3. 登录只允许设备码 + `Safari.openURL`（系统默认浏览器），不要引入 `WebViewController` 或 `Safari.present`。
