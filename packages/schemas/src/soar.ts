import { z } from "zod"

export const statusSchema = z.enum(["open", "closed", "deleted", "archived"])
export const templateStatusSchema = z.enum(["active", "deleted"])
export const alertMappingStatusSchema = z.enum(["enabled", "disabled"])
export const tlpSchema = z.enum(["white", "green", "amber", "red"])
export const severitySchema = z.enum(["low", "medium", "high", "critical"])
export const iocTypeSchema = z.enum([
  "Users",
  "Domain",
  "IP",
  "Protocol",
  "Hash",
  "Email",
  "Port",
  "Service",
])
export const progressStatusSchema = z.enum([
  "assigned",
  "inProgress",
  "pending",
  "onHold",
  "resolved",
])
export const soarStatusSchema = z.enum([
  "running",
  "success",
  "failed",
  "waiting",
  "notExecuted",
])
export const alertMappingTypeSchema = z.enum(["query", "tag"])
export const triageStatusSchema = z.enum([
  "NEW",
  "ACKNOWLEDGED",
  "IN_PROGRESS",
  "UNDER_INVESTIGATION",
  "ESCALATED",
  "FALSE_POSITIVE",
  "TRUE_POSITIVE",
  "RESOLVED",
  "CLOSED",
])
export const authRoleSchema = z.enum(["super_admin", "senior_analyst", "analyst"])

export const playbookNodeTypeSchema = z.enum([
  "trigger",
  "http",
  "condition",
  "transform",
  "delay",
  "notify",
  "enrich",
])

const name = (max = 200) => z.string().trim().min(1).max(max)
const optionalText = (max = 500) => z.string().trim().max(max).optional()
const textList = (max = 50, itemMax = 200) =>
  z.array(z.string().trim().min(1).max(itemMax)).max(max)

const positionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
})

export const playbookNodeSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: playbookNodeTypeSchema,
  label: z.string().trim().min(1).max(120),
  config: z.record(z.string(), z.unknown()).default({}),
  position: positionSchema.default({ x: 0, y: 0 }),
})

export const playbookEdgeSchema = z.object({
  id: z.string().trim().min(1).max(120),
  source: z.string().trim().min(1).max(80),
  target: z.string().trim().min(1).max(80),
  sourceHandle: z.string().max(40).nullish(),
  targetHandle: z.string().max(40).nullish(),
})

export const playbookSchema = z.object({
  version: z.number().int().min(1).max(10).default(1),
  nodes: z.array(playbookNodeSchema).min(1).max(100),
  edges: z.array(playbookEdgeSchema).max(200),
})

export const playbookSaveSchema = z.object({
  playbook: playbookSchema,
})

export const playbookRunSchema = z.object({
  variables: z.record(z.string(), z.unknown()).default({}),
})

export const incidentCreateSchema = z.object({
  title: name(200),
  description: z.string().trim().min(1).max(20000),
  alertKey: optionalText(200),
  status: statusSchema.default("open"),
  progressStatus: progressStatusSchema.default("pending"),
  attackVector: textList(30, 120).default([]),
  alertSource: name(120),
  assignee: textList(40, 120).default([]),
  tlp: tlpSchema.default("amber"),
  severity: severitySchema.default("medium"),
  isAlert: z.boolean().default(false),
  type: name(80),
  category: name(80),
  subcategory: name(80),
  emailRecipients: z.array(z.string().trim().max(200)).max(50).default([]),
  templateId: z.string().trim().min(1).max(80).nullish(),
})

export const incidentUpdateSchema = incidentCreateSchema.partial().omit({ templateId: true })

export const incidentCloseSchema = z.object({
  closeReason: name(200),
  closeNote: optionalText(5000),
})

export const incidentReopenSchema = z.object({
  note: optionalText(2000),
})

export const incidentProgressSchema = z.object({
  progressStatus: progressStatusSchema,
})

export const incidentAssigneesSchema = z.object({
  assignee: textList(40, 120),
})

export const incidentMergeSchema = z.object({
  mergeIds: z.array(z.string().trim().min(1)).min(1).max(20),
  closeReason: optionalText(200),
})

