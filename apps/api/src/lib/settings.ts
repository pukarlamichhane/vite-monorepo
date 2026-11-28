import { getDb } from "../db/mongo.js"
import type { SettingsDoc } from "../types.js"

export const DEFAULT_SETTINGS: Omit<SettingsDoc, "_id" | "tenant_id" | "updated_at"> = {
  max_results: 1000,
  query_timeout_seconds: 30,
  default_time_range: "24h",
  refresh_intervals: [0, 10, 30, 60, 300],
  allow_export: true,
}

export async function getSettings(tenantId: string): Promise<SettingsDoc> {
  const db = await getDb()
  const doc = await db.collection<SettingsDoc>("settings").findOne({ tenant_id: tenantId })
  if (doc) return doc
  return {
    _id: `settings_${tenantId}`,
    tenant_id: tenantId,
    ...DEFAULT_SETTINGS,
    updated_at: new Date(0).toISOString(),
  }
}
