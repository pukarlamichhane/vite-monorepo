import { createServer } from "node:http"

import { createApp } from "./app.js"
import { config } from "./config.js"
import { ensureLogSchema } from "./db/clickhouse.js"
import { ensureMongoIndexes, getDb } from "./db/mongo.js"
import { initRealtime } from "./realtime.js"

async function main() {
  await getDb()
  await ensureMongoIndexes()
  await ensureLogSchema()
  console.log("Connected to MongoDB and ClickHouse")

  const app = createApp()
  const server = createServer(app)
  initRealtime(server)

  server.listen(config.port, () => {
    console.log(`Log analytics API listening on http://localhost:${config.port}`)
  })

  const shutdown = () => {
    server.close(() => process.exit(0))
  }
  process.on("SIGINT", shutdown)
  process.on("SIGTERM", shutdown)
}

main().catch((error) => {
  console.error("Failed to start API", error)
  process.exit(1)
})