export const incidentListSchema = z.object({
  scope: z.enum(["all", "mine", "assigned"]).default("all"),
  status: statusSchema.optional(),
  severity: severitySchema.optional(),
  tlp: tlpSchema.optional(),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

export const taskCreateSchema = z.object({
  title: name(200),
  description: z.string().trim().min(1).max(20000),
  status: statusSchema.default("open"),
  iocType: optionalText(40),
  playbook: playbookSchema.optional(),
  automatePlaybooks: z.boolean().default(false),
  assignee: textList(40, 120).default([]),
})

export const taskUpdateSchema = taskCreateSchema.partial().extend({
  soarStatus: soarStatusSchema.optional(),
})

export const taskLogCreateSchema = z.object({
  title: optionalText(200),
  description: z.string().trim().min(1).max(20000),
  status: statusSchema.default("open"),
})

export const iocCreateSchema = z.object({
  title: name(200),
  description: z.string().trim().min(1).max(20000),
  iocType: iocTypeSchema,
  value: textList(100, 500).min(1),
  isIoc: z.boolean().default(true),
  hasBeenSigned: z.boolean().default(false),
  tags: textList(30, 80).default([]),
  status: statusSchema.default("open"),
})

export const iocUpdateSchema = iocCreateSchema.partial()

export const templateTaskInputSchema = z.object({
  title: name(200),
  description: z.string().trim().min(1).max(20000),
  iocType: optionalText(40),
  playbook: playbookSchema.optional(),
  automatePlaybooks: z.boolean().default(false),
})

export const templateCreateSchema = z.object({
  title: name(200),
  description: z.string().trim().min(1).max(20000),
  incidentdescription: z.string().trim().min(1).max(20000),
  prefix: name(40),
  status: templateStatusSchema.default("active"),
  tlp: tlpSchema.default("amber"),
  severity: severitySchema.default("medium"),
  attackVector: textList(30, 120).default([]),
  alertSource: name(120),
  type: name(80),
  category: name(80),
  subcategory: name(80),
  tasks: z.array(templateTaskInputSchema).max(50).default([]),
})

export const templateUpdateSchema = templateCreateSchema.partial()

export const templateUseSchema = z.object({
  title: optionalText(200),
  severity: severitySchema.optional(),
})

export const eventCreateSchema = z.object({
  title: name(200),
  description: z.string().trim().min(1).max(20000),
  status: statusSchema.default("open"),
  eventType: name(80),
  eventCategory: name(80),
  eventSubType: optionalText(80),
  eventTime: name(40),
  triageStatus: triageStatusSchema.default("NEW"),
  assignee: textList(40, 120).default([]),
  incidentId: optionalText(80),
})

export const eventUpdateSchema = eventCreateSchema.partial()

export const eventLogCreateSchema = z.object({
  title: optionalText(200),
  description: z.string().trim().min(1).max(20000),
  status: statusSchema.default("open"),
})

export const eventConvertSchema = z.object({
  severity: severitySchema.optional(),
  tlp: tlpSchema.optional(),
  assignee: textList(40, 120).optional(),
})

export const alertMappingCreateSchema = z.object({
  title: name(200),
  status: alertMappingStatusSchema.default("enabled"),
  source_index: name(120),
  identifier: name(120),
  type: alertMappingTypeSchema,
  query: z.record(z.string(), z.unknown()).nullish(),
  isDefault: z.boolean().default(false),
  isdeleted: z.boolean().default(false),
  primary_tag: optionalText(120),
  primary_value: optionalText(200),
  secondary_tag: optionalText(120),
  secondary_value: optionalText(200),
  tertiary_tag: optionalText(120),
  tertiary_value: optionalText(200),
  quaternary_tag: optionalText(120),
  quaternary_value: optionalText(200),
})

export const alertMappingUpdateSchema = alertMappingCreateSchema.partial()

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(200).optional(),
})

export const eventListSchema = paginationSchema.extend({
  triageStatus: triageStatusSchema.optional(),
  eventType: z.string().trim().max(80).optional(),
})

export const loginSchema = z.object({
  email: z.string().trim().min(3).max(200),
  password: z.string().min(1).max(200),
})

export type PlaybookNode = z.infer<typeof playbookNodeSchema>
export type PlaybookEdge = z.infer<typeof playbookEdgeSchema>
export type Playbook = z.infer<typeof playbookSchema>
export type IncidentInput = z.infer<typeof incidentCreateSchema>
export type IncidentUpdateInput = z.infer<typeof incidentUpdateSchema>
export type TaskInput = z.infer<typeof taskCreateSchema>
export type IocInput = z.infer<typeof iocCreateSchema>
export type TemplateInput = z.infer<typeof templateCreateSchema>
export type EventInput = z.infer<typeof eventCreateSchema>
export type AlertMappingInput = z.infer<typeof alertMappingCreateSchema>
export type LoginInput = z.infer<typeof loginSchema>

