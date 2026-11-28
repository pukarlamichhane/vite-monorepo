import type { NextFunction, Request, Response } from "express"

import { prisma } from "../db/prisma.js"
import { unauthorized } from "../lib/errors.js"
import type { SoarUser } from "../types.js"
import { verifyToken } from "./tokens.js"

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.header("authorization")
    if (!header?.startsWith("Bearer ")) throw unauthorized()
    const payload = verifyToken(header.slice(7))
    const user = await prisma.user.findUnique({ where: { id: payload.sub } })
    if (!user || user.client !== payload.client) throw unauthorized("User is not active")

    const authUser: SoarUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      client: user.client,
    }
    req.user = authUser
    next()
  } catch (error) {
    next(error)
  }
}

export function requireUser(req: Request): SoarUser {
  if (!req.user) throw unauthorized()
  return req.user
}
