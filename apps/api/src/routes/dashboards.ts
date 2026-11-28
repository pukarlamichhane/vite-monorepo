import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toDashboardDto, toVisualizationDto } from "../lib/dto.js"
import { badRequest, notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import type { GrantInput } from "../permissions/manage.js"
import { listGrants, ownerName, replaceGrants } from "../permissions/manage.js"
import {
  allResourcePermissions,
  assertPermission,
  attachPermissions,
  effectivePermissions,
} from "../permissions/resource.js"
import {
  createDashboardSchema,
  dashboardImportSchema,
  updateDashboardSchema,
  updatePermissionsSchema,
} from "../schemas.js"
import type { DashboardDoc, UserDoc, VisualizationDoc } from "../types.js"

const router = Router()

router.use(authenticate)

async function loadDashboard(id: string, tenantId: string): Promise<DashboardDoc> {
  const db = await getDb()
  const doc = await db
    .collection<DashboardDoc>("dashboards")
    .findOne({ _id: id, tenant_id: tenantId })
  if (!doc) throw notFound("Dashboard not found")
  return doc
}

function mergeGrants(existing: GrantInput[], incoming: GrantInput[]): GrantInput[] {
  const merged = new Map<string, GrantInput>()
  for (const grant of [...existing, ...incoming]) {
    const key = `${grant.subject_type}:${grant.subject_id}`
    const current = merged.get(key)
    if (current) {
      current.permissions = [...new Set([...current.permissions, ...grant.permissions])]
    } else {
      merged.set(key, {
        subject_type: grant.subject_type,
        subject_id: grant.subject_id,
        permissions: [...grant.permissions],
      })
    }
  }
  return [...merged.values()]
}

router.get("/", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const scope = String(req.query.scope ?? "all")
  const db = await getDb()
  const docs = await db
    .collection<DashboardDoc>("dashboards")
    .find({ tenant_id: user.tenant_id })
    .sort({ updated_at: -1 })
    .toArray()

  const ownerIds = [...new Set(docs.map((doc) => doc.owner_id))]
  const owners = await db
    .collection<UserDoc>("users")
    .find({ _id: { $in: ownerIds } }, { projection: { _id: 1, name: 1 } })
    .toArray()
  const ownerNames = new Map(owners.map((owner) => [owner._id, owner.name]))

  const dtos = await attachPermissions(user, "DASHBOARD", docs, (doc) =>
    toDashboardDto(doc, [], ownerNames.get(doc.owner_id))
  )

  const items = dtos.filter((dto) => {
    if (!dto.permissions.includes("VIEW")) return false
    if (scope === "mine") return dto.owner_id === user.id
    if (scope === "shared") return dto.owner_id !== user.id
    return true
  })

  res.json({ items })
})

router.post("/", requirePermission("dashboards.create"), async (req, res) => {
  const body = createDashboardSchema.parse(req.body)
  const now = new Date().toISOString()
  const doc: DashboardDoc = {
    _id: newId("dash"),
    tenant_id: req.user!.tenant_id,
    owner_id: req.user!.id,
    name: body.name,
    description: body.description,
    visibility: body.visibility,
    visualization_ids: [],
    layout: [],
    time_range: body.time_range,
    refresh_interval: body.refresh_interval,
    created_at: now,
    updated_at: now,
  }
  const db = await getDb()
  await db.collection<DashboardDoc>("dashboards").insertOne(doc)
  await recordAuditForRequest(req, "DASHBOARD_CREATE", {
    type: "DASHBOARD",
    id: doc._id,
    name: doc.name,
  })
  res.status(201).json(toDashboardDto(doc, allResourcePermissions(), req.user!.name))
})

router.post("/import", requirePermission("dashboards.import"), async (req, res) => {
  const user = req.user!
  const body = dashboardImportSchema.parse(req.body)
  const db = await getDb()
  const now = new Date().toISOString()

  const visualizations: VisualizationDoc[] = body.visualizations.map((item) => ({
    _id: newId("viz"),
    tenant_id: user.tenant_id,
    name: item.name,
    description: item.description,
    type: item.type,
    owner_id: user.id,
    visibility: item.visibility ?? "PRIVATE",
    config: item.config,
    style: item.style ?? {},
    markdown: item.markdown,
    created_at: now,
    updated_at: now,
  }))

  const idMap = new Map<string, string>()
  body.visualizations.forEach((item, index) => {
    const created = visualizations[index]
    if (!created) return
    if (item.id) idMap.set(item.id, created._id)
    idMap.set(String(index), created._id)
  })

  const layout = body.dashboard.layout
    .map((item) => {
      const mappedId = idMap.get(item.visualization_id)
      if (!mappedId) return null
      return { ...item, visualization_id: mappedId }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  const dashboard: DashboardDoc = {
    _id: newId("dash"),
    tenant_id: user.tenant_id,
    owner_id: user.id,
    name: body.dashboard.name,
    description: body.dashboard.description,
    visibility: "PRIVATE",
    visualization_ids: [...new Set(layout.map((item) => item.visualization_id))],
    layout,
    time_range: body.dashboard.time_range,
    refresh_interval: body.dashboard.refresh_interval,
    created_at: now,
    updated_at: now,
  }

  if (visualizations.length > 0) {
    await db.collection<VisualizationDoc>("visualizations").insertMany(visualizations)
  }
  await db.collection<DashboardDoc>("dashboards").insertOne(dashboard)
  await recordAuditForRequest(req, "DASHBOARD_IMPORT", {
    type: "DASHBOARD",
    id: dashboard._id,
    name: dashboard.name,
  })
  res.status(201).json(toDashboardDto(dashboard, allResourcePermissions(), user.name))
})

router.get("/:id", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "VIEW")
  const permissions = await effectivePermissions(user, "DASHBOARD", dashboard)
  const db = await getDb()
  const visualizations = await db
    .collection<VisualizationDoc>("visualizations")
    .find({ tenant_id: user.tenant_id, _id: { $in: dashboard.visualization_ids } })
    .toArray()
  const byId = new Map(visualizations.map((viz) => [viz._id, viz]))
  const ordered = dashboard.visualization_ids
    .map((id) => byId.get(id))
    .filter((viz): viz is VisualizationDoc => viz !== undefined)

  res.json({
    ...toDashboardDto(dashboard, permissions, await ownerName(user.tenant_id, dashboard.owner_id)),
    visualizations: ordered.map((viz) => toVisualizationDto(viz)),
  })
})

