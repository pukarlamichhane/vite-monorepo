import { Router } from "express"
import type { Filter } from "mongodb"
import { z } from "zod"

import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { toAuditDto } from "../lib/dto.js"
import type { AuditLogDoc } from "../types.js"

const router = Router()

router.use(authenticate)

const listSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  action: z.string().max(80).optional(),
  resource_type: z.string().max(40).optional(),
  q: z.string().max(200).optional(),
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
})

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

router.get("/", requirePermission("audit.read"), async (req, res) => {
  const query = listSchema.parse(req.query)
  const filter: Filter<AuditLogDoc> = { tenant_id: req.user!.tenant_id }
  if (query.action) filter.action = query.action
  if (query.resource_type) filter.resource_type = query.resource_type
  if (query.q) {
    const regex = { $regex: escapeRegex(query.q), $options: "i" }
    filter.$or = [
      { actor_name: regex },
      { resource_name: regex },
      { resource_id: regex },
      { action: regex },
    ]
  }
  if (query.from || query.to) {
    const created: Record<string, string> = {}
    if (query.from) created.$gte = query.from
    if (query.to) created.$lte = query.to
    filter.created_at = created as never
  }

  const db = await getDb()
  const collection = db.collection<AuditLogDoc>("audit_logs")
  const [items, total] = await Promise.all([
    collection
      .find(filter)
      .sort({ created_at: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    collection.countDocuments(filter),
  ])
  res.json({ items: items.map(toAuditDto), total, page: query.page, limit: query.limit })
})

export { router as auditRouter }
