import { createClient } from "@clickhouse/client"

import { config } from "../config.js"

export const clickhouse = createClient({
  url: config.clickhouse.url,
  username: config.clickhouse.username,
  password: config.clickhouse.password,
  database: config.clickhouse.database,
  request_timeout: 60_000,
})

export async function ensureLogSchema(): Promise<void> {
  await clickhouse.command({
    query: `CREATE DATABASE IF NOT EXISTS ${config.clickhouse.database}`,
  })

  await clickhouse.command({
    query: `
      CREATE TABLE IF NOT EXISTS ${config.clickhouse.database}.logs
      (
          timestamp DateTime64(3),
          tenant_id LowCardinality(String),
          source LowCardinality(String),
          service LowCardinality(String),
          level LowCardinality(String),
          message String,
          event_type LowCardinality(String),
          \`user\` String,
          ip IPv4,
          duration_ms Float64,
          attributes Map(String, String),
          INDEX idx_message message TYPE tokenbf_v1(32768, 3, 0) GRANULARITY 4,
          INDEX idx_level level TYPE set(16) GRANULARITY 1
      )
      ENGINE = MergeTree
      PARTITION BY toYYYYMM(timestamp)
      ORDER BY (tenant_id, timestamp, source)
      TTL toDateTime(timestamp) + INTERVAL 90 DAY
    `,
  })
}

export async function pingClickHouse(): Promise<boolean> {
  try {
    const result = await clickhouse.ping()
    return result.success
  } catch {
    return false
  }
}

export async function closeClickHouse(): Promise<void> {
  await clickhouse.close()
}
