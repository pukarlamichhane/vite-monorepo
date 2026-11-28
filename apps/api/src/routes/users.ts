import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { hashPassword } from "../auth/passwords.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toUserDto } from "../lib/dto.js"
import { badRequest, conflict, notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { userInputSchema, userUpdateSchema } from "../schemas.js"
import type { GroupDoc, RoleDoc, UserDoc } from "../types.js"

const router = Router()

router.use(authenticate)

async function getRole(tenantId: string, roleId: string): Promise<RoleDoc> {
  const db = await getDb()
  const role = await db.collection<RoleDoc>("roles").findOne({ _id: roleId, tenant_id: tenantId })
  if (!role) throw badRequest("Role was not found")
  return role
}

async function validateGroups(tenantId: string, groupIds: string[]): Promise<void> {
  if (groupIds.length === 0) return
  const db = await getDb()
  const unique = [...new Set(groupIds)]
  const count = await db
    .collection<GroupDoc>("groups")
    .countDocuments({ tenant_id: tenantId, _id: { $in: unique } })
  if (count !== unique.length) throw badRequest("One or more groups were not found")
}

router.get("/options", async (req, res) => {
  const db = await getDb()
  const users = await db
    .collection<UserDoc>("users")
    .find(
      { tenant_id: req.user!.tenant_id, status: "ACTIVE" },
      { projection: { _id: 1, name: 1, email: 1 } }
    )
    .sort({ name: 1 })
    .toArray()
  res.json({ items: users.map((user) => ({ id: user._id, name: user.name, email: user.email })) })
})

router.get("/", requirePermission("users.manage"), async (req, res) => {
  const tenantId = req.user!.tenant_id
  const db = await getDb()
  const [users, roles, groups] = await Promise.all([
    db.collection<UserDoc>("users").find({ tenant_id: tenantId }).sort({ created_at: 1 }).toArray(),
    db.collection<RoleDoc>("roles").find({ tenant_id: tenantId }).toArray(),
    db.collection<GroupDoc>("groups").find({ tenant_id: tenantId }).toArray(),
  ])
  const roleById = new Map(roles.map((role) => [role._id, role]))
  const groupsByUser = new Map<string, string[]>()
  for (const group of groups) {
    for (const memberId of group.member_ids) {
      const list = groupsByUser.get(memberId) ?? []
      list.push(group._id)
      groupsByUser.set(memberId, list)
    }
  }
  res.json({
    items: users.map((user) => toUserDto(user, roleById.get(user.role_id), groupsByUser.get(user._id) ?? [])),
  })
})

router.post("/", requirePermission("users.manage"), async (req, res) => {
  const tenantId = req.user!.tenant_id
  const body = userInputSchema.parse(req.body)
  const email = body.email.toLowerCase()
  await getRole(tenantId, body.role_id)
  await validateGroups(tenantId, body.group_ids)

  const db = await getDb()
  const existing = await db.collection<UserDoc>("users").findOne({ email })
  if (existing) throw conflict("A user with that email already exists")

  const now = new Date().toISOString()
  const user: UserDoc = {
    _id: newId("usr"),
    tenant_id: tenantId,
    name: body.name,
    email,
    password_hash: await hashPassword(body.password),
    role_id: body.role_id,
    status: body.status,
    created_at: now,
  }
  await db.collection<UserDoc>("users").insertOne(user)
  if (body.group_ids.length > 0) {
    await db
      .collection<GroupDoc>("groups")
      .updateMany(
        { tenant_id: tenantId, _id: { $in: body.group_ids } },
        { $addToSet: { member_ids: user._id } }
      )
  }
  await recordAuditForRequest(req, "USER_CREATE", {
    type: "USER",
    id: user._id,
    name: user.name,
  })
  const role = await getRole(tenantId, user.role_id)
  res.status(201).json(toUserDto(user, role, body.group_ids))
})

router.put("/:id", requirePermission("users.manage"), async (req, res) => {
  const tenantId = req.user!.tenant_id
  const body = userUpdateSchema.parse(req.body)
  const db = await getDb()
  const user = await db.collection<UserDoc>("users").findOne({ _id: String(req.params.id), tenant_id: tenantId })
  if (!user) throw notFound("User not found")

  if (user._id === req.user!.id) {
    if (body.status === "DISABLED") throw badRequest("You cannot disable your own account")
    if (body.role_id && body.role_id !== user.role_id) {
      throw badRequest("You cannot change your own role")
    }
  }
  if (body.role_id) await getRole(tenantId, body.role_id)
  if (body.group_ids) await validateGroups(tenantId, body.group_ids)

  const update: Partial<UserDoc> = {}
  if (body.name !== undefined) update.name = body.name
  if (body.email !== undefined) {
    const email = body.email.toLowerCase()
    if (email !== user.email) {
      const existing = await db.collection<UserDoc>("users").findOne({ email })
      if (existing) throw conflict("A user with that email already exists")
    }
    update.email = email
  }
  if (body.role_id !== undefined) update.role_id = body.role_id
  if (body.status !== undefined) update.status = body.status
  if (body.password) update.password_hash = await hashPassword(body.password)

  await db.collection<UserDoc>("users").updateOne({ _id: user._id }, { $set: update })

  if (body.group_ids) {
    await db
      .collection<GroupDoc>("groups")
      .updateMany({ tenant_id: tenantId, member_ids: user._id }, { $pull: { member_ids: user._id } })
    if (body.group_ids.length > 0) {
      await db
        .collection<GroupDoc>("groups")
        .updateMany(
          { tenant_id: tenantId, _id: { $in: body.group_ids } },
          { $addToSet: { member_ids: user._id } }
        )
    }
  }

  await recordAuditForRequest(req, "USER_UPDATE", {
    type: "USER",
    id: user._id,
    name: update.name ?? user.name,
  })
  const updated = await db.collection<UserDoc>("users").findOne({ _id: user._id })
  if (!updated) throw notFound("User not found")
  const groups = await db
    .collection<GroupDoc>("groups")
    .find({ tenant_id: tenantId, member_ids: user._id }, { projection: { _id: 1 } })
    .toArray()
  const role = await getRole(tenantId, updated.role_id)
  res.json(toUserDto(updated, role, groups.map((group) => group._id)))
})

router.delete("/:id", requirePermission("users.manage"), async (req, res) => {
  const tenantId = req.user!.tenant_id
  if (String(req.params.id) === req.user!.id) throw badRequest("You cannot disable your own account")
  const db = await getDb()
  const user = await db.collection<UserDoc>("users").findOne({ _id: String(req.params.id), tenant_id: tenantId })
  if (!user) throw notFound("User not found")
  await db.collection<UserDoc>("users").updateOne({ _id: user._id }, { $set: { status: "DISABLED" } })
  await recordAuditForRequest(req, "USER_DISABLE", {
    type: "USER",
    id: user._id,
    name: user.name,
  })
  res.json({ ok: true })
})

export { router as usersRouter }
