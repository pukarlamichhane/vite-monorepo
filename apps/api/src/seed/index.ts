import { randomBytes } from "node:crypto"

import { hashPassword } from "../auth/passwords.js"
import { sha256 } from "../auth/keys.js"
import { config } from "../config.js"
import { closeClickHouse, ensureLogSchema } from "../db/clickhouse.js"
import { closeMongo, ensureMongoIndexes, getDb } from "../db/mongo.js"
import { newId } from "../lib/ids.js"
import { DEFAULT_SETTINGS } from "../lib/settings.js"
import { ROLE_TEMPLATES } from "../permissions/catalog.js"
import { DEMO_API_KEY } from "../routes/ingestion.js"
import type {
  ApiKeyDoc,
  AuditLogDoc,
  DashboardDoc,
  DashboardLayoutItem,
  DataSourceDoc,
  GroupDoc,
  OrganizationDoc,
  ResourcePermission,
  ResourcePermissionDoc,
  RetentionPolicyDoc,
  RoleDoc,
  SavedSearchDoc,
  SettingsDoc,
  StreamDoc,
  UserDoc,
  Visibility,
  VisualizationDoc,
  VisualizationType,
  VizConfig,
  VizStyle,
} from "../types.js"
import { seedLogs } from "./logs.js"

const tenant = config.seed.tenantId
const DEMO_PASSWORD = "Password123!"
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const now = Date.now()

function isoAgo(ms: number): string {
  return new Date(now - ms).toISOString()
}

function roleDoc(key: keyof typeof ROLE_TEMPLATES): RoleDoc {
  const template = ROLE_TEMPLATES[key]
  return {
    _id: `role_${key.toLowerCase()}`,
    tenant_id: tenant,
    key,
    name: template.name,
    description: template.description,
    permissions: [...template.permissions],
    system: true,
    created_at: isoAgo(90 * DAY),
  }
}

const roles: RoleDoc[] = [
  roleDoc("SUPER_ADMIN"),
  roleDoc("ADMIN"),
  roleDoc("ANALYST"),
  roleDoc("VIEWER"),
]
const roleIdByKey = new Map(roles.map((role) => [role.key, role._id]))

interface SeedUser {
  id: string
  email: string
  name: string
  roleKey: keyof typeof ROLE_TEMPLATES
  status: "ACTIVE" | "DISABLED"
  lastLoginHoursAgo?: number
}

const seedUsers: SeedUser[] = [
  {
    id: "user_pukar",
    email: config.seed.adminEmail,
    name: "Pukar Sharma",
    roleKey: "SUPER_ADMIN",
    status: "ACTIVE",
    lastLoginHoursAgo: 2,
  },
  {
    id: "user_admin",
    email: "admin@acme.io",
    name: "Avery Chen",
    roleKey: "ADMIN",
    status: "ACTIVE",
    lastLoginHoursAgo: 5,
  },
  {
    id: "user_analyst",
    email: "analyst@acme.io",
    name: "Jordan Blake",
    roleKey: "ANALYST",
    status: "ACTIVE",
    lastLoginHoursAgo: 8,
  },
  {
    id: "user_maya",
    email: "maya@acme.io",
    name: "Maya Okafor",
    roleKey: "ANALYST",
    status: "ACTIVE",
    lastLoginHoursAgo: 12,
  },
  {
    id: "user_sam",
    email: "sam@acme.io",
    name: "Sam Rivera",
    roleKey: "ANALYST",
    status: "ACTIVE",
    lastLoginHoursAgo: 30,
  },
  {
    id: "user_viewer",
    email: "viewer@acme.io",
    name: "Taylor Reed",
    roleKey: "VIEWER",
    status: "ACTIVE",
    lastLoginHoursAgo: 26,
  },
  {
    id: "user_robin",
    email: "robin@acme.io",
    name: "Robin Shaw",
    roleKey: "VIEWER",
    status: "DISABLED",
  },
]