/* -------------------------------------------------------------------------- */
/* Workflow builder (React Flow -> compiled graph)                             */
/* -------------------------------------------------------------------------- */

export const workflowNodeTypeSchema = z.enum([
  "start",
  "end",
  "ioc",
  "request",
  "condition",
  "variable",
  "wait",
  "filter",
  "transform",
  "switch",
  "loop",
  "parallel",
  "merge",
  "code",
])

export const triggerTypeSchema = z.enum(["manual", "webhook", "schedule", "event", "alert"])
export const executionStatusSchema = z.enum([
  "pending",
  "running",
  "completed",
  "failed",
  "skipped",
  "cancelled",
])
export const integrationCategorySchema = z.enum([
  "firewall",
  "siem",
  "edr",
  "threat_intel",
  "iam",
  "cloud",
  "ticketing",
  "generic",
])
export const integrationAuthTypeSchema = z.enum([
  "none",
  "api_key",
  "bearer",
  "basic",
  "oauth2",
  "certificate",
])

export const conditionOperatorSchema = z.enum([
  "eq",
  "neq",
  "gt",
  "gte",
  "lt",
  "lte",
  "contains",
  "not_contains",
  "in",
  "matches",
  "exists",
])

export const workflowNodeSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: workflowNodeTypeSchema,
  position: z.object({ x: z.number().finite(), y: z.number().finite() }),
  data: z.object({
    label: z.string().trim().min(1).max(120),
    config: z.record(z.string(), z.unknown()).default({}),
    notes: z.string().max(2000).optional(),
  }),
})

export const workflowEdgeSchema = z.object({
  id: z.string().trim().min(1).max(120),
  source: z.string().trim().min(1).max(80),
  target: z.string().trim().min(1).max(80),
  sourceHandle: z.string().max(60).nullish(),
  targetHandle: z.string().max(60).nullish(),
})

export const workflowDefinitionSchema = z.object({
  version: z.number().int().min(1).max(10).default(1),
  nodes: z.array(workflowNodeSchema).min(2).max(200),
  edges: z.array(workflowEdgeSchema).max(400),
})

export const nodeConfigSchemas = {
  start: z.object({ triggerType: triggerTypeSchema.default("manual") }),
  end: z.object({}),
  ioc: z.object({
    values: z.string().trim().min(1).max(4000),
    iocType: optionalText(40),
  }),
  request: z.object({
    method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
    url: z.string().trim().min(1).max(2000),
    headers: z.record(z.string(), z.string().max(500)).default({}),
    query: z.record(z.string(), z.string().max(500)).default({}),
    body: z.string().max(20000).optional(),
    timeoutSeconds: z.number().int().min(1).max(60).default(15),
    integrationId: optionalText(80),
    outputVar: z.string().trim().max(80).default("response"),
    failOnError: z.boolean().default(false),
  }),
  condition: z.object({
    left: z.string().trim().min(1).max(1000),
    operator: conditionOperatorSchema.default("eq"),
    right: z.string().max(1000).default(""),
  }),
  variable: z.object({
    action: z.enum(["set", "copy", "delete", "increment", "append"]).default("set"),
    path: z.string().trim().min(1).max(200),
    value: z.string().max(4000).optional(),
    source: z.string().max(200).optional(),
    amount: z.number().finite().optional(),
  }),
  wait: z.object({ seconds: z.number().min(0).max(30).default(1) }),
  filter: z.object({
    source: z.string().trim().min(1).max(200),
    field: z.string().trim().max(200).optional(),
    operator: conditionOperatorSchema.default("contains"),
    value: z.string().max(1000).default(""),
  }),
  transform: z.object({
    source: z.string().trim().min(1).max(200),
    mapping: z
      .array(z.object({ from: z.string().min(1).max(200), to: z.string().min(1).max(200) }))
      .max(50)
      .default([]),
    outputVar: z.string().trim().max(80).default("transformed"),
  }),
  switch: z.object({
    field: z.string().trim().min(1).max(1000),
    cases: z
      .array(z.object({ value: z.string().min(1).max(200), label: z.string().max(80).optional() }))
      .min(1)
      .max(20),
  }),
  loop: z.object({
    items: z.string().trim().min(1).max(1000),
    maxIterations: z.number().int().min(1).max(100).default(25),
  }),
  parallel: z.object({}),
  merge: z.object({
    strategy: z.enum(["merge", "append", "first", "last"]).default("merge"),
  }),
  code: z.object({
    code: z.string().min(1).max(8000),
    outputVar: z.string().trim().max(80).default("result"),
  }),
} as const

