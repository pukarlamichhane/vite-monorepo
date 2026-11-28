import { Router } from "express"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { coreHealthy } from "../lib/core.js"

const router = Router()

router.get("/stats", async (req, res) => {
  const user = requireUser(req)
  const client = user.client
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

  const [
    workflows,
    activeWorkflows,
    executions24h,
    executionCounts,
    openIncidents,
    criticalIncidents,
    openEvents,
    integrations,
    recentExecutions,
    recentIncidents,
    recentEvents,
    coreUp,
  ] = await Promise.all([
    prisma.workflow.count({ where: { client } }),
    prisma.workflow.count({ where: { client, enabled: true } }),
    prisma.workflowExecution.count({ where: { client, createdAt: { gte: since } } }),
    prisma.workflowExecution.groupBy({
      by: ["status"],
      where: { client, createdAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.incident.count({ where: { client, status: "open" } }),
    prisma.incident.count({ where: { client, status: "open", severity: "critical" } }),
    prisma.event.count({
      where: { client, triageStatus: { notIn: ["CLOSED", "RESOLVED", "FALSE_POSITIVE"] } },
    }),
    prisma.integration.findMany({
      where: { client },
      select: { id: true, name: true, vendor: true, category: true, status: true, enabled: true },
      orderBy: { name: "asc" },
    }),
    prisma.workflowExecution.findMany({
      where: { client },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        workflowId: true,
        workflowName: true,
        status: true,
        trigger: true,
        durationMs: true,
        createdAt: true,
      },
    }),
    prisma.incident.findMany({
      where: { client },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        title: true,
        severity: true,
        status: true,
        progressStatus: true,
        createdAt: true,
      },
    }),
    prisma.event.findMany({
      where: { client },
      orderBy: { eventTime: "desc" },
      take: 6,
      select: {
        id: true,
        title: true,
        eventType: true,
        triageStatus: true,
        eventTime: true,
        status: true,
      },
    }),
    coreHealthy(),
  ])

  const execSummary = Object.fromEntries(executionCounts.map((row) => [row.status, row._count._all]))
  const success = execSummary.completed ?? 0
  const failed = execSummary.failed ?? 0
  const totalFinished = success + failed

  res.json({
    workflows: { total: workflows, active: activeWorkflows },
    executions: {
      last24h: executions24h,
      completed: success,
      failed,
      running: execSummary.running ?? 0,
      successRate: totalFinished === 0 ? 100 : Math.round((success / totalFinished) * 100),
    },
    incidents: { open: openIncidents, critical: criticalIncidents },
    alerts: { open: openEvents },
    integrations,
    core: { online: coreUp },
    recentExecutions,
    recentIncidents,
    recentEvents,
  })
})

router.get("/audit", async (req, res) => {
  const user = requireUser(req)
  const items = await prisma.auditLog.findMany({
    where: { client: user.client },
    orderBy: { createdAt: "desc" },
    take: 50,
  })
  res.json({ items })
})

export { router as dashboardRouter }