const groupDocs: GroupDoc[] = [
  {
    _id: "grp_soc",
    tenant_id: tenant,
    name: "Security Operations",
    description: "Analysts triaging authentication and network alerts",
    member_ids: ["user_analyst", "user_maya"],
    created_at: isoAgo(80 * DAY),
  },
  {
    _id: "grp_platform",
    tenant_id: tenant,
    name: "Platform Engineering",
    description: "Owners of the ingestion pipeline and infrastructure",
    member_ids: ["user_admin", "user_sam"],
    created_at: isoAgo(75 * DAY),
  },
  {
    _id: "grp_auditors",
    tenant_id: tenant,
    name: "Read-only Auditors",
    description: "Compliance reviewers with read-only access",
    member_ids: ["user_viewer"],
    created_at: isoAgo(60 * DAY),
  },
]

function countConfig(overrides: Partial<VizConfig> = {}): VizConfig {
  return {
    table: "logs",
    filters: [],
    aggregation: { function: "count" },
    groupBy: [],
    ...overrides,
  }
}

interface VizSeed {
  id: string
  name: string
  description?: string
  type: VisualizationType
  ownerId?: string
  visibility?: Visibility
  config: VizConfig
  style?: VizStyle
  markdown?: string
  daysAgo?: number
}

function visualization(seed: VizSeed): VisualizationDoc {
  return {
    _id: seed.id,
    tenant_id: tenant,
    name: seed.name,
    description: seed.description ?? "",
    type: seed.type,
    owner_id: seed.ownerId ?? "user_pukar",
    visibility: seed.visibility ?? "TENANT",
    config: seed.config,
    style: seed.style ?? {},
    markdown: seed.markdown,
    created_at: isoAgo((seed.daysAgo ?? 10) * DAY),
    updated_at: isoAgo((seed.daysAgo ?? 10) * DAY - HOUR),
  }
}

const visualizations: VisualizationDoc[] = [
  visualization({
    id: "viz_volume",
    name: "Log volume",
    description: "Total events per hour across the tenant",
    type: "line",
    config: countConfig({
      intervalSeconds: 3600,
      sort: { field: "bucket", direction: "asc" },
    }),
    style: { smooth: true, showLegend: false, palette: "ocean" },
    daysAgo: 12,
  }),
  visualization({
    id: "viz_levels",
    name: "Events by level",
    description: "Severity mix for the selected window",
    type: "donut",
    config: countConfig({ groupBy: ["level"], sort: { field: "value", direction: "desc" }, limit: 5 }),
    style: { palette: "vivid", showLegend: true },
    daysAgo: 12,
  }),
  visualization({
    id: "viz_sources",
    name: "Top sources",
    description: "Noisiest hosts and agents",
    type: "hbar",
    config: countConfig({ groupBy: ["source"], limit: 8, sort: { field: "value", direction: "desc" } }),
    style: { palette: "cool" },
    daysAgo: 11,
  }),
  visualization({
    id: "viz_errors_service",
    name: "Errors by service",
    description: "ERROR and CRITICAL events grouped by service",
    type: "bar",
    config: countConfig({
      filters: [{ field: "level", operator: "in", value: ["ERROR", "CRITICAL"] }],
      groupBy: ["service"],
      sort: { field: "value", direction: "desc" },
      limit: 10,
    }),
    style: { color: "#dc2626" },
    daysAgo: 11,
  }),
  visualization({
    id: "viz_region",
    name: "Traffic by region",
    description: "Request distribution across deployment regions",
    type: "pie",
    config: countConfig({
      groupBy: ["attributes.region"],
      sort: { field: "value", direction: "desc" },
      limit: 6,
    }),
    style: { palette: "vivid" },
    daysAgo: 10,
  }),
  visualization({
    id: "viz_latency",
    name: "Average request latency",
    description: "Mean duration per hour",
    type: "line",
    config: countConfig({
      aggregation: { function: "avg", field: "duration_ms" },
      intervalSeconds: 3600,
      sort: { field: "bucket", direction: "asc" },
    }),
    style: { smooth: true, palette: "warm" },
    daysAgo: 9,
  }),
  visualization({
    id: "viz_paths",
    name: "Slowest endpoints",
    description: "Average duration by request path",
    type: "bar",
    config: countConfig({
      aggregation: { function: "avg", field: "duration_ms" },
      groupBy: ["attributes.path"],
      sort: { field: "value", direction: "desc" },
      limit: 8,
    }),
    style: { color: "#f59e0b" },
    daysAgo: 9,
  }),
  visualization({
    id: "viz_auth_metric",
    name: "Authentication events",
    description: "All authentication events in the window",
    type: "metric",
    config: countConfig({
      filters: [{ field: "event_type", operator: "eq", value: "authentication" }],
    }),
    style: { color: "#2563eb" },
    daysAgo: 9,
  }),
  visualization({
    id: "viz_critical",
    name: "Critical events",
    description: "CRITICAL severity events",
    type: "metric",
    config: countConfig({
      filters: [{ field: "level", operator: "eq", value: "CRITICAL" }],
    }),
    style: { color: "#dc2626" },
    daysAgo: 8,
  }),
  visualization({
    id: "viz_events_table",
    name: "Event type mix",
    description: "Counts grouped by event category",
    type: "table",
    config: countConfig({
      groupBy: ["event_type"],
      sort: { field: "value", direction: "desc" },
      limit: 10,
    }),
    style: {},
    daysAgo: 8,
  }),
  visualization({
    id: "viz_status",
    name: "HTTP status distribution",
    description: "Response codes for request events",
    type: "bar",
    config: countConfig({
      filters: [{ field: "event_type", operator: "eq", value: "request" }],
      groupBy: ["attributes.status_code"],
      sort: { field: "value", direction: "desc" },
      limit: 12,
    }),
    style: { palette: "cool" },
    daysAgo: 7,
  }),
  visualization({
    id: "viz_active_users",
    name: "Active users",
    description: "Distinct users seen in the window",
    type: "metric",
    config: countConfig({ aggregation: { function: "count_distinct", field: "user" } }),
    style: { color: "#0f766e" },
    daysAgo: 7,
  }),
  visualization({
    id: "viz_security_ips",
    name: "Top client IPs",
    description: "Most active source addresses",
    type: "hbar",
    config: countConfig({ groupBy: ["ip"], limit: 10, sort: { field: "value", direction: "desc" } }),
    style: { palette: "alert" },
    daysAgo: 6,
  }),
  visualization({
    id: "viz_runbook",
    name: "On-call runbook",
    description: "First steps for a production incident",
    type: "markdown",
    ownerId: "user_pukar",
    visibility: "TENANT",
    config: countConfig(),
    markdown: [
      "## Incident response checklist",
      "",
      "1. Confirm impact in **Production Overview** and identify the failing service.",
      "2. Open **Logs Explorer** with `level:ERROR` for the last 30 minutes.",
      "3. Correlate `trace_id` across edge-proxy and payments-api events.",
      "4. Check database replication lag and connection pool saturation.",
      "5. Page the owning team and start an incident channel.",
    ].join("\n"),
    daysAgo: 6,
  }),
]

