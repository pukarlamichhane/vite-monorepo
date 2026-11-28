export interface AppUser {
  id: string
  name: string
  email: string
  tenant_id: string
  role_id: string
  role_name: string
  role_key: string
  status: "ACTIVE" | "DISABLED"
  permissions: string[]
  groups: { id: string; name: string }[]
  last_login_at?: string
}

export interface Organization {
  id: string
  name: string
  plan: string
}

export interface Session {
  token: string
  user: AppUser
  organization: Organization
}

export type Visibility = "PRIVATE" | "TENANT"

export type ResourcePermission = "VIEW" | "EDIT" | "DELETE" | "SHARE" | "MANAGE_ACCESS"

export type VisualizationType =
  | "line"
  | "bar"
  | "pie"
  | "donut"
  | "area"
  | "table"
  | "metric"
  | "heatmap"
  | "gauge"
  | "hbar"
  | "markdown"

export type AggregationFunction = "count" | "count_distinct" | "sum" | "avg" | "min" | "max"

export interface VizFilter {
  field: string
  operator: "eq" | "neq" | "contains" | "in"
  value: string | string[]
}

export interface VizConfig {
  table: string
  filters: VizFilter[]
  aggregation: { function: AggregationFunction; field?: string }
  groupBy: string[]
  intervalSeconds?: number
  sort?: { field: "value" | "bucket" | "label"; direction: "asc" | "desc" }
  limit?: number
}

export interface VizStyle {
  palette?: string
  showLegend?: boolean
  smooth?: boolean
  stacked?: boolean
  color?: string
}

export interface Visualization {
  id: string
  name: string
  description: string
  type: VisualizationType
  owner_id: string
  owner_name?: string
  visibility: Visibility
  config: VizConfig
  style: VizStyle
  markdown?: string
  created_at: string
  updated_at: string
  permissions: ResourcePermission[]
}

export interface LayoutItem {
  visualization_id: string
  x: number
  y: number
  w: number
  h: number
}

export interface Dashboard {
  id: string
  name: string
  description: string
  owner_id: string
  owner_name?: string
  visibility: Visibility
  visualization_ids: string[]
  layout: LayoutItem[]
  time_range: string
  refresh_interval: number
  created_at: string
  updated_at: string
  permissions: ResourcePermission[]
  visualizations?: Visualization[]
}

export interface SavedSearch {
  id: string
  name: string
  query: string
  filters: Record<string, string[]>
  time_range: string
  owner_id: string
  owner_name?: string
  visibility: Visibility
  created_at: string
  updated_at: string
  permissions: ResourcePermission[]
}

export interface Stream {
  id: string
  name: string
  description: string
  query: string
  filters: Record<string, string[]>
  owner_id: string
  owner_name?: string
  visibility: Visibility
  created_at: string
  updated_at: string
  permissions: ResourcePermission[]
}

export interface LogRecord {
  timestamp: string
  tenant_id: string
  source: string
  service: string
  level: string
  message: string
  event_type: string
  user: string
  ip: string
  duration_ms: number
  attributes: Record<string, string>
}

export interface LogField {
  name: string
  label: string
  type: string
  description: string
}

export interface FacetValue {
  value: string
  count: number
}

export interface SearchResponse {
  data: LogRecord[]
  total: number
  page: number
  limit: number
  took_ms: number
  range: { from: string; to: string }
  histogram: { bucket_seconds: number; buckets: { bucket: string; count: number }[] }
}

export interface OverviewResponse {
  range: { from: string; to: string }
  totals: {
    events: number
    previous_events: number
    errors: number
    warnings: number
    criticals: number
  }
  by_level: { level: string; count: number }[]
  trend: { bucket: string; count: number }[]
  top_sources: { source: string; count: number }[]
  recent_errors: LogRecord[]
  counts: { dashboards: number; visualizations: number; saved_searches: number; streams: number; users: number }
  recent_audit: AuditLog[]
}

export interface GrantDetail {
  subject_type: "USER" | "GROUP"
  subject_id: string
  subject_name: string
  permissions: ResourcePermission[]
}

