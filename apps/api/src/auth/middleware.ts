import type { NextFunction, Request, Response } from "express"

import { getDb } from "../db/mongo.js"
import { forbidden, unauthorized } from "../lib/errors.js"
import { PERMISSION_KEYS } from "../permissions/catalog.js"
import type { AuthUser, GroupDoc, RoleDoc, UserDoc } from "../types.js"
import { verifyToken } from "./tokens.js"

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.header("authorization")
    if (!header?.startsWith("Bearer ")) {
      throw unauthorized()
    }
    const payload = verifyToken(header.slice(7))
    const db = await getDb()
    const user = await db.collection<UserDoc>("users").findOne({ _id: payload.sub })
    if (!user || user.status !== "ACTIVE" || user.tenant_id !== payload.tenant_id) {
      throw unauthorized("User is not active")
    }
    const role = await db.collection<RoleDoc>("roles").findOne({ _id: user.role_id })
    if (!role) throw unauthorized("Role no longer exists")

    const groups = await db
      .collection<GroupDoc>("groups")
      .find({ tenant_id: user.tenant_id, member_ids: user._id }, { projection: { _id: 1 } })
      .toArray()

    const permissions =
      role.key === "SUPER_ADMIN" || role.key === "ADMIN"
        ? [...PERMISSION_KEYS]
        : role.permissions.filter((p) => PERMISSION_KEYS.includes(p))

    const authUser: AuthUser = {
      id: user._id,
      tenant_id: user.tenant_id,
      email: user.email,
      name: user.name,
      role_id: role._id,
      role_key: role.key,
      role_name: role.name,
      permissions,
      group_ids: groups.map((g) => g._id),
    }
    req.user = authUser
    next()
  } catch (error) {
    next(error)
  }
}

export function requirePermission(...required: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(unauthorized())
      return
    }
    const missing = required.filter((p) => !req.user!.permissions.includes(p))
    if (missing.length > 0) {
      next(forbidden(`Missing permission: ${missing.join(", ")}`))
      return
    }
    next()
  }
}

export function requireAnyPermission(...required: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(unauthorized())
      return
    }
    if (!required.some((p) => req.user!.permissions.includes(p))) {
      next(forbidden(`Requires one of: ${required.join(", ")}`))
      return
    }
    next()
  }
}