interface DashboardSeed {
  id: string
  name: string
  description: string
  ownerId: string
  visibility: Visibility
  timeRange: string
  refreshInterval: number
  items: DashboardLayoutItem[]
  daysAgo: number
}

function dashboard(seed: DashboardSeed): DashboardDoc {
  return {
    _id: seed.id,
    tenant_id: tenant,
    name: seed.name,
    description: seed.description,
    owner_id: seed.ownerId,
    visibility: seed.visibility,
    visualization_ids: seed.items.map((item) => item.visualization_id),
    layout: seed.items,
    time_range: seed.timeRange,
    refresh_interval: seed.refreshInterval,
    created_at: isoAgo(seed.daysAgo * DAY),
    updated_at: isoAgo(seed.daysAgo * DAY - 2 * HOUR),
  }
}

const dashboards: DashboardDoc[] = [
  dashboard({
    id: "dash_prod_overview",
    name: "Production Overview",
    description: "Health of the production tenant at a glance",
    ownerId: "user_pukar",
    visibility: "TENANT",
    timeRange: "24h",
    refreshInterval: 30,
    items: [
      { visualization_id: "viz_volume", x: 0, y: 0, w: 8, h: 3 },
      { visualization_id: "viz_active_users", x: 8, y: 0, w: 4, h: 3 },
      { visualization_id: "viz_levels", x: 0, y: 3, w: 4, h: 3 },
      { visualization_id: "viz_sources", x: 4, y: 3, w: 4, h: 3 },
      { visualization_id: "viz_errors_service", x: 8, y: 3, w: 4, h: 3 },
      { visualization_id: "viz_status", x: 0, y: 6, w: 6, h: 3 },
      { visualization_id: "viz_paths", x: 6, y: 6, w: 6, h: 3 },
      { visualization_id: "viz_runbook", x: 0, y: 9, w: 12, h: 2 },
    ],
    daysAgo: 12,
  }),
  dashboard({
    id: "dash_security",
    name: "Security Operations",
    description: "Authentication, network and threat signals",
    ownerId: "user_maya",
    visibility: "TENANT",
    timeRange: "7d",
    refreshInterval: 60,
    items: [
      { visualization_id: "viz_auth_metric", x: 0, y: 0, w: 3, h: 2 },
      { visualization_id: "viz_critical", x: 3, y: 0, w: 3, h: 2 },
      { visualization_id: "viz_security_ips", x: 6, y: 0, w: 6, h: 2 },
      { visualization_id: "viz_volume", x: 0, y: 2, w: 12, h: 3 },
      { visualization_id: "viz_events_table", x: 0, y: 5, w: 6, h: 3 },
      { visualization_id: "viz_region", x: 6, y: 5, w: 6, h: 3 },
    ],
    daysAgo: 8,
  }),
  dashboard({
    id: "dash_perf",
    name: "Application Performance",
    description: "Latency and error trends for the API surface",
    ownerId: "user_analyst",
    visibility: "PRIVATE",
    timeRange: "24h",
    refreshInterval: 0,
    items: [
      { visualization_id: "viz_latency", x: 0, y: 0, w: 12, h: 3 },
      { visualization_id: "viz_paths", x: 0, y: 3, w: 6, h: 3 },
      { visualization_id: "viz_status", x: 6, y: 3, w: 6, h: 3 },
      { visualization_id: "viz_errors_service", x: 0, y: 6, w: 12, h: 3 },
    ],
    daysAgo: 5,
  }),
]

