import { Router } from "express"

import {
  AlertMappingPermissions,
  alertMappingCreateSchema,
  alertMappingUpdateSchema,
  paginationSchema,
} from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { recordAudit } from "../lib/audit.js"
import { notFound } from "../lib/errors.js"
import { assertCan } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

async function loadMapping(user: SoarUser, id: string) {
  const mapping = await prisma.alertMapping.findFirst({
    where: { id, client: user.client, isdeleted: false },
  })
  if (!mapping) throw notFound("Alert mapping not found")
  return mapping
}

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const params = paginationSchema.parse(req.query)
  const where: Prisma.AlertMappingWhereInput = { client: user.client, isdeleted: false }
  if (params.search) {
    where.OR = [
      { title: { contains: params.search, mode: "insensitive" } },
      { source_index: { contains: params.search, mode: "insensitive" } },
      { identifier: { contains: params.search, mode: "insensitive" } },
    ]
  }

  const [items, total] = await prisma.$transaction([
    prisma.alertMapping.findMany({
      where,
      orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
    prisma.alertMapping.count({ where }),
  ])
  res.json({ items, total, page: params.page, limit: params.limit })
})

router.post("/", async (req, res) => {
  const user = requireUser(req)
  assertCan(user, null, AlertMappingPermissions.Create)
  const input = alertMappingCreateSchema.parse(req.body)

  const mapping = await prisma.alertMapping.create({
    data: {
      ...input,
      query: input.query === null ? undefined : (input.query as Prisma.InputJsonValue),
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
    },
  })

  await recordAudit({
    user,
    parentId: mapping.id,
    mainId: mapping.id,
    title: `Alert mapping created: ${mapping.title}`,
    description: `${mapping.type} mapping on ${mapping.source_index}`,
    action: "alertMapping.created",
    type: "alertMapping",
  })
  res.status(201).json(mapping)
})

router.get("/:id", async (req, res) => {
  const user = requireUser(req)
  const mapping = await loadMapping(user, req.params.id)
  assertCan(user, mapping, AlertMappingPermissions.Read)
  res.json(mapping)
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadMapping(user, req.params.id)
  assertCan(user, existing, AlertMappingPermissions.Update)
  const input = alertMappingUpdateSchema.parse(req.body)

  const mapping = await prisma.alertMapping.update({
    where: { id: existing.id },
    data: {
      ...input,
      query:
        input.query === undefined || input.query === null
          ? undefined
          : (input.query as Prisma.InputJsonValue),
      updatedBy: user.id,
    },
  })

  await recordAudit({
    user,
    parentId: mapping.id,
    mainId: mapping.id,
    title: `Alert mapping updated: ${mapping.title}`,
    description: "Mapping rules were changed",
    action: "alertMapping.updated",
    type: "alertMapping",
  })
  res.json(mapping)
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await loadMapping(user, req.params.id)
  assertCan(user, existing, AlertMappingPermissions.Delete)
  await prisma.alertMapping.update({
    where: { id: existing.id },
    data: { isdeleted: true, status: "disabled", updatedBy: user.id },
  })
  await recordAudit({
    user,
    parentId: existing.id,
    mainId: existing.id,
    title: `Alert mapping deleted: ${existing.title}`,
    description: "Mapping disabled and archived",
    action: "alertMapping.deleted",
    type: "alertMapping",
  })
  res.status(204).end()
})

export { router as alertMappingsRouter }
