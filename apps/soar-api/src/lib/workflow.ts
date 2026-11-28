import {
  nodeConfigSchemas,
  workflowDefinitionSchema,
  type WorkflowDefinition,
  type WorkflowNodeType,
} from "@workspace/schemas"

import { badRequest } from "./errors.js"

export interface CompiledNode {
  id: string
  type: WorkflowNodeType
  label: string
  config: Record<string, unknown>
}

export interface CompiledEdge {
  id: string
  source: string
  target: string
  handle?: string
}

export interface CompiledWorkflow {
  version: number
  start: string
  nodes: CompiledNode[]
  edges: CompiledEdge[]
}

function edgeHandle(nodeType: WorkflowNodeType, index: number): string | undefined {
  if (nodeType === "condition") return index === 0 ? "true" : index === 1 ? "false" : undefined
  return undefined
}

/**
 * Validates the React Flow document and strips frontend-only metadata before
 * handing the graph to the Python orchestrator.
 */
export function compileWorkflow(raw: unknown): CompiledWorkflow {
  const definition: WorkflowDefinition = workflowDefinitionSchema.parse(raw)

  const starts = definition.nodes.filter((node) => node.type === "start")
  const ends = definition.nodes.filter((node) => node.type === "end")
  if (starts.length !== 1) throw badRequest("A workflow needs exactly one Start node")
  if (ends.length !== 1) throw badRequest("A workflow needs exactly one End node")

  const byId = new Map(definition.nodes.map((node) => [node.id, node]))

  const nodes: CompiledNode[] = definition.nodes.map((node) => {
    const schema = nodeConfigSchemas[node.type]
    const parsed = schema.safeParse(node.data.config ?? {})
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`)
        .join("; ")
      throw badRequest(`${node.data.label} (${node.type}) is not configured: ${detail}`)
    }
    return {
      id: node.id,
      type: node.type,
      label: node.data.label,
      config: parsed.data as Record<string, unknown>,
    }
  })

  const outgoing = new Map<string, typeof definition.edges>()
  for (const edge of definition.edges) {
    const source = byId.get(edge.source)
    const target = byId.get(edge.target)
    if (!source || !target) throw badRequest("An edge points at a node that no longer exists")
    if (source.type === "end") throw badRequest("The End node cannot have outgoing connections")
    if (target.type === "start") throw badRequest("The Start node cannot receive connections")
    const list = outgoing.get(edge.source) ?? []
    list.push(edge)
    outgoing.set(edge.source, list)
  }

  const edges: CompiledEdge[] = []
  for (const edge of definition.edges) {
    const source = byId.get(edge.source)!
    let handle = edge.sourceHandle ?? undefined
    if (source.type === "condition" && !handle) {
      const siblings = outgoing.get(edge.source) ?? []
      handle = edgeHandle("condition", siblings.indexOf(edge)) ?? undefined
    }
    if (source.type === "condition" && handle !== "true" && handle !== "false") {
      throw badRequest(`Condition "${source.data.label}" needs a True and a False route`)
    }
    if (source.type === "switch" && !handle) {
      throw badRequest(`Switch "${source.data.label}" needs each route connected to a case or the default`)
    }
    if (source.type === "loop" && (!handle || !["loop", "done"].includes(handle))) {
      throw badRequest(`Loop "${source.data.label}" routes must use the Loop or Done handles`)
    }
    edges.push({ id: edge.id, source: edge.source, target: edge.target, handle })
  }

  for (const node of definition.nodes) {
    if (node.type === "condition") {
      const handles = new Set((outgoing.get(node.id) ?? []).map((edge, index) => edge.sourceHandle ?? edgeHandle("condition", index)))
      if (!handles.has("true") || !handles.has("false")) {
        throw badRequest(`Condition "${node.data.label}" needs both a True and a False connection`)
      }
    }
    if (node.type === "switch") {
      const handles = new Set((outgoing.get(node.id) ?? []).map((edge) => edge.sourceHandle))
      if (!handles.has("default")) {
        throw badRequest(`Switch "${node.data.label}" needs a default connection`)
      }
    }
  }

  const start = starts[0].id
  const seen = new Set<string>()
  const queue = [start]
  while (queue.length > 0) {
    const current = queue.shift()!
    if (seen.has(current)) continue
    seen.add(current)
    for (const edge of outgoing.get(current) ?? []) queue.push(edge.target)
  }
  if (!seen.has(ends[0].id)) throw badRequest("The End node is not reachable from Start")
  const unreachable = definition.nodes.filter((node) => !seen.has(node.id))
  if (unreachable.length > 0) {
    throw badRequest(`Unreachable node: ${unreachable.map((node) => node.data.label).join(", ")}`)
  }

  const colors = new Map<string, 0 | 1 | 2>()
  const visit = (id: string): void => {
    colors.set(id, 1)
    for (const edge of outgoing.get(id) ?? []) {
      const state = colors.get(edge.target) ?? 0
      if (state === 1) throw badRequest("Workflow contains a cycle — use the Loop node for iteration")
      if (state === 0) visit(edge.target)
    }
    colors.set(id, 2)
  }
  visit(start)

  return { version: definition.version, start, nodes, edges }
}
