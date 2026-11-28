import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { clickhouse } from "../db/clickhouse.js"
import { recordAuditForRequest } from "../lib/audit.js"
import type { TableInfo } from "../types.js"

const router = Router()

router.use(authenticate, requirePermission("tables.manage"))

async function loadTableInfo(): Promise<TableInfo> {
  const [tableResult, partsResult, columnsResult] = await Promise.all([
    clickhouse.query({
      query: `
        SELECT name, engine, partition_key, sorting_key, primary_key, engine_full
        FROM system.tables
        WHERE database = currentDatabase() AND name = 'logs'
      `,
      format: "JSONEachRow",
    }),
    clickhouse.query({
      query: `
        SELECT sum(rows) AS rows, sum(bytes_on_disk) AS bytes, count() AS parts
        FROM system.parts
        WHERE database = currentDatabase() AND table = 'logs' AND active
      `,
      format: "JSONEachRow",
    }),
    clickhouse.query({
      query: `
        SELECT name, type, position
        FROM system.columns
        WHERE database = currentDatabase() AND table = 'logs'
        ORDER BY position
      `,
      format: "JSONEachRow",
    }),
  ])

  const [tables, parts, columns] = await Promise.all([
    tableResult.json<{
      name: string
      engine: string
      partition_key: string
      sorting_key: string
      primary_key: string
      engine_full: string
    }>(),
    partsResult.json<{ rows: number | string; bytes: number | string; parts: number | string }>(),
    columnsResult.json<{ name: string; type: string; position: number | string }>(),
  ])

  const table = tables[0]
  const part = parts[0]
  const ttlMatch = table ? /TTL\s+(.+?)(?:\s+SETTINGS|$)/.exec(table.engine_full) : null

  return {
    name: "logs",
    engine: table?.engine ?? "MergeTree",
    partition_key: table?.partition_key ?? "",
    sorting_key: table?.sorting_key ?? "",
    primary_key: table?.primary_key ?? "",
    rows: Number(part?.rows ?? 0),
    bytes: Number(part?.bytes ?? 0),
    parts: Number(part?.parts ?? 0),
    ttl: ttlMatch?.[1]?.trim() ?? null,
    columns: columns.map((column) => ({
      name: column.name,
      type: column.type,
      position: Number(column.position),
    })),
  }
}

router.get("/", async (_req, res) => {
  const versionResult = await clickhouse.query({
    query: "SELECT version() AS version",
    format: "JSONEachRow",
  })
  const version = await versionResult.json<{ version: string }>()
  res.json({
    version: version[0]?.version ?? "unknown",
    tables: [await loadTableInfo()],
  })
})

router.post("/optimize", async (req, res) => {
  await clickhouse.command({ query: "OPTIMIZE TABLE logs FINAL" })
  await recordAuditForRequest(req, "TABLE_OPTIMIZE", { type: "TABLE", id: "logs", name: "logs" })
  res.json({ ok: true })
})

export { router as tablesRouter }
