import { Router } from "express"

import { prisma } from "../db/prisma.js"
import { coreHealthy } from "../lib/core.js"

const router = Router()

router.get("/", async (_req, res) => {
  const [database, core] = await Promise.all([
    prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false),
    coreHealthy(),
  ])
  res.status(database ? 200 : 503).json({
    ok: database,
    service: "soar-api",
    database,
    flowEngine: core,
    time: new Date().toISOString(),
  })
})

export { router as healthRouter }
