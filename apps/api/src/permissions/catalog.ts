export interface PermissionDefinition {
  key: string
  label: string
  group: string
  description: string
}

export const PERMISSION_DEFINITIONS: PermissionDefinition[] = [
  { key: "logs.read", label: "View logs", group: "Logs", description: "Search and inspect log events" },
  { key: "logs.export", label: "Export logs", group: "Logs", description: "Download search results as CSV or JSON" },
  { key: "logs.ingest", label: "Ingest logs", group: "Logs", description: "Send log events to the ingestion API" },
  { key: "live.read", label: "Live tail", group: "Logs", description: "Stream live logs over WebSocket" },
  { key: "saved_searches.read", label: "View saved searches", group: "Saved searches", description: "Open saved log queries" },
  { key: "saved_searches.write", label: "Manage saved searches", group: "Saved searches", description: "Create, edit and delete saved searches" },
  { key: "streams.read", label: "View streams", group: "Streams", description: "Open log streams" },
  { key: "streams.write", label: "Manage streams", group: "Streams", description: "Create, edit and delete streams" },
  { key: "dashboards.read", label: "View dashboards", group: "Dashboards", description: "Open dashboards shared with the user" },
  { key: "dashboards.create", label: "Create dashboards", group: "Dashboards", description: "Create and duplicate dashboards" },
  { key: "dashboards.import", label: "Import dashboards", group: "Dashboards", description: "Import dashboard JSON" },
  { key: "dashboards.export", label: "Export dashboards", group: "Dashboards", description: "Export dashboard JSON" },
  { key: "visualizations.read", label: "View visualizations", group: "Visualizations", description: "Open visualizations" },
  { key: "visualizations.create", label: "Manage visualizations", group: "Visualizations", description: "Create and edit visualizations" },
  { key: "data_sources.manage", label: "Manage data sources", group: "Data", description: "Configure ClickHouse connections" },
  { key: "ingestion.manage", label: "Manage ingestion", group: "Data", description: "Use ingestion tooling and API keys" },
  { key: "retention.manage", label: "Manage retention", group: "Data", description: "Configure retention policies and TTL" },
  { key: "tables.manage", label: "Manage tables", group: "Data", description: "Inspect and optimize ClickHouse tables" },
  { key: "users.manage", label: "Manage users", group: "Access", description: "Invite, edit and disable users" },
  { key: "roles.manage", label: "Manage roles", group: "Access", description: "Create roles and assign permissions" },
  { key: "groups.manage", label: "Manage groups", group: "Access", description: "Create groups and manage membership" },
  { key: "permissions.manage", label: "Manage resource access", group: "Access", description: "Grant and revoke resource permissions" },
  { key: "audit.read", label: "View audit logs", group: "System", description: "Read the platform audit trail" },
  { key: "system.read", label: "View system health", group: "System", description: "Inspect health and database status" },
  { key: "settings.manage", label: "Manage settings", group: "System", description: "Change tenant-wide platform settings" },
]

export const PERMISSION_KEYS: string[] = PERMISSION_DEFINITIONS.map((p) => p.key)

export const ROLE_TEMPLATES = {
  SUPER_ADMIN: {
    name: "Super Admin",
    description: "Unrestricted access across the tenant, including all resources.",
    permissions: [...PERMISSION_KEYS],
  },
  ADMIN: {
    name: "Admin",
    description: "Full platform administration and access to every resource.",
    permissions: [...PERMISSION_KEYS],
  },
  ANALYST: {
    name: "Analyst",
    description: "Investigate logs, build visualizations and own dashboards.",
    permissions: [
      "logs.read",
      "logs.export",
      "live.read",
      "saved_searches.read",
      "saved_searches.write",
      "streams.read",
      "streams.write",
      "dashboards.read",
      "dashboards.create",
      "dashboards.import",
      "dashboards.export",
      "visualizations.read",
      "visualizations.create",
    ],
  },
  VIEWER: {
    name: "Viewer",
    description: "Read-only access to logs and shared dashboards.",
    permissions: [
      "logs.read",
      "live.read",
      "saved_searches.read",
      "streams.read",
      "dashboards.read",
      "visualizations.read",
    ],
  },
} as const

export type BuiltInRoleKey = keyof typeof ROLE_TEMPLATES
