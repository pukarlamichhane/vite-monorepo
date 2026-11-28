import type {
  AuditLogDoc,
  DashboardDoc,
  DataSourceDoc,
  GroupDoc,
  ResourcePermission,
  RetentionPolicyDoc,
  RoleDoc,
  SavedSearchDoc,
  SettingsDoc,
  StreamDoc,
  UserDoc,
  VisualizationDoc,
} from "../types.js"

export function toDashboardDto(
  doc: DashboardDoc,
  permissions: ResourcePermission[] = [],
  ownerName?: string
) {
  return {
    id: doc._id,
    name: doc.name,
    description: doc.description,
    owner_id: doc.owner_id,
    owner_name: ownerName,
    visibility: doc.visibility,
    visualization_ids: doc.visualization_ids,
    layout: doc.layout,
    time_range: doc.time_range,
    refresh_interval: doc.refresh_interval,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    permissions,
  }
}

export function toVisualizationDto(
  doc: VisualizationDoc,
  permissions: ResourcePermission[] = [],
  ownerName?: string
) {
  return {
    id: doc._id,
    name: doc.name,
    description: doc.description,
    type: doc.type,
    owner_id: doc.owner_id,
    owner_name: ownerName,
    visibility: doc.visibility,
    config: doc.config,
    style: doc.style,
    markdown: doc.markdown,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    permissions,
  }
}

export function toSavedSearchDto(
  doc: SavedSearchDoc,
  permissions: ResourcePermission[] = [],
  ownerName?: string
) {
  return {
    id: doc._id,
    name: doc.name,
    query: doc.query,
    filters: doc.filters,
    time_range: doc.time_range,
    owner_id: doc.owner_id,
    owner_name: ownerName,
    visibility: doc.visibility,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    permissions,
  }
}

export function toStreamDto(
  doc: StreamDoc,
  permissions: ResourcePermission[] = [],
  ownerName?: string
) {
  return {
    id: doc._id,
    name: doc.name,
    description: doc.description,
    query: doc.query,
    filters: doc.filters,
    owner_id: doc.owner_id,
    owner_name: ownerName,
    visibility: doc.visibility,
    created_at: doc.created_at,
    updated_at: doc.updated_at,
    permissions,
  }
}

export function toUserDto(
  doc: UserDoc,
  role?: Pick<RoleDoc, "name" | "key">,
  groupIds: string[] = []
) {
  return {
    id: doc._id,
    name: doc.name,
    email: doc.email,
    role_id: doc.role_id,
    role_name: role?.name,
    role_key: role?.key,
    status: doc.status,
    group_ids: groupIds,
    created_at: doc.created_at,
    last_login_at: doc.last_login_at,
  }
}

export function toRoleDto(doc: RoleDoc) {
  return {
    id: doc._id,
    key: doc.key,
    name: doc.name,
    description: doc.description,
    permissions: doc.permissions,
    system: doc.system,
    created_at: doc.created_at,
  }
}

export function toGroupDto(doc: GroupDoc) {
  return {
    id: doc._id,
    name: doc.name,
    description: doc.description,
    member_ids: doc.member_ids,
    member_count: doc.member_ids.length,
    created_at: doc.created_at,
  }
}

export function toAuditDto(doc: AuditLogDoc) {
  return {
    id: doc._id,
    actor_id: doc.actor_id,
    actor_name: doc.actor_name,
    action: doc.action,
    resource_type: doc.resource_type,
    resource_id: doc.resource_id,
    resource_name: doc.resource_name,
    details: doc.details,
    ip: doc.ip,
    created_at: doc.created_at,
  }
}

export function toDataSourceDto(doc: DataSourceDoc) {
  return {
    id: doc._id,
    name: doc.name,
    type: doc.type,
    host: doc.host,
    port: doc.port,
    database: doc.database,
    username: doc.username,
    is_default: doc.is_default,
    status: doc.status,
    created_at: doc.created_at,
  }
}

export function toRetentionPolicyDto(doc: RetentionPolicyDoc) {
  return {
    id: doc._id,
    name: doc.name,
    scope: doc.scope,
    table: doc.table,
    days: doc.days,
    is_default: doc.is_default,
    created_at: doc.created_at,
  }
}

export function toSettingsDto(doc: SettingsDoc) {
  return {
    max_results: doc.max_results,
    query_timeout_seconds: doc.query_timeout_seconds,
    default_time_range: doc.default_time_range,
    refresh_intervals: doc.refresh_intervals,
    allow_export: doc.allow_export,
    updated_at: doc.updated_at,
  }
}
