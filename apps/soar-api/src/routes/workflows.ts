import { Router } from "express"
import { z } from "zod"

import {
  SoarPermissions,
  workflowCreateSchema,
  workflowDuplicateSchema,
  workflowExecuteSchema,
  workflowListSchema,
  workflowUpdateSchema,
  type WorkflowDefinition,
} from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { badRequest, notFound } from "../lib/errors.js"
import { compileWorkflow } from "../lib/workflow.js"
import { launchWorkflowExecution } from "../lib/run-workflow.js"
import { recordAudit } from "../lib/audit.js"
import { assertCan, assertGlobal } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

const toggleSchema = z.object({ enabled: z.boolean() })

const DEFAULT_DEFINITION: WorkflowDefinition = {
  version: 1,
  nodes: [
    {
      id: "start",
      type: "start",
      position: { x: 80, y: 160 },
      data: { label: "Start", config: { triggerType: "manual" } },
    },
    {
      id: "end",
      type: "end",
      position: { x: 560, y: 160 },
      data: { label: "End", config: {} },
    },
  ],
  edges: [{ id: "edge-start-end", source: "start", target: "end" }],
}

function assertWorkflowAccess(user: SoarUser, workflow: { createdBy: string }, permission = SoarPermissions.Execution) {
  assertCan(user, { createdBy: workflow.createdBy, assignee: [] }, permission)
}

async function loadWorkflow(user: SoarUser, id: string, include?: Prisma.WorkflowInclude) {
  const workflow = await prisma.workflow.findFirst({ where: { id, client: user.client }, include })
  if (!workflow) throw notFound("Workflow not found")
  return workflow
}

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const query = workflowListSchema.parse(req.query)
  const where: Prisma.WorkflowWhereInput = {
    client: user.client,
    ...(query.enabled ? { enabled: query.enabled === "true" } : {}),
    ...(query.search ? { name: { contains: query.search, mode: "insensitive" } } : {}),
  }
  const [items, total, active, executionCounts] = await Promise.all([
    prisma.workflow.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      include: {
        _count: { select: { executions: true, triggers: true } },
        executions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, status: true, createdAt: true, durationMs: true },
        },
      },
    }),
    prisma.workflow.count({ where }),
    prisma.workflow.count({ where: { client: user.client, enabled: true } }),
    prisma.workflowExecution.groupBy({
      by: ["status"],
      where: { client: user.client },
      _count: { _all: true },
    }),
  ])
  res.json({
    items,
    total,
    page: query.page,
    limit: query.limit,
    summary: {
      active,
      executions: Object.fromEntries(executionCounts.map((row) => [row.status, row._count._all])),
    },
  })
})

router.post("/", async (req, res) => {
  const user = requireUser(req)
  assertGlobal(user, SoarPermissions.Execution)
  const input = workflowCreateSchema.parse(req.body ?? {})
  const definition = input.definition ?? DEFAULT_DEFINITION
  const workflow = await prisma.workflow.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      name: input.name,
      description: input.description,
      enabled: input.enabled,
      tags: input.tags,
      definition: definition as unknown as Prisma.InputJsonValue,
    },
  })
  await recordAudit({
    user,
    parentId: workflow.id,
    mainId: workflow.id,
    title: `Workflow created: ${workflow.name}`,
    description: `${definition.nodes.length} node(s), ${definition.edges.length} connection(s)`,
    action: "workflow.created",
    type: "workflow",
    changes: { enabled: workflow.enabled },
  })
  res.status(201).json(workflow)
})

router.get("/:id", async (req, res) => {
  const user = requireUser(req)
  const workflow = await loadWorkflow(user, req.params.id, {
    triggers: { orderBy: { createdAt: "desc" } },
    executions: {
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        status: true,
        trigger: true,
        createdAt: true,
        durationMs: true,
        error: true,
      },
    },
  })
  res.json(workflow)
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadWorkflow(user, req.params.id)
  assertWorkflowAccess(user, existing)
  const input = workflowUpdateSchema.parse(req.body ?? {})
  const workflow = await prisma.workflow.update({
    where: { id: existing.id },
    data: {
      name: input.name,
      description: input.description,
      enabled: input.enabled,
      tags: input.tags,
      definition: input.definition as unknown as Prisma.InputJsonValue | undefined,
      updatedBy: user.id,
      version: input.definition ? { increment: 1 } : undefined,
    },
  })
  await recordAudit({
    user,
    parentId: workflow.id,
    mainId: workflow.id,
    title: `Workflow updated: ${workflow.name}`,
    description: input.definition
      ? `Definition saved (v${workflow.version})`
      : "Workflow metadata updated",
    action: "workflow.updated",
    type: "workflow",
  })
  res.json(workflow)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadWorkflow(user, req.params.id)
  assertWorkflowAccess(user, existing)
  await prisma.workflow.delete({ where: { id: existing.id } })
  await recordAudit({
    user,
    parentId: existing.id,
    mainId: existing.id,
    title: `Workflow deleted: ${existing.name}`,
    description: "Workflow and its execution history were removed",
    action: "workflow.deleted",
    type: "workflow",
    severity: "medium",
  })
  res.status(204).end()
})

router.post("/:id/duplicate", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadWorkflow(user, req.params.id)
  assertWorkflowAccess(user, existing)
  const input = workflowDuplicateSchema.parse(req.body ?? {})
  const workflow = await prisma.workflow.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      name: input.name ?? `${existing.name} copy`,
      description: existing.description,
      enabled: false,
      tags: existing.tags,
      definition: existing.definition as Prisma.InputJsonValue,
    },
  })
  res.status(201).json(workflow)
})

router.post("/:id/enabled", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadWorkflow(user, req.params.id)
  assertWorkflowAccess(user, existing)
  const { enabled } = toggleSchema.parse(req.body ?? {})
  const workflow = await prisma.workflow.update({
    where: { id: existing.id },
    data: { enabled, updatedBy: user.id },
  })
  await recordAudit({
    user,
    parentId: workflow.id,
    mainId: workflow.id,
    title: `${enabled ? "Enabled" : "Disabled"} workflow: ${workflow.name}`,
    description: `Workflow ${enabled ? "activated" : "paused"} by ${user.name}`,
    action: enabled ? "workflow.enabled" : "workflow.disabled",
    type: "workflow",
  })
  res.json(workflow)
})

router.post("/:id/execute", async (req, res) => {
  const user = requireUser(req)
  const workflow = await loadWorkflow(user, req.params.id)
  assertWorkflowAccess(user, workflow)
  const input = workflowExecuteSchema.parse(req.body ?? {})

  const compiled = compileWorkflow(workflow.definition)
  if (workflow.definition === null) throw badRequest("Workflow has no definition")

  const execution = await prisma.workflowExecution.create({
    data: {
      client: user.client,
      createdBy: user.id,
      workflowId: workflow.id,
      workflowName: workflow.name,
      status: "running",
      trigger: input.trigger,
      input: input.input as Prisma.InputJsonValue,
      steps: [] as Prisma.InputJsonValue,
    },
  })

  void launchWorkflowExecution({
    user,
    executionId: execution.id,
    workflowId: workflow.id,
    workflowName: workflow.name,
    compiled,
    variables: input.input,
    trigger: input.trigger,
  })

  res.status(202).json({ executionId: execution.id, execution })
})

export { router as workflowsRouter }
