import { Router } from "express"
import { z } from "zod"

import { authenticateIngest } from "../auth/ingest.js"
import { authenticate, requirePermission } from "../auth/middleware.js"
import { clickhouse } from "../db/clickhouse.js"
import { badRequest, forbidden } from "../lib/errors.js"
import { toCsv } from "../lib/csv.js"
import { getSettings } from "../lib/settings.js"
import { chooseBucketSeconds, resolveTimeRange, toClickHouseDate } from "../lib/time.js"
import { ParamCollector, fieldSql, FACET_FIELDS, LOG_FIELD_DEFINITIONS } from "../query/fields.js"
import { buildLogWhere, type LogFilters, SEARCH_COLUMNS } from "../query/logs.js"
import { emitLogs } from "../realtime.js"
import { ingestPayloadSchema, logSearchSchema } from "../schemas.js"
import type { LogRecord } from "../types.js"

const router = Router()

const CH_SETTINGS = { output_format_json_quote_64bit_integers: 0 as const }

const IPv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/

function normalizeIp(value: string): string {
  const match = IPv4.exec(value.trim())
  if (!match) return "0.0.0.0"
  const parts = match.slice(1).map((part) => Number(part))
  if (parts.some((part) => part > 255)) return "0.0.0.0"
  return parts.join(".")
}

const filterQuerySchema = z.record(z.string(), z.array(z.string().max(500))).optional()

function parseFilterQuery(raw: unknown): LogFilters | undefined {
  if (typeof raw !== "string" || raw.length === 0) return undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw badRequest("Invalid filters JSON")
  }
  return filterQuerySchema.parse(parsed) as LogFilters | undefined
}

router.post("/ingest", authenticateIngest, async (req, res) => {
  const tenantId = req.ingestTenantId ?? req.user?.tenant_id
  if (!tenantId) throw forbidden("Tenant could not be resolved")

  const payload = ingestPayloadSchema.parse(req.body)
  const items = Array.isArray(payload)
    ? payload
    : "logs" in payload
      ? payload.logs
      : [payload]

  const now = new Date()
  const records: LogRecord[] = items.map((item) => {
    const timestamp = item.timestamp ? new Date(item.timestamp) : now
    if (Number.isNaN(timestamp.getTime())) throw badRequest("Invalid log timestamp")
    return {
      timestamp: toClickHouseDate(timestamp),
      tenant_id: tenantId,
      source: item.source,
      service: item.service,
      level: item.level.toUpperCase().slice(0, 20),
      message: item.message,
      event_type: item.event_type,
      user: item.user,
      ip: normalizeIp(item.ip),
      duration_ms: item.duration_ms,
      attributes: item.attributes,
    }
  })

  await clickhouse.insert({
    table: "logs",
    values: records,
    format: "JSONEachRow",
  })

  const liveRecords = records
    .slice(0, 200)
    .map((record) => ({
      ...record,
      timestamp: `${record.timestamp.replace(" ", "T")}Z`,
    }))
  emitLogs(tenantId, liveRecords)

  res.status(202).json({ accepted: records.length })
})

router.use(authenticate)

router.post("/search", requirePermission("logs.read"), async (req, res) => {
  const body = logSearchSchema.parse(req.body)
  const user = req.user!
  const settings = await getSettings(user.tenant_id)
  const range = resolveTimeRange(body.from, body.to)
  const built = buildLogWhere({
    tenant_id: user.tenant_id,
    from: range.from,
    to: range.to,
    query: body.query,
    filters: body.filters,
  })

  const limit = Math.min(body.limit, settings.max_results)
  const offset = (body.page - 1) * limit
  const bucketSeconds = chooseBucketSeconds(range.fromMs, range.toMs)
  const started = Date.now()

  const whereSql = `
    SELECT ${SEARCH_COLUMNS}
    FROM logs
    WHERE ${built.where}
    ORDER BY timestamp DESC
    LIMIT {limit:UInt32} OFFSET {offset:UInt32}
  `
  const countSql = `SELECT count() AS total FROM logs WHERE ${built.where}`
  const histogramSql = `
    SELECT
      formatDateTime(toStartOfInterval(timestamp, INTERVAL ${bucketSeconds} SECOND), '%Y-%m-%dT%H:%i:%s.%fZ', 'UTC') AS bucket,
      count() AS count
    FROM logs
    WHERE ${built.where}
    GROUP BY bucket
    ORDER BY bucket ASC
  `

  const [data, countRows, histogramRows] = await Promise.all([
    clickhouse
      .query({
        query: whereSql,
        query_params: { ...built.params, limit, offset },
        format: "JSONEachRow",
        clickhouse_settings: { ...CH_SETTINGS, max_execution_time: settings.query_timeout_seconds },
      })
      .then((result) => result.json<LogRecord>()),
    clickhouse
      .query({
        query: countSql,
        query_params: built.params,
        format: "JSONEachRow",
        clickhouse_settings: { ...CH_SETTINGS, max_execution_time: settings.query_timeout_seconds },
      })
      .then((result) => result.json<{ total: number | string }>()),
    clickhouse
      .query({
        query: histogramSql,
        query_params: built.params,
        format: "JSONEachRow",
        clickhouse_settings: { ...CH_SETTINGS, max_execution_time: settings.query_timeout_seconds },
      })
      .then((result) => result.json<{ bucket: string; count: number | string }>()),
  ])

  res.json({
    data,
    total: Number(countRows[0]?.total ?? 0),
    page: body.page,
    limit,
    took_ms: Date.now() - started,
    range: { from: range.from, to: range.to },
    histogram: {
      bucket_seconds: bucketSeconds,
      buckets: histogramRows.map((row) => ({ bucket: row.bucket, count: Number(row.count) })),
    },
  })
})

