export const AuthRoles = {
  super_admin: "super_admin",
  senior_analyst: "senior_analyst",
  analyst: "analyst",
} as const

export type AuthRole = (typeof AuthRoles)[keyof typeof AuthRoles]

export const OwnerTypes = {
  OwnedByMe: "owned-by-me",
  OwnedByOthers: "owned-by-others",
  Assigned: "assigned",
} as const

export type OwnerType = (typeof OwnerTypes)[keyof typeof OwnerTypes]

export const IncidentPermissions = {
  Create: "incident:create",
  Read: "incident:read",
  Update: "incident:update",
  Delete: "incident:delete",
  Close: "incident:closed",
  Reopen: "incident:reopen",
  UpdateProgressStatus: "incident:update-progress-status",
  Merge: "incident:merge",
  UpdateAssignee: "incident:update-assignee",
  Import: "incident:import",
  Export: "incident:export",
} as const

export const TaskPermissions = {
  Create: "task:create",
  Read: "task:read",
  Update: "task:update",
  Delete: "task:delete",
  Reopen: "task:reopen",
  Close: "task:closed",
} as const

export const IocPermissions = {
  Create: "ioc:create",
  Read: "ioc:read",
  Update: "ioc:update",
  Delete: "ioc:delete",
} as const

export const CommentPermissions = {
  Create: "comments:create",
  Read: "comments:read",
  Update: "comments:update",
  Delete: "comments:delete",
} as const

export const TemplatePermissions = {
  Create: "template:create",
  Read: "template:read",
  Update: "template:update",
  Delete: "template:delete",
  Import: "template:import",
  Export: "template:export",
} as const

export const AlertPermissions = {
  Read: "alerts:read",
  Convert: "alerts:convert",
  Update: "alerts:update",
  Acknowledge: "alerts:acknowledge",
} as const

export const SoarPermissions = {
  Execution: "soar:execution",
} as const

export const EventPermissions = {
  Create: "event:create",
  Read: "event:read",
  Update: "event:update",
  Delete: "event:delete",
  UpdateAssignee: "event:update-assignee",
  Close: "event:closed",
  Comments: "event:comment",
  Reopen: "event:reopen",
} as const

export const AlertMappingPermissions = {
  Create: "alertMapping:create",
  Read: "alertMapping:read",
  Update: "alertMapping:update",
  Delete: "alertMapping:delete",
} as const

const values = <T extends Record<string, string>>(record: T): T[keyof T][] =>
  Object.values(record) as T[keyof T][]

const without = <T,>(list: T[], value: T): T[] => list.filter((entry) => entry !== value)

const incident = values(IncidentPermissions)
const task = values(TaskPermissions)
const ioc = values(IocPermissions)
const comments = values(CommentPermissions)
const template = values(TemplatePermissions)
const alert = values(AlertPermissions)
const event = values(EventPermissions)
const alertMapping = values(AlertMappingPermissions)
const soar = values(SoarPermissions)

export type Permission =
  | (typeof IncidentPermissions)[keyof typeof IncidentPermissions]
  | (typeof TaskPermissions)[keyof typeof TaskPermissions]
  | (typeof IocPermissions)[keyof typeof IocPermissions]
  | (typeof CommentPermissions)[keyof typeof CommentPermissions]
  | (typeof TemplatePermissions)[keyof typeof TemplatePermissions]
  | (typeof AlertPermissions)[keyof typeof AlertPermissions]
  | (typeof SoarPermissions)[keyof typeof SoarPermissions]
  | (typeof EventPermissions)[keyof typeof EventPermissions]
  | (typeof AlertMappingPermissions)[keyof typeof AlertMappingPermissions]

export type PermissionMatrix = Record<AuthRole, Record<OwnerType, readonly Permission[]>>

