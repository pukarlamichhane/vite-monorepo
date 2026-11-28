import type { Prisma } from "../../generated/prisma/client.js"

import { prisma } from "../db/prisma.js"
import { recordAudit } from "./audit.js"
import { streamWorkflowExecution, type StreamEvent } from "./core.js"
import { publishExecution } from "./execution-events.js"
import { decryptSecrets } from "./secrets.js"
import type { CompiledWorkflow } from "./workflow.js"
import type { SoarUser } from "../types.js"

interface StepState {
  node_id: string
  label?: string
  type?: string
  status: string
  started_at?: string
  finished_at?: string
  duration_ms?: number
  output?: unknown
  error?: string | null
}

async function resolveIntegrations(client: string, compiled: CompiledWorkflow) {
  const ids = Array.from(
    new Set(
      compiled.nodes
        .filter((node) => node.type === "request")
        .map((node) => String(node.config.integrationId ?? ""))
        .filter(Boolean)
    )
  )
  if (ids.length === 0) return {}
  const rows = await prisma.integration.findMany({
    where: { client, id: { in: ids }, enabled: true },
  })
  return Object.fromEntries(
    rows.map((row) => [
      row.id,
      {
        id: row.id,
        name: row.name,
        base_url: row.baseUrl,
        auth_type: row.authType,
        credentials: decryptSecrets(row.credentials),
        headers: row.headers ?? {},
      },
    ])
  )
}

export async function launchWorkflowExecution(input: {
  user: SoarUser
  executionId: string
  workflowId: string
  workflowName: string
  compiled: CompiledWorkflow
  variables: Record<string, unknown>
  trigger: string
}): Promise<void> {
  const { user, executionId, workflowId, workflowName } = input
  const integrations = await resolveIntegrations(user.client, input.compiled)

  publishExecution(executionId, "workflow.started", {
    execution_id: executionId,
    workflow_id: workflowId,
    started_at: new Date().toISOString(),
  })

  void (async () => {
    const steps = new Map<string, StepState>()
    let status: "completed" | "failed" = "failed"
    let output: unknown = null
    let error: string | null = null
    let durationMs = 0

    const persistSteps = async () => {
      await prisma.workflowExecution.update({
        where: { id: executionId },
        data: { steps: Array.from(steps.values()) as unknown as Prisma.InputJsonValue },
      })
    }

    const handleEvent = async ({ event, data }: StreamEvent) => {
      publishExecution(executionId, event, data)
      if (event === "step.started") {
        const nodeId = String(data.node_id ?? "")
        steps.set(nodeId, {
          node_id: nodeId,
          label: String(data.label ?? ""),
          type: String(data.type ?? ""),
          status: "running",
          started_at: String(data.timestamp ?? new Date().toISOString()),
        })
        await persistSteps()
        return
      }
      if (event === "step.completed" || event === "step.failed" || event === "step.skipped") {
        const nodeId = String(data.node_id ?? "")
        const previous = steps.get(nodeId)
        steps.set(nodeId, {
          ...previous,
          node_id: nodeId,
          label: String(data.label ?? previous?.label ?? ""),
          type: String(data.type ?? previous?.type ?? ""),
          status: event === "step.completed" ? "success" : event === "step.failed" ? "failed" : "skipped",
          finished_at: String(data.timestamp ?? new Date().toISOString()),
          duration_ms: Number(data.duration_ms ?? 0),
          output: data.output,
          error: (data.error as string | null | undefined) ?? null,
        })
        await persistSteps()
        return
      }
      if (event === "workflow.completed") {
        status = "completed"
        output = data.output ?? data.context ?? null
        durationMs = Number(data.duration_ms ?? 0)
        return
      }
      if (event === "workflow.failed") {
        status = "failed"
        error = String(data.error ?? "Workflow execution failed")
        durationMs = Number(data.duration_ms ?? 0)
      }
    }

    try {
      await streamWorkflowExecution(
        {
          execution_id: executionId,
          workflow_id: workflowId,
          client: user.client,
          definition: input.compiled,
          context: {
            incident: input.variables.incident ?? null,
            variables: input.variables,
            trigger: input.trigger,
            actor: { id: user.id, name: user.name, email: user.email },
          },
          integrations,
        },
        handleEvent
      )
    } catch (cause) {
      status = "failed"
      error = cause instanceof Error ? cause.message : "Workflow execution failed"
    }

    const finishedAt = new Date()
    const startedAt = new Date(finishedAt.getTime() - durationMs)
    await prisma.workflowExecution.update({
      where: { id: executionId },
      data: {
        status,
        output: (output ?? undefined) as Prisma.InputJsonValue | undefined,
        error,
        steps: Array.from(steps.values()) as unknown as Prisma.InputJsonValue,
        finishedAt,
        durationMs,
      },
    })
    await prisma.workflow.updateMany({
      where: { id: workflowId, client: user.client },
      data: { lastRunAt: finishedAt },
    })

    publishExecution(executionId, status === "completed" ? "workflow.completed" : "workflow.failed", {
      execution_id: executionId,
      status,
      duration_ms: durationMs,
      error,
      output,
      started_at: startedAt.toISOString(),
      finished_at: finishedAt.toISOString(),
    })

    await recordAudit({
      user,
      parentId: workflowId,
      mainId: executionId,
      title: `Workflow executed: ${workflowName}`,
      description: `${input.trigger} execution ${status} in ${durationMs}ms`,
      action: status === "completed" ? "workflow.executed" : "workflow.execution_failed",
      type: "workflow",
      severity: status === "completed" ? "low" : "high",
      changes: { trigger: input.trigger, error },
    })
  })()
}
