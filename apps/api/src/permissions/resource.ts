import { RESOURCE_PERMISSIONS, type AuthUser, type ResourcePermission, type ResourcePermissionDoc, type ResourceType } from "../types.js"
import { getDb } from "../db/mongo.js"
import { forbidden, notFound } from "../lib/errors.js"

export interface ResourceLike {
  _id: string
  tenant_id: string
  owner_id: string
  visibility?: string
}

const ADMIN_ROLES = new Set(["SUPER_ADMIN", "ADMIN"])

export function allResourcePermissions(): ResourcePermission[] {
  return [...RESOURCE_PERMISSIONS]
}

export function isAdmin(user: AuthUser): boolean {
  return ADMIN_ROLES.has(user.role_key)
}

export async function grantsForResources(
  user: AuthUser,
  resourceType: ResourceType,
  resourceIds: string[]
): Promise<ResourcePermissionDoc[]> {
  if (resourceIds.length === 0) return []
  const subjectOr: Record<string, unknown>[] = [
    { subject_type: "USER", subject_id: user.id },
  ]
  if (user.group_ids.length > 0) {
    subjectOr.push({ subject_type: "GROUP", subject_id: { $in: user.group_ids } })
  }
  const db = await getDb()
  return db
    .collection<ResourcePermissionDoc>("resource_permissions")
    .find({
      tenant_id: user.tenant_id,
      resource_type: resourceType,
      resource_id: { $in: resourceIds },
      $or: subjectOr,
    })
    .toArray()
}

export function computePermissions(
  resource: ResourceLike,
  user: AuthUser,
  grants: ResourcePermissionDoc[]
): ResourcePermission[] {
  if (isAdmin(user) || resource.owner_id === user.id) {
    return allResourcePermissions()
  }
  const set = new Set<ResourcePermission>()
  for (const grant of grants) {
    for (const permission of grant.permissions) set.add(permission)
  }
  if (resource.visibility === "TENANT") set.add("VIEW")
  return [...set]
}

export async function effectivePermissions(
  user: AuthUser,
  resourceType: ResourceType,
  resource: ResourceLike
): Promise<ResourcePermission[]> {
  if (isAdmin(user) || resource.owner_id === user.id) {
    return allResourcePermissions()
  }
  const grants = await grantsForResources(user, resourceType, [resource._id])
  return computePermissions(resource, user, grants)
}

export async function assertPermission(
  user: AuthUser,
  resourceType: ResourceType,
  resource: ResourceLike,
  permission: ResourcePermission
): Promise<void> {
  const permissions = await effectivePermissions(user, resourceType, resource)
  if (!permissions.includes(permission)) {
    throw forbidden(`Missing ${permission} permission on this ${resourceType.toLowerCase()}`)
  }
}

export async function getResource<T extends ResourceLike>(
  collection: string,
  user: AuthUser,
  id: string
): Promise<T> {
  const db = await getDb()
  const doc = await db
    .collection(collection)
    .findOne({ _id: id, tenant_id: user.tenant_id } as never)
  if (!doc) throw notFound()
  return doc as unknown as T
}

export async function attachPermissions<
  T extends ResourceLike & { _id: string },
  R extends { permissions?: ResourcePermission[] },
>(
  user: AuthUser,
  resourceType: ResourceType,
  resources: T[],
  toDto: (resource: T) => R
): Promise<R[]> {
  const grants = await grantsForResources(
    user,
    resourceType,
    resources.map((r) => r._id)
  )
  return resources.map((resource) => {
    const dto = toDto(resource)
    dto.permissions = computePermissions(
      resource,
      user,
      grants.filter((g) => g.resource_id === resource._id)
    )
    return dto
  })
}