const savedSearches: SavedSearchDoc[] = [
  {
    _id: "ss_failed_logins",
    tenant_id: tenant,
    name: "Failed logins",
    query: "event_type:authentication message:failed",
    filters: { level: ["WARN", "ERROR", "CRITICAL"] },
    time_range: "24h",
    owner_id: "user_analyst",
    visibility: "TENANT",
    created_at: isoAgo(10 * DAY),
    updated_at: isoAgo(2 * DAY),
  },
  {
    _id: "ss_5xx",
    tenant_id: tenant,
    name: "5xx responses",
    query: "attributes.status_code:5*",
    filters: { event_type: ["request"] },
    time_range: "7d",
    owner_id: "user_analyst",
    visibility: "PRIVATE",
    created_at: isoAgo(9 * DAY),
    updated_at: isoAgo(9 * DAY),
  },
  {
    _id: "ss_critical",
    tenant_id: tenant,
    name: "Critical incidents",
    query: "level:CRITICAL",
    filters: {},
    time_range: "7d",
    owner_id: "user_admin",
    visibility: "TENANT",
    created_at: isoAgo(8 * DAY),
    updated_at: isoAgo(3 * DAY),
  },
  {
    _id: "ss_payments",
    tenant_id: tenant,
    name: "Payments API events",
    query: "service:payments-api",
    filters: {},
    time_range: "24h",
    owner_id: "user_maya",
    visibility: "PRIVATE",
    created_at: isoAgo(7 * DAY),
    updated_at: isoAgo(7 * DAY),
  },
  {
    _id: "ss_firewall",
    tenant_id: tenant,
    name: "Firewall blocks",
    query: "source:firewall-edge-01 message:blocked",
    filters: {},
    time_range: "7d",
    owner_id: "user_admin",
    visibility: "TENANT",
    created_at: isoAgo(6 * DAY),
    updated_at: isoAgo(6 * DAY),
  },
]

