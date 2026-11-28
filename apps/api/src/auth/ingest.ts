import type { NextFunction, Request, Response } from "express"

import { getDb } from "../db/mongo.js"
import { forbidden, unauthorized } from "../lib/errors.js"
import type { ApiKeyDoc } from "../types.js"
import { authenticate } from "./middleware.js"
import { sha256 } from "./keys.js"

export async function authenticateIngest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const apiKey = req.header("x-api-key")
  if (!apiKey) {
    await authenticate(req, res, (error?: unknown) => {
      if (error) {
        next(error)
        return
      }
      if (req.user && !req.user.permissions.includes("logs.ingest")) {
        next(forbidden("Missing permission: logs.ingest"))
        return
      }
      next()
    })
    return
  }

  try {
    const db = await getDb()
    const key = await db.collection<ApiKeyDoc>("api_keys").findOne({ key_hash: sha256(apiKey) })
    if (!key) throw unauthorized("Invalid API key")
    req.ingestTenantId = key.tenant_id
    await db
      .collection<ApiKeyDoc>("api_keys")
      .updateOne({ _id: key._id }, { $set: { last_used_at: new Date().toISOString() } })
    next()
  } catch (error) {
    next(error)
  }
}
