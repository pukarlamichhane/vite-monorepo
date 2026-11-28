import { Router } from "express"

import {
  EventPermissions,
  IncidentPermissions,
  IocPermissions,
  TaskPermissions,
  incidentAssigneesSchema,
  incidentCloseSchema,
  incidentCreateSchema,
  incidentListSchema,
  incidentMergeSchema,
  incidentProgressSchema,
  incidentReopenSchema,
  incidentUpdateSchema,
  iocCreateSchema,
  taskCreateSchema,
  type Permission,
} from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { recordAudit } from "../lib/audit.js"
import { badRequest, notFound } from "../lib/errors.js"
import { assertCan } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

const listInclude = {
  _count: { select: { tasks: true, iocs: true, events: true } },
  template: { select: { id: true, title: true, prefix: true } },
} satisfies Prisma.IncidentInclude

const detailInclude = {
  template: { select: { id: true, title: true, prefix: true } },
  tasks: {
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      soarStatus: true,
      iocType: true,
      automatePlaybooks: true,
      assignee: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { taskLogs: true, playbookRuns: true } },
    },
  },
  iocs: { orderBy: { createdAt: "desc" } },
  events: { orderBy: { eventTime: "desc" }, take: 50 },
  playbookRuns: {
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { task: { select: { id: true, title: true } } },
  },
  _count: { select: { tasks: true, iocs: true, events: true } },
} satisfies Prisma.IncidentInclude

async function loadIncident(user: SoarUser, id: string, include?: Prisma.IncidentInclude) {
  const incident = await prisma.incident.findFirst({
    where: { id, client: user.client },
    include,
  })
  if (!incident) throw notFound("Incident not found")
  return incident
}

function assertIncident(
  user: SoarUser,
  incident: { createdBy: string; assignee: string[] },
  permission: Permission
) {
  assertCan(user, incident, permission)
}

router.get("/stats", async (req, res) => {
  const user = requireUser(req)
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const [bySeverity, byStatus, runningTasks, eventsToday, recentIncidents, recentRuns] =
    await Promise.all([
      prisma.incident.groupBy({
        by: ["severity"],
        where: { client: user.client },
        _count: { _all: true },
      }),
      prisma.incident.groupBy({
        by: ["status"],
        where: { client: user.client },
        _count: { _all: true },
      }),
      prisma.task.count({
        where: { client: user.client, soarStatus: { in: ["running", "waiting"] } },
      }),
      prisma.event.count({
        where: { client: user.client, eventTime: { gte: today } },
      }),
      prisma.incident.findMany({
        where: { client: user.client },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: {
          id: true,
          title: true,
          severity: true,
          tlp: true,
          status: true,
          progressStatus: true,
          updatedAt: true,
          alertSource: true,
          _count: { select: { tasks: true, iocs: true } },
        },
      }),
      prisma.playbookRun.findMany({
        where: { client: user.client },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { task: { select: { id: true, title: true } } },
      }),
    ])

  res.json({
    severity: bySeverity,
    status: byStatus,
    kpis: {
      open: byStatus
        .filter((row) => row.status === "open")
        .reduce((sum, row) => sum + row._count._all, 0),
      critical: bySeverity
        .filter((row) => row.severity === "critical")
        .reduce((sum, row) => sum + row._count._all, 0),
      runningTasks,
      eventsToday,
    },
    recentIncidents,
    recentRuns,
  })
})

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const params = incidentListSchema.parse(req.query)

  const where: Prisma.IncidentWhereInput = { client: user.client }
  if (params.scope === "mine") where.createdBy = user.id
  if (params.scope === "assigned") where.assignee = { has: user.id }
  if (params.status) where.status = params.status
  if (params.severity) where.severity = params.severity
  if (params.tlp) where.tlp = params.tlp
  if (params.search) {
    where.OR = [
      { title: { contains: params.search, mode: "insensitive" } },
      { description: { contains: params.search, mode: "insensitive" } },
      { alertSource: { contains: params.search, mode: "insensitive" } },
      { alertKey: { contains: params.search, mode: "insensitive" } },
    ]
  }

  const [items, total] = await prisma.$transaction([
    prisma.incident.findMany({
      where,
      include: listInclude,
      orderBy: { updatedAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
    prisma.incident.count({ where }),
  ])

  res.json({ items, total, page: params.page, limit: params.limit })
})

router.post("/", async (req, res) => {
  const user = requireUser(req)
  const input = incidentCreateSchema.parse(req.body)
  assertCan(user, null, IncidentPermissions.Create)

  const template = input.templateId
    ? await prisma.template.findFirst({
        where: { id: input.templateId, client: user.client, status: "active" },
        include: { templateTasks: true },
      })
    : null
  if (input.templateId && !template) throw badRequest("Template not found")

  const incident = await prisma.incident.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      title: input.title,
      description: input.description,
      alertKey: input.alertKey ?? null,
      status: input.status,
      progressStatus: input.progressStatus,
      attackVector: input.attackVector,
      alertSource: input.alertSource,
      assignee: input.assignee,
      tlp: input.tlp,
      severity: input.severity,
      isAlert: input.isAlert,
      type: input.type,
      category: input.category,
      subcategory: input.subcategory,
      emailRecipients: input.emailRecipients,
      mergedCases: [],
      templateId: template?.id ?? null,
      tasks: template
        ? {
            create: template.templateTasks.map((task) => ({
              client: user.client,
              createdBy: user.id,
              updatedBy: user.id,
              title: task.title,
              description: task.description,
              iocType: task.iocType,
              playbook: task.playbook as unknown as Prisma.InputJsonValue[],
              automatePlaybooks: task.automatePlaybooks ?? false,
              assignee: input.assignee,
            })),
          }
        : undefined,
    },
    include: detailInclude,
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: `Incident created: ${incident.title}`,
    description: template
      ? `Created from template “${template.title}” with ${template.templateTasks.length} task(s)`
      : "Incident created manually",
    action: "incident.created",
    type: "incident",
    severity: incident.severity,
    changes: { templateId: template?.id ?? null },
  })

  res.status(201).json(incident)
})

