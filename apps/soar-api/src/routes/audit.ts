import { Router } from "express"
import { z } from "zod"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"

const router = Router()

const querySchema = z.object({
  parentId: z.string().max(80).optional(),
  mainId: z.string().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const params = querySchema.parse(req.query)
  const where = {
    client: user.client,
    ...(params.parentId ? { parentId: params.parentId } : {}),
    ...(params.mainId ? { mainId: params.mainId } : {}),
  }
  const items = await prisma.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: params.limit,
  })
  res.json({ items })
})

export { router as auditRouter }
