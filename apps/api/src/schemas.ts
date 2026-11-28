import { z } from "zod"

import { RESOURCE_PERMISSIONS } from "./types.js"

export const visibilitySchema = z.enum(["PRIVATE", "TENANT"])

export const vizTypeSchema = z.enum([
  "line",
  "bar",
  "pie",
  "donut",
  "area",
  "table",
  "metric",
  "heatmap",
  "gauge",
  "hbar",
  "markdown",
])

export const aggregationFunctionSchema = z.enum([
  "count",
  "count_distinct",
  "sum",
  "avg",
  "min",
  "max",
])

export const vizFilterSchema = z.object({
  field: z.string().min(1).max(80),
  operator: z.enum(["eq", "neq", "contains", "in"]),
  value: z.union([z.string().max(500), z.array(z.string().max(200)).max(50)]),
})

export const vizConfigSchema = z.object({
  table: z.string().default("logs"),
  filters: z.array(vizFilterSchema).max(20).default([]),
  aggregation: z.object({
    function: aggregationFunctionSchema,
    field: z.string().max(80).optional(),
  }),
  groupBy: z.array(z.string().max(80)).max(2).default([]),
  intervalSeconds: z.number().int().min(1).max(604800).optional(),
  sort: z
    .object({
      field: z.enum(["value", "bucket", "label"]),
      direction: z.enum(["asc", "desc"]),
    })
    .optional(),
  limit: z.number().int().min(1).max(5000).optional(),
})

export const vizStyleSchema = z.object({
  palette: z.string().max(40).optional(),
  showLegend: z.boolean().optional(),
  smooth: z.boolean().optional(),
  stacked: z.boolean().optional(),
  color: z.string().max(40).optional(),
})

export const visualizationInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).default(""),
  type: vizTypeSchema,
  visibility: visibilitySchema.default("PRIVATE"),
  config: vizConfigSchema,
  style: vizStyleSchema.default({}),
  markdown: z.string().max(20000).optional(),
})

export const visualizationUpdateSchema = visualizationInputSchema.partial()

export const layoutItemSchema = z.object({
  visualization_id: z.string().min(1),
  x: z.number().int().min(0).max(11),
  y: z.number().int().min(0).max(500),
  w: z.number().int().min(1).max(12),
  h: z.number().int().min(1).max(24),
})

export const createDashboardSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).default(""),
  visibility: visibilitySchema.default("PRIVATE"),
  time_range: z.string().max(20).default("24h"),
  refresh_interval: z.number().int().min(0).max(3600).default(0),
})

export const updateDashboardSchema = createDashboardSchema.partial().extend({
  layout: z.array(layoutItemSchema).max(60).optional(),
  visualization_ids: z.array(z.string().max(80)).max(60).optional(),
})

export const dashboardImportSchema = z.object({
  version: z.number().optional(),
  dashboard: z.object({
    name: z.string().trim().min(1).max(120),
    description: z.string().max(500).default(""),
    time_range: z.string().max(20).default("24h"),
    refresh_interval: z.number().int().min(0).max(3600).default(0),
    layout: z
      .array(
        z.object({
          visualization_id: z.string(),
          x: z.number().int().min(0),
          y: z.number().int().min(0),
          w: z.number().int().min(1).max(12),
          h: z.number().int().min(1).max(24),
        })
      )
      .max(60)
      .default([]),
  }),
  visualizations: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        name: z.string().trim().min(1).max(120),
        description: z.string().max(500).default(""),
        type: vizTypeSchema,
        visibility: visibilitySchema.optional(),
        config: vizConfigSchema,
        style: vizStyleSchema.optional(),
        markdown: z.string().max(20000).optional(),
      })
    )
    .max(60)
    .default([]),
})

export const savedSearchInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  query: z.string().max(2000).default(""),
  filters: z.record(z.string(), z.array(z.string().max(200)).max(50)).default({}),
  time_range: z.string().max(20).default("24h"),
  visibility: visibilitySchema.default("PRIVATE"),
})

export const streamInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).default(""),
  query: z.string().max(2000).default(""),
  filters: z.record(z.string(), z.array(z.string().max(200)).max(50)).default({}),
  visibility: visibilitySchema.default("TENANT"),
})

export const grantSchema = z.object({
  subject_type: z.enum(["USER", "GROUP"]),
  subject_id: z.string().min(1).max(80),
  permissions: z.array(z.enum(RESOURCE_PERMISSIONS)).min(1),
})

export const updatePermissionsSchema = z.object({
  visibility: visibilitySchema.optional(),
  grants: z.array(grantSchema).max(100),
})

export const userInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
  role_id: z.string().min(1),
  status: z.enum(["ACTIVE", "DISABLED"]).default("ACTIVE"),
  group_ids: z.array(z.string()).max(50).default([]),
})

export const userUpdateSchema = userInputSchema.partial().extend({
  password: z.string().min(8).max(200).optional(),
})

export const roleInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(""),
  permissions: z.array(z.string().max(80)).max(100),
})

export const groupInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(""),
  member_ids: z.array(z.string()).max(500).default([]),
})

export const dataSourceInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  host: z.string().trim().min(1).max(200),
  port: z.number().int().min(1).max(65535),
  database: z.string().trim().min(1).max(80),
  username: z.string().trim().min(1).max(120),
  is_default: z.boolean().default(false),
})

export const retentionPolicyInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  scope: z.enum(["TABLE", "TENANT"]).default("TABLE"),
  table: z.string().max(80).default("logs"),
  days: z.number().int().min(1).max(3650),
  is_default: z.boolean().default(false),
})

export const settingsInputSchema = z.object({
  max_results: z.number().int().min(10).max(50000).optional(),
  query_timeout_seconds: z.number().int().min(1).max(300).optional(),
  default_time_range: z.string().max(20).optional(),
  refresh_intervals: z.array(z.number().int().min(0).max(3600)).max(10).optional(),
  allow_export: z.boolean().optional(),
})

export const logIngestSchema = z.object({
  timestamp: z.string().max(40).optional(),
  source: z.string().trim().min(1).max(200),
  service: z.string().trim().min(1).max(200).default("unknown"),
  level: z.string().trim().min(1).max(20).default("INFO"),
  message: z.string().min(1).max(20000),
  event_type: z.string().trim().min(1).max(80).default("application"),
  user: z.string().max(200).default(""),
  ip: z.string().max(64).default("0.0.0.0"),
  duration_ms: z.number().min(0).max(3600000).default(0),
  attributes: z.record(z.string().max(80), z.string().max(1000)).default({}),
})

export const ingestPayloadSchema = z.union([
  logIngestSchema,
  z.array(logIngestSchema).min(1).max(5000),
  z.object({ logs: z.array(logIngestSchema).min(1).max(5000) }),
])

export const logSearchSchema = z.object({
  query: z.string().max(2000).optional(),
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
  page: z.number().int().min(1).max(100000).default(1),
  limit: z.number().int().min(1).max(1000).default(50),
  filters: z
    .object({
      level: z.array(z.string().max(40)).max(50).optional(),
      source: z.array(z.string().max(200)).max(50).optional(),
      service: z.array(z.string().max(200)).max(50).optional(),
      event_type: z.array(z.string().max(80)).max(50).optional(),
      user: z.array(z.string().max(200)).max(50).optional(),
    })
    .optional(),
})

export const vizQuerySchema = z.object({
  from: z.string().max(40).optional(),
  to: z.string().max(40).optional(),
  dashboardId: z.string().max(80).optional(),
})
