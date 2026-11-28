import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { toRoleDto } from "../lib/dto.js"
import { PERMISSION_DEFINITIONS } from "../permissions/catalog.js"
import type { GroupDoc, ResourcePermissionDoc, RoleDoc, ResourceType, UserDoc } from "../types.js"

const router = Router()

router.use(authenticate)

const RESOURCE_COLLECTIONS: Record<ResourceType, string> = {
  DASHBOARD: "dashboards",
  VISUALIZATION: "visualizations",
  SAVED_SEARCH: "saved_searches",
  STREAM: "streams",
}

router.get("/overview", requirePermission("permissions.manage"), async (req, res) => {
  const tenantId = req.user!.tenant_id
  const db = await getDb()
  const [roles, grants, users, groups] = await Promise.all([
    db.collection<RoleDoc>("roles").find({ tenant_id: tenantId }).sort({ system: -1, name: 1 }).toArray(),
    db
      .collection<ResourcePermissionDoc>("resource_permissions")
      .find({ tenant_id: tenantId })
      .sort({ created_at: -1 })
      .limit(300)
      .toArray(),
    db.collection<UserDoc>("users").find({ tenant_id: tenantId }, { projection: { _id: 1, name: 1 } }).toArray(),
    db.collection<GroupDoc>("groups").find({ tenant_id: tenantId }, { projection: { _id: 1, name: 1 } }).toArray(),
  ])

  const resourceNames = new Map<string, string>()
  await Promise.all(
    (Object.entries(RESOURCE_COLLECTIONS) as [ResourceType, string][]).map(async ([type, collection]) => {
      const ids = [...new Set(grants.filter((grant) => grant.resource_type === type).map((grant) => grant.resource_id))]
      if (ids.length === 0) return
      const docs = await db
        .collection(collection)
        .find({ tenant_id: tenantId, _id: { $in: ids } } as never, { projection: { _id: 1, name: 1 } })
        .toArray()
      for (const doc of docs) {
        resourceNames.set(`${type}:${String(doc._id)}`, String(doc.name ?? "Untitled"))
      }
    })
  )

  const userNames = new Map(users.map((user) => [user._id, user.name]))
  const groupNames = new Map(groups.map((group) => [group._id, group.name]))
  const items = grants.map((grant) => ({
    id: grant._id,
    resource_type: grant.resource_type,
    resource_id: grant.resource_id,
    resource_name: resourceNames.get(`${grant.resource_type}:${grant.resource_id}`) ?? "Deleted resource",
    subject_type: grant.subject_type,
    subject_id: grant.subject_id,
    subject_name:
      grant.subject_type === "USER"
        ? (userNames.get(grant.subject_id) ?? "Unknown user")
        : (groupNames.get(grant.subject_id) ?? "Unknown group"),
    permissions: grant.permissions,
    created_at: grant.created_at,
  }))

  const summary = await Promise.all(
    (Object.keys(RESOURCE_COLLECTIONS) as ResourceType[]).map(async (resourceType) => ({
      resource_type: resourceType,
      grants: await db
        .collection("resource_permissions")
        .countDocuments({ tenant_id: tenantId, resource_type: resourceType }),
    }))
  )

  res.json({
    catalog: PERMISSION_DEFINITIONS,
    roles: roles.map(toRoleDto),
    grants: items,
    summary,
  })
})

export { router as permissionsRouter }
