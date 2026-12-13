// 阿里百炼 Token Plan：纯逻辑部分（ACS3 签名、网关表单、响应解包与窗口解析）
// 参考 modelstudioai/cli@cd3cf94：packages/core/src/client/acs.ts、auth/refresh-token.ts、
// console/gateway.ts、console/models.ts、commands/usage/token-plan.ts
import { hmacSha256Hex, sha256Hex } from "../utils/hash"

export const BAILIAN_TOKEN_API = "zeldaHttp.apikeyMgr./tokenplan/personal/api/v2/usage"
export const BAILIAN_ACS_ACTION = "GenerateCLIAccessToken"
export const BAILIAN_ACS_VERSION = "2026-02-10"
export const BAILIAN_ACS_PATH = "/modelstudio/cli/generateAccessToken"

const MODEL_STUDIO_HOSTS: Record<string, string> = {
  "cn-beijing": "modelstudio.cn-beijing.aliyuncs.com",
  "ap-southeast-1": "modelstudio.ap-southeast-1.aliyuncs.com",
}

/** 国内站网关（consoleSite=domestic），与官方 REGION_GATEWAYS 对齐 */
const GATEWAYS: Record<string, { host: string; action: string }> = {
  "cn-beijing": { host: "bailian-cs.console.aliyun.com", action: "BroadScopeAspnGateway" },
  "ap-southeast-1": { host: "modelstudio-cs.console.aliyun.com", action: "IntlBroadScopeAspnGateway" },
}

export function normalizeBailianRegion(region?: string): string {
  return region && MODEL_STUDIO_HOSTS[region] ? region : "cn-beijing"
}

export function modelStudioHost(region?: string): string {
  return MODEL_STUDIO_HOSTS[normalizeBailianRegion(region)]
}

export class BailianError extends Error {
  readonly kind: "notLoggedIn" | "business" | "http" | "unreadable" | "permission"
  readonly code?: string
  constructor(kind: BailianError["kind"], message: string, code?: string) {
    super(message)
    this.kind = kind
    this.code = code
  }
}

export function acsIsoDate(now: Date): string {
  return now.toISOString().replace(/\.\d{3}Z$/, "Z")
}

/**
 * ACS3-HMAC-SHA256 签名（与官方 signAcsRequest 一致：签 host、content-type 与全部 x-acs-*）。
 * body 为空字节串，hash 为空串 SHA256。
 */
export function signAcs3(params: {
  accessKeyId: string
  accessKeySecret: string
  securityToken?: string
  host: string
  pathname: string
  action: string
  version: string
  body: string
  method?: string
  queryString?: string
  date: string
  nonce: string
}): { headers: Record<string, string>; canonicalRequest: string; stringToSign: string } {
  const method = params.method ?? "POST"
  const hashedBody = sha256Hex(params.body)
  const headers: Record<string, string> = {
    host: params.host,
    "x-acs-action": params.action,
    "x-acs-version": params.version,
    "x-acs-date": params.date,
    "x-acs-signature-nonce": params.nonce,
    "x-acs-content-sha256": hashedBody,
    "content-type": "application/json",
  }
  if (params.securityToken) headers["x-acs-security-token"] = params.securityToken
  const signed = Object.keys(headers)
    .filter((k) => k === "host" || k === "content-type" || k.startsWith("x-acs-"))
    .sort()
  const canonicalHeaders = signed.map((k) => `${k}:${headers[k]}`).join("\n") + "\n"
  const signedHeaders = signed.join(";")
  const canonicalRequest = [
    method,
    params.pathname,
    params.queryString ?? "",
    canonicalHeaders,
    signedHeaders,
    hashedBody,
  ].join("\n")
  const stringToSign = `ACS3-HMAC-SHA256\n${sha256Hex(canonicalRequest)}`
  const signature = hmacSha256Hex(params.accessKeySecret, stringToSign)
  headers.authorization =
    `ACS3-HMAC-SHA256 Credential=${params.accessKeyId},SignedHeaders=${signedHeaders},Signature=${signature}`
  return { headers, canonicalRequest, stringToSign }
}

/** 从 GenerateCLIAccessToken 响应提取 cliAccessToken（兼容 data / Data 信封） */
export function extractCliAccessToken(json: Record<string, unknown>): string {
  if (json.Success === false || json.success === false) {
    const code = String(json.Code ?? json.code ?? "")
    const msg = String(json.Message ?? json.message ?? code)
    if (/Forbidden|NoPermission|NotAuthorized|AccessDenied/i.test(code)) {
      throw new BailianError("permission", `AccessKey 无权调用 GenerateCLIAccessToken（${code}），请检查 RAM 权限`, code)
    }
    throw new BailianError("business", `换取 CLI token 失败：${msg}`, code)
  }
  const candidates: unknown[] = [json]
  for (const k of ["data", "Data", "body"]) {
    const v = json[k]
    if (v && typeof v === "object") candidates.push(v)
  }
  for (const c of candidates) {
    const t = (c as Record<string, unknown>).cliAccessToken
    if (typeof t === "string" && t.trim()) return t.trim()
  }
  throw new BailianError("unreadable", "CLI token 响应缺少有效的 cliAccessToken")
}