router.put("/:id", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const body = updateDashboardSchema.parse(req.body)
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "EDIT")

  const db = await getDb()
  let visualizationIds = body.visualization_ids ?? dashboard.visualization_ids
  if (body.layout) {
    visualizationIds = [...new Set(body.layout.map((item) => item.visualization_id))]
  }
  if (visualizationIds.length > 0) {
    const count = await db.collection<VisualizationDoc>("visualizations").countDocuments({
      tenant_id: user.tenant_id,
      _id: { $in: visualizationIds },
    })
    if (count !== visualizationIds.length) {
      throw badRequest("One or more visualizations were not found")
    }
  }

  const update: Partial<DashboardDoc> = {
    visualization_ids: visualizationIds,
    updated_at: new Date().toISOString(),
  }
  if (body.name !== undefined) update.name = body.name
  if (body.description !== undefined) update.description = body.description
  if (body.visibility !== undefined) update.visibility = body.visibility
  if (body.time_range !== undefined) update.time_range = body.time_range
  if (body.refresh_interval !== undefined) update.refresh_interval = body.refresh_interval
  if (body.layout !== undefined) update.layout = body.layout

  await db
    .collection<DashboardDoc>("dashboards")
    .updateOne({ _id: dashboard._id }, { $set: update })
  await recordAuditForRequest(req, "DASHBOARD_UPDATE", {
    type: "DASHBOARD",
    id: dashboard._id,
    name: update.name ?? dashboard.name,
  })

  const updated = await loadDashboard(dashboard._id, user.tenant_id)
  const permissions = await effectivePermissions(user, "DASHBOARD", updated)
  res.json(toDashboardDto(updated, permissions, await ownerName(user.tenant_id, updated.owner_id)))
})

router.delete("/:id", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "DELETE")
  const db = await getDb()
  await db.collection<DashboardDoc>("dashboards").deleteOne({ _id: dashboard._id })
  await db
    .collection("resource_permissions")
    .deleteMany({ tenant_id: user.tenant_id, resource_type: "DASHBOARD", resource_id: dashboard._id })
  await recordAuditForRequest(req, "DASHBOARD_DELETE", {
    type: "DASHBOARD",
    id: dashboard._id,
    name: dashboard.name,
  })
  res.json({ ok: true })
})

router.post("/:id/duplicate", requirePermission("dashboards.create"), async (req, res) => {
  const user = req.user!
  const source = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", source, "VIEW")
  const now = new Date().toISOString()
  const copy: DashboardDoc = {
    ...source,
    _id: newId("dash"),
    owner_id: user.id,
    name: `${source.name} (copy)`.slice(0, 120),
    visibility: "PRIVATE",
    created_at: now,
    updated_at: now,
  }
  const db = await getDb()
  await db.collection<DashboardDoc>("dashboards").insertOne(copy)
  await recordAuditForRequest(req, "DASHBOARD_DUPLICATE", {
    type: "DASHBOARD",
    id: copy._id,
    name: copy.name,
  })
  res.status(201).json(toDashboardDto(copy, allResourcePermissions(), user.name))
})

router.post("/:id/share", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "SHARE")
  const body = updatePermissionsSchema.parse(req.body)
  const existing = await listGrants(user.tenant_id, "DASHBOARD", dashboard._id)
  const merged = mergeGrants(
    existing.map((grant) => ({
      subject_type: grant.subject_type,
      subject_id: grant.subject_id,
      permissions: grant.permissions,
    })),
    body.grants
  )
  await replaceGrants(user, "DASHBOARD", dashboard, merged)

  if (body.visibility) {
    const db = await getDb()
    await db
      .collection<DashboardDoc>("dashboards")
      .updateOne(
        { _id: dashboard._id },
        { $set: { visibility: body.visibility, updated_at: new Date().toISOString() } }
      )
  }
  await recordAuditForRequest(
    req,
    "DASHBOARD_SHARE",
    { type: "DASHBOARD", id: dashboard._id, name: dashboard.name },
    { grants: body.grants, visibility: body.visibility }
  )
  res.json({ grants: await listGrants(user.tenant_id, "DASHBOARD", dashboard._id) })
})

