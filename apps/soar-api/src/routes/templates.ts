import { Router } from "express"

import {
  IncidentPermissions,
  TemplatePermissions,
  templateCreateSchema,
  templateUpdateSchema,
  templateUseSchema,
} from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { recordAudit } from "../lib/audit.js"
import { notFound } from "../lib/errors.js"
import { assertCan } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

const templateInclude = {
  templateTasks: { orderBy: { title: "asc" } },
  _count: { select: { incident: true } },
} satisfies Prisma.TemplateInclude

async function loadTemplate(user: SoarUser, id: string) {
  const template = await prisma.template.findFirst({
    where: { id, client: user.client },
    include: templateInclude,
  })
  if (!template) throw notFound("Template not found")
  return template
}

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const includeDeleted = req.query.includeDeleted === "true"
  const items = await prisma.template.findMany({
    where: { client: user.client, ...(includeDeleted ? {} : { status: "active" }) },
    include: templateInclude,
    orderBy: { updatedAt: "desc" },
  })
  res.json({ items })
})

router.post("/", async (req, res) => {
  const user = requireUser(req)
  assertCan(user, null, TemplatePermissions.Create)
  const input = templateCreateSchema.parse(req.body)
  const { tasks, ...fields } = input

  const template = await prisma.template.create({
    data: {
      ...fields,
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      templateTasks: {
        create: tasks.map((task) => ({
          title: task.title,
          description: task.description,
          iocType: task.iocType ?? null,
          playbook: task.playbook ? [task.playbook as unknown as Prisma.InputJsonValue] : [],
          automatePlaybooks: task.automatePlaybooks,
        })),
      },
    },
    include: templateInclude,
  })

  await recordAudit({
    user,
    parentId: template.id,
    mainId: template.id,
    title: `Template created: ${template.title}`,
    description: `${template.templateTasks.length} task(s) in the template`,
    action: "template.created",
    type: "template",
    severity: template.severity,
  })
  res.status(201).json(template)
})

router.get("/:id", async (req, res) => {
  const user = requireUser(req)
  const template = await loadTemplate(user, req.params.id)
  assertCan(user, template, TemplatePermissions.Read)
  res.json(template)
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTemplate(user, req.params.id)
  assertCan(user, existing, TemplatePermissions.Update)
  const input = templateUpdateSchema.parse(req.body)
  const { tasks, ...fields } = input

  const template = await prisma.template.update({
    where: { id: existing.id },
    data: {
      ...fields,
      updatedBy: user.id,
      templateTasks:
        tasks === undefined
          ? undefined
          : {
              deleteMany: {},
              create: tasks.map((task) => ({
                title: task.title,
                description: task.description,
                iocType: task.iocType ?? null,
                playbook: task.playbook
                  ? [task.playbook as unknown as Prisma.InputJsonValue]
                  : [],
                automatePlaybooks: task.automatePlaybooks,
              })),
            },
    },
    include: templateInclude,
  })

  await recordAudit({
    user,
    parentId: template.id,
    mainId: template.id,
    title: `Template updated: ${template.title}`,
    description: "Template details were changed",
    action: "template.updated",
    type: "template",
    severity: template.severity,
  })
  res.json(template)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTemplate(user, req.params.id)
  assertCan(user, existing, TemplatePermissions.Delete)
  await prisma.template.update({
    where: { id: existing.id },
    data: { status: "deleted", updatedBy: user.id },
  })
  await recordAudit({
    user,
    parentId: existing.id,
    mainId: existing.id,
    title: `Template deleted: ${existing.title}`,
    description: "Template archived",
    action: "template.deleted",
    type: "template",
    severity: existing.severity,
  })
  res.status(204).end()
})

router.post("/:id/use", async (req, res) => {
  const user = requireUser(req)
  const template = await loadTemplate(user, req.params.id)
  assertCan(user, template, TemplatePermissions.Read)
  assertCan(user, null, IncidentPermissions.Create)
  const input = templateUseSchema.parse(req.body ?? {})

  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase()
  const incident = await prisma.incident.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      title: input.title ?? `${template.prefix}-${suffix}`,
      description: template.incidentdescription,
      alertKey: null,
      status: "open",
      progressStatus: "pending",
      attackVector: template.attackVector,
      alertSource: template.alertSource,
      assignee: [],
      tlp: template.tlp,
      severity: input.severity ?? template.severity,
      isAlert: false,
      type: template.type,
      category: template.category,
      subcategory: template.subcategory,
      emailRecipients: [],
      mergedCases: [],
      templateId: template.id,
      tasks: {
        create: template.templateTasks.map((task) => ({
          client: user.client,
          createdBy: user.id,
          updatedBy: user.id,
          title: task.title,
          description: task.description,
          iocType: task.iocType,
          playbook: task.playbook as unknown as Prisma.InputJsonValue[],
          automatePlaybooks: task.automatePlaybooks ?? false,
          assignee: [],
        })),
      },
    },
    include: { tasks: true },
  })

  await recordAudit({
    user,
    parentId: incident.id,
    mainId: incident.id,
    title: `Incident created from template: ${incident.title}`,
    description: `Template “${template.title}” instantiated with ${incident.tasks.length} task(s)`,
    action: "incident.created",
    type: "incident",
    severity: incident.severity,
    changes: { templateId: template.id },
  })
  res.status(201).json(incident)
})

export { router as templatesRouter }
