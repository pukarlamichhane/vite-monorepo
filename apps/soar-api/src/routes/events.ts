import { Router } from "express"
import { z } from "zod"

import {
  AlertPermissions,
  EventPermissions,
  eventConvertSchema,
  eventCreateSchema,
  eventListSchema,
  eventLogCreateSchema,
  eventUpdateSchema,
  triageStatusSchema,
  type Permission,
} from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { recordAudit } from "../lib/audit.js"
import { notFound } from "../lib/errors.js"
import { assertCan } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

const eventInclude = {
  incident: { select: { id: true, title: true, severity: true } },
  eventLogs: { orderBy: { createdAt: "desc" } },
  _count: { select: { eventLogs: true } },
} satisfies Prisma.EventInclude

const triageSchema = z.object({ triageStatus: triageStatusSchema })

async function loadEvent(user: SoarUser, id: string) {
  const event = await prisma.event.findFirst({
    where: { id, client: user.client },
    include: eventInclude,
  })
  if (!event) throw notFound("Event not found")
  return event
}

function assertEvent(
  user: SoarUser,
  event: { createdBy: string; assignee: string[] },
  permission: Permission
) {
  assertCan(user, event, permission)
}

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const params = eventListSchema.parse(req.query)
  const where: Prisma.EventWhereInput = { client: user.client }
  if (params.triageStatus) where.triageStatus = params.triageStatus
  if (params.eventType) where.eventType = params.eventType
  if (params.search) {
    where.OR = [
      { title: { contains: params.search, mode: "insensitive" } },
      { description: { contains: params.search, mode: "insensitive" } },
      { eventType: { contains: params.search, mode: "insensitive" } },
    ]
  }

  const [items, total] = await prisma.$transaction([
    prisma.event.findMany({
      where,
      include: eventInclude,
      orderBy: { eventTime: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
    prisma.event.count({ where }),
  ])
  res.json({ items, total, page: params.page, limit: params.limit })
})

router.post("/", async (req, res) => {
  const user = requireUser(req)
  assertCan(user, null, EventPermissions.Create)
  const input = eventCreateSchema.parse(req.body)

  const event = await prisma.event.create({
    data: {
      ...input,
      eventTime: new Date(input.eventTime),
      incidentId: input.incidentId ?? null,
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
    },
    include: eventInclude,
  })

  await recordAudit({
    user,
    parentId: event.id,
    mainId: event.incidentId ?? undefined,
    title: `Event ingested: ${event.title}`,
    description: `${event.eventType} event from ${event.eventCategory}`,
    action: "event.created",
    type: "event",
  })
  res.status(201).json(event)
})

router.get("/:id", async (req, res) => {
  const user = requireUser(req)
  const event = await loadEvent(user, req.params.id)
  assertEvent(user, event, EventPermissions.Read)
  res.json(event)
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadEvent(user, req.params.id)
  assertEvent(user, existing, EventPermissions.Update)
  const input = eventUpdateSchema.parse(req.body)

  const event = await prisma.event.update({
    where: { id: existing.id },
    data: {
      ...input,
      eventTime: input.eventTime ? new Date(input.eventTime) : undefined,
      updatedBy: user.id,
    },
    include: eventInclude,
  })

  await recordAudit({
    user,
    parentId: event.id,
    mainId: event.incidentId ?? undefined,
    title: `Event updated: ${event.title}`,
    description: "Event details were changed",
    action: "event.updated",
    type: "event",
  })
  res.json(event)
})

router.patch("/:id/triage", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadEvent(user, req.params.id)
  assertEvent(user, existing, EventPermissions.Update)
  const input = triageSchema.parse(req.body)

  const event = await prisma.event.update({
    where: { id: existing.id },
    data: { triageStatus: input.triageStatus, updatedBy: user.id },
    include: eventInclude,
  })

  await recordAudit({
    user,
    parentId: event.id,
    mainId: event.incidentId ?? undefined,
    title: `Triage set to ${input.triageStatus}`,
    description: `Event moved from ${existing.triageStatus} to ${input.triageStatus}`,
    action: "event.triage",
    type: "event",
    changes: { from: existing.triageStatus, to: input.triageStatus },
  })
  res.json(event)
})

router.post("/:id/convert", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadEvent(user, req.params.id)
  assertEvent(user, existing, AlertPermissions.Convert)
  const input = eventConvertSchema.parse(req.body ?? {})

  const incident = await prisma.incident.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      title: existing.title,
      description: existing.description,
      alertKey: existing.id,
      status: "open",
      progressStatus: "pending",
      attackVector: [],
      alertSource: `Event · ${existing.eventCategory}`,
      assignee: input.assignee ?? existing.assignee,
      tlp: input.tlp ?? "amber",
      severity: input.severity ?? "high",
      isAlert: true,
      type: existing.eventType,
      category: existing.eventCategory,
      subcategory: existing.eventSubType ?? "unclassified",
      emailRecipients: [],
      mergedCases: [],
    },
    include: { tasks: true },
  })

  await prisma.event.update({
    where: { id: existing.id },
    data: {
      incidentId: incident.id,
      triageStatus: "ESCALATED",
      updatedBy: user.id,
    },
  })

  await recordAudit({
    user,
    parentId: existing.id,
    mainId: incident.id,
    title: `Alert converted: ${incident.title}`,
    description: `Event escalated into incident ${incident.id}`,
    action: "alert.converted",
    type: "alert",
    severity: incident.severity,
    changes: { incidentId: incident.id },
  })

  res.status(201).json(incident)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadEvent(user, req.params.id)
  assertEvent(user, existing, EventPermissions.Delete)
  await prisma.event.delete({ where: { id: existing.id } })
  await recordAudit({
    user,
    parentId: existing.id,
    title: `Event deleted: ${existing.title}`,
    description: "Event removed from the queue",
    action: "event.deleted",
    type: "event",
  })
  res.status(204).end()
})

router.post("/:id/logs", async (req, res) => {
  const user = requireUser(req)
  const event = await loadEvent(user, req.params.id)
  assertEvent(user, event, EventPermissions.Comments)
  const input = eventLogCreateSchema.parse(req.body)
  const log = await prisma.eventLog.create({
    data: {
      createdBy: user.id,
      updatedBy: user.id,
      client: user.client,
      title: input.title ?? null,
      description: input.description,
      status: input.status,
      eventId: event.id,
    },
  })
  await recordAudit({
    user,
    parentId: event.id,
    mainId: event.incidentId ?? undefined,
    title: input.title ?? "Event comment",
    description: input.description,
    action: "comment.created",
    type: "comment",
  })
  res.status(201).json(log)
})

export { router as eventsRouter }
