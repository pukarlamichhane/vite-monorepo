import { Router } from "express"

import { authenticate, requireAnyPermission, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toRoleDto } from "../lib/dto.js"
import { badRequest, conflict, notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { PERMISSION_DEFINITIONS, PERMISSION_KEYS } from "../permissions/catalog.js"
import { roleInputSchema } from "../schemas.js"
import type { RoleDoc, UserDoc } from "../types.js"

const router = Router()

router.use(authenticate)

function validPermissions(input: string[]): string[] {
  const filtered = [...new Set(input)].filter((permission) => PERMISSION_KEYS.includes(permission))
  return filtered
}

router.get("/options", requireAnyPermission("users.manage", "roles.manage"), async (req, res) => {
  const db = await getDb()
  const roles = await db
    .collection<RoleDoc>("roles")
    .find({ tenant_id: req.user!.tenant_id })
    .sort({ system: -1, name: 1 })
    .toArray()
  res.json({
    items: roles.map((role) => ({ id: role._id, key: role.key, name: role.name })),
  })
})

router.get(
  "/catalog",
  requireAnyPermission("roles.manage", "permissions.manage", "users.manage"),
  (_req, res) => {
    res.json({ permissions: PERMISSION_DEFINITIONS })
  }
)

router.get("/", requirePermission("roles.manage"), async (req, res) => {
  const db = await getDb()
  const roles = await db
    .collection<RoleDoc>("roles")
    .find({ tenant_id: req.user!.tenant_id })
    .sort({ system: -1, name: 1 })
    .toArray()
  res.json({ items: roles.map(toRoleDto) })
})

router.post("/", requirePermission("roles.manage"), async (req, res) => {
  const body = roleInputSchema.parse(req.body)
  const db = await getDb()
  const tenantId = req.user!.tenant_id
  const slug = body.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30)
  let key = `CUSTOM_${slug || "ROLE"}`
  let suffix = 1
  while (await db.collection<RoleDoc>("roles").findOne({ tenant_id: tenantId, key })) {
    suffix += 1
    key = `CUSTOM_${slug || "ROLE"}_${suffix}`
  }
  const role: RoleDoc = {
    _id: newId("role"),
    tenant_id: tenantId,
    key,
    name: body.name,
    description: body.description,
    permissions: validPermissions(body.permissions),
    system: false,
    created_at: new Date().toISOString(),
  }
  await db.collection<RoleDoc>("roles").insertOne(role)
  await recordAuditForRequest(req, "ROLE_CREATE", { type: "ROLE", id: role._id, name: role.name })
  res.status(201).json(toRoleDto(role))
})

router.put("/:id", requirePermission("roles.manage"), async (req, res) => {
  const body = roleInputSchema.partial().parse(req.body)
  const db = await getDb()
  const role = await db
    .collection<RoleDoc>("roles")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!role) throw notFound("Role not found")
  if (role.system) throw badRequest("System roles cannot be modified")

  const update: Partial<RoleDoc> = {}
  if (body.name !== undefined) update.name = body.name
  if (body.description !== undefined) update.description = body.description
  if (body.permissions !== undefined) update.permissions = validPermissions(body.permissions)
  await db.collection<RoleDoc>("roles").updateOne({ _id: role._id }, { $set: update })
  await recordAuditForRequest(req, "ROLE_UPDATE", { type: "ROLE", id: role._id, name: role.name })
  const updated = await db.collection<RoleDoc>("roles").findOne({ _id: role._id })
  if (!updated) throw notFound("Role not found")
  res.json(toRoleDto(updated))
})

router.delete("/:id", requirePermission("roles.manage"), async (req, res) => {
  const db = await getDb()
  const role = await db
    .collection<RoleDoc>("roles")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!role) throw notFound("Role not found")
  if (role.system) throw badRequest("System roles cannot be deleted")
  const assigned = await db
    .collection<UserDoc>("users")
    .countDocuments({ tenant_id: req.user!.tenant_id, role_id: role._id })
  if (assigned > 0) throw conflict("Role is assigned to one or more users")
  await db.collection<RoleDoc>("roles").deleteOne({ _id: role._id })
  await recordAuditForRequest(req, "ROLE_DELETE", { type: "ROLE", id: role._id, name: role.name })
  res.json({ ok: true })
})

export { router as rolesRouter }
