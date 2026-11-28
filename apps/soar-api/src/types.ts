import type { AuthRole } from "@workspace/schemas"

export interface SoarUser {
  id: string
  email: string
  name: string
  role: AuthRole
  client: string
}

declare global {
  namespace Express {
    interface Request {
      user?: SoarUser
    }
  }
}

export interface TokenPayload {
  sub: string
  client: string
  role: AuthRole
}
