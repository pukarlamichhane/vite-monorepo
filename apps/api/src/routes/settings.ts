import { Router } from "express"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { toSettingsDto } from "../lib/dto.js"
import { getSettings } from "../lib/settings.js"
import { settingsInputSchema } from "../schemas.js"
import type { SettingsDoc } from "../types.js"

const router = Router()

router.use(authenticate, requirePermission("settings.manage"))

router.get("/", async (req, res) => {
  res.json(toSettingsDto(await getSettings(req.user!.tenant_id)))
})

router.put("/", async (req, res) => {
  const body = settingsInputSchema.parse(req.body)
  const tenantId = req.user!.tenant_id
  const now = new Date().toISOString()
  const db = await getDb()
  await db.collection<SettingsDoc>("settings").updateOne(
    { tenant_id: tenantId },
    {
      $set: { ...body, updated_at: now },
      $setOnInsert: { _id: `settings_${tenantId}`, tenant_id: tenantId },
    },
    { upsert: true }
  )
  await recordAuditForRequest(req, "SETTINGS_UPDATE", { type: "SETTINGS", id: tenantId, name: "Settings" })
  res.json(toSettingsDto(await getSettings(tenantId)))
})

export { router as settingsRouter }