const streams: StreamDoc[] = [
  {
    _id: "st_auth",
    tenant_id: tenant,
    name: "Authentication",
    description: "Sign-in, MFA and session events",
    query: "event_type:authentication",
    filters: {},
    owner_id: "user_analyst",
    visibility: "TENANT",
    created_at: isoAgo(11 * DAY),
    updated_at: isoAgo(11 * DAY),
  },
  {
    _id: "st_errors",
    tenant_id: tenant,
    name: "Errors and criticals",
    description: "Every ERROR and CRITICAL event",
    query: "",
    filters: { level: ["ERROR", "CRITICAL"] },
    owner_id: "user_admin",
    visibility: "TENANT",
    created_at: isoAgo(10 * DAY),
    updated_at: isoAgo(4 * DAY),
  },
  {
    _id: "st_database",
    tenant_id: tenant,
    name: "Database health",
    description: "Replication, slow queries and pool pressure",
    query: "service:database",
    filters: {},
    owner_id: "user_maya",
    visibility: "TENANT",
    created_at: isoAgo(9 * DAY),
    updated_at: isoAgo(9 * DAY),
  },
  {
    _id: "st_edge",
    tenant_id: tenant,
    name: "Edge traffic",
    description: "Requests handled by the edge proxy",
    query: "service:edge-proxy",
    filters: {},
    owner_id: "user_analyst",
    visibility: "TENANT",
    created_at: isoAgo(8 * DAY),
    updated_at: isoAgo(8 * DAY),
  },
  {
    _id: "st_kubernetes",
    tenant_id: tenant,
    name: "Kubernetes events",
    description: "Pod scheduling, restarts and node health",
    query: "service:kubernetes",
    filters: {},
    owner_id: "user_sam",
    visibility: "TENANT",
    created_at: isoAgo(7 * DAY),
    updated_at: isoAgo(7 * DAY),
  },
]

interface GrantSeed {
  id: string
  resourceType: "DASHBOARD" | "VISUALIZATION" | "SAVED_SEARCH" | "STREAM"
  resourceId: string
  subjectType: "USER" | "GROUP"
  subjectId: string
  permissions: ResourcePermission[]
  grantedBy: string
  daysAgo: number
}

const grantSeeds: GrantSeed[] = [
  { id: "perm_prod_soc", resourceType: "DASHBOARD", resourceId: "dash_prod_overview", subjectType: "GROUP", subjectId: "grp_soc", permissions: ["VIEW"], grantedBy: "user_pukar", daysAgo: 12 },
  { id: "perm_prod_viewer", resourceType: "DASHBOARD", resourceId: "dash_prod_overview", subjectType: "USER", subjectId: "user_viewer", permissions: ["VIEW"], grantedBy: "user_pukar", daysAgo: 11 },
  { id: "perm_security_soc", resourceType: "DASHBOARD", resourceId: "dash_security", subjectType: "GROUP", subjectId: "grp_soc", permissions: ["VIEW", "EDIT"], grantedBy: "user_maya", daysAgo: 8 },
  { id: "perm_security_analyst", resourceType: "DASHBOARD", resourceId: "dash_security", subjectType: "USER", subjectId: "user_analyst", permissions: ["VIEW"], grantedBy: "user_maya", daysAgo: 8 },
  { id: "perm_security_viewer", resourceType: "DASHBOARD", resourceId: "dash_security", subjectType: "USER", subjectId: "user_viewer", permissions: ["VIEW"], grantedBy: "user_maya", daysAgo: 7 },
  { id: "perm_perf_viewer", resourceType: "DASHBOARD", resourceId: "dash_perf", subjectType: "USER", subjectId: "user_viewer", permissions: ["VIEW"], grantedBy: "user_analyst", daysAgo: 5 },
  { id: "perm_perf_sam", resourceType: "DASHBOARD", resourceId: "dash_perf", subjectType: "USER", subjectId: "user_sam", permissions: ["EDIT"], grantedBy: "user_analyst", daysAgo: 5 },
  { id: "perm_levels_viewer", resourceType: "VISUALIZATION", resourceId: "viz_levels", subjectType: "USER", subjectId: "user_viewer", permissions: ["VIEW"], grantedBy: "user_pukar", daysAgo: 6 },
  { id: "perm_volume_auditors", resourceType: "VISUALIZATION", resourceId: "viz_volume", subjectType: "GROUP", subjectId: "grp_auditors", permissions: ["VIEW"], grantedBy: "user_pukar", daysAgo: 6 },
  { id: "perm_failed_soc", resourceType: "SAVED_SEARCH", resourceId: "ss_failed_logins", subjectType: "GROUP", subjectId: "grp_soc", permissions: ["VIEW"], grantedBy: "user_analyst", daysAgo: 10 },
  { id: "perm_st_auth_auditors", resourceType: "STREAM", resourceId: "st_auth", subjectType: "GROUP", subjectId: "grp_auditors", permissions: ["VIEW"], grantedBy: "user_analyst", daysAgo: 9 },
]

