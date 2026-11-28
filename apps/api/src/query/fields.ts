import { badRequest } from "../lib/errors.js"

export class ParamCollector {
  readonly values: Record<string, string | number> = {}
  private index = 0

  add(value: string | number): string {
    const name = `p${this.index++}`
    this.values[name] = value
    return `{${name}:String}`
  }
}

const ATTRIBUTE_KEY = /^[A-Za-z0-9_.:-]{1,64}$/

const LOG_COLUMNS: Record<string, string> = {
  timestamp: "timestamp",
  source: "source",
  service: "service",
  level: "level",
  message: "message",
  event_type: "event_type",
  user: "`user`",
  ip: "ip",
  duration_ms: "duration_ms",
}

export const LOG_FIELD_DEFINITIONS = [
  { name: "timestamp", label: "Timestamp", type: "datetime", description: "Event time (UTC)" },
  { name: "source", label: "Source", type: "string", description: "Host or agent that produced the event" },
  { name: "service", label: "Service", type: "string", description: "Application or service name" },
  { name: "level", label: "Level", type: "string", description: "Severity: DEBUG, INFO, WARN, ERROR, CRITICAL" },
  { name: "message", label: "Message", type: "text", description: "Human readable log message" },
  { name: "event_type", label: "Event type", type: "string", description: "Category such as authentication or network" },
  { name: "user", label: "User", type: "string", description: "Actor associated with the event" },
  { name: "ip", label: "IP address", type: "ip", description: "Client or source IPv4 address" },
  { name: "duration_ms", label: "Duration (ms)", type: "number", description: "Request or operation duration" },
  { name: "attributes.region", label: "Region", type: "string", description: "Deployment region" },
  { name: "attributes.environment", label: "Environment", type: "string", description: "production, staging or development" },
  { name: "attributes.status_code", label: "Status code", type: "string", description: "HTTP or protocol status code" },
  { name: "attributes.path", label: "Path", type: "string", description: "Request path" },
  { name: "attributes.trace_id", label: "Trace ID", type: "string", description: "Distributed trace identifier" },
]

export const FACET_FIELDS = new Set(["source", "service", "level", "event_type", "user", "ip"])

export const DIMENSION_FIELDS = new Set([
  "source",
  "service",
  "level",
  "event_type",
  "user",
  "ip",
  "attributes.region",
  "attributes.environment",
  "attributes.status_code",
  "attributes.path",
])

export const FILTERABLE_FIELDS = new Set([
  "source",
  "service",
  "level",
  "event_type",
  "user",
  "ip",
  "message",
  "duration_ms",
  "attributes.region",
  "attributes.environment",
  "attributes.status_code",
  "attributes.path",
])

export function fieldSql(field: string, params: ParamCollector): string {
  if (field.startsWith("attributes.")) {
    const key = field.slice("attributes.".length)
    if (!ATTRIBUTE_KEY.test(key)) throw badRequest(`Invalid attribute field: ${field}`)
    return `attributes[${params.add(key)}]`
  }
  const column = LOG_COLUMNS[field]
  if (!column) throw badRequest(`Unknown log field: ${field}`)
  return column
}

export function dimensionSql(field: string, params: ParamCollector): string {
  if (!DIMENSION_FIELDS.has(field)) {
    throw badRequest(`Field "${field}" cannot be used for grouping`)
  }
  return fieldSql(field, params)
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&")
}
