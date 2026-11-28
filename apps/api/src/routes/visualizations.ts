import { Router } from "express"
import { z } from "zod"

import { authenticate, requireAnyPermission, requirePermission } from "../auth/middleware.js"
import { clickhouse } from "../db/clickhouse.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toVisualizationDto } from "../lib/dto.js"
import { forbidden, notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import { getSettings } from "../lib/settings.js"
import { resolveTimeRange, type ResolvedTimeRange } from "../lib/time.js"
import {
  allResourcePermissions,
  assertPermission,
  attachPermissions,
  effectivePermissions,
} from "../permissions/resource.js"
import { listGrants, ownerName, replaceGrants } from "../permissions/manage.js"
import { buildVizQuery, normalizeRows, type VizRow } from "../query/visualizations.js"
import {
  updatePermissionsSchema,
  visualizationInputSchema,
  visualizationUpdateSchema,
  vizConfigSchema,
  vizQuerySchema,
} from "../schemas.js"
import type { DashboardDoc, UserDoc, VisualizationDoc, VizConfig } from "../types.js"

const router = Router()

router.use(authenticate)

async function loadVisualization(id: string, tenantId: string): Promise<VisualizationDoc> {
  const db = await getDb()
  const doc = await db
    .collection<VisualizationDoc>("visualizations")
    .findOne({ _id: id, tenant_id: tenantId })
  if (!doc) throw notFound("Visualization not found")
  return doc
}

async function executeViz(config: VizConfig, range: ResolvedTimeRange, tenantId: string) {
  const settings = await getSettings(tenantId)
  const built = buildVizQuery(config, {
    tenant_id: tenantId,
    from: range.from,
    to: range.to,
    fromMs: range.fromMs,
    toMs: range.toMs,
  })
  const started = Date.now()
  const result = await clickhouse.query({
    query: built.query,
    query_params: built.params,
    format: "JSONEachRow",
    clickhouse_settings: {
      output_format_json_quote_64bit_integers: 0,
      max_execution_time: settings.query_timeout_seconds,
    },
  })
  const rows = normalizeRows(await result.json<VizRow>())
  return {
    kind: built.kind,
    bucket_seconds: built.bucketSeconds,
    group_by: built.groupBy,
    rows,
    took_ms: Date.now() - started,
  }
}

router.get("/", requirePermission("visualizations.read"), async (req, res) => {
  const user = req.user!
  const scope = String(req.query.scope ?? "all")
  const db = await getDb()
  const docs = await db
    .collection<VisualizationDoc>("visualizations")
    .find({ tenant_id: user.tenant_id })
    .sort({ updated_at: -1 })
    .toArray()
  const ownerIds = [...new Set(docs.map((doc) => doc.owner_id))]
  const owners = await db
    .collection<UserDoc>("users")
    .find({ _id: { $in: ownerIds } }, { projection: { _id: 1, name: 1 } })
    .toArray()
  const ownerNames = new Map(owners.map((owner) => [owner._id, owner.name]))

  const dtos = await attachPermissions(user, "VISUALIZATION", docs, (doc) =>
    toVisualizationDto(doc, [], ownerNames.get(doc.owner_id))
  )
  const items = dtos.filter((dto) => {
    if (!dto.permissions.includes("VIEW")) return false
    if (scope === "mine") return dto.owner_id === user.id
    if (scope === "shared") return dto.owner_id !== user.id
    return true
  })
  res.json({ items })
})

router.post("/preview", requireAnyPermission("visualizations.read", "visualizations.create"), async (req, res) => {
  const body = z
    .object({
      config: vizConfigSchema,
      from: z.string().max(40).optional(),
      to: z.string().max(40).optional(),
    })
    .parse(req.body)
  const range = resolveTimeRange(body.from, body.to)
  res.json(await executeViz(body.config, range, req.user!.tenant_id))
})

router.post("/", requirePermission("visualizations.create"), async (req, res) => {
  const body = visualizationInputSchema.parse(req.body)
  const now = new Date().toISOString()
  const doc: VisualizationDoc = {
    _id: newId("viz"),
    tenant_id: req.user!.tenant_id,
    name: body.name,
    description: body.description,
    type: body.type,
    owner_id: req.user!.id,
    visibility: body.visibility,
    config: body.config,
    style: body.style,
    markdown: body.markdown,
    created_at: now,
    updated_at: now,
  }
  const db = await getDb()
  await db.collection<VisualizationDoc>("visualizations").insertOne(doc)
  await recordAuditForRequest(req, "VISUALIZATION_CREATE", {
    type: "VISUALIZATION",
    id: doc._id,
    name: doc.name,
  })
  res.status(201).json(toVisualizationDto(doc, allResourcePermissions(), req.user!.name))
})

router.get("/:id", requirePermission("visualizations.read"), async (req, res) => {
  const user = req.user!
  const viz = await loadVisualization(String(req.params.id), user.tenant_id)
  await assertPermission(user, "VISUALIZATION", viz, "VIEW")
  res.json(
    toVisualizationDto(
      viz,
      await effectivePermissions(user, "VISUALIZATION", viz),
      await ownerName(user.tenant_id, viz.owner_id)
    )
  )
})

router.put("/:id", requirePermission("visualizations.read"), async (req, res) => {
  const user = req.user!
  const body = visualizationUpdateSchema.parse(req.body)
  const viz = await loadVisualization(String(req.params.id), user.tenant_id)
  await assertPermission(user, "VISUALIZATION", viz, "EDIT")

  const update: Partial<VisualizationDoc> = { updated_at: new Date().toISOString() }
  if (body.name !== undefined) update.name = body.name
  if (body.description !== undefined) update.description = body.description
  if (body.type !== undefined) update.type = body.type
  if (body.visibility !== undefined) update.visibility = body.visibility
  if (body.config !== undefined) update.config = body.config
  if (body.style !== undefined) update.style = body.style
  if (body.markdown !== undefined) update.markdown = body.markdown

  const db = await getDb()
  await db
    .collection<VisualizationDoc>("visualizations")
    .updateOne({ _id: viz._id }, { $set: update })
  await recordAuditForRequest(req, "VISUALIZATION_UPDATE", {
    type: "VISUALIZATION",
    id: viz._id,
    name: update.name ?? viz.name,
  })
  const updated = await loadVisualization(viz._id, user.tenant_id)
  res.json(
    toVisualizationDto(
      updated,
      await effectivePermissions(user, "VISUALIZATION", updated),
      await ownerName(user.tenant_id, updated.owner_id)
    )
  )
})

router.delete("/:id", requirePermission("visualizations.read"), async (req, res) => {
  const user = req.user!
  const viz = await loadVisualization(String(req.params.id), user.tenant_id)
  await assertPermission(user, "VISUALIZATION", viz, "DELETE")
  const db = await getDb()
  await db.collection<VisualizationDoc>("visualizations").deleteOne({ _id: viz._id })
  await db
    .collection("resource_permissions")
    .deleteMany({ tenant_id: user.tenant_id, resource_type: "VISUALIZATION", resource_id: viz._id })
  const affected = await db
    .collection<DashboardDoc>("dashboards")
    .find({ tenant_id: user.tenant_id, visualization_ids: viz._id })
    .toArray()
  for (const dashboard of affected) {
    await db.collection<DashboardDoc>("dashboards").updateOne(
      { _id: dashboard._id },
      {
        $set: {
          visualization_ids: dashboard.visualization_ids.filter((id) => id !== viz._id),
          layout: dashboard.layout.filter((item) => item.visualization_id !== viz._id),
        },
      }
    )
  }
  await recordAuditForRequest(req, "VISUALIZATION_DELETE", {
    type: "VISUALIZATION",
    id: viz._id,
    name: viz.name,
  })
  res.json({ ok: true })
})

router.post("/:id/query", requirePermission("visualizations.read"), async (req, res) => {
  const user = req.user!
  const body = vizQuerySchema.parse(req.body)
  const viz = await loadVisualization(String(req.params.id), user.tenant_id)

  const permissions = await effectivePermissions(user, "VISUALIZATION", viz)
  if (!permissions.includes("VIEW")) {
    if (!body.dashboardId) throw forbidden("You do not have access to this visualization")
    const db = await getDb()
    const dashboard = await db
      .collection<DashboardDoc>("dashboards")
      .findOne({ _id: body.dashboardId, tenant_id: user.tenant_id })
    if (!dashboard) throw notFound("Dashboard not found")
    await assertPermission(user, "DASHBOARD", dashboard, "VIEW")
  }

  const range = resolveTimeRange(body.from, body.to)
  res.json(await executeViz(viz.config, range, user.tenant_id))
})

router.get("/:id/permissions", requirePermission("visualizations.read"), async (req, res) => {
  const user = req.user!
  const viz = await loadVisualization(String(req.params.id), user.tenant_id)
  await assertPermission(user, "VISUALIZATION", viz, "MANAGE_ACCESS")
  res.json({
    owner_id: viz.owner_id,
    owner_name: await ownerName(user.tenant_id, viz.owner_id),
    visibility: viz.visibility,
    grants: await listGrants(user.tenant_id, "VISUALIZATION", viz._id),
  })
})

router.put("/:id/permissions", requirePermission("visualizations.read"), async (req, res) => {
  const user = req.user!
  const viz = await loadVisualization(String(req.params.id), user.tenant_id)
  await assertPermission(user, "VISUALIZATION", viz, "MANAGE_ACCESS")
  const body = updatePermissionsSchema.parse(req.body)
  await replaceGrants(user, "VISUALIZATION", viz, body.grants)
  if (body.visibility) {
    const db = await getDb()
    await db
      .collection<VisualizationDoc>("visualizations")
      .updateOne(
        { _id: viz._id },
        { $set: { visibility: body.visibility, updated_at: new Date().toISOString() } }
      )
  }
  await recordAuditForRequest(
    req,
    "VISUALIZATION_PERMISSIONS_UPDATE",
    { type: "VISUALIZATION", id: viz._id, name: viz.name },
    { grants: body.grants, visibility: body.visibility }
  )
  res.json({
    owner_id: viz.owner_id,
    owner_name: await ownerName(user.tenant_id, viz.owner_id),
    visibility: body.visibility ?? viz.visibility,
    grants: await listGrants(user.tenant_id, "VISUALIZATION", viz._id),
  })
})

export { router as visualizationsRouter }
