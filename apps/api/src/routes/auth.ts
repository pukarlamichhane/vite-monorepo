import { Router } from "express"

import { authenticate } from "../auth/middleware.js"
import { keycloakConfig, verifyKeycloakToken } from "../auth/keycloak.js"
import { verifyPassword } from "../auth/passwords.js"
import { signToken } from "../auth/tokens.js"
import { getDb } from "../db/mongo.js"
import { recordAudit } from "../lib/audit.js"
import { unauthorized } from "../lib/errors.js"
import { PERMISSION_KEYS } from "../permissions/catalog.js"
import type { GroupDoc, OrganizationDoc, RoleDoc, UserDoc } from "../types.js"
import { z } from "zod"

const router = Router()

const loginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
})

const ssoSchema = z.object({
  access_token: z.string().min(20).max(20000),
})

async function userPayload(user: UserDoc) {
  const db = await getDb()
  const [role, groups, organization] = await Promise.all([
    db.collection<RoleDoc>("roles").findOne({ _id: user.role_id }),
    db
      .collection<GroupDoc>("groups")
      .find({ tenant_id: user.tenant_id, member_ids: user._id })
      .toArray(),
    db.collection<OrganizationDoc>("organizations").findOne({ _id: user.tenant_id }),
  ])
  return {
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      tenant_id: user.tenant_id,
      role_id: user.role_id,
      role_key: role?.key,
      role_name: role?.name,
      status: user.status,
      permissions:
        role?.key === "SUPER_ADMIN" || role?.key === "ADMIN"
          ? [...PERMISSION_KEYS]
          : (role?.permissions ?? []).filter((permission) => PERMISSION_KEYS.includes(permission)),
      groups: groups.map((g) => ({ id: g._id, name: g.name })),
      last_login_at: user.last_login_at,
    },
    organization: organization
      ? { id: organization._id, name: organization.name, plan: organization.plan }
      : { id: user.tenant_id, name: user.tenant_id, plan: "standard" },
  }
}

router.get("/keycloak/config", (_req, res) => {
  const sso = keycloakConfig()
  res.json({ keycloak: sso, localLogin: true })
})

router.post("/keycloak", async (req, res) => {
  const { access_token } = ssoSchema.parse(req.body)
  const claims = await verifyKeycloakToken(access_token)
  const email = claims.email?.toLowerCase()
  if (!email) throw unauthorized("Keycloak token has no email claim")

  const db = await getDb()
  const user = await db.collection<UserDoc>("users").findOne({ email })
  if (!user) throw unauthorized("No LogLens account matches this Keycloak identity")
  if (user.status !== "ACTIVE") throw unauthorized("User is not active")

  const role = await db.collection<RoleDoc>("roles").findOne({ _id: user.role_id })
  if (!role) throw unauthorized("Role is no longer available")

  const now = new Date().toISOString()
  await db.collection<UserDoc>("users").updateOne({ _id: user._id }, { $set: { last_login_at: now } })
  await recordAudit({
    tenant_id: user.tenant_id,
    actor_id: user._id,
    actor_name: user.name,
    action: "AUTH_LOGIN_SSO",
    resource_type: "SESSION",
    resource_id: user._id,
    resource_name: user.email,
    ip: req.ip,
  })

  const token = signToken({ sub: user._id, tenant_id: user.tenant_id, role_key: role.key })
  const payload = await userPayload({ ...user, last_login_at: now })
  res.json({ token, ...payload })
})

router.post("/login", async (req, res) => {
  const { email, password } = loginSchema.parse(req.body)
  const db = await getDb()
  const user = await db
    .collection<UserDoc>("users")
    .findOne({ email: email.toLowerCase() })

  if (!user || user.status !== "ACTIVE") {
    throw unauthorized("Invalid email or password")
  }
  const valid = await verifyPassword(password, user.password_hash)
  if (!valid) {
    throw unauthorized("Invalid email or password")
  }
  const role = await db.collection<RoleDoc>("roles").findOne({ _id: user.role_id })
  if (!role) throw unauthorized("Role is no longer available")

  const now = new Date().toISOString()
  await db.collection<UserDoc>("users").updateOne({ _id: user._id }, { $set: { last_login_at: now } })
  await recordAudit({
    tenant_id: user.tenant_id,
    actor_id: user._id,
    actor_name: user.name,
    action: "AUTH_LOGIN",
    resource_type: "SESSION",
    resource_id: user._id,
    resource_name: user.email,
    ip: req.ip,
  })

  const token = signToken({ sub: user._id, tenant_id: user.tenant_id, role_key: role.key })
  const payload = await userPayload({ ...user, last_login_at: now })
  res.json({ token, ...payload })
})

router.get("/me", authenticate, async (req, res) => {
  const db = await getDb()
  const user = await db.collection<UserDoc>("users").findOne({ _id: req.user!.id })
  if (!user) throw unauthorized()
  res.json(await userPayload(user))
})

router.post("/logout", authenticate, async (req, res) => {
  await recordAudit({
    tenant_id: req.user!.tenant_id,
    actor_id: req.user!.id,
    actor_name: req.user!.name,
    action: "AUTH_LOGOUT",
    resource_type: "SESSION",
    resource_id: req.user!.id,
    ip: req.ip,
  })
  res.json({ ok: true })
})

export { router as authRouter }
