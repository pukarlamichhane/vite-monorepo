import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { clickhouse } from "../db/clickhouse.js"
import { getDb } from "../db/mongo.js"
import { realtimeClientCount } from "../realtime.js"

const router = Router()

router.use(authenticate, requirePermission("system.read"))

async function clickhouseHealth(tenantId: string) {
  const started = Date.now()
  try {
    const [versionResult, hourResult, dayResult, partsResult] = await Promise.all([
      clickhouse.query({ query: "SELECT version() AS version", format: "JSONEachRow" }),
      clickhouse.query({
        query:
          "SELECT count() AS count FROM logs WHERE tenant_id = {tenant:String} AND timestamp >= now() - INTERVAL 1 HOUR",
        query_params: { tenant: tenantId },
        format: "JSONEachRow",
        clickhouse_settings: { output_format_json_quote_64bit_integers: 0 },
      }),
      clickhouse.query({
        query:
          "SELECT count() AS count FROM logs WHERE tenant_id = {tenant:String} AND timestamp >= now() - INTERVAL 24 HOUR",
        query_params: { tenant: tenantId },
        format: "JSONEachRow",
        clickhouse_settings: { output_format_json_quote_64bit_integers: 0 },
      }),
      clickhouse.query({
        query: `
          SELECT sum(rows) AS rows, sum(bytes_on_disk) AS bytes, count() AS parts
          FROM system.parts
          WHERE database = currentDatabase() AND table = 'logs' AND active
        `,
        format: "JSONEachRow",
        clickhouse_settings: { output_format_json_quote_64bit_integers: 0 },
      }),
    ])
    const [version, hour, day, parts] = await Promise.all([
      versionResult.json<{ version: string }>(),
      hourResult.json<{ count: number | string }>(),
      dayResult.json<{ count: number | string }>(),
      partsResult.json<{ rows: number | string; bytes: number | string; parts: number | string }>(),
    ])
    const part = parts[0]
    return {
      ok: true,
      latency_ms: Date.now() - started,
      version: version[0]?.version,
      ingestion_last_hour: Number(hour[0]?.count ?? 0),
      ingestion_last_day: Number(day[0]?.count ?? 0),
      storage: {
        rows: Number(part?.rows ?? 0),
        bytes: Number(part?.bytes ?? 0),
        parts: Number(part?.parts ?? 0),
      },
    }
  } catch (error) {
    return {
      ok: false,
      latency_ms: Date.now() - started,
      error: error instanceof Error ? error.message : "ClickHouse unavailable",
      ingestion_last_hour: 0,
      ingestion_last_day: 0,
      storage: { rows: 0, bytes: 0, parts: 0 },
    }
  }
}

router.get("/", async (req, res) => {
  const db = await getDb()
  const mongoStarted = Date.now()
  let mongoOk = false
  try {
    await db.command({ ping: 1 })
    mongoOk = true
  } catch {
    mongoOk = false
  }
  const mongoLatency = Date.now() - mongoStarted

  const [clickhouseState, counts] = await Promise.all([
    clickhouseHealth(req.user!.tenant_id),
    Promise.all([
      db.collection("users").countDocuments({ tenant_id: req.user!.tenant_id }),
      db.collection("dashboards").countDocuments({ tenant_id: req.user!.tenant_id }),
      db.collection("visualizations").countDocuments({ tenant_id: req.user!.tenant_id }),
      db.collection("saved_searches").countDocuments({ tenant_id: req.user!.tenant_id }),
      db.collection("streams").countDocuments({ tenant_id: req.user!.tenant_id }),
    ]),
  ])

  res.json({
    status: mongoOk && clickhouseState.ok ? "ok" : "degraded",
    uptime_seconds: Math.round(process.uptime()),
    node: {
      version: process.version,
      memory_mb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    },
    mongo: { ok: mongoOk, latency_ms: mongoLatency },
    clickhouse: clickhouseState,
    realtime: { connections: realtimeClientCount() },
    counts: {
      users: counts[0],
      dashboards: counts[1],
      visualizations: counts[2],
      saved_searches: counts[3],
      streams: counts[4],
    },
  })
})

export { router as healthRouter }