const resourcePermissions: ResourcePermissionDoc[] = grantSeeds.map((seed) => ({
  _id: seed.id,
  tenant_id: tenant,
  resource_type: seed.resourceType,
  resource_id: seed.resourceId,
  subject_type: seed.subjectType,
  subject_id: seed.subjectId,
  permissions: seed.permissions,
  granted_by: seed.grantedBy,
  created_at: isoAgo(seed.daysAgo * DAY),
}))

const dataSources: DataSourceDoc[] = [
  {
    _id: "ds_primary",
    tenant_id: tenant,
    name: "Primary ClickHouse",
    type: "clickhouse",
    host: "localhost",
    port: 8123,
    database: config.clickhouse.database,
    username: config.clickhouse.username,
    is_default: true,
    status: "CONNECTED",
    created_at: isoAgo(30 * DAY),
  },
]

const retentionPolicies: RetentionPolicyDoc[] = [
  {
    _id: "rp_logs_table",
    tenant_id: tenant,
    name: "Logs table TTL",
    scope: "TABLE",
    table: "logs",
    days: 90,
    is_default: true,
    created_at: isoAgo(30 * DAY),
  },
  {
    _id: "rp_tenant",
    tenant_id: tenant,
    name: "Tenant log retention",
    scope: "TENANT",
    table: "logs",
    days: 30,
    is_default: false,
    created_at: isoAgo(20 * DAY),
  },
]

const settings: SettingsDoc = {
  _id: `settings_${tenant}`,
  tenant_id: tenant,
  ...DEFAULT_SETTINGS,
  updated_at: isoAgo(2 * DAY),
}

const apiKeys: ApiKeyDoc[] = [
  {
    _id: "key_demo",
    tenant_id: tenant,
    name: "Demo ingestion key",
    prefix: DEMO_API_KEY.slice(0, 16),
    key_hash: sha256(DEMO_API_KEY),
    created_at: isoAgo(30 * DAY),
    last_used_at: isoAgo(3 * HOUR),
  },
  {
    _id: "key_ci",
    tenant_id: tenant,
    name: "CI pipeline",
    prefix: "lpk_live_ci",
    key_hash: sha256(`lpk_live_ci_${randomBytes(16).toString("hex")}`),
    created_at: isoAgo(18 * DAY),
  },
]

const organization: OrganizationDoc = {
  _id: tenant,
  name: config.seed.tenantName,
  slug: "acme-security",
  plan: "enterprise",
  created_at: isoAgo(90 * DAY),
}

const userByName = new Map(seedUsers.map((user) => [user.id, user]))

interface AuditSeed {
  actorId: string
  action: string
  resourceType: string
  resourceName?: string
  hoursAgo: number
  details?: unknown
}

