export type Visibility = "PRIVATE" | "TENANT"

export type ResourceType = "DASHBOARD" | "VISUALIZATION" | "SAVED_SEARCH" | "STREAM"

export const RESOURCE_PERMISSIONS = [
  "VIEW",
  "EDIT",
  "DELETE",
  "SHARE",
  "MANAGE_ACCESS",
] as const

export type ResourcePermission = (typeof RESOURCE_PERMISSIONS)[number]

export interface AuthUser {
  id: string
  tenant_id: string
  email: string
  name: string
  role_id: string
  role_key: string
  role_name: string
  permissions: string[]
  group_ids: string[]
}

export interface UserDoc {
  _id: string
  tenant_id: string
  email: string
  name: string
  password_hash: string
  role_id: string
  status: "ACTIVE" | "DISABLED"
  created_at: string
  last_login_at?: string
}

export interface RoleDoc {
  _id: string
  tenant_id: string | null
  key: string
  name: string
  description: string
  permissions: string[]
  system: boolean
  created_at: string
}

export interface GroupDoc {
  _id: string
  tenant_id: string
  name: string
  description: string
  member_ids: string[]
  created_at: string
}

export interface OrganizationDoc {
  _id: string
  name: string
  slug: string
  plan: string
  created_at: string
}

export interface DashboardLayoutItem {
  visualization_id: string
  x: number
  y: number
  w: number
  h: number
}

export interface DashboardDoc {
  _id: string
  tenant_id: string
  name: string
  description: string
  owner_id: string
  visibility: Visibility
  visualization_ids: string[]
  layout: DashboardLayoutItem[]
  time_range: string
  refresh_interval: number
  created_at: string
  updated_at: string
}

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

export type AggregationFunction =
  | "count"
  | "count_distinct"
  | "sum"
  | "avg"
  | "min"
  | "max"

export interface VizFilter {
  field: string
  operator: "eq" | "neq" | "contains" | "in"
  value: string | string[]
}

export interface VizAggregation {
  function: AggregationFunction
  field?: string
}

export interface VizSort {
  field: "value" | "bucket" | "label"
  direction: "asc" | "desc"
}

export interface VizConfig {
  table: string
  filters: VizFilter[]
  aggregation: VizAggregation
  groupBy: string[]
  intervalSeconds?: number
  sort?: VizSort
  limit?: number
}

export interface VizStyle {
  palette?: string
  showLegend?: boolean
  smooth?: boolean
  stacked?: boolean
  color?: string
}

export interface VisualizationDoc {
  _id: string
  tenant_id: string
  name: string
  description: string
  type: VisualizationType
  owner_id: string
  visibility: Visibility
  config: VizConfig
  style: VizStyle
  markdown?: string
  created_at: string
  updated_at: string
}

export interface SavedSearchDoc {
  _id: string
  tenant_id: string
  name: string
  query: string
  filters: Record<string, string[]>
  time_range: string
  owner_id: string
  visibility: Visibility
  created_at: string
  updated_at: string
}

export interface StreamDoc {
  _id: string
  tenant_id: string
  name: string
  description: string
  query: string
  filters: Record<string, string[]>
  owner_id: string
  visibility: Visibility
  created_at: string
  updated_at: string
}

export interface ResourcePermissionDoc {
  _id: string
  tenant_id: string
  resource_type: ResourceType
  resource_id: string
  subject_type: "USER" | "GROUP"
  subject_id: string
  permissions: ResourcePermission[]
  granted_by: string
  created_at: string
}

export interface AuditLogDoc {
  _id: string
  tenant_id: string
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

export interface DataSourceDoc {
  _id: string
  tenant_id: string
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

export interface RetentionPolicyDoc {
  _id: string
  tenant_id: string
  name: string
  scope: "TABLE" | "TENANT"
  table: string
  days: number
  is_default: boolean
  created_at: string
}

export interface SettingsDoc {
  _id: string
  tenant_id: string
  max_results: number
  query_timeout_seconds: number
  default_time_range: string
  refresh_intervals: number[]
  allow_export: boolean
  updated_at: string
}

export interface ApiKeyDoc {
  _id: string
  tenant_id: string
  name: string
  prefix: string
  key_hash: string
  created_at: string
  last_used_at?: string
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
  columns: { name: string; type: string; position: number }[]
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser
      ingestTenantId?: string
    }
  }
}