router.get("/:id/permissions", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "MANAGE_ACCESS")
  res.json({
    owner_id: dashboard.owner_id,
    owner_name: await ownerName(user.tenant_id, dashboard.owner_id),
    visibility: dashboard.visibility,
    grants: await listGrants(user.tenant_id, "DASHBOARD", dashboard._id),
  })
})

router.put("/:id/permissions", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "MANAGE_ACCESS")
  const body = updatePermissionsSchema.parse(req.body)
  await replaceGrants(user, "DASHBOARD", dashboard, body.grants)
  if (body.visibility) {
    const db = await getDb()
    await db
      .collection<DashboardDoc>("dashboards")
      .updateOne(
        { _id: dashboard._id },
        { $set: { visibility: body.visibility, updated_at: new Date().toISOString() } }
      )
  }
  await recordAuditForRequest(
    req,
    "DASHBOARD_PERMISSIONS_UPDATE",
    { type: "DASHBOARD", id: dashboard._id, name: dashboard.name },
    { grants: body.grants, visibility: body.visibility }
  )
  res.json({
    owner_id: dashboard.owner_id,
    owner_name: await ownerName(user.tenant_id, dashboard.owner_id),
    visibility: body.visibility ?? dashboard.visibility,
    grants: await listGrants(user.tenant_id, "DASHBOARD", dashboard._id),
  })
})

router.get("/:id/export", requirePermission("dashboards.export"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "VIEW")
  const db = await getDb()
  const visualizations = await db
    .collection<VisualizationDoc>("visualizations")
    .find({ tenant_id: user.tenant_id, _id: { $in: dashboard.visualization_ids } })
    .toArray()

  await recordAuditForRequest(req, "DASHBOARD_EXPORT", {
    type: "DASHBOARD",
    id: dashboard._id,
    name: dashboard.name,
  })

  const payload = {
    version: 1,
    exported_at: new Date().toISOString(),
    dashboard: {
      name: dashboard.name,
      description: dashboard.description,
      time_range: dashboard.time_range,
      refresh_interval: dashboard.refresh_interval,
      layout: dashboard.layout,
    },
    visualizations: visualizations.map((viz) => ({
      id: viz._id,
      name: viz.name,
      description: viz.description,
      type: viz.type,
      visibility: viz.visibility,
      config: viz.config,
      style: viz.style,
      markdown: viz.markdown,
    })),
  }
  res.setHeader("Content-Disposition", `attachment; filename="${dashboard.name}.json"`)
  res.json(payload)
})

router.post("/:id/panels", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "EDIT")
  const body = req.body as { visualization_id?: string }
  if (!body.visualization_id) throw badRequest("visualization_id is required")
  const db = await getDb()
  const viz = await db
    .collection<VisualizationDoc>("visualizations")
    .findOne({ _id: body.visualization_id, tenant_id: user.tenant_id })
  if (!viz) throw notFound("Visualization not found")
  if (dashboard.visualization_ids.includes(viz._id)) {
    throw badRequest("Visualization is already on this dashboard")
  }
  const bottom = dashboard.layout.reduce((max, item) => Math.max(max, item.y + item.h), 0)
  const layout = [
    ...dashboard.layout,
    { visualization_id: viz._id, x: 0, y: bottom, w: 6, h: 4 },
  ]
  await db.collection<DashboardDoc>("dashboards").updateOne(
    { _id: dashboard._id },
    {
      $set: {
        layout,
        visualization_ids: [...dashboard.visualization_ids, viz._id],
        updated_at: new Date().toISOString(),
      },
    }
  )
  await recordAuditForRequest(req, "DASHBOARD_PANEL_ADD", {
    type: "DASHBOARD",
    id: dashboard._id,
    name: dashboard.name,
  })
  res.json({ ok: true })
})

router.delete("/:id/panels/:visualizationId", requirePermission("dashboards.read"), async (req, res) => {
  const user = req.user!
  const dashboard = await loadDashboard(String(req.params.id), user.tenant_id)
  await assertPermission(user, "DASHBOARD", dashboard, "EDIT")
  const vizId = req.params.visualizationId
  const db = await getDb()
  await db.collection<DashboardDoc>("dashboards").updateOne(
    { _id: dashboard._id },
    {
      $set: {
        layout: dashboard.layout.filter((item) => item.visualization_id !== vizId),
        visualization_ids: dashboard.visualization_ids.filter((id) => id !== vizId),
        updated_at: new Date().toISOString(),
      },
    }
  )
  await recordAuditForRequest(req, "DASHBOARD_PANEL_REMOVE", {
    type: "DASHBOARD",
    id: dashboard._id,
    name: dashboard.name,
  })
  res.json({ ok: true })
})

export { router as dashboardsRouter }