const auditSeeds: AuditSeed[] = [
  { actorId: "user_pukar", action: "AUTH_LOGIN", resourceType: "SESSION", hoursAgo: 2 },
  { actorId: "user_admin", action: "DATA_SOURCE_TEST", resourceType: "DATA_SOURCE", resourceName: "Primary ClickHouse", hoursAgo: 3, details: { ok: true, latency_ms: 12 } },
  { actorId: "user_admin", action: "AUTH_LOGIN", resourceType: "SESSION", hoursAgo: 5 },
  { actorId: "user_maya", action: "AUTH_LOGIN", resourceType: "SESSION", hoursAgo: 9 },
  { actorId: "user_maya", action: "DASHBOARD_EXPORT", resourceType: "DASHBOARD", resourceName: "Security Operations", hoursAgo: 12, details: { format: "json" } },
  { actorId: "user_admin", action: "SETTINGS_UPDATE", resourceType: "SETTINGS", resourceName: "Settings", hoursAgo: 20, details: { allow_export: true, max_results: 1000 } },
  { actorId: "user_viewer", action: "AUTH_LOGIN", resourceType: "SESSION", hoursAgo: 26 },
  { actorId: "user_pukar", action: "DASHBOARD_UPDATE", resourceType: "DASHBOARD", resourceName: "Production Overview", hoursAgo: 27 },
  { actorId: "user_admin", action: "USER_DISABLE", resourceType: "USER", resourceName: "Robin Shaw", hoursAgo: 30, details: { status: "DISABLED" } },
  { actorId: "user_sam", action: "AUTH_LOGIN", resourceType: "SESSION", hoursAgo: 31 },
  { actorId: "user_analyst", action: "SAVED_SEARCH_CREATE", resourceType: "SAVED_SEARCH", resourceName: "Failed logins", hoursAgo: 34 },
  { actorId: "user_pukar", action: "VISUALIZATION_UPDATE", resourceType: "VISUALIZATION", resourceName: "Log volume", hoursAgo: 40, details: { intervalSeconds: 3600 } },
  { actorId: "user_admin", action: "RETENTION_UPDATE", resourceType: "RETENTION", resourceName: "Logs table TTL", hoursAgo: 52, details: { days: 90 } },
  { actorId: "user_maya", action: "STREAM_CREATE", resourceType: "STREAM", resourceName: "Database health", hoursAgo: 58 },
  { actorId: "user_analyst", action: "VISUALIZATION_CREATE", resourceType: "VISUALIZATION", resourceName: "Slowest endpoints", hoursAgo: 63 },
  { actorId: "user_admin", action: "TABLE_OPTIMIZE", resourceType: "TABLE", resourceName: "logs", hoursAgo: 70 },
  { actorId: "user_pukar", action: "USER_CREATE", resourceType: "USER", resourceName: "Taylor Reed", hoursAgo: 76, details: { role: "VIEWER" } },
  { actorId: "user_pukar", action: "GROUP_UPDATE", resourceType: "GROUP", resourceName: "Security Operations", hoursAgo: 82, details: { members: 2 } },
  { actorId: "user_maya", action: "VISUALIZATION_PERMISSIONS_UPDATE", resourceType: "VISUALIZATION", resourceName: "Events by level", hoursAgo: 90, details: { subject: "Taylor Reed", permissions: ["VIEW"] } },
  { actorId: "user_pukar", action: "DASHBOARD_PERMISSIONS_UPDATE", resourceType: "DASHBOARD", resourceName: "Production Overview", hoursAgo: 96, details: { subject: "Security Operations", permissions: ["VIEW"] } },
  { actorId: "user_analyst", action: "SAVED_SEARCH_CREATE", resourceType: "SAVED_SEARCH", resourceName: "5xx responses", hoursAgo: 102 },
  { actorId: "user_analyst", action: "DASHBOARD_CREATE", resourceType: "DASHBOARD", resourceName: "Application Performance", hoursAgo: 120 },
  { actorId: "user_admin", action: "API_KEY_CREATE", resourceType: "API_KEY", resourceName: "CI pipeline", hoursAgo: 132 },
  { actorId: "user_pukar", action: "ROLE_CREATE", resourceType: "ROLE", resourceName: "Analyst", hoursAgo: 160 },
  { actorId: "user_maya", action: "DASHBOARD_CREATE", resourceType: "DASHBOARD", resourceName: "Security Operations", hoursAgo: 180 },
  { actorId: "user_pukar", action: "VISUALIZATION_CREATE", resourceType: "VISUALIZATION", resourceName: "Top sources", hoursAgo: 200 },
  { actorId: "user_pukar", action: "DASHBOARD_CREATE", resourceType: "DASHBOARD", resourceName: "Production Overview", hoursAgo: 288 },
  { actorId: "user_pukar", action: "DATA_SOURCE_CREATE", resourceType: "DATA_SOURCE", resourceName: "Primary ClickHouse", hoursAgo: 320 },
  { actorId: "user_admin", action: "AUTH_LOGIN", resourceType: "SESSION", hoursAgo: 340 },
  { actorId: "user_pukar", action: "AUTH_LOGOUT", resourceType: "SESSION", hoursAgo: 44 },
]

const auditLogs: AuditLogDoc[] = auditSeeds.map((seed) => {
  const actor = userByName.get(seed.actorId)
  return {
    _id: newId("audit"),
    tenant_id: tenant,
    actor_id: seed.actorId,
    actor_name: actor?.name ?? "System",
    action: seed.action,
    resource_type: seed.resourceType,
    resource_name: seed.resourceName,
    details: seed.details,
    ip: "127.0.0.1",
    created_at: isoAgo(seed.hoursAgo * HOUR),
  }
})

