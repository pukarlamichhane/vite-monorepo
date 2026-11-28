import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toStreamDto } from "../lib/dto.js"
import { notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { listGrants, ownerName, replaceGrants } from "../permissions/manage.js"
import {
  allResourcePermissions,
  assertPermission,
  attachPermissions,
  effectivePermissions,
} from "../permissions/resource.js"
import { streamInputSchema, updatePermissionsSchema } from "../schemas.js"
import type { StreamDoc, UserDoc } from "../types.js"

const router = Router()

router.use(authenticate)

async function loadStream(id: string, tenantId: string): Promise<StreamDoc> {
  const db = await getDb()
  const doc = await db.collection<StreamDoc>("streams").findOne({ _id: id, tenant_id: tenantId })
  if (!doc) throw notFound("Stream not found")
  return doc
}

router.get("/", requirePermission("streams.read"), async (req, res) => {
  const user = req.user!
  const scope = String(req.query.scope ?? "all")
  const db = await getDb()
  const docs = await db
    .collection<StreamDoc>("streams")
    .find({ tenant_id: user.tenant_id })
    .sort({ updated_at: -1 })
    .toArray()
  const ownerIds = [...new Set(docs.map((doc) => doc.owner_id))]
  const owners = await db
    .collection<UserDoc>("users")
    .find({ _id: { $in: ownerIds } }, { projection: { _id: 1, name: 1 } })
    .toArray()
  const ownerNames = new Map(owners.map((owner) => [owner._id, owner.name]))

  const dtos = await attachPermissions(user, "STREAM", docs, (doc) =>
    toStreamDto(doc, [], ownerNames.get(doc.owner_id))
  )
  const items = dtos.filter((dto) => {
    if (!dto.permissions.includes("VIEW")) return false
    if (scope === "mine") return dto.owner_id === user.id
    if (scope === "shared") return dto.owner_id !== user.id
    return true
  })
  res.json({ items })
})

router.post("/", requirePermission("streams.write"), async (req, res) => {
  const body = streamInputSchema.parse(req.body)
  const now = new Date().toISOString()
  const doc: StreamDoc = {
    _id: newId("stream"),
    tenant_id: req.user!.tenant_id,
    owner_id: req.user!.id,
    name: body.name,
    description: body.description,
    query: body.query,
    filters: body.filters,
    visibility: body.visibility,
    created_at: now,
    updated_at: now,
  }
  const db = await getDb()
  await db.collection<StreamDoc>("streams").insertOne(doc)
  await recordAuditForRequest(req, "STREAM_CREATE", {
    type: "STREAM",
    id: doc._id,
    name: doc.name,
  })
  res.status(201).json(toStreamDto(doc, allResourcePermissions(), req.user!.name))
})

router.get("/:id", requirePermission("streams.read"), async (req, res) => {
  const user = req.user!
  const doc = await loadStream(String(req.params.id), user.tenant_id)
  await assertPermission(user, "STREAM", doc, "VIEW")
  res.json(
    toStreamDto(
      doc,
      await effectivePermissions(user, "STREAM", doc),
      await ownerName(user.tenant_id, doc.owner_id)
    )
  )
})

router.put("/:id", requirePermission("streams.read"), async (req, res) => {
  const user = req.user!
  const body = streamInputSchema.partial().parse(req.body)
  const doc = await loadStream(String(req.params.id), user.tenant_id)
  await assertPermission(user, "STREAM", doc, "EDIT")
  const update: Partial<StreamDoc> = { updated_at: new Date().toISOString() }
  if (body.name !== undefined) update.name = body.name
  if (body.description !== undefined) update.description = body.description
  if (body.query !== undefined) update.query = body.query
  if (body.filters !== undefined) update.filters = body.filters
  if (body.visibility !== undefined) update.visibility = body.visibility
  const db = await getDb()
  await db.collection<StreamDoc>("streams").updateOne({ _id: doc._id }, { $set: update })
  await recordAuditForRequest(req, "STREAM_UPDATE", {
    type: "STREAM",
    id: doc._id,
    name: update.name ?? doc.name,
  })
  const updated = await loadStream(doc._id, user.tenant_id)
  res.json(
    toStreamDto(
      updated,
      await effectivePermissions(user, "STREAM", updated),
      await ownerName(user.tenant_id, updated.owner_id)
    )
  )
})

router.delete("/:id", requirePermission("streams.write"), async (req, res) => {
  const user = req.user!
  const doc = await loadStream(String(req.params.id), user.tenant_id)
  await assertPermission(user, "STREAM", doc, "DELETE")
  const db = await getDb()
  await db.collection<StreamDoc>("streams").deleteOne({ _id: doc._id })
  await db
    .collection("resource_permissions")
    .deleteMany({ tenant_id: user.tenant_id, resource_type: "STREAM", resource_id: doc._id })
  await recordAuditForRequest(req, "STREAM_DELETE", {
    type: "STREAM",
    id: doc._id,
    name: doc.name,
  })
  res.json({ ok: true })
})

router.get("/:id/permissions", requirePermission("streams.read"), async (req, res) => {
  const user = req.user!
  const doc = await loadStream(String(req.params.id), user.tenant_id)
  await assertPermission(user, "STREAM", doc, "MANAGE_ACCESS")
  res.json({
    owner_id: doc.owner_id,
    owner_name: await ownerName(user.tenant_id, doc.owner_id),
    visibility: doc.visibility,
    grants: await listGrants(user.tenant_id, "STREAM", doc._id),
  })
})

router.put("/:id/permissions", requirePermission("streams.read"), async (req, res) => {
  const user = req.user!
  const doc = await loadStream(String(req.params.id), user.tenant_id)
  await assertPermission(user, "STREAM", doc, "MANAGE_ACCESS")
  const body = updatePermissionsSchema.parse(req.body)
  await replaceGrants(user, "STREAM", doc, body.grants)
  if (body.visibility) {
    const db = await getDb()
    await db
      .collection<StreamDoc>("streams")
      .updateOne(
        { _id: doc._id },
        { $set: { visibility: body.visibility, updated_at: new Date().toISOString() } }
      )
  }
  await recordAuditForRequest(
    req,
    "STREAM_PERMISSIONS_UPDATE",
    { type: "STREAM", id: doc._id, name: doc.name },
    { grants: body.grants, visibility: body.visibility }
  )
  res.json({
    owner_id: doc.owner_id,
    owner_name: await ownerName(user.tenant_id, doc.owner_id),
    visibility: body.visibility ?? doc.visibility,
    grants: await listGrants(user.tenant_id, "STREAM", doc._id),
  })
})

export { router as streamsRouter }
