import type { Prisma } from "../../generated/prisma/client.js"
import { prisma } from "../db/prisma.js"
import type { SoarUser } from "../types.js"

interface AuditInput {
  user: SoarUser
  parentId: string
  mainId?: string | null
  title: string
  description: string
  action: string
  type: string
  severity?: string
  changes?: unknown
}

export async function recordAudit(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      createdBy: input.user.id,
      client: input.user.client,
      parentId: input.parentId,
      mainId: input.mainId ?? null,
      title: input.title,
      description: input.description,
      historyTitle: input.title,
      historyType: input.type,
      historyAction: input.action,
      historySeverity: input.severity ?? null,
      historyChanges:
        input.changes === undefined ? undefined : (input.changes as Prisma.InputJsonValue),
    },
  })
}
