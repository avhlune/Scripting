## v1.0.0
- 首个版本：从 AI Dashboard v2.3.6 裁剪，只保留 Codex、Kiro、阿里百炼 Token Plan、New API、sub2api
- 百炼 Token Plan 重写：AccessKey 签名换取控制台 CLI token，按官方 CLI 网关查询 5 小时 / 周 / 月额度；支持手动粘贴 CLI token
- Kiro 重写：Google / GitHub 设备码登录，查询月度 Credits 与赠送额度
- Codex：只保留设备码登录，显示并可复制授权网址与授权码，系统浏览器授权后自动检测
- New API：业务失败与字段缺失直接报错；额度折算单位与币种可配置；内网地址允许 HTTP
- sub2api：按 /v1/usage 真实响应结构解析限额令牌、订阅与钱包三种模式
- 移除网页登录、Cookie 提取、Codex 重置预告与重置卡兑换
