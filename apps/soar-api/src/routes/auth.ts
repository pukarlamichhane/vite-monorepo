import { Router } from "express"
import { randomBytes } from "node:crypto"
import { z } from "zod"

import { loginSchema } from "@workspace/schemas"

import { authenticate, requireUser } from "../auth/middleware.js"
import { hashPassword, verifyPassword } from "../auth/passwords.js"
import { displayName, keycloakConfig, roleFromClaims, verifyKeycloakToken } from "../auth/keycloak.js"
import { signToken } from "../auth/tokens.js"
import { config } from "../config.js"
import { prisma } from "../db/prisma.js"
import { unauthorized } from "../lib/errors.js"
import { matrixFor } from "../permissions.js"

const router = Router()

const ssoSchema = z.object({
  access_token: z.string().min(20).max(20000),
})

function userView(user: { id: string; email: string; name: string; role: string; client: string }) {
  return { id: user.id, email: user.email, name: user.name, role: user.role, client: user.client }
}

function sessionPayload(user: { id: string; email: string; name: string; role: "super_admin" | "senior_analyst" | "analyst"; client: string }) {
  const token = signToken({ sub: user.id, client: user.client, role: user.role })
  return { token, user: userView(user), permissions: matrixFor(user) }
}

router.get("/config", (_req, res) => {
  const sso = keycloakConfig()
  res.json({ keycloak: sso, localLogin: true })
})

router.post("/login", async (req, res) => {
  const { email, password } = loginSchema.parse(req.body)
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } })
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw unauthorized("Invalid email or password")
  }
  res.json(sessionPayload(user))
})

router.post("/keycloak", async (req, res) => {
  const { access_token } = ssoSchema.parse(req.body)
  const claims = await verifyKeycloakToken(access_token)
  const email = claims.email?.toLowerCase()
  if (!email) throw unauthorized("Keycloak token has no email claim")

  const role = roleFromClaims(claims)
  const client = claims.client ?? config.seed.client
  const name = displayName(claims)

  const existing = await prisma.user.findUnique({ where: { email } })
  const user = existing
    ? await prisma.user.update({
        where: { id: existing.id },
        data: { name: existing.name === "" ? name : existing.name },
      })
    : await prisma.user.create({
        data: {
          email,
          name,
          passwordHash: await hashPassword(randomBytes(32).toString("hex")),
          role,
          client,
        },
      })

  res.json(sessionPayload(user))
})

router.get("/me", authenticate, async (req, res) => {
  const user = requireUser(req)
  const record = await prisma.user.findUnique({ where: { id: user.id } })
  if (!record) throw unauthorized()
  res.json({
    user: {
      id: record.id,
      email: record.email,
      name: record.name,
      role: record.role,
      client: record.client,
    },
    permissions: matrixFor(user),
  })
})

router.get("/users", authenticate, async (req, res) => {
  const user = requireUser(req)
  const users = await prisma.user.findMany({
    where: { client: user.client },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  })
  res.json({ items: users })
})

router.post("/logout", (_req, res) => {
  res.status(204).end()
})

export { router as authRouter }
