import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { clickhouse } from "../db/clickhouse.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toDataSourceDto } from "../lib/dto.js"
import { badRequest, notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { dataSourceInputSchema } from "../schemas.js"
import type { DataSourceDoc } from "../types.js"

const router = Router()

router.use(authenticate, requirePermission("data_sources.manage"))

router.get("/", async (req, res) => {
  const db = await getDb()
  const items = await db
    .collection<DataSourceDoc>("data_sources")
    .find({ tenant_id: req.user!.tenant_id })
    .sort({ is_default: -1, name: 1 })
    .toArray()
  res.json({ items: items.map(toDataSourceDto) })
})

router.post("/", async (req, res) => {
  const body = dataSourceInputSchema.parse(req.body)
  const db = await getDb()
  const now = new Date().toISOString()
  const doc: DataSourceDoc = {
    _id: newId("ds"),
    tenant_id: req.user!.tenant_id,
    name: body.name,
    type: "clickhouse",
    host: body.host,
    port: body.port,
    database: body.database,
    username: body.username,
    is_default: body.is_default,
    status: "UNKNOWN",
    created_at: now,
  }
  if (doc.is_default) {
    await db
      .collection<DataSourceDoc>("data_sources")
      .updateMany({ tenant_id: req.user!.tenant_id }, { $set: { is_default: false } })
  }
  await db.collection<DataSourceDoc>("data_sources").insertOne(doc)
  await recordAuditForRequest(req, "DATA_SOURCE_CREATE", {
    type: "DATA_SOURCE",
    id: doc._id,
    name: doc.name,
  })
  res.status(201).json(toDataSourceDto(doc))
})

router.put("/:id", async (req, res) => {
  const body = dataSourceInputSchema.partial().parse(req.body)
  const db = await getDb()
  const doc = await db
    .collection<DataSourceDoc>("data_sources")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!doc) throw notFound("Data source not found")

  const update: Partial<DataSourceDoc> = {}
  if (body.name !== undefined) update.name = body.name
  if (body.host !== undefined) update.host = body.host
  if (body.port !== undefined) update.port = body.port
  if (body.database !== undefined) update.database = body.database
  if (body.username !== undefined) update.username = body.username
  if (body.is_default !== undefined) update.is_default = body.is_default
  if (update.is_default) {
    await db
      .collection<DataSourceDoc>("data_sources")
      .updateMany({ tenant_id: req.user!.tenant_id }, { $set: { is_default: false } })
  }
  await db.collection<DataSourceDoc>("data_sources").updateOne({ _id: doc._id }, { $set: update })
  await recordAuditForRequest(req, "DATA_SOURCE_UPDATE", {
    type: "DATA_SOURCE",
    id: doc._id,
    name: update.name ?? doc.name,
  })
  const updated = await db.collection<DataSourceDoc>("data_sources").findOne({ _id: doc._id })
  if (!updated) throw notFound("Data source not found")
  res.json(toDataSourceDto(updated))
})

router.delete("/:id", async (req, res) => {
  const db = await getDb()
  const doc = await db
    .collection<DataSourceDoc>("data_sources")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!doc) throw notFound("Data source not found")
  if (doc.is_default) throw badRequest("The default data source cannot be deleted")
  await db.collection<DataSourceDoc>("data_sources").deleteOne({ _id: doc._id })
  await recordAuditForRequest(req, "DATA_SOURCE_DELETE", {
    type: "DATA_SOURCE",
    id: doc._id,
    name: doc.name,
  })
  res.json({ ok: true })
})

router.post("/:id/test", async (req, res) => {
  const db = await getDb()
  const doc = await db
    .collection<DataSourceDoc>("data_sources")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!doc) throw notFound("Data source not found")

  const started = Date.now()
  try {
    const result = await clickhouse.query({
      query: "SELECT version() AS version",
      format: "JSONEachRow",
    })
    const rows = await result.json<{ version: string }>()
    await db
      .collection<DataSourceDoc>("data_sources")
      .updateOne({ _id: doc._id }, { $set: { status: "CONNECTED" } })
    res.json({
      ok: true,
      latency_ms: Date.now() - started,
      version: rows[0]?.version,
      status: "CONNECTED",
    })
  } catch (error) {
    await db
      .collection<DataSourceDoc>("data_sources")
      .updateOne({ _id: doc._id }, { $set: { status: "UNKNOWN" } })
    res.status(503).json({
      ok: false,
      latency_ms: Date.now() - started,
      status: "UNKNOWN",
      message: error instanceof Error ? error.message : "Connection failed",
    })
  }
})

export { router as dataSourcesRouter }
