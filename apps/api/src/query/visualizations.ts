import { badRequest } from "../lib/errors.js"
import { normalizeBucket } from "../lib/time.js"
import type { VizConfig, VizFilter } from "../types.js"
import { ParamCollector, dimensionSql, escapeLike, fieldSql, FILTERABLE_FIELDS } from "./fields.js"

export interface VizRange {
  tenant_id: string
  from: string
  to: string
  fromMs: number
  toMs: number
}

export type VizResultKind = "metric" | "timeseries" | "categories"

export interface BuiltVizQuery {
  query: string
  params: Record<string, string | number>
  kind: VizResultKind
  bucketSeconds?: number
  groupBy: string[]
  limit: number
}

const STRING_OPERATORS = new Set(["eq", "neq", "contains", "in"])

function compileFilter(filter: VizFilter, params: ParamCollector): string {
  if (!FILTERABLE_FIELDS.has(filter.field)) {
    throw badRequest(`Unknown or non-filterable field: ${filter.field}`)
  }
  if (!STRING_OPERATORS.has(filter.operator)) {
    throw badRequest(`Unsupported filter operator: ${filter.operator}`)
  }
  const expression = fieldSql(filter.field, params)
  const isNumeric = filter.field === "duration_ms"

  if (filter.operator === "in") {
    const values = Array.isArray(filter.value) ? filter.value : [filter.value]
    if (values.length === 0) return "1 = 1"
    if (values.length > 50) throw badRequest("Too many filter values")
    const placeholders = values.map((value) => {
      if (isNumeric) {
        if (!/^\d+(\.\d+)?$/.test(value)) throw badRequest("duration_ms expects numeric values")
        return `toFloat64(${params.add(value)})`
      }
      return params.add(value)
    })
    return `${expression} IN (${placeholders.join(", ")})`
  }

  if (Array.isArray(filter.value)) {
    throw badRequest(`Filter operator ${filter.operator} expects a single value`)
  }
  const value = filter.value
  if (filter.operator === "contains") {
    if (isNumeric) throw badRequest("duration_ms does not support contains")
    return `${expression} ILIKE ${params.add(`%${escapeLike(value)}%`)}`
  }
  if (isNumeric) {
    if (!/^\d+(\.\d+)?$/.test(value)) throw badRequest("duration_ms expects a numeric value")
    const operator = filter.operator === "eq" ? "=" : "!="
    return `${expression} ${operator} toFloat64(${params.add(value)})`
  }
  const operator = filter.operator === "eq" ? "=" : "!="
  return `${expression} ${operator} ${params.add(value)}`
}

function aggregationSql(config: VizConfig, params: ParamCollector): string {
  const fn = config.aggregation.function
  const field = config.aggregation.field
  switch (fn) {
    case "count":
      return "count()"
    case "count_distinct":
      if (!field) throw badRequest("count_distinct requires a field")
      return `uniqExact(${dimensionSql(field, params)})`
    case "sum":
    case "avg":
    case "min":
    case "max": {
      const target = field ?? "duration_ms"
      if (target !== "duration_ms") {
        throw badRequest(`${fn} is only supported on duration_ms`)
      }
      return `${fn}(duration_ms)`
    }
    default:
      throw badRequest(`Unsupported aggregation function: ${String(fn)}`)
  }
}

export function buildVizQuery(config: VizConfig, range: VizRange): BuiltVizQuery {
  if (config.table !== "logs") {
    throw badRequest('Only the "logs" table is available')
  }
  const params = new ParamCollector()

  const clauses = [
    `tenant_id = ${params.add(range.tenant_id)}`,
    `timestamp >= parseDateTime64BestEffort(${params.add(range.from)}, 3)`,
    `timestamp <= parseDateTime64BestEffort(${params.add(range.to)}, 3)`,
  ]

  for (const filter of config.filters.slice(0, 20)) {
    clauses.push(compileFilter(filter, params))
  }

  const groupBy = [...new Set(config.groupBy)].slice(0, 2)
  const dimensions = groupBy.map((field) => ({
    field,
    alias: `d${groupBy.indexOf(field)}`,
    sql: dimensionSql(field, params),
  }))

  const useTime = config.intervalSeconds !== undefined
  const bucketSeconds = useTime
    ? normalizeBucket(config.intervalSeconds, range.fromMs, range.toMs)
    : undefined

  const selectParts: string[] = []
  if (bucketSeconds) {
    selectParts.push(
      `formatDateTime(toStartOfInterval(timestamp, INTERVAL ${bucketSeconds} SECOND), '%Y-%m-%dT%H:%i:%s.%fZ', 'UTC') AS bucket`
    )
  }
  for (const dimension of dimensions) {
    selectParts.push(`${dimension.sql} AS ${dimension.alias}`)
  }
  selectParts.push(`toFloat64(${aggregationSql(config, params)}) AS value`)

  const groupParts: string[] = []
  if (bucketSeconds) groupParts.push("bucket")
  for (const dimension of dimensions) groupParts.push(dimension.alias)

  const kind: VizResultKind = bucketSeconds
    ? "timeseries"
    : dimensions.length > 0
      ? "categories"
      : "metric"

  let direction: "ASC" | "DESC" = "DESC"
  if (config.sort?.direction === "asc") direction = "ASC"
  let orderBy: string
  if (bucketSeconds) {
    orderBy = `bucket ASC${dimensions.length > 0 ? ", d0 ASC" : ""}`
  } else {
    const sortField = config.sort?.field ?? "value"
    const column =
      sortField === "label" && dimensions.length > 0
        ? "d0"
        : sortField === "bucket" && bucketSeconds
          ? "bucket"
          : "value"
    orderBy = `${column} ${direction}`
  }

  const defaultLimit = kind === "metric" ? 1 : bucketSeconds ? 3000 : 200
  const requestedLimit = config.limit ?? defaultLimit
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 5000) {
    throw badRequest("Limit must be between 1 and 5000")
  }
  const limit = kind === "metric" ? 1 : requestedLimit

  const query = `
    SELECT ${selectParts.join(", ")}
    FROM logs
    WHERE ${clauses.join(" AND ")}
    ${groupParts.length > 0 ? `GROUP BY ${groupParts.join(", ")}` : ""}
    ORDER BY ${orderBy}
    LIMIT ${limit}
  `

  return {
    query,
    params: params.values,
    kind,
    bucketSeconds,
    groupBy,
    limit,
  }
}

export interface VizRow {
  bucket?: string
  d0?: string
  d1?: string
  value?: number | string
}

export function normalizeRows(rows: VizRow[]): VizRow[] {
  return rows.map((row) => ({
    ...row,
    value: row.value === undefined ? 0 : Number(row.value),
  }))
}
