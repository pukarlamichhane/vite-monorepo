import { Router } from "express"

import { IocPermissions, iocUpdateSchema } from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { recordAudit } from "../lib/audit.js"
import { notFound } from "../lib/errors.js"
import { assertCan } from "../permissions.js"

const router = Router()

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const search = typeof req.query.search === "string" ? req.query.search.slice(0, 200) : undefined
  const iocType = typeof req.query.iocType === "string" ? req.query.iocType : undefined

  const where: Prisma.IocWhereInput = { client: user.client }
  if (iocType) where.iocType = iocType as Prisma.IocWhereInput["iocType"]
  if (search) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { description: { contains: search, mode: "insensitive" } },
      { value: { has: search } },
    ]
  }

  const items = await prisma.ioc.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { incident: { select: { id: true, title: true, severity: true } } },
  })
  res.json({ items })
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await prisma.ioc.findFirst({ where: { id: req.params.id, client: user.client } })
  if (!existing) throw notFound("IOC not found")
  assertCan(user, existing, IocPermissions.Update)
  const input = iocUpdateSchema.parse(req.body)

  const ioc = await prisma.ioc.update({
    where: { id: existing.id },
    data: { ...input, updatedBy: user.id },
  })

  await recordAudit({
    user,
    parentId: ioc.incidentid,
    mainId: ioc.id,
    title: `IOC updated: ${ioc.title}`,
    description: "Indicator details were changed",
    action: "ioc.updated",
    type: "ioc",
    changes: input,
  })
  res.json(ioc)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await prisma.ioc.findFirst({ where: { id: req.params.id, client: user.client } })
  if (!existing) throw notFound("IOC not found")
  assertCan(user, existing, IocPermissions.Delete)
  await prisma.ioc.delete({ where: { id: existing.id } })
  await recordAudit({
    user,
    parentId: existing.incidentid,
    mainId: existing.id,
    title: `IOC deleted: ${existing.title}`,
    description: `${existing.iocType} indicator removed`,
    action: "ioc.deleted",
    type: "ioc",
  })
  res.status(204).end()
})

export { router as iocsRouter }
