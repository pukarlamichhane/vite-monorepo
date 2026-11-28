import { can, ownerTypeFor, permissionsFor, type Permission } from "@workspace/schemas"

import { forbidden } from "./lib/errors.js"
import type { SoarUser } from "./types.js"

interface AclRecord {
  createdBy?: string | null
  assignee?: string[] | null
}

export function assertCan(user: SoarUser, record: AclRecord | null | undefined, permission: Permission): void {
  const ownerType = ownerTypeFor(user.id, record)
  if (!can(user.role, ownerType, permission)) {
    throw forbidden(`Missing permission: ${permission}`)
  }
}

export function assertGlobal(user: SoarUser, permission: Permission): void {
  assertCan(user, { createdBy: user.id, assignee: [] }, permission)
}

export function matrixFor(user: SoarUser) {
  return {
    "owned-by-me": permissionsFor(user.role, "owned-by-me"),
    "owned-by-others": permissionsFor(user.role, "owned-by-others"),
    assigned: permissionsFor(user.role, "assigned"),
  }
}
