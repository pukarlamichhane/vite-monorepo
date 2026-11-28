import { Router } from "express"

import {
  SoarPermissions,
  integrationCreateSchema,
  integrationTestSchema,
  integrationUpdateSchema,
} from "@workspace/schemas"
import type { Prisma } from "../../generated/prisma/client.js"

import { requireUser } from "../auth/middleware.js"
import { prisma } from "../db/prisma.js"
import { badRequest, notFound } from "../lib/errors.js"
import { decryptSecrets, encryptSecrets } from "../lib/secrets.js"
import { assertPublicHttpUrl } from "../lib/ssrf.js"
import { assertCan, assertGlobal } from "../permissions.js"
import type { SoarUser } from "../types.js"

const router = Router()

function sanitize(row: {
  id: string
  name: string
  vendor: string
  category: string
  baseUrl: string
  authType: string
  credentials: string
  headers: unknown
  actions: unknown
  enabled: boolean
  status: string
  lastCheckedAt: Date | null
  createdAt: Date
  updatedAt: Date
}) {
  const { credentials, ...rest } = row
  return { ...rest, credentialKeys: Object.keys(decryptSecrets(credentials)) }
}

function assertIntegrationAccess(user: SoarUser, integration: { createdBy: string }) {
  assertCan(user, { createdBy: integration.createdBy, assignee: [] }, SoarPermissions.Execution)
}

function resolveBaseUrl(baseUrl: string, path: string): string {
  const normalized = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`
  return new URL(path.replace(/^\//, ""), normalized).toString()
}

function buildHeaders(
  authType: string,
  credentials: Record<string, string>,
  extra: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = { ...extra }
  if (authType === "api_key") {
    headers[credentials.headerName || "X-API-Key"] = credentials.value ?? credentials.apiKey ?? ""
  } else if (authType === "bearer") {
    headers.Authorization = `Bearer ${credentials.token ?? credentials.accessToken ?? ""}`
  } else if (authType === "basic") {
    headers.Authorization = `Basic ${Buffer.from(`${credentials.username ?? ""}:${credentials.password ?? ""}`).toString("base64")}`
  } else if (authType === "oauth2") {
    headers.Authorization = `Bearer ${credentials.accessToken ?? ""}`
  }
  return headers
}

router.get("/", async (req, res) => {
  const user = requireUser(req)
  const items = await prisma.integration.findMany({
    where: { client: user.client },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  })
  res.json({ items: items.map(sanitize) })
})

router.post("/", async (req, res) => {
  const user = requireUser(req)
  assertGlobal(user, SoarPermissions.Execution)
  const input = integrationCreateSchema.parse(req.body ?? {})
  const integration = await prisma.integration.create({
    data: {
      client: user.client,
      createdBy: user.id,
      updatedBy: user.id,
      name: input.name,
      vendor: input.vendor,
      category: input.category,
      baseUrl: input.baseUrl,
      authType: input.authType,
      credentials: encryptSecrets(input.credentials),
      headers: input.headers as Prisma.InputJsonValue,
      actions: input.actions as unknown as Prisma.InputJsonValue,
      enabled: input.enabled,
    },
  })
  res.status(201).json(sanitize(integration))
})

router.put("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await prisma.integration.findFirst({
    where: { id: req.params.id, client: user.client },
  })
  if (!existing) throw notFound("Integration not found")
  assertIntegrationAccess(user, existing)
  const input = integrationUpdateSchema.parse(req.body ?? {})
  const integration = await prisma.integration.update({
    where: { id: existing.id },
    data: {
      name: input.name,
      vendor: input.vendor,
      category: input.category,
      baseUrl: input.baseUrl,
      authType: input.authType,
      headers: input.headers as Prisma.InputJsonValue | undefined,
      actions: input.actions as unknown as Prisma.InputJsonValue | undefined,
      enabled: input.enabled,
      credentials:
        input.credentials && Object.keys(input.credentials).length > 0
          ? encryptSecrets(input.credentials)
          : undefined,
      updatedBy: user.id,
    },
  })
  res.json(sanitize(integration))
})

router.delete("/:id", async (req, res) => {
  const user = requireUser(req)
  const existing = await prisma.integration.findFirst({
    where: { id: req.params.id, client: user.client },
  })
  if (!existing) throw notFound("Integration not found")
  assertIntegrationAccess(user, existing)
  await prisma.integration.delete({ where: { id: existing.id } })
  res.status(204).end()
})

router.post("/:id/test", async (req, res) => {
  const user = requireUser(req)
  const existing = await prisma.integration.findFirst({
    where: { id: req.params.id, client: user.client },
  })
  if (!existing) throw notFound("Integration not found")
  assertIntegrationAccess(user, existing)
  if (!existing.enabled) throw badRequest("Integration is disabled")

  const { path } = integrationTestSchema.parse(req.body ?? {})
  const target = await assertPublicHttpUrl(resolveBaseUrl(existing.baseUrl, path))
  const credentials = decryptSecrets(existing.credentials)
  const headers = buildHeaders(
    existing.authType,
    credentials,
    (existing.headers ?? {}) as Record<string, string>
  )

  const started = Date.now()
  try {
    const response = await fetch(target, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(8_000),
    })
    const latencyMs = Date.now() - started
    const contentType = response.headers.get("content-type") ?? ""
    let sample = ""
    if (contentType.includes("json") || contentType.includes("text")) {
      sample = (await response.text()).slice(0, 500)
    }
    const status = response.ok ? "connected" : "error"
    await prisma.integration.update({
      where: { id: existing.id },
      data: { status, lastCheckedAt: new Date() },
    })
    res.json({
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      latencyMs,
      contentType,
      sample,
    })
  } catch (error) {
    await prisma.integration.update({
      where: { id: existing.id },
      data: { status: "unreachable", lastCheckedAt: new Date() },
    })
    throw badRequest(
      `Connection failed: ${error instanceof Error ? error.message : "unknown error"}`
    )
  }
})

export { router as integrationsRouter }
