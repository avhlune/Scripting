// ============================================================================
// Lite-Plus data-access layer (replaces the demo server). 哪吒 -> Lite-Plus probe.
// S: Single Purpose — owns all network I/O against a Lite-Plus endpoint.
// U: Unidirectional — network -> typed data -> callers. Nothing reaches back in.
// P: Ports over Implementation — callers depend on the methods below, not fetch.
// E: Environment-Agnostic — every call takes the baseUrl from config.
// ============================================================================
import { fetch } from "scripting";
import type {
  NodeBasicInfo,
  NodeResponse,
  LiveData,
  LiveRecord,
  Pin,
  PingData,
  PingTask,
  LoadRecord,
  LoadData,
  LoadType,
  Instance,
  AuthConfig,
  ClientDetail,
} from "./types";
import { regionToCoord, regionToName, regionToCode } from "./geo";
import { loadTint } from "./format";

export type { NodeBasicInfo, LiveData, Pin };

// ----------------------------------------------------------------------------
// Authentication helpers (optional login). A Lite-Plus endpoint may be public
// (no auth), guarded by an API key (Authorization: Bearer), or by an account
// (POST /api/login -> session_token cookie). These pure helpers turn an
// instance's auth config into request headers; nothing here performs I/O
// except `login`.
// ----------------------------------------------------------------------------

/** Build auth headers for an instance. Empty object when no/none auth. */
export function authHeaders(auth?: AuthConfig): Record<string, string> {
  if (!auth || auth.mode === "none") return {};
  if (auth.mode === "apikey" && auth.apiKey) {
    return { Authorization: `Bearer ${auth.apiKey}` };
  }
  if (auth.mode === "password" && auth.sessionToken) {
    return { Cookie: `session_token=${auth.sessionToken}` };
  }
  return {};
}

/** Merge standard JSON headers with any auth headers for an instance. */
function headersFor(auth?: AuthConfig, extra?: Record<string, string>): Record<string, string> {
  return { Accept: "application/json", ...authHeaders(auth), ...(extra || {}) };
}

export type LoginResult = {
  ok: boolean;
  /** session_token to persist on success. */
  sessionToken?: string;
  /** True when the server responded that a 2FA code is required. */
  needs2FA?: boolean;
  /** Human-readable error on failure. */
  error?: string;
};

/**
 * Authenticate against `POST {baseUrl}/api/login`.
 * On success returns the `session_token` (read from the Set-Cookie header, or
 * from the JSON body as a fallback). The token is the credential for all
 * subsequent requests via the `Cookie: session_token=...` header.
 */
