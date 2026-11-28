import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { clickhouse } from "../db/clickhouse.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toRetentionPolicyDto } from "../lib/dto.js"
import { badRequest, notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { retentionPolicyInputSchema } from "../schemas.js"
import type { RetentionPolicyDoc } from "../types.js"

const router = Router()

router.use(authenticate, requirePermission("retention.manage"))

async function currentTtl(): Promise<string | null> {
  const result = await clickhouse.query({
    query:
      "SELECT engine_full FROM system.tables WHERE database = currentDatabase() AND name = 'logs'",
    format: "JSONEachRow",
  })
  const rows = await result.json<{ engine_full: string }>()
  const engine = rows[0]?.engine_full ?? ""
  const match = /TTL\s+(.+?)(?:\s+SETTINGS|$)/.exec(engine)
  return match?.[1]?.trim() ?? null
}

router.get("/", async (req, res) => {
  const db = await getDb()
  const items = await db
    .collection<RetentionPolicyDoc>("retention_policies")
    .find({ tenant_id: req.user!.tenant_id })
    .sort({ is_default: -1, days: 1 })
    .toArray()
  res.json({ items: items.map(toRetentionPolicyDto), table_ttl: await currentTtl() })
})

router.post("/", async (req, res) => {
  const body = retentionPolicyInputSchema.parse(req.body)
  if (body.table !== "logs") throw badRequest('Only the "logs" table is supported')
  const db = await getDb()
  const doc: RetentionPolicyDoc = {
    _id: newId("retention"),
    tenant_id: req.user!.tenant_id,
    name: body.name,
    scope: body.scope,
    table: body.table,
    days: body.days,
    is_default: body.is_default,
    created_at: new Date().toISOString(),
  }
  if (doc.is_default) {
    await db
      .collection<RetentionPolicyDoc>("retention_policies")
      .updateMany({ tenant_id: req.user!.tenant_id }, { $set: { is_default: false } })
  }
  await db.collection<RetentionPolicyDoc>("retention_policies").insertOne(doc)
  await recordAuditForRequest(req, "RETENTION_CREATE", {
    type: "RETENTION",
    id: doc._id,
    name: doc.name,
  })
  res.status(201).json(toRetentionPolicyDto(doc))
})

router.put("/:id", async (req, res) => {
  const body = retentionPolicyInputSchema.partial().parse(req.body)
  const db = await getDb()
  const doc = await db
    .collection<RetentionPolicyDoc>("retention_policies")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!doc) throw notFound("Retention policy not found")
  if (body.table && body.table !== "logs") throw badRequest('Only the "logs" table is supported')

  const update: Partial<RetentionPolicyDoc> = {}
  if (body.name !== undefined) update.name = body.name
  if (body.scope !== undefined) update.scope = body.scope
  if (body.table !== undefined) update.table = body.table
  if (body.days !== undefined) update.days = body.days
  if (body.is_default !== undefined) update.is_default = body.is_default
  if (update.is_default) {
    await db
      .collection<RetentionPolicyDoc>("retention_policies")
      .updateMany({ tenant_id: req.user!.tenant_id }, { $set: { is_default: false } })
  }
  await db.collection<RetentionPolicyDoc>("retention_policies").updateOne({ _id: doc._id }, { $set: update })
  await recordAuditForRequest(req, "RETENTION_UPDATE", {
    type: "RETENTION",
    id: doc._id,
    name: update.name ?? doc.name,
  })
  const updated = await db.collection<RetentionPolicyDoc>("retention_policies").findOne({ _id: doc._id })
  if (!updated) throw notFound("Retention policy not found")
  res.json(toRetentionPolicyDto(updated))
})

router.delete("/:id", async (req, res) => {
  const db = await getDb()
  const doc = await db
    .collection<RetentionPolicyDoc>("retention_policies")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!doc) throw notFound("Retention policy not found")
  await db.collection<RetentionPolicyDoc>("retention_policies").deleteOne({ _id: doc._id })
  await recordAuditForRequest(req, "RETENTION_DELETE", {
    type: "RETENTION",
    id: doc._id,
    name: doc.name,
  })
  res.json({ ok: true })
})

router.post("/:id/apply", async (req, res) => {
  const db = await getDb()
  const doc = await db
    .collection<RetentionPolicyDoc>("retention_policies")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!doc) throw notFound("Retention policy not found")

  if (doc.scope === "TABLE") {
    await clickhouse.command({
      query: `ALTER TABLE logs MODIFY TTL toDateTime(timestamp) + INTERVAL ${doc.days} DAY`,
    })
  } else {
    await clickhouse.command({
      query: `ALTER TABLE logs DELETE WHERE tenant_id = {tenant:String} AND timestamp < now() - INTERVAL ${doc.days} DAY`,
      query_params: { tenant: req.user!.tenant_id },
    })
  }
  await recordAuditForRequest(
    req,
    "RETENTION_APPLY",
    { type: "RETENTION", id: doc._id, name: doc.name },
    { scope: doc.scope, days: doc.days }
  )
  res.json({ ok: true, table_ttl: await currentTtl() })
})

export { router as retentionRouter }
