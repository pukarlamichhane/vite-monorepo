import { Router } from "express"

import { executionListSchema } from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { notFound } from "../lib/errors.js"
import { openExecutionStream } from "../lib/execution-events.js"

const router = Router()

const listSelect = {
  id: true,
  workflowId: true,
  workflowName: true,
  status: true,
  trigger: true,
  createdAt: true,
  startedAt: true,
  finishedAt: true,
  durationMs: true,
  error: true,
} satisfies Prisma.WorkflowExecutionSelect

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const query = executionListSchema.parse(req.query)
  const where: Prisma.WorkflowExecutionWhereInput = {
    client: user.client,
    ...(query.status ? { status: query.status } : {}),
    ...(query.workflowId ? { workflowId: query.workflowId } : {}),
    ...(query.search ? { workflowName: { contains: query.search, mode: "insensitive" } } : {}),
  }
  const [items, total, counts] = await Promise.all([
    prisma.workflowExecution.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      select: listSelect,
    }),
    prisma.workflowExecution.count({ where }),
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
    summary: Object.fromEntries(counts.map((row) => [row.status, row._count._all])),
  })
})

router.get("/:id", async (req, res) => {
  const user = requireUser(req)
  const execution = await prisma.workflowExecution.findFirst({
    where: { id: req.params.id, client: user.client },
    include: {
      workflow: { select: { id: true, name: true, version: true, enabled: true } },
    },
  })
  if (!execution) throw notFound("Execution not found")
  res.json(execution)
})

router.get("/:id/events", async (req, res) => {
  const user = requireUser(req)
  const execution = await prisma.workflowExecution.findFirst({
    where: { id: req.params.id, client: user.client },
    select: {
      id: true,
      status: true,
      steps: true,
      output: true,
      error: true,
      durationMs: true,
      startedAt: true,
      finishedAt: true,
    },
  })
  if (!execution) throw notFound("Execution not found")

  let closed = false
  const close = openExecutionStream(res, execution.id)
  const finish = () => {
    if (closed) return
    closed = true
    close()
  }

  res.write(`event: execution.snapshot\ndata: ${JSON.stringify(execution)}\n\n`)

  if (["completed", "failed", "cancelled", "skipped"].includes(execution.status)) {
    res.write(
      `event: ${execution.status === "completed" ? "workflow.completed" : "workflow.failed"}\ndata: ${JSON.stringify({
        execution_id: execution.id,
        status: execution.status,
        duration_ms: execution.durationMs,
        output: execution.output,
        error: execution.error,
        started_at: execution.startedAt,
        finished_at: execution.finishedAt,
      })}\n\n`
    )
    setTimeout(finish, 150)
  }

  req.on("close", finish)
})

export { router as executionsRouter }