export const RolePermissions: PermissionMatrix = {
  [AuthRoles.super_admin]: {
    [OwnerTypes.OwnedByMe]: [
      ...incident,
      ...task,
      ...ioc,
      ...comments,
      ...template,
      ...alert,
      ...soar,
      ...event,
      ...alertMapping,
    ],
    [OwnerTypes.OwnedByOthers]: [
      ...incident,
      ...task,
      ...ioc,
      ...comments,
      ...template,
      ...alert,
      ...soar,
      ...event,
      ...alertMapping,
    ],
    [OwnerTypes.Assigned]: [
      ...incident,
      ...task,
      ...ioc,
      ...comments,
      ...template,
      ...alert,
      ...soar,
      ...event,
    ],
  },
  [AuthRoles.senior_analyst]: {
    [OwnerTypes.OwnedByMe]: [
      ...incident,
      TaskPermissions.Create,
      TaskPermissions.Read,
      TaskPermissions.Update,
      TaskPermissions.Reopen,
      TaskPermissions.Close,
      ...without(ioc, IocPermissions.Delete),
      ...comments,
      ...template,
      ...alert,
      ...soar,
      ...event,
      ...without(alertMapping, AlertMappingPermissions.Delete),
    ],
    [OwnerTypes.OwnedByOthers]: [
      IncidentPermissions.Read,
      IncidentPermissions.Update,
      TaskPermissions.Read,
      TaskPermissions.Update,
      ...without(ioc, IocPermissions.Delete),
      ...comments,
      ...template,
      ...alert,
      ...soar,
      ...without(event, EventPermissions.Delete),
      ...without(alertMapping, AlertMappingPermissions.Delete),
    ],
    [OwnerTypes.Assigned]: [
      IncidentPermissions.Read,
      IncidentPermissions.Update,
      TaskPermissions.Read,
      TaskPermissions.Close,
      ...without(ioc, IocPermissions.Delete),
      CommentPermissions.Create,
      CommentPermissions.Read,
      ...without(event, EventPermissions.Delete),
      ...soar,
    ],
  },
  [AuthRoles.analyst]: {
    [OwnerTypes.OwnedByMe]: [
      IncidentPermissions.Create,
      IncidentPermissions.Read,
      IncidentPermissions.Update,
      IncidentPermissions.Delete,
      IncidentPermissions.Close,
      IncidentPermissions.Reopen,
      IncidentPermissions.UpdateProgressStatus,
      TaskPermissions.Create,
      TaskPermissions.Read,
      TaskPermissions.Update,
      TaskPermissions.Close,
      IocPermissions.Create,
      IocPermissions.Read,
      IocPermissions.Update,
      CommentPermissions.Create,
      CommentPermissions.Read,
      CommentPermissions.Update,
      EventPermissions.Create,
      EventPermissions.Read,
      EventPermissions.Update,
      EventPermissions.Close,
      TemplatePermissions.Read,
      AlertPermissions.Read,
      AlertPermissions.Update,
      AlertMappingPermissions.Read,
      AlertMappingPermissions.Create,
      AlertMappingPermissions.Update,
    ],
    [OwnerTypes.OwnedByOthers]: [
      IncidentPermissions.Read,
      TaskPermissions.Read,
      IocPermissions.Read,
      CommentPermissions.Read,
      EventPermissions.Read,
      TemplatePermissions.Read,
      AlertPermissions.Read,
      AlertMappingPermissions.Read,
    ],
    [OwnerTypes.Assigned]: [
      IncidentPermissions.Read,
      IncidentPermissions.UpdateProgressStatus,
      TaskPermissions.Read,
      TaskPermissions.Close,
      IocPermissions.Read,
      CommentPermissions.Create,
      CommentPermissions.Read,
      EventPermissions.Read,
    ],
  },
}

export function permissionsFor(role: AuthRole, ownerType: OwnerType): readonly Permission[] {
  return RolePermissions[role]?.[ownerType] ?? []
}

export function can(role: AuthRole, ownerType: OwnerType, permission: string): boolean {
  return permissionsFor(role, ownerType).includes(permission as Permission)
}

export function ownerTypeFor(
  userId: string,
  record: { createdBy?: string | null; assignee?: string[] | null } | null | undefined
): OwnerType {
  if (!record) return OwnerTypes.OwnedByMe
  if (record.createdBy === userId) return OwnerTypes.OwnedByMe
  if (record.assignee?.includes(userId)) return OwnerTypes.Assigned
  return OwnerTypes.OwnedByOthers
}
