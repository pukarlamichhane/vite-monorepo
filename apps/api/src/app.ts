import cors from "cors"
import express, { type NextFunction, type Request, type Response } from "express"
import helmet from "helmet"
import { ZodError } from "zod"

import { config } from "./config.js"
import { AppError } from "./lib/errors.js"
import { auditRouter } from "./routes/audit.js"
import { authRouter } from "./routes/auth.js"
import { dashboardsRouter } from "./routes/dashboards.js"
import { dataSourcesRouter } from "./routes/data-sources.js"
import { groupsRouter } from "./routes/groups.js"
import { healthRouter } from "./routes/health.js"
import { ingestionRouter } from "./routes/ingestion.js"
import { logsRouter } from "./routes/logs.js"
import { overviewRouter } from "./routes/overview.js"
import { permissionsRouter } from "./routes/permissions.js"
import { retentionRouter } from "./routes/retention.js"
import { rolesRouter } from "./routes/roles.js"
import { savedSearchesRouter } from "./routes/saved-searches.js"
import { settingsRouter } from "./routes/settings.js"
import { streamsRouter } from "./routes/streams.js"
import { tablesRouter } from "./routes/tables.js"
import { usersRouter } from "./routes/users.js"
import { visualizationsRouter } from "./routes/visualizations.js"

export function createApp() {
  const app = express()

  app.set("trust proxy", true)
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }))
  app.use(cors({ origin: config.corsOrigin }))
  app.use(express.json({ limit: "10mb" }))

  app.use((req, res, next) => {
    const start = Date.now()
    res.on("finish", () => {
      console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`)
    })
    next()
  })

  app.get("/api/v1/ping", (_req, res) => {
    res.json({ ok: true, service: "log-analytics-api", time: new Date().toISOString() })
  })

  app.use("/api/v1/auth", authRouter)
  app.use("/api/v1/logs", logsRouter)
  app.use("/api/v1/overview", overviewRouter)
  app.use("/api/v1/dashboards", dashboardsRouter)
  app.use("/api/v1/visualizations", visualizationsRouter)
  app.use("/api/v1/saved-searches", savedSearchesRouter)
  app.use("/api/v1/streams", streamsRouter)
  app.use("/api/v1/users", usersRouter)
  app.use("/api/v1/roles", rolesRouter)
  app.use("/api/v1/groups", groupsRouter)
  app.use("/api/v1/permissions", permissionsRouter)
  app.use("/api/v1/audit", auditRouter)
  app.use("/api/v1/data-sources", dataSourcesRouter)
  app.use("/api/v1/ingestion", ingestionRouter)
  app.use("/api/v1/retention", retentionRouter)
  app.use("/api/v1/tables", tablesRouter)
  app.use("/api/v1/settings", settingsRouter)
  app.use("/api/v1/health", healthRouter)

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "Endpoint not found" } })
  })

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof AppError) {
      res.status(error.status).json({
        error: { code: error.code, message: error.message, details: error.details },
      })
      return
    }
    if (error instanceof ZodError) {
      res.status(400).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      })
      return
    }
    console.error(error)
    res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" },
    })
  })

  return app
}
