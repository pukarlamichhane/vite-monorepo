import jwt, { type SignOptions } from "jsonwebtoken"

import { config } from "../config.js"
import { unauthorized } from "../lib/errors.js"

export interface TokenPayload {
  sub: string
  tenant_id: string
  role_key: string
}

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn as SignOptions["expiresIn"],
  })
}

export function verifyToken(token: string): TokenPayload {
  try {
    const decoded = jwt.verify(token, config.jwt.secret)
    if (typeof decoded === "string") throw new Error("Invalid token")
    const { sub, tenant_id, role_key } = decoded as jwt.JwtPayload
    if (!sub || !tenant_id || !role_key) throw new Error("Invalid token payload")
    return { sub, tenant_id, role_key }
  } catch {
    throw unauthorized("Invalid or expired session")
  }
}