const TENANT_COLLECTIONS = [
  "users",
  "roles",
  "groups",
  "dashboards",
  "visualizations",
  "saved_searches",
  "streams",
  "resource_permissions",
  "audit_logs",
  "api_keys",
  "data_sources",
  "retention_policies",
  "settings",
] as const

async function clearTenantData(): Promise<void> {
  const db = await getDb()
  await Promise.all([
    ...TENANT_COLLECTIONS.map((collection) => db.collection(collection).deleteMany({ tenant_id: tenant })),
    db.collection<OrganizationDoc>("organizations").deleteOne({ _id: tenant }),
  ])
}

async function insertFixtures(): Promise<void> {
  const db = await getDb()
  const demoHash = await hashPassword(DEMO_PASSWORD)
  const adminHash =
    config.seed.adminPassword === DEMO_PASSWORD
      ? demoHash
      : await hashPassword(config.seed.adminPassword)

  const users: UserDoc[] = seedUsers.map((seed) => ({
    _id: seed.id,
    tenant_id: tenant,
    email: seed.email.toLowerCase(),
    name: seed.name,
    password_hash: seed.roleKey === "SUPER_ADMIN" ? adminHash : demoHash,
    role_id: roleIdByKey.get(seed.roleKey)!,
    status: seed.status,
    created_at: isoAgo(60 * DAY),
    last_login_at: seed.lastLoginHoursAgo === undefined ? undefined : isoAgo(seed.lastLoginHoursAgo * HOUR),
  }))

  await db.collection<RoleDoc>("roles").insertMany(roles)
  await db.collection<UserDoc>("users").insertMany(users)
  await db.collection<GroupDoc>("groups").insertMany(groupDocs)
  await db.collection<VisualizationDoc>("visualizations").insertMany(visualizations)
  await db.collection<DashboardDoc>("dashboards").insertMany(dashboards)
  await db.collection<SavedSearchDoc>("saved_searches").insertMany(savedSearches)
  await db.collection<StreamDoc>("streams").insertMany(streams)
  await db.collection<ResourcePermissionDoc>("resource_permissions").insertMany(resourcePermissions)
  await db.collection<DataSourceDoc>("data_sources").insertMany(dataSources)
  await db.collection<RetentionPolicyDoc>("retention_policies").insertMany(retentionPolicies)
  await db.collection<SettingsDoc>("settings").insertOne(settings)
  await db.collection<ApiKeyDoc>("api_keys").insertMany(apiKeys)
  await db.collection<AuditLogDoc>("audit_logs").insertMany(auditLogs)
  await db.collection<OrganizationDoc>("organizations").insertOne(organization)

  console.log(`  seeded ${users.length} users, ${visualizations.length} visualizations, ${dashboards.length} dashboards`)
  console.log(`  seeded ${savedSearches.length} saved searches, ${streams.length} streams, ${auditLogs.length} audit events`)
}

async function main(): Promise<void> {
  console.log(`Seeding tenant ${tenant} (${config.seed.tenantName})`)
  await ensureMongoIndexes()
  await ensureLogSchema()
  await clearTenantData()
  await insertFixtures()

  process.stdout.write("  generating historical logs... ")
  const total = await seedLogs(tenant)
  console.log(`\n  inserted ${total.toLocaleString()} log records`)

  console.log("")
  console.log("Seed complete. Sign in with:")
  console.log(`  super admin  ${config.seed.adminEmail} / ${config.seed.adminPassword}`)
  console.log(`  admin        admin@acme.io / ${DEMO_PASSWORD}`)
  console.log(`  analyst      analyst@acme.io / ${DEMO_PASSWORD}`)
  console.log(`  viewer       viewer@acme.io / ${DEMO_PASSWORD}`)
  console.log(`  demo API key ${DEMO_API_KEY}`)
}

main()
  .then(async () => {
    await closeClickHouse()
    await closeMongo()
  })
  .catch(async (error: unknown) => {
    console.error(error)
    await closeClickHouse()
    await closeMongo()
    process.exitCode = 1
  })
