import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { badRequest, notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { groupInputSchema } from "../schemas.js"
import type { GroupDoc, UserDoc } from "../types.js"

const router = Router()

router.use(authenticate)

async function validateMembers(tenantId: string, memberIds: string[]): Promise<void> {
  if (memberIds.length === 0) return
  const db = await getDb()
  const unique = [...new Set(memberIds)]
  const count = await db
    .collection<UserDoc>("users")
    .countDocuments({ tenant_id: tenantId, _id: { $in: unique } })
  if (count !== unique.length) throw badRequest("One or more members were not found")
}

router.get("/options", async (req, res) => {
  const db = await getDb()
  const groups = await db
    .collection<GroupDoc>("groups")
    .find({ tenant_id: req.user!.tenant_id }, { projection: { _id: 1, name: 1 } })
    .sort({ name: 1 })
    .toArray()
  res.json({ items: groups.map((group) => ({ id: group._id, name: group.name })) })
})

router.get("/", requirePermission("groups.manage"), async (req, res) => {
  const tenantId = req.user!.tenant_id
  const db = await getDb()
  const groups = await db
    .collection<GroupDoc>("groups")
    .find({ tenant_id: tenantId })
    .sort({ name: 1 })
    .toArray()
  const memberIds = [...new Set(groups.flatMap((group) => group.member_ids))]
  const members = await db
    .collection<UserDoc>("users")
    .find({ _id: { $in: memberIds } }, { projection: { _id: 1, name: 1, email: 1 } })
    .toArray()
  const memberById = new Map(members.map((member) => [member._id, member]))

  res.json({
    items: groups.map((group) => ({
      id: group._id,
      name: group.name,
      description: group.description,
      member_ids: group.member_ids,
      member_count: group.member_ids.length,
      created_at: group.created_at,
      members: group.member_ids
        .map((id) => memberById.get(id))
        .filter((member): member is UserDoc => member !== undefined)
        .map((member) => ({ id: member._id, name: member.name, email: member.email })),
    })),
  })
})

router.post("/", requirePermission("groups.manage"), async (req, res) => {
  const body = groupInputSchema.parse(req.body)
  await validateMembers(req.user!.tenant_id, body.member_ids)
  const db = await getDb()
  const group: GroupDoc = {
    _id: newId("grp"),
    tenant_id: req.user!.tenant_id,
    name: body.name,
    description: body.description,
    member_ids: [...new Set(body.member_ids)],
    created_at: new Date().toISOString(),
  }
  await db.collection<GroupDoc>("groups").insertOne(group)
  await recordAuditForRequest(req, "GROUP_CREATE", {
    type: "GROUP",
    id: group._id,
    name: group.name,
  })
  res.status(201).json({ id: group._id, name: group.name, description: group.description })
})

router.put("/:id", requirePermission("groups.manage"), async (req, res) => {
  const body = groupInputSchema.partial().parse(req.body)
  const db = await getDb()
  const group = await db
    .collection<GroupDoc>("groups")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!group) throw notFound("Group not found")
  if (body.member_ids) await validateMembers(req.user!.tenant_id, body.member_ids)

  const update: Partial<GroupDoc> = {}
  if (body.name !== undefined) update.name = body.name
  if (body.description !== undefined) update.description = body.description
  if (body.member_ids !== undefined) update.member_ids = [...new Set(body.member_ids)]
  await db.collection<GroupDoc>("groups").updateOne({ _id: group._id }, { $set: update })
  await recordAuditForRequest(req, "GROUP_UPDATE", {
    type: "GROUP",
    id: group._id,
    name: update.name ?? group.name,
  })
  res.json({ ok: true })
})

router.delete("/:id", requirePermission("groups.manage"), async (req, res) => {
  const db = await getDb()
  const group = await db
    .collection<GroupDoc>("groups")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!group) throw notFound("Group not found")
  await db.collection<GroupDoc>("groups").deleteOne({ _id: group._id })
  await db
    .collection("resource_permissions")
    .deleteMany({ tenant_id: req.user!.tenant_id, subject_type: "GROUP", subject_id: group._id })
  await recordAuditForRequest(req, "GROUP_DELETE", {
    type: "GROUP",
    id: group._id,
    name: group.name,
  })
  res.json({ ok: true })
})

export { router as groupsRouter }