export async function login(
  baseUrl: string,
  username: string,
  password: string,
  twoFactor?: string,
): Promise<LoginResult> {
  if (!baseUrl) return { ok: false, error: "未配置 Lite-Plus 地址" };
  try {
    const body: Record<string, string> = { username, password };
    if (twoFactor) body["2fa_code"] = twoFactor;
    const res = await fetch(`${baseUrl}/api/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      timeout: 15000,
    });

    const token = extractSessionToken(res);
    let parsed: any = null;
    try {
      parsed = await res.json();
    } catch {
      /* body may be empty on success */
    }

    if (!res.ok) {
      const msg = parsed?.message || parsed?.error || `登录失败 (HTTP ${res.status})`;
      const needs2FA = /2fa|two[- ]?factor|otp/i.test(String(msg));
      return { ok: false, error: msg, needs2FA };
    }

    // Some deployments signal a required 2FA step in a 200 body.
    if (parsed && (parsed.need_2fa || parsed.requires_2fa || parsed?.data?.need_2fa)) {
      return { ok: false, needs2FA: true, error: "需要两步验证码" };
    }

    const sessionToken = token || parsed?.data?.session_token || parsed?.session_token;
    if (!sessionToken) {
      return { ok: false, error: "登录成功但未返回会话凭证" };
    }
    return { ok: true, sessionToken };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/** Pull `session_token` out of a response's Set-Cookie header, if present. */
function extractSessionToken(res: any): string | null {
  try {
    const raw =
      res?.headers?.get?.("set-cookie") ||
      res?.headers?.get?.("Set-Cookie") ||
      "";
    if (!raw) return null;
    const m = /session_token=([^;]+)/i.exec(raw);
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

/** Fetch the static node list from `GET {baseUrl}/api/nodes`. */
export async function fetchNodes(baseUrl: string, auth?: AuthConfig): Promise<NodeBasicInfo[]> {
  if (!baseUrl) throw new Error("未配置 Lite-Plus 地址");
  const res = await fetch(`${baseUrl}/api/nodes`, {
    method: "GET",
    headers: headersFor(auth),
    timeout: 15000,
  });
  if (!res.ok) {
    if (res.status === 401) throw new Error("未授权：请检查登录凭证 (HTTP 401)");
    throw new Error(`请求失败 (HTTP ${res.status})`);
  }
  const body = (await res.json()) as NodeResponse;
  if (!body || body.status !== "success" || !Array.isArray(body.data)) {
    throw new Error(body?.message || "返回数据格式不正确");
  }
  // Stable ordering: by weight desc, then name.
  return body.data.slice().sort((a, b) => {
    if (b.weight !== a.weight) return b.weight - a.weight;
    return (a.name || "").localeCompare(b.name || "");
  });
}

/** Optionally probe `GET {baseUrl}/api/version` to validate an endpoint. */
export async function fetchVersion(baseUrl: string, auth?: AuthConfig): Promise<string | null> {
  try {
    const res = await fetch(`${baseUrl}/api/version`, {
      method: "GET",
      headers: headersFor(auth),
      timeout: 8000,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { version?: string } } | any;
    return body?.data?.version ?? body?.version ?? null;
  } catch {
    return null;
  }
}

/**
 * Verify an instance's credentials by calling `GET /api/me`, which returns the
 * logged-in account for an authenticated request. Used by the settings "test"
 * button to confirm an API key / session actually authenticates.
 */
export async function verifyAuth(
  baseUrl: string,
  auth?: AuthConfig,
): Promise<{ ok: boolean; username?: string; error?: string }> {
  if (!baseUrl) return { ok: false, error: "未配置地址" };
  try {
    const res = await fetch(`${baseUrl}/api/me`, {
      method: "GET",
      headers: headersFor(auth),
      timeout: 10000,
    });
    if (res.status === 401) return { ok: false, error: "凭证无效或已过期" };
    if (!res.ok) return { ok: false, error: `验证失败 (HTTP ${res.status})` };
    const body = (await res.json()) as any;
    const u = body?.data?.username || body?.username || body?.data?.uuid;
    return { ok: true, username: u };
  } catch (e: any) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/**
 * Fetch the most-recent live record for ONE node via HTTP
 * (`GET /api/recent/:uuid`). This is the authenticated-friendly alternative to
 * the `/api/clients` WebSocket (which cannot carry auth headers in Scripting).
 * The endpoint returns an array of recent reports (last ~1 min); we take the
 * newest. Returns null on failure / empty.
 */
export async function fetchRecentRecord(
  baseUrl: string,
  uuid: string,
  auth?: AuthConfig,
): Promise<LiveRecord | null> {
  if (!baseUrl || !uuid) return null;
  try {
    const res = await fetch(`${baseUrl}/api/recent/${encodeURIComponent(uuid)}`, {
      method: "GET",
      headers: headersFor(auth),
      timeout: 12000,
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { status?: string; data?: any } | any;
    if (body?.status !== "success") return null;
    const d = body.data;
    // data may be an array of reports (newest last) or a single object.
    const rec = Array.isArray(d) ? d[d.length - 1] : d;
    if (!rec || typeof rec !== "object") return null;
    return rec as LiveRecord;
  } catch {
    return null;
  }
}

/**
 * Recency window (ms): a node is considered online when its newest record's
 * `updated_at` is within this window. Mirrors Lite-Plus's ~1-minute cache.
 */
// Online window for HTTP-polling mode. Lite-Plus's server marks a node online
// purely by "has a live agent WS connection" (no time window). HTTP polling
// can't see that signal, so we approximate with a generous freshness window
// to avoid false "offline" for nodes that report less frequently. We also
// anchor to the newest sample we received (not the device clock) so a skewed
// local clock can't push every node offline.
// Lite-Plus keeps ~1 minute of recent reports in /api/recent/:uuid and the
// agent reports every ~3s by default. A 60s window keeps brief jitter online
// while dropping nodes as soon as their recent cache expires.
const ONLINE_WINDOW_MS = 60 * 1000; // 1 minute

/**
 * True when a record's `updated_at` is recent enough to count as "online".
 * `nowMs` should be a trusted "now" anchor — pass the newest server timestamp
 * from the same batch to neutralize device-clock skew.
 */
export function isRecordFresh(rec?: LiveRecord | null, nowMs: number = Date.now()): boolean {
  if (!rec) return false;
  const t = Date.parse(rec.updated_at || "");
  if (isNaN(t)) return true; // no timestamp -> assume the data we got is current
  return nowMs - t <= ONLINE_WINDOW_MS;
}

/**
 * Fetch latency history for one node from `GET /api/records/ping`.
 * `hours` may be fractional (0.5 = last 30 min). Returns the parsed payload
 * with each task's samples; on any failure an empty payload is returned so
 * callers can render an "no data" state without try/catch.
 */
export async function fetchPingRecords(
  baseUrl: string,
  uuid: string,
  hours: number,
  auth?: AuthConfig,
): Promise<PingData> {
  const empty: PingData = { count: 0, records: [], basic_info: [], tasks: [] };
  if (!baseUrl || !uuid) return empty;
  try {
    const res = await fetch(
      `${baseUrl}/api/records/ping?uuid=${encodeURIComponent(uuid)}&hours=${hours}`,
      { method: "GET", headers: headersFor(auth), timeout: 15000 },
    );
    if (!res.ok) return empty;
    const body = (await res.json()) as { status?: string; data?: PingData } | any;
    if (body?.status !== "success" || !body?.data) return empty;
    const data = body.data as PingData;
    return {
      count: data.count ?? (data.records?.length || 0),
      records: Array.isArray(data.records) ? data.records : [],
      basic_info: Array.isArray(data.basic_info) ? data.basic_info : [],
      tasks: Array.isArray(data.tasks) ? data.tasks : [],
    };
  } catch {
    return empty;
  }
}

/** Fetch the configured latency-monitoring tasks from `GET /api/task/ping`. */
export async function fetchPingTasks(baseUrl: string, auth?: AuthConfig): Promise<PingTask[]> {
  if (!baseUrl) return [];
  try {
    const res = await fetch(`${baseUrl}/api/task/ping`, {
      method: "GET",
      headers: headersFor(auth),
      timeout: 10000,
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { status?: string; data?: PingTask[] } | any;
    if (body?.status !== "success" || !Array.isArray(body?.data)) return [];
    return body.data as PingTask[];
  } catch {
    return [];
  }
}

/**
 * Fetch historical load samples for one node from `GET /api/records/load`.
 * `loadType` selects which metric Lite-Plus returns (cpu/ram/disk/network/
 * connections/process). `hours` may be fractional. Returns an empty list on
 * any failure so chart callers can render a "no data" state without try/catch.
 */
export async function fetchLoadRecords(
  baseUrl: string,
  uuid: string,
  loadType: LoadType,
  hours: number,
  auth?: AuthConfig,
): Promise<LoadRecord[]> {
  if (!baseUrl || !uuid) return [];
  try {
    const res = await fetch(
      `${baseUrl}/api/records/load?uuid=${encodeURIComponent(uuid)}` +
        `&load_type=${loadType}&hours=${hours}`,
      { method: "GET", headers: headersFor(auth), timeout: 15000 },
    );
    if (!res.ok) return [];
    const body = (await res.json()) as { status?: string; data?: LoadData } | any;
    if (body?.status !== "success" || !body?.data) return [];
    const recs = body.data.records;
    return Array.isArray(recs) ? (recs as LoadRecord[]) : [];
  } catch {
    return [];
  }
}

// ----------------------------------------------------------------------------
// Admin client management (requires an admin credential). These call the
// `/api/admin/client/*` endpoints which are guarded by RoleAdmin, so they only
// succeed when the instance's auth (API key / session) has admin rights.
// A 401/403 surfaces as an error the UI turns into "需要管理员权限".
// ----------------------------------------------------------------------------

export type CreatedClient = { uuid: string; token: string };

/** Translate a non-OK admin response into a localized Error. */
function adminError(status: number, msg?: string): Error {
  if (status === 401 || status === 403) {
    return new Error("当前凭证没有管理员权限 (HTTP " + status + ")");
  }
  return new Error(msg || `请求失败 (HTTP ${status})`);
}

/**
 * Create a new monitored node via `POST /api/admin/client/add`.
 * Returns the new node's uuid + agent token (used in the install command).
 */
export async function createClient(
  baseUrl: string,
  name: string,
  auth?: AuthConfig,
): Promise<CreatedClient> {
  if (!baseUrl) throw new Error("未配置 Lite-Plus 地址");
  const res = await fetch(`${baseUrl}/api/admin/client/add`, {
    method: "POST",
    headers: headersFor(auth, { "Content-Type": "application/json" }),
    body: JSON.stringify({ name: (name || "").trim() }),
    timeout: 15000,
  });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok || body?.status === "error") {
    throw adminError(res.status, body?.message || body?.error);
  }
  const uuid = body?.uuid ?? body?.data?.uuid;
  const token = body?.token ?? body?.data?.token;
  if (!uuid || !token) throw new Error("创建成功但未返回 uuid / token");
  return { uuid, token };
}

/**
 * Fetch a node's full detail (incl. real IPv4/IPv6) via the admin endpoint
 * `GET /api/admin/client/:uuid`. Requires an admin credential — the public
 * `/api/nodes` endpoint strips IP addresses, so this is the only IP source.
 * Returns null when not authorized / not found (caller hides the IP card).
 */
export async function fetchClientDetail(
  baseUrl: string,
  uuid: string,
  auth?: AuthConfig,
): Promise<ClientDetail | null> {
  if (!baseUrl || !uuid) return null;
  // Only attempt when we actually have a credential — avoids a guaranteed 401.
  if (!auth || auth.mode === "none") return null;
  try {
    const res = await fetch(
      `${baseUrl}/api/admin/client/${encodeURIComponent(uuid)}`,
      { method: "GET", headers: headersFor(auth), timeout: 12000 },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as any;
    // Endpoint may return the model directly or wrapped in {status,data}.
    const d = body?.data ?? body;
    if (!d || typeof d !== "object") return null;
    const ipv4 = typeof d.ipv4 === "string" ? d.ipv4 : "";
    const ipv6 = typeof d.ipv6 === "string" ? d.ipv6 : "";
    return {
      uuid,
      name: d.name,
      ipv4: ipv4 || undefined,
      ipv6: ipv6 || undefined,
      region: d.region,
      remark: d.remark,
    };
  } catch {
    return null;
  }
}

/** Fetch an existing node's agent token via `GET /api/admin/client/:uuid/token`. */
export async function getClientToken(
  baseUrl: string,
  uuid: string,
  auth?: AuthConfig,
): Promise<string> {
  if (!baseUrl || !uuid) throw new Error("缺少节点标识");
  const res = await fetch(
    `${baseUrl}/api/admin/client/${encodeURIComponent(uuid)}/token`,
    { method: "GET", headers: headersFor(auth), timeout: 12000 },
  );
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok || body?.status === "error") {
    throw adminError(res.status, body?.message || body?.error);
  }
  const token = body?.token ?? body?.data?.token;
  if (!token) throw new Error("未返回 token");
  return token;
}

/**
 * Delete a monitored node via `POST /api/admin/client/:uuid/remove`.
 * Irreversible on the server side — the UI must confirm before calling.
 */
export async function deleteClient(
  baseUrl: string,
  uuid: string,
  auth?: AuthConfig,
): Promise<void> {
  if (!baseUrl || !uuid) throw new Error("缺少节点标识");
  const res = await fetch(
    `${baseUrl}/api/admin/client/${encodeURIComponent(uuid)}/remove`,
    { method: "POST", headers: headersFor(auth, { "Content-Type": "application/json" }), body: "{}", timeout: 15000 },
  );
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok || body?.status === "error") {
    throw adminError(res.status, body?.message || body?.error);
  }
}

/**
 * Build the set of agent install / run commands for a freshly created node.
 * Generic across install methods — the user picks whichever fits their host.
 */
export function buildInstallCommands(
  baseUrl: string,
  token: string,
): { label: string; command: string }[] {
  const ep = baseUrl.replace(/\/+$/, "");
  const installUrl =
    "https://raw.githubusercontent.com/nuomiiiii/Lite-Plus-agent/main/install.sh";
  return [
    {
      label: "一键脚本 (Linux/macOS)",
      command:
        `bash <(curl -sL ${installUrl}) ` +
        `--endpoint "${ep}" --token "${token}" --enable-remote-control=false`,
    },
    {
      label: "二进制直接运行",
      command:
        `./Lite-Plus-agent --endpoint "${ep}" --token "${token}" ` +
        `--enable-remote-control=false`,
    },
    {
      label: "环境变量",
      command:
        `AGENT_ENDPOINT="${ep}" AGENT_TOKEN="${token}" ` +
        `./Lite-Plus-agent --enable-remote-control=false`,
    },
  ];
}


export function buildPins(
  nodes: NodeBasicInfo[],
  online: Set<string>,
  records: { [uuid: string]: LiveRecord } = {},
): Pin[] {
  type Group = {
    code: string;
    coordinate: { latitude: number; longitude: number };
    name: string;
    nodes: NodeBasicInfo[];
  };
  const byCode: Record<string, Group> = {};

  for (const n of nodes) {
    const code = regionToCode(n.region);
    const coord = regionToCoord(n.region);
    if (!code || !coord) continue;
    if (!byCode[code]) {
      byCode[code] = {
        code,
        coordinate: coord,
        name: regionToName(n.region),
        nodes: [],
      };
    }
    byCode[code].nodes.push(n);
  }

  const pins: Pin[] = [];
  for (const code of Object.keys(byCode)) {
    const g = byCode[code];
    const onlineNodes = g.nodes.filter((n) => online.has(n.uuid));
    const anyOnline = onlineNodes.length > 0;

    // Worst load across this country's online nodes drives the marker colour.
    let worst = -1;
    for (const n of onlineNodes) {
      worst = Math.max(worst, loadRatio(records[n.uuid]));
    }
    const tint = !anyOnline
      ? "systemGray"
      : worst < 0
        ? "systemGreen"
        : loadTint(worst);

    pins.push({
      id: code,
      title: `${g.name} (${g.nodes.length})`,
      subtitle: `${g.nodes.length} 个节点 · 在线 ${onlineNodes.length}`,
      coordinate: g.coordinate,
      tint,
      online: anyOnline,
      uuids: g.nodes.map((n) => n.uuid),
    });
  }
  return pins;
}

/** Heavier of CPU / memory usage as a 0..1 ratio; -1 when no record. */
export function loadRatio(rec?: LiveRecord): number {
  if (!rec) return -1;
  const cpu = isFinite(rec.cpu?.usage) ? rec.cpu.usage / 100 : 0;
  const memTotal = rec.ram?.total || 0;
  const mem = memTotal > 0 ? rec.ram.used / memTotal : 0;
  return Math.max(cpu, mem);
}

/**
 * Map a node's online state + live record to a marker colour.
 * Offline → grey. Online → tinted by the heavier of CPU / memory load.
 */
export function healthTint(online: boolean, rec?: LiveRecord): string {
  if (!online) return "systemGray";
  const r = loadRatio(rec);
  if (r < 0) return "systemGreen";
  return loadTint(r);
}

/**
 * Live client for a Lite-Plus endpoint. Two transports:
 *  - Anonymous (no auth): the `/api/clients` WebSocket, sending "get" on a
 *    timer (the original, lowest-overhead path).
 *  - Authenticated (api key / session): Scripting's WebSocket cannot attach
 *    auth headers, so we fall back to HTTP polling `/api/recent/:uuid` per node
 *    (these requests DO carry auth), aggregating into the same LiveData shape.
 * S: Single Purpose — live data acquisition + status only.
 * R: Replaceable — both transports satisfy the same handler contract.
 */
export class LiveClient {
  private ws: WebSocket | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private polling = false;

  constructor(
    private baseUrl: string,
    private handlers: {
      onData: (data: LiveData) => void;
      onStatus: (s: "connected" | "disconnected" | "error") => void;
    },
    private intervalMs: number = 2000,
    /**
     * Auth supplier; re-read each poll so a renewed session token (e.g. after
     * a 401 re-login) is picked up without recreating the client. When the
     * resolved auth has a non-"none" mode, HTTP polling is used.
     */
    private getAuth?: () => AuthConfig | undefined,
    /** Supplies the current node UUIDs to poll in authenticated mode. */
    private getUuids?: () => string[],
  ) {}

  private currentAuth(): AuthConfig | undefined {
    return this.getAuth ? this.getAuth() : undefined;
  }

  private useHttp(): boolean {
    const a = this.currentAuth();
    return !!a && a.mode !== "none";
  }

  private wsUrl(): string {
    // http -> ws, https -> wss
    const u = this.baseUrl.replace(/^http/i, "ws");
    return `${u}/api/clients`;
  }

  start(): void {
    this.closed = false;
    // Lite-Plus 的 /api/clients WebSocket 启用了 Origin 校验，而 Scripting 的
    // WebSocket 无法自定义 Origin 头。`/api/recent/:uuid` 对公开面板与带认证
    // 的请求都可用，所以统一走 HTTP 轮询（对 Komari 同样兼容）。
    this.startHttpPolling();
  }

  // --- Authenticated HTTP polling transport ---------------------------------
  private startHttpPolling(): void {
    this.handlers.onStatus("connected");
    this.pollHttp(); // immediate first pass
    this.timer = setInterval(() => this.pollHttp(), this.intervalMs);
  }

  private async pollHttp(): Promise<void> {
    if (this.closed || this.polling) return;
    const uuids = this.getUuids ? this.getUuids() : [];
    if (uuids.length === 0) return;
    this.polling = true;
    try {
      const online: string[] = [];
      const data: { [uuid: string]: LiveRecord } = {};
      const results = await Promise.all(
        uuids.map((uuid) => fetchRecentRecord(this.baseUrl, uuid, this.currentAuth())),
      );
      // Anchor "now" to the newest server timestamp in this batch so a skewed
      // device clock can't mark every node offline. Fall back to local now.
      let anchor = 0;
      for (const rec of results) {
        if (rec) {
          const t = Date.parse(rec.updated_at || "");
          if (!isNaN(t) && t > anchor) anchor = t;
        }
      }
      const now = anchor > 0 ? anchor : Date.now();
      let anyOk = false;
      uuids.forEach((uuid, i) => {
        const rec = results[i];
        if (rec) {
          anyOk = true;
          data[uuid] = rec;
          if (isRecordFresh(rec, now)) online.push(uuid);
        }
      });
      // With any live record we're clearly connected. If every node has no
      // recent record (all offline), probe /api/version so an all-offline
      // panel still shows "connected" instead of a network error.
      let reachable = anyOk;
      if (!reachable) {
        const v = await fetchVersion(this.baseUrl, this.currentAuth());
        reachable = v != null;
      }
      this.handlers.onStatus(reachable ? "connected" : "error");
      this.handlers.onData({ online, data });
    } catch {
      this.handlers.onStatus("error");
    } finally {
      this.polling = false;
    }
  }

  // --- Anonymous WebSocket transport ----------------------------------------
  private connect(): void {
    if (this.closed) return;
    try {
      const ws = new WebSocket(this.wsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.handlers.onStatus("connected");
        this.poll(); // immediate first request
        this.timer = setInterval(() => this.poll(), this.intervalMs);
      };

      ws.onmessage = (message: string | Data) => {
        const text = typeof message === "string" ? message : message.toRawString() ?? "";
        if (!text) return;
        try {
          const parsed = JSON.parse(text) as { status: string; data: LiveData };
          if (parsed?.status === "success" && parsed.data) {
            this.handlers.onData(parsed.data);
          }
        } catch {
          /* ignore malformed frames */
        }
      };

      ws.onerror = () => {
        this.handlers.onStatus("error");
        this.cleanupSocket();
        this.scheduleReconnect();
      };

      ws.onclose = () => {
        this.handlers.onStatus("disconnected");
        this.cleanupSocket();
        this.scheduleReconnect();
      };
    } catch {
      this.handlers.onStatus("error");
      this.scheduleReconnect();
    }
  }

  private poll(): void {
    try {
      this.ws?.send("get");
    } catch {
      /* socket not ready; next tick or reconnect handles it */
    }
  }

  private cleanupSocket(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.ws = null;
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 2500);
  }

  stop(): void {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.timer = null;
    this.reconnectTimer = null;
    try {
      this.ws?.close(1000, "client stop");
    } catch {
      /* noop */
    }
    this.ws = null;
  }
}
