import { getDb } from "../db/mongo.js"
import { badRequest } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import type {
  AuthUser,
  GroupDoc,
  ResourcePermission,
  ResourcePermissionDoc,
  ResourceType,
  UserDoc,
} from "../types.js"

export interface GrantInput {
  subject_type: "USER" | "GROUP"
  subject_id: string
  permissions: ResourcePermission[]
}

export interface EnrichedGrant {
  subject_type: "USER" | "GROUP"
  subject_id: string
  subject_name: string
  permissions: ResourcePermission[]
}

export async function replaceGrants(
  actor: AuthUser,
  resourceType: ResourceType,
  resource: { _id: string; owner_id: string },
  grants: GrantInput[]
): Promise<void> {
  const db = await getDb()

  const userIds = grants.filter((g) => g.subject_type === "USER").map((g) => g.subject_id)
  const groupIds = grants.filter((g) => g.subject_type === "GROUP").map((g) => g.subject_id)

  const [users, groups] = await Promise.all([
    userIds.length > 0
      ? db
          .collection<UserDoc>("users")
          .find({ _id: { $in: userIds }, tenant_id: actor.tenant_id })
          .toArray()
      : Promise.resolve([]),
    groupIds.length > 0
      ? db
          .collection<GroupDoc>("groups")
          .find({ _id: { $in: groupIds }, tenant_id: actor.tenant_id })
          .toArray()
      : Promise.resolve([]),
  ])

  if (users.length !== new Set(userIds).size) {
    throw badRequest("One or more users were not found in this tenant")
  }
  if (groups.length !== new Set(groupIds).size) {
    throw badRequest("One or more groups were not found in this tenant")
  }

  const deduped = new Map<string, GrantInput>()
  for (const grant of grants) {
    if (grant.subject_type === "USER" && grant.subject_id === resource.owner_id) continue
    const key = `${grant.subject_type}:${grant.subject_id}`
    const existing = deduped.get(key)
    if (existing) {
      existing.permissions = [...new Set([...existing.permissions, ...grant.permissions])]
    } else {
      deduped.set(key, { ...grant, permissions: [...new Set(grant.permissions)] })
    }
  }

  const now = new Date().toISOString()
  const docs: ResourcePermissionDoc[] = [...deduped.values()].map((grant) => ({
    _id: newId("perm"),
    tenant_id: actor.tenant_id,
    resource_type: resourceType,
    resource_id: resource._id,
    subject_type: grant.subject_type,
    subject_id: grant.subject_id,
    permissions: grant.permissions,
    granted_by: actor.id,
    created_at: now,
  }))

  await db.collection<ResourcePermissionDoc>("resource_permissions").deleteMany({
    tenant_id: actor.tenant_id,
    resource_type: resourceType,
    resource_id: resource._id,
  })
  if (docs.length > 0) {
    await db.collection<ResourcePermissionDoc>("resource_permissions").insertMany(docs)
  }
}

export async function listGrants(
  tenantId: string,
  resourceType: ResourceType,
  resourceId: string
): Promise<EnrichedGrant[]> {
  const db = await getDb()
  const grants = await db
    .collection<ResourcePermissionDoc>("resource_permissions")
    .find({ tenant_id: tenantId, resource_type: resourceType, resource_id: resourceId })
    .toArray()

  const userIds = grants.filter((g) => g.subject_type === "USER").map((g) => g.subject_id)
  const groupIds = grants.filter((g) => g.subject_type === "GROUP").map((g) => g.subject_id)
  const [users, groups] = await Promise.all([
    userIds.length > 0
      ? db
          .collection<UserDoc>("users")
          .find({ _id: { $in: userIds } }, { projection: { _id: 1, name: 1 } })
          .toArray()
      : Promise.resolve([]),
    groupIds.length > 0
      ? db
          .collection<GroupDoc>("groups")
          .find({ _id: { $in: groupIds } }, { projection: { _id: 1, name: 1 } })
          .toArray()
      : Promise.resolve([]),
  ])
  const names = new Map<string, string>()
  for (const user of users) names.set(`USER:${user._id}`, user.name)
  for (const group of groups) names.set(`GROUP:${group._id}`, group.name)

  return grants.map((grant) => ({
    subject_type: grant.subject_type,
    subject_id: grant.subject_id,
    subject_name: names.get(`${grant.subject_type}:${grant.subject_id}`) ?? "Unknown",
    permissions: grant.permissions,
  }))
}

export async function ownerName(tenantId: string, ownerId: string): Promise<string | undefined> {
  const db = await getDb()
  const user = await db
    .collection<UserDoc>("users")
    .findOne({ _id: ownerId, tenant_id: tenantId }, { projection: { name: 1 } })
  return user?.name
}
