import cors from "cors"
import express, { type NextFunction, type Request, type Response } from "express"
import helmet from "helmet"
import { ZodError } from "zod"

import { config } from "./config.js"
import { authenticate } from "./auth/middleware.js"
import { AppError } from "./lib/errors.js"
import { alertMappingsRouter } from "./routes/alert-mappings.js"
import { auditRouter } from "./routes/audit.js"
import { authRouter } from "./routes/auth.js"
import { dashboardRouter } from "./routes/dashboard.js"
import { eventsRouter } from "./routes/events.js"
import { executionsRouter } from "./routes/executions.js"
import { healthRouter } from "./routes/health.js"
import { incidentsRouter } from "./routes/incidents.js"
import { integrationsRouter } from "./routes/integrations.js"
import { iocsRouter } from "./routes/iocs.js"
import { tasksRouter } from "./routes/tasks.js"
import { templatesRouter } from "./routes/templates.js"
import { triggersRouter, webhookRouter } from "./routes/triggers.js"
import { workflowsRouter } from "./routes/workflows.js"

export function createApp() {
  const app = express()

  app.set("trust proxy", true)
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }))
  app.use(cors({ origin: config.corsOrigin }))
  app.use(
    express.json({
      limit: "2mb",
      verify: (req, _res, buffer) => {
        ;(req as typeof req & { rawBody?: Buffer }).rawBody = buffer
      },
    })
  )

  app.use((req, res, next) => {
    const start = Date.now()
    res.on("finish", () => {
      console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`)
    })
    next()
  })

  app.get("/api/v1/ping", (_req, res) => {
    res.json({ ok: true, service: "soar-api", time: new Date().toISOString() })
  })

  app.use("/api/v1/auth", authRouter)
  app.use("/api/v1/health", healthRouter)
  app.use("/api/v1/webhooks", webhookRouter)
  app.use("/api/v1/dashboard", authenticate, dashboardRouter)
  app.use("/api/v1/workflows", authenticate, workflowsRouter)
  app.use("/api/v1/executions", authenticate, executionsRouter)
  app.use("/api/v1/triggers", authenticate, triggersRouter)
  app.use("/api/v1/integrations", authenticate, integrationsRouter)
  app.use("/api/v1/incidents", authenticate, incidentsRouter)
  app.use("/api/v1/tasks", authenticate, tasksRouter)
  app.use("/api/v1/iocs", authenticate, iocsRouter)
  app.use("/api/v1/templates", authenticate, templatesRouter)
  app.use("/api/v1/events", authenticate, eventsRouter)
  app.use("/api/v1/alert-mappings", authenticate, alertMappingsRouter)
  app.use("/api/v1/audit", authenticate, auditRouter)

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
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2025"
    ) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Resource not found" } })
      return
    }
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      res.status(409).json({ error: { code: "CONFLICT", message: "A record with that value already exists" } })
      return
    }
    console.error(error)
    res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } })
  })

  return app
}
