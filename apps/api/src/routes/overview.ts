import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { clickhouse } from "../db/clickhouse.js"
import { getDb } from "../db/mongo.js"
import { toAuditDto } from "../lib/dto.js"
import { resolveTimeRange } from "../lib/time.js"
import { buildLogWhere, SEARCH_COLUMNS } from "../query/logs.js"
import type { AuditLogDoc, LogRecord } from "../types.js"

const router = Router()

router.use(authenticate, requirePermission("logs.read"))

interface CountRow {
  count: number | string
}

async function chJson<T>(query: string, params: Record<string, string | number>): Promise<T[]> {
  const result = await clickhouse.query({
    query,
    query_params: params,
    format: "JSONEachRow",
    clickhouse_settings: { output_format_json_quote_64bit_integers: 0 },
  })
  return result.json<T>()
}

router.get("/", async (req, res) => {
  const user = req.user!
  const range = resolveTimeRange(
    typeof req.query.from === "string" ? req.query.from : undefined,
    typeof req.query.to === "string" ? req.query.to : undefined
  )
  const duration = range.toMs - range.fromMs
  const previousFrom = new Date(range.fromMs - duration).toISOString()
  const current = buildLogWhere({ tenant_id: user.tenant_id, from: range.from, to: range.to })
  const previous = buildLogWhere({ tenant_id: user.tenant_id, from: previousFrom, to: range.from })

  const [totalRows, previousRows, levelRows, trendRows, sourceRows, recentErrors] = await Promise.all([
    chJson<CountRow>(`SELECT count() AS count FROM logs WHERE ${current.where}`, current.params),
    chJson<CountRow>(`SELECT count() AS count FROM logs WHERE ${previous.where}`, previous.params),
    chJson<{ level: string; count: number | string }>(
      `SELECT level, count() AS count FROM logs WHERE ${current.where} GROUP BY level ORDER BY count DESC`,
      current.params
    ),
    chJson<{ bucket: string; count: number | string }>(
      `SELECT
        formatDateTime(toStartOfInterval(timestamp, INTERVAL 3600 SECOND), '%Y-%m-%dT%H:%i:%s.%fZ', 'UTC') AS bucket,
        count() AS count
      FROM logs
      WHERE ${current.where}
      GROUP BY bucket
      ORDER BY bucket ASC`,
      current.params
    ),
    chJson<{ source: string; count: number | string }>(
      `SELECT source, count() AS count FROM logs WHERE ${current.where} GROUP BY source ORDER BY count DESC LIMIT 5`,
      current.params
    ),
    chJson<LogRecord>(
      `SELECT ${SEARCH_COLUMNS} FROM logs WHERE ${current.where} AND level IN ('ERROR', 'CRITICAL') ORDER BY timestamp DESC LIMIT 5`,
      current.params
    ),
  ])

  const db = await getDb()
  const [dashboards, visualizations, savedSearches, streams, users, auditDocs] = await Promise.all([
    db.collection("dashboards").countDocuments({ tenant_id: user.tenant_id }),
    db.collection("visualizations").countDocuments({ tenant_id: user.tenant_id }),
    db.collection("saved_searches").countDocuments({ tenant_id: user.tenant_id }),
    db.collection("streams").countDocuments({ tenant_id: user.tenant_id }),
    db.collection("users").countDocuments({ tenant_id: user.tenant_id }),
    db
      .collection<AuditLogDoc>("audit_logs")
      .find({ tenant_id: user.tenant_id })
      .sort({ created_at: -1 })
      .limit(6)
      .toArray(),
  ])

  const levelCounts = new Map(levelRows.map((row) => [row.level, Number(row.count)]))
  res.json({
    range: { from: range.from, to: range.to },
    totals: {
      events: Number(totalRows[0]?.count ?? 0),
      previous_events: Number(previousRows[0]?.count ?? 0),
      errors: levelCounts.get("ERROR") ?? 0,
      warnings: levelCounts.get("WARN") ?? 0,
      criticals: levelCounts.get("CRITICAL") ?? 0,
    },
    by_level: levelRows.map((row) => ({ level: row.level, count: Number(row.count) })),
    trend: trendRows.map((row) => ({ bucket: row.bucket, count: Number(row.count) })),
    top_sources: sourceRows.map((row) => ({ source: row.source, count: Number(row.count) })),
    recent_errors: recentErrors,
    counts: { dashboards, visualizations, saved_searches: savedSearches, streams, users },
    recent_audit: auditDocs.map(toAuditDto),
  })
})

export { router as overviewRouter }
