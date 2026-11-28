import jwt, { type SignOptions } from "jsonwebtoken"
import type { AuthRole } from "@workspace/schemas"

import { config } from "../config.js"
import { unauthorized } from "../lib/errors.js"
import type { TokenPayload } from "../types.js"

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn: config.jwt.expiresIn as SignOptions["expiresIn"],
  })
}

export function verifyToken(token: string): TokenPayload {
  try {
    const decoded = jwt.verify(token, config.jwt.secret)
    if (typeof decoded === "string") throw new Error("Invalid token")
    const { sub, client, role } = decoded as jwt.JwtPayload
    if (typeof sub !== "string" || typeof client !== "string" || typeof role !== "string") {
      throw new Error("Invalid token payload")
    }
    return { sub, client, role: role as AuthRole }
  } catch {
    throw unauthorized("Invalid or expired session")
  }
}