export function buildGatewayRequest(api: string, region?: string, switchAgent?: number): {
  url: string
  body: string
} {
  const r = normalizeBailianRegion(region)
  const gw = GATEWAYS[r]
  const params = JSON.stringify({
    Api: api,
    V: "1.0",
    Data: {
      cornerstoneParam: {
        protocol: "V2",
        console: "ONE_CONSOLE",
        productCode: "p_efm",
        switchUserType: 3,
        consoleSite: "BAILIAN_ALIYUN",
        ...(switchAgent != null ? { switchAgent } : {}),
      },
    },
  })
  const body = `params=${formEncode(params)}&region=${formEncode(r)}`
  const url = `https://${gw.host}/cli/api.json?action=${gw.action}&product=sfm_bailian&api=${encodeURIComponent(api)}`
  return { url, body }
}

/** application/x-www-form-urlencoded（与 URLSearchParams.toString 一致：空格→+） */
export function formEncode(s: string): string {
  return encodeURIComponent(s)
    .replace(/[!'()~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+")
}

/** 检查网关业务错误：HTTP 200 也可能 data.success=false */
export function assertGatewaySuccess(json: Record<string, unknown>): void {
  const inner = json.data as Record<string, unknown> | undefined
  if (inner && typeof inner === "object" && inner.success === false) {
    const raw = inner.errorCode ?? inner.code ?? ""
    const code = typeof raw === "string" ? raw : JSON.stringify(raw)
    if (code.includes("NotLogined")) {
      throw new BailianError("notLoggedIn", "百炼控制台 token 未登录或已过期", code)
    }
    const msg =
      (typeof inner.errorMsg === "string" && inner.errorMsg) ||
      (typeof inner.message === "string" && inner.message) ||
      code || "未知业务错误"
    throw new BailianError("business", `百炼网关返回失败：${msg}`, code)
  }
  if (json.success === false || json.successResponse === false) {
    const code = String(json.code ?? json.errorCode ?? "")
    if (code.includes("NotLogined")) throw new BailianError("notLoggedIn", "百炼控制台 token 未登录或已过期", code)
    throw new BailianError("business", `百炼网关返回失败：${String(json.message ?? json.errorMsg ?? code)}`, code)
  }
}

function asObj(v: unknown): Record<string, unknown> | undefined {
  if (typeof v === "string") {
    const t = v.trim()
    if (t.startsWith("{")) {
      try {
        const p = JSON.parse(t)
        return p && typeof p === "object" ? (p as Record<string, unknown>) : undefined
      } catch {
        return undefined
      }
    }
    return undefined
  }
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined
}

/** 解包 data.DataV2.data.data → data.DataV2.data → data.DataV2 → data.data → data（兼容 JSON 字符串信封） */
export function unwrapGatewayResponse(json: Record<string, unknown>): Record<string, unknown> {
  const data = asObj(json.data)
  if (!data) return json
  const dataV2 = asObj(data.DataV2)
  if (dataV2) {
    const inner = asObj(dataV2.data)
    if (inner && inner.success === false) {
      const code = String(inner.errorCode ?? inner.code ?? "")
      if (code.includes("NotLogined")) throw new BailianError("notLoggedIn", "百炼控制台 token 未登录或已过期", code)
      throw new BailianError("business", `百炼接口返回失败：${String(inner.errorMsg ?? inner.message ?? code)}`, code)
    }
    const innerData = inner ? asObj(inner.data) : undefined
    return innerData ?? inner ?? dataV2
  }
  return asObj(data.data) ?? data
}

export interface BailianWindow {
  key: string // per5Hour / per1Week / per1Month ...
  count: number
  unit: "Hour" | "Day" | "Week" | "Month"
  usedRatio?: number // 0.5 = 已用 50%
  resetTimeMs?: number
}

const WINDOW_FIELD = /^per(\d+)(Hour|Day|Week|Month)(Percentage|ResetTime)$/
const UNIT_HOURS: Record<string, number> = { Hour: 1, Day: 24, Week: 168, Month: 720 }

function num(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v)
  return undefined
}

export function parseBailianWindows(payload: Record<string, unknown>): BailianWindow[] {
  const map = new Map<string, BailianWindow>()
  for (const [field, value] of Object.entries(payload)) {
    const m = WINDOW_FIELD.exec(field)
    if (!m) continue
    const n = num(value)
    if (n === undefined) continue
    const key = `per${m[1]}${m[2]}`
    const w = map.get(key) ?? { key, count: Number(m[1]), unit: m[2] as BailianWindow["unit"] }
    if (m[3] === "Percentage") w.usedRatio = n
    else w.resetTimeMs = n
    map.set(key, w)
  }
  return Array.from(map.values()).sort(
    (a, b) => a.count * UNIT_HOURS[a.unit] - b.count * UNIT_HOURS[b.unit]
  )
}

export function bailianWindowName(w: Pick<BailianWindow, "count" | "unit">): string {
  const unitZh: Record<string, string> = { Hour: "小时", Day: "天", Week: "周", Month: "月" }
  if (w.count === 1 && w.unit === "Month") return "月度额度"
  if (w.count === 1 && w.unit === "Week") return "每周额度"
  if (w.count === 1 && w.unit === "Day") return "每日额度"
  return `${w.count} ${unitZh[w.unit]}额度`
}