export type NodeConfigSchemas = typeof nodeConfigSchemas
export type WorkflowNodeType = z.infer<typeof workflowNodeTypeSchema>
export type WorkflowDefinition = z.infer<typeof workflowDefinitionSchema>
export type WorkflowNode = z.infer<typeof workflowNodeSchema>
export type WorkflowEdge = z.infer<typeof workflowEdgeSchema>

export const workflowCreateSchema = z.object({
  name: name(120),
  description: z.string().max(1000).default(""),
  enabled: z.boolean().default(false),
  tags: textList(20, 60).default([]),
  definition: workflowDefinitionSchema.optional(),
})

export const workflowUpdateSchema = workflowCreateSchema.partial()

export const workflowDuplicateSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
})

export const workflowExecuteSchema = z.object({
  input: z.record(z.string(), z.unknown()).default({}),
  trigger: triggerTypeSchema.default("manual"),
})

export const workflowListSchema = paginationSchema.extend({
  enabled: z.enum(["true", "false"]).optional(),
})

export const triggerCreateSchema = z.object({
  workflowId: z.string().min(1).max(80),
  name: name(120),
  type: z.enum(["webhook", "schedule", "event", "alert"]),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.unknown()).default({}),
})

export const triggerUpdateSchema = triggerCreateSchema.partial().omit({ workflowId: true })

export const integrationActionSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(300).default(""),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
  path: z.string().max(500).default("/"),
  body: z.string().max(4000).optional(),
})

export const integrationCreateSchema = z.object({
  name: name(120),
  vendor: name(120),
  category: integrationCategorySchema,
  baseUrl: z.string().trim().url().max(500),
  authType: integrationAuthTypeSchema.default("none"),
  credentials: z.record(z.string(), z.string().max(4000)).default({}),
  headers: z.record(z.string(), z.string().max(500)).default({}),
  actions: z.array(integrationActionSchema).max(50).default([]),
  enabled: z.boolean().default(true),
})

export const integrationUpdateSchema = integrationCreateSchema.partial()
export const integrationTestSchema = z.object({
  path: z.string().max(500).default("/"),
})

export const executionListSchema = paginationSchema.extend({
  workflowId: z.string().max(80).optional(),
  status: executionStatusSchema.optional(),
})

/* -------------------------------------------------------------------------- */
/* IOC input validation (shared by builder + incident forms)                  */
/* -------------------------------------------------------------------------- */

const INDICATOR_PATTERNS: Array<{ type: string; pattern: RegExp }> = [
  { type: "IPv4", pattern: /^(\d{1,3}\.){3}\d{1,3}$/ },
  { type: "IPv6", pattern: /^[0-9a-fA-F:]{2,39}$/ },
  { type: "Hash", pattern: /^[a-fA-F0-9]{32}$|^[a-fA-F0-9]{40}$|^[a-fA-F0-9]{64}$/ },
  { type: "Email", pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  { type: "URL", pattern: /^https?:\/\/[^\s]+$/i },
  { type: "Domain", pattern: /^(?=.{1,253}$)([a-zA-Z0-9-]{1,63}\.)+[a-zA-Z]{2,63}$/ },
  { type: "Port", pattern: /^\d{1,5}$/ },
]

export function parseIocValues(raw: string): { values: string[]; invalid: string[] } {
  const values = Array.from(
    new Set(
      raw
        .split(/[\s,;]+/)
        .map((value) => value.trim())
        .filter(Boolean)
    )
  )
  const invalid = values.filter((value) => !INDICATOR_PATTERNS.some(({ pattern }) => pattern.test(value)))
  return { values, invalid }
}

export const iocValuesSchema = z
  .string()
  .trim()
  .min(1, "Add at least one indicator")
  .max(4000)
  .superRefine((raw, ctx) => {
    const { values, invalid } = parseIocValues(raw)
    if (values.length === 0) ctx.addIssue({ code: "custom", message: "Add at least one indicator" })
    if (invalid.length > 0) {
      ctx.addIssue({
        code: "custom",
        message: `Unsupported indicators: ${invalid.slice(0, 3).join(", ")}`,
      })
    }
  })

export type WorkflowInput = z.infer<typeof workflowCreateSchema>
export type TriggerInput = z.infer<typeof triggerCreateSchema>
export type IntegrationInput = z.infer<typeof integrationCreateSchema>