router.get("/fields", requirePermission("logs.read"), (_req, res) => {
  res.json({ fields: LOG_FIELD_DEFINITIONS })
})

router.get("/facets", requirePermission("logs.read"), async (req, res) => {
  const field = String(req.query.field ?? "")
  if (!FACET_FIELDS.has(field)) throw badRequest("Unknown facet field")
  const range = resolveTimeRange(
    typeof req.query.from === "string" ? req.query.from : undefined,
    typeof req.query.to === "string" ? req.query.to : undefined
  )
  const params = new ParamCollector()
  const where = [
    `tenant_id = ${params.add(req.user!.tenant_id)}`,
    `timestamp >= parseDateTime64BestEffort(${params.add(range.from)}, 3)`,
    `timestamp <= parseDateTime64BestEffort(${params.add(range.to)}, 3)`,
  ].join(" AND ")
  const expression = fieldSql(field, params)

  const result = await clickhouse.query({
    query: `
      SELECT toString(${expression}) AS value, count() AS count
      FROM logs
      WHERE ${where}
        AND toString(${expression}) != ''
      GROUP BY value
      ORDER BY count DESC
      LIMIT 50
    `,
    query_params: params.values,
    format: "JSONEachRow",
    clickhouse_settings: CH_SETTINGS,
  })
  const rows = await result.json<{ value: string; count: number | string }>()
  res.json({ field, values: rows.map((row) => ({ value: row.value, count: Number(row.count) })) })
})

router.get("/export", requirePermission("logs.export"), async (req, res) => {
  const user = req.user!
  const settings = await getSettings(user.tenant_id)
  if (!settings.allow_export) throw forbidden("Export is disabled for this tenant")

  const format = String(req.query.format ?? "csv")
  if (format !== "csv" && format !== "json") throw badRequest("Format must be csv or json")
  const range = resolveTimeRange(
    typeof req.query.from === "string" ? req.query.from : undefined,
    typeof req.query.to === "string" ? req.query.to : undefined
  )
  const query = typeof req.query.query === "string" ? req.query.query : undefined
  const filters = parseFilterQuery(req.query.filters)
  const requestedLimit = Number(req.query.limit ?? settings.max_results)
  const limit = Math.min(
    Number.isFinite(requestedLimit) ? Math.max(1, requestedLimit) : settings.max_results,
    10000
  )
  const built = buildLogWhere({
    tenant_id: user.tenant_id,
    from: range.from,
    to: range.to,
    query,
    filters,
  })

  const result = await clickhouse.query({
    query: `
      SELECT ${SEARCH_COLUMNS}
      FROM logs
      WHERE ${built.where}
      ORDER BY timestamp DESC
      LIMIT ${limit}
    `,
    query_params: built.params,
    format: "JSONEachRow",
    clickhouse_settings: { ...CH_SETTINGS, max_execution_time: settings.query_timeout_seconds },
  })
  const rows = await result.json<LogRecord>()
  const filename = `logs-${new Date().toISOString().replace(/[:.]/g, "-")}`

  if (format === "json") {
    res.setHeader("Content-Type", "application/json")
    res.setHeader("Content-Disposition", `attachment; filename="${filename}.json"`)
    res.send(JSON.stringify(rows, null, 2))
    return
  }

  const csv = toCsv(rows as unknown as Record<string, unknown>[], [
    "timestamp",
    "tenant_id",
    "source",
    "service",
    "level",
    "event_type",
    "user",
    "ip",
    "duration_ms",
    "message",
    "attributes",
  ])
  res.setHeader("Content-Type", "text/csv; charset=utf-8")
  res.setHeader("Content-Disposition", `attachment; filename="${filename}.csv"`)
  res.send(csv)
})

export { router as logsRouter }
