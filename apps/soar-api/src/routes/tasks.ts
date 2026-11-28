import { Router } from "express"
import { z } from "zod"

import {
  CommentPermissions,
  SoarPermissions,
  TaskPermissions,
  playbookRunSchema,
  playbookSaveSchema,
  playbookSchema,
  taskLogCreateSchema,
  taskUpdateSchema,
  type Permission,
} from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { recordAudit } from "../lib/audit.js"
import { executePlaybook, type ExecutionResult } from "../lib/core.js"
import { badRequest, notFound } from "../lib/errors.js"
import { assertCan } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

const taskInclude = {
  incident: { select: { id: true, title: true, severity: true, createdBy: true, assignee: true } },
  taskLogs: { orderBy: { createdAt: "desc" } },
  playbookRuns: { orderBy: { createdAt: "desc" }, take: 20 },
  _count: { select: { taskLogs: true, playbookRuns: true } },
} satisfies Prisma.TaskInclude

const taskAssigneesSchema = z.object({
  assignee: z.array(z.string().trim().min(1).max(120)).max(40),
})

async function loadTask(user: SoarUser, id: string) {
  const task = await prisma.task.findFirst({
    where: { id, client: user.client },
    include: taskInclude,
  })
  if (!task) throw notFound("Task not found")
  return task
}

function assertTask(
  user: SoarUser,
  task: { createdBy: string; assignee: string[] },
  permission: Permission
) {
  assertCan(user, task, permission)
}

function playbookFromTask(task: { playbook: Prisma.JsonValue[] }) {
  const parsed = playbookSchema.safeParse(task.playbook[0])
  if (!parsed.success) {
    throw badRequest("This task has no executable playbook", parsed.error.issues)
  }
  return parsed.data
}

function runSummary(result: ExecutionResult, runId: string): string {
  const label =
    result.status === "success" ? "completed successfully" : "failed"
  const steps = result.steps
    .map((step) => `${step.status === "success" ? "✓" : step.status === "failed" ? "✗" : "–"} ${step.label} (${step.duration_ms}ms)`)
    .join(" · ")
  return `Playbook run ${runId} ${label} in ${result.duration_ms}ms. ${steps}`
}

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const params = z
    .object({
      status: z.enum(["open", "closed", "deleted", "archived"]).optional(),
      soarStatus: z
        .enum(["running", "success", "failed", "waiting", "notExecuted"])
        .optional(),
      limit: z.coerce.number().int().min(1).max(200).default(50),
    })
    .parse(req.query)

  const where: Prisma.TaskWhereInput = { client: user.client }
  if (params.status) where.status = params.status
  if (params.soarStatus) where.soarStatus = params.soarStatus

  const items = await prisma.task.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    take: params.limit,
    include: {
      incident: { select: { id: true, title: true, severity: true } },
      _count: { select: { taskLogs: true, playbookRuns: true } },
    },
  })
  res.json({ items })
})

router.get("/:id", async (req, res) => {
  const user = requireUser(req)
  const task = await loadTask(user, req.params.id)
  assertTask(user, task, TaskPermissions.Read)
  res.json(task)
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTask(user, req.params.id)
  assertTask(user, existing, TaskPermissions.Update)
  const input = taskUpdateSchema.parse(req.body)

  const data: Prisma.TaskUpdateInput = {
    updatedBy: user.id,
    title: input.title,
    description: input.description,
    status: input.status,
    iocType: input.iocType,
    automatePlaybooks: input.automatePlaybooks,
    assignee: input.assignee,
    soarStatus: input.soarStatus,
  }
  if (input.playbook) {
    data.playbook = [input.playbook as unknown as Prisma.InputJsonValue]
  }

  const task = await prisma.task.update({
    where: { id: existing.id },
    data,
    include: taskInclude,
  })

  await recordAudit({
    user,
    parentId: task.incidentid,
    mainId: task.id,
    title: `Task updated: ${task.title}`,
    description: "Task details were changed",
    action: "task.updated",
    type: "task",
    severity: task.incident.severity,
  })
  res.json(task)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTask(user, req.params.id)
  assertTask(user, existing, TaskPermissions.Delete)
  await prisma.task.delete({ where: { id: existing.id } })
  await recordAudit({
    user,
    parentId: existing.incidentid,
    mainId: existing.id,
    title: `Task deleted: ${existing.title}`,
    description: "Task removed from the incident",
    action: "task.deleted",
    type: "task",
    severity: existing.incident.severity,
  })
  res.status(204).end()
})

router.post("/:id/close", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTask(user, req.params.id)
  assertTask(user, existing, TaskPermissions.Close)
  const task = await prisma.task.update({
    where: { id: existing.id },
    data: { status: "closed", updatedBy: user.id },
    include: taskInclude,
  })
  await recordAudit({
    user,
    parentId: task.incidentid,
    mainId: task.id,
    title: `Task closed: ${task.title}`,
    description: "Task marked as closed",
    action: "task.closed",
    type: "task",
    severity: task.incident.severity,
  })
  res.json(task)
})

router.post("/:id/reopen", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTask(user, req.params.id)
  assertTask(user, existing, TaskPermissions.Reopen)
  const task = await prisma.task.update({
    where: { id: existing.id },
    data: { status: "open", updatedBy: user.id },
    include: taskInclude,
  })
  await recordAudit({
    user,
    parentId: task.incidentid,
    mainId: task.id,
    title: `Task reopened: ${task.title}`,
    description: "Task reopened",
    action: "task.reopened",
    type: "task",
    severity: task.incident.severity,
  })
  res.json(task)
})

