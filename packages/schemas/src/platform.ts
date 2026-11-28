import { z } from "zod"

export const visibilitySchema = z.enum(["PRIVATE", "TENANT"])

export const loginInputSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(200),
  password: z.string().min(1, "Password is required").max(200),
})

export const dashboardCreateSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Name is too long"),
  description: z.string().max(500, "Description is too long").default(""),
  visibility: visibilitySchema.default("TENANT"),
  time_range: z.string().max(20).default("24h"),
  refresh_interval: z.number().int().min(0).max(3600).default(30),
})

export const visualizationDraftSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Name is too long"),
  description: z.string().max(500, "Description is too long").default(""),
  type: z.enum([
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
  ]),
  visibility: visibilitySchema.default("PRIVATE"),
})

export type DashboardCreateInput = z.infer<typeof dashboardCreateSchema>
export type VisualizationDraftInput = z.infer<typeof visualizationDraftSchema>

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "form"
    if (!errors[key]) errors[key] = issue.message
  }
  return errors
}

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "The value is invalid"
}
