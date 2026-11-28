import { randomBytes } from "node:crypto"
import { Router } from "express"

import { sha256 } from "../auth/keys.js"
import { authenticate, requirePermission } from "../auth/middleware.js"
import { getDb } from "../db/mongo.js"
import { recordAuditForRequest } from "../lib/audit.js"
import { notFound } from "../lib/errors.js"
import { newId } from "../lib/ids.js"
import type { ApiKeyDoc } from "../types.js"

const router = Router()

router.use(authenticate, requirePermission("ingestion.manage"))

export const DEMO_API_KEY = "lpk_live_tenant001_demo_key"

router.get("/", async (req, res) => {
  const db = await getDb()
  const keys = await db
    .collection<ApiKeyDoc>("api_keys")
    .find({ tenant_id: req.user!.tenant_id })
    .sort({ created_at: -1 })
    .toArray()

  res.json({
    endpoint: "/api/v1/logs/ingest",
    header: "x-api-key",
    demo_api_key: process.env.NODE_ENV === "production" ? null : DEMO_API_KEY,
    sample_curl: `curl -X POST http://localhost:4000/api/v1/logs/ingest \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: ${DEMO_API_KEY}" \\
  -d '{"source":"web-server-01","service":"authentication","level":"ERROR","message":"Failed login attempt","user":"admin","ip":"192.168.1.10","event_type":"authentication"}'`,
    keys: keys.map((key) => ({
      id: key._id,
      name: key.name,
      prefix: key.prefix,
      created_at: key.created_at,
      last_used_at: key.last_used_at,
    })),
  })
})

router.post("/keys", async (req, res) => {
  const name =
    typeof req.body?.name === "string" && req.body.name.trim().length > 0
      ? req.body.name.trim().slice(0, 80)
      : "Ingestion key"
  const secret = `lpk_live_${randomBytes(18).toString("base64url")}`
  const doc: ApiKeyDoc = {
    _id: newId("key"),
    tenant_id: req.user!.tenant_id,
    name,
    prefix: secret.slice(0, 16),
    key_hash: sha256(secret),
    created_at: new Date().toISOString(),
  }
  const db = await getDb()
  await db.collection<ApiKeyDoc>("api_keys").insertOne(doc)
  await recordAuditForRequest(req, "API_KEY_CREATE", { type: "API_KEY", id: doc._id, name: doc.name })
  res.status(201).json({
    key: secret,
    item: {
      id: doc._id,
      name: doc.name,
      prefix: doc.prefix,
      created_at: doc.created_at,
    },
  })
})

router.delete("/keys/:id", async (req, res) => {
  const db = await getDb()
  const key = await db
    .collection<ApiKeyDoc>("api_keys")
    .findOne({ _id: String(req.params.id), tenant_id: req.user!.tenant_id })
  if (!key) throw notFound("API key not found")
  await db.collection<ApiKeyDoc>("api_keys").deleteOne({ _id: key._id })
  await recordAuditForRequest(req, "API_KEY_DELETE", { type: "API_KEY", id: key._id, name: key.name })
  res.json({ ok: true })
})

export { router as ingestionRouter }
