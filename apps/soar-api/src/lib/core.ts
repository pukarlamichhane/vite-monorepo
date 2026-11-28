import type { Playbook } from "@workspace/schemas"

import { config } from "../config.js"
import { unavailable } from "./errors.js"

export interface ExecutionStep {
  node_id: string
  label: string
  type: string
  status: "success" | "failed" | "skipped"
  started_at: string
  finished_at: string
  duration_ms: number
  output?: unknown
  error?: string | null
}

export interface ExecutionResult {
  status: "success" | "failed"
  started_at: string
  finished_at: string
  duration_ms: number
  steps: ExecutionStep[]
  context: Record<string, unknown>
  error?: string | null
}

export interface ExecutionPayload {
  task_id: string
  incident_id: string
  client: string
  playbook: Playbook
  context: Record<string, unknown>
}

export async function executePlaybook(payload: ExecutionPayload): Promise<ExecutionResult> {
  let response: Response
  try {
    response = await fetch(`${config.coreUrl}/execute`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(60_000),
    })
  } catch (error) {
    throw unavailable(
      `Flow engine is unreachable: ${error instanceof Error ? error.message : "unknown error"}`
    )
  }

  if (!response.ok) {
    throw unavailable(`Flow engine returned ${response.status}`)
  }

  return (await response.json()) as ExecutionResult
}

export async function coreHealthy(): Promise<boolean> {
  try {
    const response = await fetch(`${config.coreUrl}/health`, {
      signal: AbortSignal.timeout(2_000),
    })
    return response.ok
  } catch {
    return false
  }
}

export interface WorkflowStreamPayload {
  execution_id: string
  workflow_id: string
  client: string
  definition: unknown
  context: Record<string, unknown>
  integrations: Record<string, unknown>
}

export interface StreamEvent {
  event: string
  data: Record<string, unknown>
}

/** Forwards the orchestrator's SSE stream to the caller as it executes. */
export async function streamWorkflowExecution(
  payload: WorkflowStreamPayload,
  onEvent: (event: StreamEvent) => void | Promise<void>
): Promise<void> {
  let response: Response
  try {
    response = await fetch(`${config.coreUrl}/execute/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(300_000),
    })
  } catch (error) {
    throw unavailable(
      `Flow engine is unreachable: ${error instanceof Error ? error.message : "unknown error"}`
    )
  }

  if (!response.ok || !response.body) {
    throw unavailable(`Flow engine returned ${response.status}`)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""

  const dispatch = async (chunk: string) => {
    let event = "message"
    const dataLines: string[] = []
    for (const line of chunk.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim()
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim())
    }
    if (dataLines.length === 0) return
    let data: Record<string, unknown>
    try {
      data = JSON.parse(dataLines.join("\n")) as Record<string, unknown>
    } catch {
      return
    }
    await onEvent({ event, data })
  }

  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let boundary = buffer.indexOf("\n\n")
    while (boundary !== -1) {
      const chunk = buffer.slice(0, boundary)
      buffer = buffer.slice(boundary + 2)
      if (chunk.trim()) await dispatch(chunk)
      boundary = buffer.indexOf("\n\n")
    }
  }
  if (buffer.trim()) await dispatch(buffer)
}
