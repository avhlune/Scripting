// ============================================================================
// Port / Contract layer — shared type definitions for the Lite-Plus data model.
// S: Single Purpose — only types, no logic.
// P: Ports over Implementation — every other module talks through these shapes.
// ============================================================================

/** Static node information returned by `GET /api/nodes`. */
export type NodeBasicInfo = {
  uuid: string;
  name: string;
  cpu_name: string;
  virtualization: string;
  arch: string;
  cpu_cores: number;
  os: string;
  gpu_name: string;
  /** GeoIP region — usually an ISO-3166 alpha-2 code or a flag emoji. */
  region: string;
  /** User-defined group set in Lite-Plus (single group name, may be empty). */
  group?: string;
  /** User-defined tags set in Lite-Plus, ';'-separated (may be empty). */
  tags?: string;
  mem_total: number;
  swap_total: number;
  disk_total: number;
  version: string;
  weight: number;
  price: number;
  billing_cycle: number;
  expired_at: string;
  created_at: string;
  updated_at: string;
};

/** Live metrics for a single node, pushed over the `/api/clients` WebSocket. */
export type LiveRecord = {
  cpu: { usage: number };
  ram: { used: number; total: number };
  swap: { used: number; total: number };
  load: { load1: number; load5: number; load15: number };
  disk: { used: number; total: number };
  network: { up: number; down: number; totalUp: number; totalDown: number };
  connections: { tcp: number; udp: number };
  uptime: number;
  process: number;
  message: string;
  updated_at: string;
};

/** The full payload of the WebSocket `get` response (`data` field). */
export type LiveData = {
  online: string[];
  data: { [uuid: string]: LiveRecord };
};

/** `GET /api/nodes` envelope. */
export type NodeResponse = {
  status: "success" | "error";
  data: NodeBasicInfo[];
  message?: string;
};

/**
 * Full client record from the admin endpoint `GET /api/admin/client/:uuid`.
 * Unlike `/api/nodes` (which strips IPv4/IPv6), this returns the real server
 * addresses — only available to an authenticated admin credential.
 */
export type ClientDetail = {
  uuid: string;
  name?: string;
  ipv4?: string;
  ipv6?: string;
  region?: string;
  remark?: string;
};

/** One latency sample from `GET /api/records/ping`. value = round-trip ms. */
export type PingRecord = {
  task_id: number;
  time: string;
  value: number; // latency in ms (-1 typically means timeout/loss)
  client?: string;
};

/** Per-task summary returned alongside the ping records. */
export type PingBasicInfo = {
  client: string;
  loss: number;
  min: number;
  max: number;
};

/** A configured latency-monitoring task (target) from `GET /api/task/ping`. */
export type PingTask = {
  id: number;
  name: string;
  clients: string[];
  default_on?: boolean;
  type?: string;
  interval?: number;
};

/** `GET /api/records/ping` payload (the `data` field of the envelope). */
export type PingData = {
  count: number;
  basic_info?: PingBasicInfo[];
  records: PingRecord[];
  tasks?: PingTask[];
};

/**
 * One historical load sample from `GET /api/records/load`. Only the fields for
 * the requested `load_type` are populated; all are optional so a single type
 * covers every load_type query (cpu/ram/disk/network/process/connections...).
 */
export type LoadRecord = {
  client?: string;
  time: string;
  cpu?: number; // %
  ram?: number; // bytes used
  ram_total?: number;
  ram_percent?: number;
  swap?: number;
  swap_total?: number;
  swap_percent?: number;
  disk?: number; // bytes used
  disk_total?: number;
  disk_percent?: number;
  net_in?: number; // bytes/s down
  net_out?: number; // bytes/s up
  net_total_up?: number;
  net_total_down?: number;
  process?: number;
  connections?: number;
  connections_tcp?: number;
  connections_udp?: number;
  load?: number; // load1
  temp?: number;
};

/** `GET /api/records/load` payload (the `data` field of the envelope). */
export type LoadData = {
  count: number;
  records: LoadRecord[];
};

/** Which historical metric to fetch / chart. Maps to Lite-Plus's load_type. */
export type LoadType =
  | "cpu"
  | "ram"
  | "disk"
  | "network"
  | "connections"
  | "process";

/**
 * Authentication mode for a Lite-Plus endpoint. Login is OPTIONAL — public
 * dashboards use "none". Private sites need either an API key or an account.
 */
export type AuthMode = "none" | "apikey" | "password";

/**
 * Per-instance authentication. All fields optional so "none" needs nothing.
 * NOTE: secrets are persisted in plaintext Storage (device-local, unencrypted).
 */
export type AuthConfig = {
  mode: AuthMode;
  /** API key for `Authorization: Bearer <key>` (mode === "apikey"). */
  apiKey?: string;
  /** Account credentials for `POST /api/login` (mode === "password"). */
  username?: string;
  password?: string;
  /** Optional TOTP code if the account has 2FA enabled. */
  twoFactor?: string;
  /** Cached session_token cookie obtained from a successful login. */
  sessionToken?: string;
};

/** A single saved Lite-Plus dashboard endpoint. */
export type Instance = {
  id: string;
  name: string;
  /** Base URL, e.g. https://status.example.com (no trailing slash). */
  baseUrl: string;
  /** Optional authentication. Absent / mode "none" = anonymous access. */
  auth?: AuthConfig;
};

/** Persisted application configuration. */
export type MonitorConfig = {
  instances: Instance[];
  activeId: string;
};

/** Live connection lifecycle status for the active instance. */
export type ConnStatus = "idle" | "loading" | "connected" | "disconnected" | "error";

/** A geographic marker to be drawn on the map. One marker per country. */
export type Pin = {
  /** Country code (e.g. "JP") used as the marker tag / selection key. */
  id: string;
  /** Country display name, e.g. "韩国". */
  title: string;
  /** Short status line, e.g. "3 个节点 · 在线 2". */
  subtitle: string;
  coordinate: { latitude: number; longitude: number };
  /** Aggregate tint (worst health across this country's online nodes). */
  tint: string;
  /** True when at least one node in this country is online. */
  online: boolean;
  /** UUIDs of every node located in this country. */
  uuids: string[];
};
