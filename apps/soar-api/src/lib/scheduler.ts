import { prisma } from "../db/prisma.js"
import { runTrigger } from "./trigger-runner.js"

const running = new Set<string>()
let timer: NodeJS.Timeout | null = null

async function tick(): Promise<void> {
  const triggers = await prisma.trigger.findMany({
    where: { type: "schedule", enabled: true },
    include: { workflow: true },
  })
  for (const trigger of triggers) {
    if (!trigger.workflow.enabled || running.has(trigger.id)) continue
    const everySeconds = Number((trigger.config as { everySeconds?: number })?.everySeconds ?? 0)
    if (!Number.isFinite(everySeconds) || everySeconds < 30) continue
    if (trigger.lastRunAt && Date.now() - trigger.lastRunAt.getTime() < everySeconds * 1000) continue

    running.add(trigger.id)
    try {
      await runTrigger(trigger, { scheduled: true }, "schedule")
    } catch (error) {
      console.warn(`Schedule trigger ${trigger.id} failed:`, error instanceof Error ? error.message : error)
    } finally {
      running.delete(trigger.id)
    }
  }
}

export function startScheduler(): void {
  if (timer) return
  timer = setInterval(() => {
    void tick().catch((error) => console.warn("Scheduler tick failed:", error))
  }, 20_000)
  timer.unref()
}

export function stopScheduler(): void {
  if (timer) clearInterval(timer)
  timer = null
}