router.get("/:id", async (req, res) => {
  const user = requireUser(req)
  const incident = await loadIncident(user, req.params.id, detailInclude)
  assertIncident(user, incident, IncidentPermissions.Read)
  res.json(incident)
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadIncident(user, req.params.id)
  assertIncident(user, existing, IncidentPermissions.Update)
  const input = incidentUpdateSchema.parse(req.body)

  const incident = await prisma.incident.update({
    where: { id: existing.id },
    data: { ...input, updatedBy: user.id },
    include: detailInclude,
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: `Incident updated: ${incident.title}`,
    description: "Incident details were changed",
    action: "incident.updated",
    type: "incident",
    severity: incident.severity,
    changes: input,
  })

  res.json(incident)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadIncident(user, req.params.id)
  assertIncident(user, existing, IncidentPermissions.Delete)
  await prisma.incident.delete({ where: { id: existing.id } })
  await recordAudit({
    user,
    parentId: existing.id,
    mainId: existing.id,
    title: `Incident deleted: ${existing.title}`,
    description: "Incident and its tasks were deleted",
    action: "incident.deleted",
    type: "incident",
    severity: existing.severity,
  })
  res.status(204).end()
})

router.post("/:id/close", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadIncident(user, req.params.id)
  assertIncident(user, existing, IncidentPermissions.Close)
  const input = incidentCloseSchema.parse(req.body)

  const incident = await prisma.incident.update({
    where: { id: existing.id },
    data: {
      status: "closed",
      progressStatus: "resolved",
      closeReason: input.closeReason,
      closeNote: input.closeNote ?? null,
      closedAt: new Date(),
      closedBy: user.id,
      updatedBy: user.id,
    },
    include: detailInclude,
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: `Incident closed: ${incident.title}`,
    description: input.closeReason,
    action: "incident.closed",
    type: "incident",
    severity: incident.severity,
    changes: input,
  })
  res.json(incident)
})

router.post("/:id/reopen", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadIncident(user, req.params.id)
  assertIncident(user, existing, IncidentPermissions.Reopen)
  const input = incidentReopenSchema.parse(req.body)

  const incident = await prisma.incident.update({
    where: { id: existing.id },
    data: {
      status: "open",
      progressStatus: "inProgress",
      closedAt: null,
      closedBy: null,
      closeReason: null,
      closeNote: null,
      updatedBy: user.id,
    },
    include: detailInclude,
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: `Incident reopened: ${incident.title}`,
    description: input.note ?? "Incident reopened",
    action: "incident.reopened",
    type: "incident",
    severity: incident.severity,
  })
  res.json(incident)
})

router.patch("/:id/progress", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadIncident(user, req.params.id)
  assertIncident(user, existing, IncidentPermissions.UpdateProgressStatus)
  const input = incidentProgressSchema.parse(req.body)

  const incident = await prisma.incident.update({
    where: { id: existing.id },
    data: { progressStatus: input.progressStatus, updatedBy: user.id },
    include: detailInclude,
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: `Progress set to ${input.progressStatus}`,
    description: `Incident moved from ${existing.progressStatus} to ${input.progressStatus}`,
    action: "incident.progress",
    type: "incident",
    severity: incident.severity,
    changes: { from: existing.progressStatus, to: input.progressStatus },
  })
  res.json(incident)
})

router.patch("/:id/assignees", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadIncident(user, req.params.id)
  assertIncident(user, existing, IncidentPermissions.UpdateAssignee)
  const input = incidentAssigneesSchema.parse(req.body)

  const incident = await prisma.incident.update({
    where: { id: existing.id },
    data: { assignee: input.assignee, updatedBy: user.id },
    include: detailInclude,
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: "Assignees updated",
    description: `${input.assignee.length} analyst(s) assigned`,
    action: "incident.assignees",
    type: "incident",
    severity: incident.severity,
    changes: { assignee: input.assignee },
  })
  res.json(incident)
})