router.patch("/:id/assignees", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTask(user, req.params.id)
  assertTask(user, existing, TaskPermissions.Update)
  const input = taskAssigneesSchema.parse(req.body)
  const task = await prisma.task.update({
    where: { id: existing.id },
    data: { assignee: input.assignee, updatedBy: user.id },
    include: taskInclude,
  })
  await recordAudit({
    user,
    parentId: task.incidentid,
    mainId: task.id,
    title: "Task assignees updated",
    description: `${input.assignee.length} analyst(s) assigned`,
    action: "task.assignees",
    type: "task",
    severity: task.incident.severity,
  })
  res.json(task)
})

router.post("/:id/playbook", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTask(user, req.params.id)
  assertTask(user, existing, TaskPermissions.Update)
  const input = playbookSaveSchema.parse(req.body)

  const task = await prisma.task.update({
    where: { id: existing.id },
    data: {
      playbook: [input.playbook as unknown as Prisma.InputJsonValue],
      updatedBy: user.id,
    },
    include: taskInclude,
  })

  await recordAudit({
    user,
    parentId: task.incidentid,
    mainId: task.id,
    title: "Playbook saved",
    description: `${input.playbook.nodes.length} node(s), ${input.playbook.edges.length} connection(s)`,
    action: "playbook.saved",
    type: "playbook",
    severity: task.incident.severity,
    changes: { nodes: input.playbook.nodes.length, edges: input.playbook.edges.length },
  })
  res.json(task)
})

router.post("/:id/run", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTask(user, req.params.id)
  assertTask(user, existing, SoarPermissions.Execution)
  const input = playbookRunSchema.parse(req.body)
  const playbook = playbookFromTask(existing)

  const iocs = await prisma.ioc.findMany({
    where: { incidentid: existing.incidentid, client: user.client },
    select: { iocType: true, value: true, title: true },
  })

  const run = await prisma.playbookRun.create({
    data: {
      createdBy: user.id,
      client: user.client,
      incidentId: existing.incidentid,
      taskId: existing.id,
      status: "running",
      trigger: "manual",
      steps: [],
    },
  })

  await prisma.task.update({
    where: { id: existing.id },
    data: { soarStatus: "running", updatedBy: user.id },
  })

  let result: ExecutionResult | null = null
  let failure: string | null = null
  try {
    result = await executePlaybook({
      task_id: existing.id,
      incident_id: existing.incidentid,
      client: user.client,
      playbook,
      context: {
        incident: {
          id: existing.incident.id,
          title: existing.incident.title,
          severity: existing.incident.severity,
        },
        task: { id: existing.id, title: existing.title },
        iocs,
        variables: input.variables,
      },
    })
  } catch (error) {
    failure = error instanceof Error ? error.message : "Flow execution failed"
  }

  const finished = new Date()
  const status = result?.status ?? "failed"
  const steps = (result?.steps ?? []) as unknown as Prisma.InputJsonValue

  const updatedRun = await prisma.playbookRun.update({
    where: { id: run.id },
    data: {
      status,
      finishedAt: finished,
      durationMs: result?.duration_ms ?? 0,
      steps,
      result: (result as unknown as Prisma.InputJsonValue) ?? undefined,
      error: failure,
    },
  })

  await prisma.task.update({
    where: { id: existing.id },
    data: {
      soarStatus: status === "success" ? "success" : "failed",
      executedIoc: iocs as unknown as Prisma.InputJsonValue,
      updatedBy: user.id,
    },
  })

  await prisma.taskLog.create({
    data: {
      createdBy: user.id,
      updatedBy: user.id,
      client: user.client,
      title: `Playbook run ${status}`,
      description: result ? runSummary(result, run.id) : (failure ?? "Execution failed"),
      status: status === "success" ? "closed" : "open",
      taskid: existing.id,
    },
  })

  await recordAudit({
    user,
    parentId: existing.incidentid,
    mainId: existing.id,
    title: `Playbook ${status}`,
    description: result
      ? `${result.steps.length} node(s) executed in ${result.duration_ms}ms`
      : (failure ?? "Playbook execution failed"),
    action: `playbook.${status}`,
    type: "playbook",
    severity: status === "success" ? "low" : "high",
    changes: { runId: run.id, status },
  })

  res.json(updatedRun)
})

router.get("/:id/runs", async (req, res) => {
  const user = requireUser(req)
  const task = await loadTask(user, req.params.id)
  assertTask(user, task, TaskPermissions.Read)
  const items = await prisma.playbookRun.findMany({
    where: { taskId: task.id, client: user.client },
    orderBy: { createdAt: "desc" },
    take: 50,
  })
  res.json({ items })
})

router.post("/:id/logs", async (req, res) => {
  const user = requireUser(req)
  const task = await loadTask(user, req.params.id)
  assertTask(user, task, CommentPermissions.Create)
  const input = taskLogCreateSchema.parse(req.body)
  const log = await prisma.taskLog.create({
    data: {
      createdBy: user.id,
      updatedBy: user.id,
      client: user.client,
      title: input.title ?? null,
      description: input.description,
      status: input.status,
      taskid: task.id,
    },
  })
  await recordAudit({
    user,
    parentId: task.incidentid,
    mainId: task.id,
    title: input.title ?? "Task comment",
    description: input.description,
    action: "comment.created",
    type: "comment",
    severity: task.incident.severity,
  })
  res.status(201).json(log)
})

export { router as tasksRouter }
