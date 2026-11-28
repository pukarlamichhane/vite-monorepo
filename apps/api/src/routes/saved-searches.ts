import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toSavedSearchDto } from "../lib/dto.js"
import { notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { listGrants, ownerName, replaceGrants } from "../permissions/manage.js"
import {
  allResourcePermissions,
  assertPermission,
  attachPermissions,
  effectivePermissions,
} from "../permissions/resource.js"
import { savedSearchInputSchema, updatePermissionsSchema } from "../schemas.js"
import type { SavedSearchDoc, UserDoc } from "../types.js"

const router = Router()

router.use(authenticate)

async function loadSavedSearch(id: string, tenantId: string): Promise<SavedSearchDoc> {
  const db = await getDb()
  const doc = await db
    .collection<SavedSearchDoc>("saved_searches")
    .findOne({ _id: id, tenant_id: tenantId })
  if (!doc) throw notFound("Saved search not found")
  return doc
}

router.get("/", requirePermission("saved_searches.read"), async (req, res) => {
  const user = req.user!
  const scope = String(req.query.scope ?? "all")
  const db = await getDb()
  const docs = await db
    .collection<SavedSearchDoc>("saved_searches")
    .find({ tenant_id: user.tenant_id })
    .sort({ updated_at: -1 })
    .toArray()
  const ownerIds = [...new Set(docs.map((doc) => doc.owner_id))]
  const owners = await db
    .collection<UserDoc>("users")
    .find({ _id: { $in: ownerIds } }, { projection: { _id: 1, name: 1 } })
    .toArray()
  const ownerNames = new Map(owners.map((owner) => [owner._id, owner.name]))

  const dtos = await attachPermissions(user, "SAVED_SEARCH", docs, (doc) =>
    toSavedSearchDto(doc, [], ownerNames.get(doc.owner_id))
  )
  const items = dtos.filter((dto) => {
    if (!dto.permissions.includes("VIEW")) return false
    if (scope === "mine") return dto.owner_id === user.id
    if (scope === "shared") return dto.owner_id !== user.id
    return true
  })
  res.json({ items })
})

router.post("/", requirePermission("saved_searches.write"), async (req, res) => {
  const body = savedSearchInputSchema.parse(req.body)
  const now = new Date().toISOString()
  const doc: SavedSearchDoc = {
    _id: newId("search"),
    tenant_id: req.user!.tenant_id,
    owner_id: req.user!.id,
    name: body.name,
    query: body.query,
    filters: body.filters,
    time_range: body.time_range,
    visibility: body.visibility,
    created_at: now,
    updated_at: now,
  }
  const db = await getDb()
  await db.collection<SavedSearchDoc>("saved_searches").insertOne(doc)
  await recordAuditForRequest(req, "SAVED_SEARCH_CREATE", {
    type: "SAVED_SEARCH",
    id: doc._id,
    name: doc.name,
  })
  res.status(201).json(toSavedSearchDto(doc, allResourcePermissions(), req.user!.name))
})

router.get("/:id", requirePermission("saved_searches.read"), async (req, res) => {
  const user = req.user!
  const doc = await loadSavedSearch(String(req.params.id), user.tenant_id)
  await assertPermission(user, "SAVED_SEARCH", doc, "VIEW")
  res.json(
    toSavedSearchDto(
      doc,
      await effectivePermissions(user, "SAVED_SEARCH", doc),
      await ownerName(user.tenant_id, doc.owner_id)
    )
  )
})

router.put("/:id", requirePermission("saved_searches.read"), async (req, res) => {
  const user = req.user!
  const body = savedSearchInputSchema.partial().parse(req.body)
  const doc = await loadSavedSearch(String(req.params.id), user.tenant_id)
  await assertPermission(user, "SAVED_SEARCH", doc, "EDIT")
  const update: Partial<SavedSearchDoc> = { updated_at: new Date().toISOString() }
  if (body.name !== undefined) update.name = body.name
  if (body.query !== undefined) update.query = body.query
  if (body.filters !== undefined) update.filters = body.filters
  if (body.time_range !== undefined) update.time_range = body.time_range
  if (body.visibility !== undefined) update.visibility = body.visibility
  const db = await getDb()
  await db.collection<SavedSearchDoc>("saved_searches").updateOne({ _id: doc._id }, { $set: update })
  await recordAuditForRequest(req, "SAVED_SEARCH_UPDATE", {
    type: "SAVED_SEARCH",
    id: doc._id,
    name: update.name ?? doc.name,
  })
  const updated = await loadSavedSearch(doc._id, user.tenant_id)
  res.json(
    toSavedSearchDto(
      updated,
      await effectivePermissions(user, "SAVED_SEARCH", updated),
      await ownerName(user.tenant_id, updated.owner_id)
    )
  )
})

router.delete("/:id", requirePermission("saved_searches.write"), async (req, res) => {
  const user = req.user!
  const doc = await loadSavedSearch(String(req.params.id), user.tenant_id)
  await assertPermission(user, "SAVED_SEARCH", doc, "DELETE")
  const db = await getDb()
  await db.collection<SavedSearchDoc>("saved_searches").deleteOne({ _id: doc._id })
  await db
    .collection("resource_permissions")
    .deleteMany({ tenant_id: user.tenant_id, resource_type: "SAVED_SEARCH", resource_id: doc._id })
  await recordAuditForRequest(req, "SAVED_SEARCH_DELETE", {
    type: "SAVED_SEARCH",
    id: doc._id,
    name: doc.name,
  })
  res.json({ ok: true })
})

router.get("/:id/permissions", requirePermission("saved_searches.read"), async (req, res) => {
  const user = req.user!
  const doc = await loadSavedSearch(String(req.params.id), user.tenant_id)
  await assertPermission(user, "SAVED_SEARCH", doc, "MANAGE_ACCESS")
  res.json({
    owner_id: doc.owner_id,
    owner_name: await ownerName(user.tenant_id, doc.owner_id),
    visibility: doc.visibility,
    grants: await listGrants(user.tenant_id, "SAVED_SEARCH", doc._id),
  })
})

router.put("/:id/permissions", requirePermission("saved_searches.read"), async (req, res) => {
  const user = req.user!
  const doc = await loadSavedSearch(String(req.params.id), user.tenant_id)
  await assertPermission(user, "SAVED_SEARCH", doc, "MANAGE_ACCESS")
  const body = updatePermissionsSchema.parse(req.body)
  await replaceGrants(user, "SAVED_SEARCH", doc, body.grants)
  if (body.visibility) {
    const db = await getDb()
    await db
      .collection<SavedSearchDoc>("saved_searches")
      .updateOne(
        { _id: doc._id },
        { $set: { visibility: body.visibility, updated_at: new Date().toISOString() } }
      )
  }
  await recordAuditForRequest(
    req,
    "SAVED_SEARCH_PERMISSIONS_UPDATE",
    { type: "SAVED_SEARCH", id: doc._id, name: doc.name },
    { grants: body.grants, visibility: body.visibility }
  )
  res.json({
    owner_id: doc.owner_id,
    owner_name: await ownerName(user.tenant_id, doc.owner_id),
    visibility: body.visibility ?? doc.visibility,
    grants: await listGrants(user.tenant_id, "SAVED_SEARCH", doc._id),
  })
})

export { router as savedSearchesRouter }
