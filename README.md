# Scripting 小组件

导入地址：

https://raw.githubusercontent.com/yiyu12138/Scripting/main/dist/ziyong.scripting

## 隐码 Redact

截图自动打码：身份证、银行卡、手机号、邮箱、IP、域名、代理链接。识别与渲染全在本机，不联网。

| 名称 | 链接 |
| --- | --- |
| 隐码 | https://raw.githubusercontent.com/yiyu12138/Scripting/main/dist/redact.scripting |

改自 [ScriptingApp/scripts](https://github.com/ScriptingApp/scripts/tree/main/Redact)，修了两处：
代理分享链接（vless/vmess/trojan/ss…）整条打码，不再出现半条打半条不打；回环地址 127.x / 0.0.0.0 不再打码（没有隐私信息，打码反而看不出服务端口），裸域名会被识别成「域名」。

