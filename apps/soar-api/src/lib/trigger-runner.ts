import type { Prisma } from "../../generated/prisma/client.js"

import { prisma } from "../db/prisma.js"
import { compileWorkflow } from "./workflow.js"
import { launchWorkflowExecution } from "./run-workflow.js"
import type { SoarUser } from "../types.js"

type TriggerWithWorkflow = Prisma.TriggerGetPayload<{ include: { workflow: true } }>

export async function runTrigger(
  trigger: TriggerWithWorkflow,
  input: Record<string, unknown>,
  source: string
) {
  const owner = await prisma.user.findUnique({ where: { id: trigger.createdBy } })
  if (!owner) throw new Error("Trigger owner no longer exists")
  if (trigger.client !== owner.client) throw new Error("Trigger tenant mismatch")
  if (!trigger.workflow.enabled) throw new Error("Workflow is disabled")

  const user: SoarUser = {
    id: owner.id,
    email: owner.email,
    name: owner.name,
    role: owner.role,
    client: owner.client,
  }
  const compiled = compileWorkflow(trigger.workflow.definition)
  const execution = await prisma.workflowExecution.create({
    data: {
      client: trigger.client,
      createdBy: user.id,
      workflowId: trigger.workflowId,
      workflowName: trigger.workflow.name,
      status: "running",
      trigger: source,
      input: input as Prisma.InputJsonValue,
      steps: [] as Prisma.InputJsonValue,
    },
  })
  await prisma.trigger.update({
    where: { id: trigger.id },
    data: { lastRunAt: new Date(), runCount: { increment: 1 } },
  })

  void launchWorkflowExecution({
    user,
    executionId: execution.id,
    workflowId: trigger.workflowId,
    workflowName: trigger.workflow.name,
    compiled,
    variables: input,
    trigger: source,
  })
  return execution
}