router.post("/:id/merge", async (req, res) => {
  const user = requireUser(req)
  const source = await loadIncident(user, req.params.id)
  assertIncident(user, source, IncidentPermissions.Merge)
  const input = incidentMergeSchema.parse(req.body)

  const targets = await prisma.incident.findMany({
    where: { id: { in: input.mergeIds }, client: user.client },
  })
  if (targets.length !== new Set(input.mergeIds).size) throw badRequest("One or more incidents do not exist")

  const mergedCases = [
    ...(source.mergedCases as Prisma.JsonArray),
    ...targets.map((target) => ({
      id: target.id,
      title: target.title,
      severity: target.severity,
      mergedAt: new Date().toISOString(),
    })),
  ] as Prisma.InputJsonValue[]

  const incident = await prisma.$transaction(async (tx) => {
    const updated = await tx.incident.update({
      where: { id: source.id },
      data: {
        isMerged: true,
        mergedCases,
        updatedBy: user.id,
        closeReason: input.closeReason ?? null,
      },
      include: detailInclude,
    })
    await tx.incident.updateMany({
      where: { id: { in: targets.map((target) => target.id) } },
      data: {
        status: "archived",
        isMerged: true,
        closeReason: "merged",
        closeNote: `Merged into ${source.id}`,
        closedAt: new Date(),
        closedBy: user.id,
        updatedBy: user.id,
      },
    })
    return updated
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: "Incidents merged",
    description: `${targets.length} incident(s) merged into this case`,
    action: "incident.merged",
    type: "incident",
    severity: incident.severity,
    changes: { mergedIds: targets.map((target) => target.id) },
  })

  res.json(incident)
})

router.get("/:id/audit", async (req, res) => {
  const user = requireUser(req)
  const incident = await loadIncident(user, req.params.id)
  assertIncident(user, incident, IncidentPermissions.Read)
  const items = await prisma.auditLog.findMany({
    where: {
      client: user.client,
      OR: [{ parentId: incident.id }, { mainId: incident.id }],
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  })
  res.json({ items })
})

router.get("/:id/tasks", async (req, res) => {
  const user = requireUser(req)
  const incident = await loadIncident(user, req.params.id)
  assertIncident(user, incident, TaskPermissions.Read)
  const items = await prisma.task.findMany({
    where: { incidentid: incident.id, client: user.client },
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { taskLogs: true, playbookRuns: true } } },
  })
  res.json({ items })
})

router.post("/:id/tasks", async (req, res) => {
  const user = requireUser(req)
  const incident = await loadIncident(user, req.params.id)
  assertIncident(user, incident, TaskPermissions.Create)
  const input = taskCreateSchema.parse(req.body)

  const task = await prisma.task.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      title: input.title,
      description: input.description,
      status: input.status,
      iocType: input.iocType ?? null,
      playbook: input.playbook ? [input.playbook as unknown as Prisma.InputJsonValue] : [],
      automatePlaybooks: input.automatePlaybooks,
      assignee: input.assignee,
      incidentid: incident.id,
    },
    include: { _count: { select: { taskLogs: true, playbookRuns: true } } },
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: task.id,
    title: `Task created: ${task.title}`,
    description: "Task added to the incident",
    action: "task.created",
    type: "task",
    severity: incident.severity,
  })
  res.status(201).json(task)
})

router.get("/:id/iocs", async (req, res) => {
  const user = requireUser(req)
  const incident = await loadIncident(user, req.params.id)
  assertIncident(user, incident, IocPermissions.Read)
  const items = await prisma.ioc.findMany({
    where: { incidentid: incident.id, client: user.client },
    orderBy: { createdAt: "desc" },
  })
  res.json({ items })
})

router.post("/:id/iocs", async (req, res) => {
  const user = requireUser(req)
  const incident = await loadIncident(user, req.params.id)
  assertIncident(user, incident, IocPermissions.Create)
  const input = iocCreateSchema.parse(req.body)

  const ioc = await prisma.ioc.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      title: input.title,
      description: input.description,
      iocType: input.iocType,
      value: input.value,
      isIoc: input.isIoc,
      hasBeenSigned: input.hasBeenSigned,
      tags: input.tags,
      status: input.status,
      incidentid: incident.id,
    },
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: ioc.id,
    title: `IOC added: ${ioc.title}`,
    description: `${ioc.iocType} indicator with ${ioc.value.length} value(s)`,
    action: "ioc.created",
    type: "ioc",
    severity: incident.severity,
    changes: { value: ioc.value, iocType: ioc.iocType },
  })
  res.status(201).json(ioc)
})

router.get("/:id/events", async (req, res) => {
  const user = requireUser(req)
  const incident = await loadIncident(user, req.params.id)
  assertIncident(user, incident, EventPermissions.Read)
  const items = await prisma.event.findMany({
    where: { incidentId: incident.id, client: user.client },
    orderBy: { eventTime: "desc" },
  })
  res.json({ items })
})

export { router as incidentsRouter }
