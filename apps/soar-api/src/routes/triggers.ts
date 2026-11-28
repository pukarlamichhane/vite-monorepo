import { Router } from "express"

import { SoarPermissions, triggerCreateSchema, triggerUpdateSchema } from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { badRequest, notFound, unauthorized } from "../lib/errors.js"
import { runTrigger } from "../lib/trigger-runner.js"
import { createWebhookSecret, verifyWebhookSignature } from "../lib/webhook.js"
import { assertCan, assertGlobal } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

async function loadTrigger(user: SoarUser, id: string) {
  const trigger = await prisma.trigger.findFirst({
    where: { id, client: user.client },
    include: { workflow: { select: { id: true, name: true, createdBy: true, enabled: true } } },
  })
  if (!trigger) throw notFound("Trigger not found")
  return trigger
}

function assertTriggerAccess(user: SoarUser, trigger: { workflow: { createdBy: string } }) {
  assertCan(user, { createdBy: trigger.workflow.createdBy, assignee: [] }, SoarPermissions.Execution)
}

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const items = await prisma.trigger.findMany({
    where: { client: user.client },
    orderBy: { createdAt: "desc" },
    include: { workflow: { select: { id: true, name: true, enabled: true } } },
  })
  res.json({ items })
})

router.post("/", async (req, res) => {
  const user = requireUser(req)
  assertGlobal(user, SoarPermissions.Execution)
  const input = triggerCreateSchema.parse(req.body ?? {})
  const workflow = await prisma.workflow.findFirst({
    where: { id: input.workflowId, client: user.client },
  })
  if (!workflow) throw notFound("Workflow not found")

  const trigger = await prisma.trigger.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      workflowId: workflow.id,
      name: input.name,
      type: input.type,
      enabled: input.enabled,
      config: input.config as Prisma.InputJsonValue,
      secret: input.type === "webhook" ? createWebhookSecret() : null,
    },
    include: { workflow: { select: { id: true, name: true, enabled: true } } },
  })
  res.status(201).json(trigger)
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTrigger(user, req.params.id)
  assertTriggerAccess(user, existing)
  const input = triggerUpdateSchema.parse(req.body ?? {})
  const trigger = await prisma.trigger.update({
    where: { id: existing.id },
    data: {
      name: input.name,
      enabled: input.enabled,
      config: input.config as Prisma.InputJsonValue | undefined,
      updatedBy: user.id,
    },
    include: { workflow: { select: { id: true, name: true, enabled: true } } },
  })
  res.json(trigger)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTrigger(user, req.params.id)
  assertTriggerAccess(user, existing)
  await prisma.trigger.delete({ where: { id: existing.id } })
  res.status(204).end()
})

router.post("/:id/toggle", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTrigger(user, req.params.id)
  assertTriggerAccess(user, existing)
  const trigger = await prisma.trigger.update({
    where: { id: existing.id },
    data: { enabled: !existing.enabled, updatedBy: user.id },
  })
  res.json(trigger)
})

router.post("/:id/run", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadTrigger(user, req.params.id)
  assertTriggerAccess(user, existing)
  const full = await prisma.trigger.findUnique({
    where: { id: existing.id },
    include: { workflow: true },
  })
  if (!full) throw notFound("Trigger not found")
  const execution = await runTrigger(full, (req.body?.input ?? {}) as Record<string, unknown>, "manual")
  res.status(202).json({ executionId: execution.id })
})

/* ---------------------------- public webhook ---------------------------- */

export const webhookRouter = Router()

webhookRouter.post("/:id", async (req, res) => {
  const trigger = await prisma.trigger.findFirst({
    where: { id: req.params.id, type: "webhook" },
    include: { workflow: true },
  })
  if (!trigger || !trigger.enabled) throw notFound("Webhook not found")
  if (!trigger.secret) throw unauthorized("Webhook has no signing secret")

  const signature = req.header("x-soar-signature") ?? ""
  const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody
  const body = rawBody ? rawBody.toString("utf8") : JSON.stringify(req.body ?? {})
  if (!verifyWebhookSignature(trigger.secret, body, signature)) {
    throw unauthorized("Invalid webhook signature")
  }
  if (!trigger.workflow.enabled) throw badRequest("Workflow is disabled")

  const input = (req.body?.input ?? req.body ?? {}) as Record<string, unknown>
  const execution = await runTrigger(trigger, input, "webhook")
  res.status(202).json({ executionId: execution.id })
})
