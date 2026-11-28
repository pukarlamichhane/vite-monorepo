import { createApp } from "./app.js"
import { config } from "./config.js"
import { prisma } from "./db/prisma.js"
import { startScheduler, stopScheduler } from "./lib/scheduler.js"

const app = createApp()

const server = app.listen(config.port, () => {
  console.log(`SOAR API listening on http://localhost:${config.port}`)
  startScheduler()
})

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`)
  stopScheduler()
  server.close()
  await prisma.$disconnect()
  process.exit(0)
}

process.on("SIGINT", () => void shutdown("SIGINT"))
process.on("SIGTERM", () => void shutdown("SIGTERM"))
