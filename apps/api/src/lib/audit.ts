import type { Request } from "express"

import { getDb } from "../db/mongo.js"
import { newId } from "./ids.js"
import type { AuditLogDoc } from "../types.js"

interface AuditInput {
  tenant_id: string
  actor_id: string
  actor_name: string
  action: string
  resource_type: string
  resource_id?: string
  resource_name?: string
  details?: unknown
  ip?: string
}

export async function recordAudit(input: AuditInput): Promise<void> {
  const db = await getDb()
  const doc: AuditLogDoc = {
    _id: newId("audit"),
    ...input,
    created_at: new Date().toISOString(),
  }
  await db.collection<AuditLogDoc>("audit_logs").insertOne(doc)
}

export async function recordAuditForRequest(
  req: Request,
  action: string,
  resource: { type: string; id?: string; name?: string },
  details?: unknown
): Promise<void> {
  if (!req.user) return
  await recordAudit({
    tenant_id: req.user.tenant_id,
    actor_id: req.user.id,
    actor_name: req.user.name,
    action,
    resource_type: resource.type,
    resource_id: resource.id,
    resource_name: resource.name,
    details,
    ip: req.ip,
  })
}