export interface ResourcePermissionsResponse {
  owner_id: string
  owner_name?: string
  visibility: Visibility
  grants: GrantDetail[]
}

export interface GrantOverview {
  id: string
  resource_type: string
  resource_id: string
  resource_name: string
  subject_type: "USER" | "GROUP"
  subject_id: string
  subject_name: string
  permissions: ResourcePermission[]
  created_at: string
}

export interface PermissionDefinition {
  key: string
  label: string
  group: string
  description: string
}

export interface PermissionOverview {
  catalog: PermissionDefinition[]
  roles: Role[]
  grants: GrantOverview[]
  summary: { resource_type: string; grants: number }[]
}

export interface Role {
  id: string
  key: string
  name: string
  description: string
  permissions: string[]
  system: boolean
  created_at: string
}

export interface Group {
  id: string
  name: string
  description: string
  member_ids: string[]
  member_count: number
  created_at: string
  members?: { id: string; name: string; email: string }[]
}

export interface UserRecord {
  id: string
  name: string
  email: string
  role_id: string
  role_name?: string
  role_key?: string
  status: "ACTIVE" | "DISABLED"
  group_ids: string[]
  created_at: string
  last_login_at?: string
}

export interface UserOption {
  id: string
  name: string
  email: string
}

export interface RoleOption {
  id: string
  key: string
  name: string
}

export interface GroupOption {
  id: string
  name: string
}

export interface AuditLog {
  id: string
  actor_id: string
  actor_name: string
  action: string
  resource_type: string
  resource_id?: string
  resource_name?: string
  details?: unknown
  ip?: string
  created_at: string
}

export interface DataSource {
  id: string
  name: string
  type: "clickhouse"
  host: string
  port: number
  database: string
  username: string
  is_default: boolean
  status: "CONNECTED" | "UNKNOWN"
  created_at: string
}

export interface RetentionPolicy {
  id: string
  name: string
  scope: "TABLE" | "TENANT"
  table: string
  days: number
  is_default: boolean
  created_at: string
}

export interface RetentionResponse {
  items: RetentionPolicy[]
  table_ttl: string | null
}

export interface Settings {
  max_results: number
  query_timeout_seconds: number
  default_time_range: string
  refresh_intervals: number[]
  allow_export: boolean
  updated_at: string
}

export interface IngestionKey {
  id: string
  name: string
  prefix: string
  created_at: string
  last_used_at?: string
}

export interface IngestionInfo {
  endpoint: string
  header: string
  demo_api_key: string | null
  sample_curl: string
  keys: IngestionKey[]
}

export interface IngestionKeyCreated {
  key: string
  item: IngestionKey
}

export interface DataSourceTestResult {
  ok: boolean
  latency_ms: number
  version?: string
  status: "CONNECTED" | "UNKNOWN"
  message?: string
}

export interface TableInfo {
  name: string
  engine: string
  partition_key: string
  sorting_key: string
  primary_key: string
  rows: number
  bytes: number
  parts: number
  ttl: string | null
  columns: { name: string; position: number; type: string }[]
}

export interface TablesResponse {
  version: string
  tables: TableInfo[]
}

export interface HealthResponse {
  status: "ok" | "degraded"
  uptime_seconds: number
  node: { version: string; memory_mb: number }
  mongo: { ok: boolean; latency_ms: number }
  clickhouse: {
    ok: boolean
    latency_ms: number
    version?: string
    error?: string
    ingestion_last_hour: number
    ingestion_last_day: number
    storage: { rows: number; bytes: number; parts: number }
  }
  realtime: { connections: number }
  counts: { users: number; dashboards: number; visualizations: number; saved_searches: number; streams: number }
}

export interface VizQueryResponse {
  kind: "metric" | "timeseries" | "categories"
  bucket_seconds?: number
  group_by: string[]
  rows: { bucket?: string; d0?: string; d1?: string; value: number }[]
  took_ms: number
}

export interface SearchRequestBody {
  query?: string
  from?: string
  to?: string
  page?: number
  limit?: number
  filters?: Record<string, string[]>
}
