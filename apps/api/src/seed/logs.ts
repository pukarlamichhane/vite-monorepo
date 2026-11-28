import { clickhouse } from "../db/clickhouse.js"
import { toClickHouseDate } from "../lib/time.js"
import type { LogRecord } from "../types.js"

const HISTORY_DAYS = 14
const BATCH_SIZE = 5000

type Level = "DEBUG" | "INFO" | "WARN" | "ERROR" | "CRITICAL"

interface RequestProfile {
  paths: string[]
  statusWeights: [number, number][]
}

interface Profile {
  service: string
  sources: string[]
  weight: number
  eventType: string
  errorRate: number
  warnRate: number
  debugRate: number
  criticalRate: number
  request?: RequestProfile
  info: string[]
  warn: string[]
  error: string[]
  critical: string[]
}

const PROFILES: Profile[] = [
  {
    service: "edge-proxy",
    sources: [
      "web-server-01",
      "web-server-02",
      "web-server-03",
      "web-server-04",
      "web-server-05",
      "web-server-06",
      "api-gateway-01",
      "api-gateway-02",
    ],
    weight: 28,
    eventType: "request",
    errorRate: 0,
    warnRate: 0,
    debugRate: 0,
    criticalRate: 0,
    request: {
      paths: [
        "/api/v1/orders",
        "/api/v1/users",
        "/api/v1/login",
        "/api/v1/search",
        "/api/v1/payments",
        "/api/v1/notifications",
        "/health",
      ],
      statusWeights: [
        [200, 74],
        [201, 5],
        [204, 3],
        [304, 3],
        [400, 3],
        [401, 4],
        [403, 1.5],
        [404, 2.5],
        [429, 1],
        [500, 1.2],
        [502, 0.8],
        [503, 0.5],
      ],
    },
    info: [],
    warn: [],
    error: [],
    critical: [],
  },
  {
    service: "authentication",
    sources: ["auth-service-01", "auth-service-02"],
    weight: 14,
    eventType: "authentication",
    errorRate: 0.09,
    warnRate: 0.16,
    debugRate: 0.01,
    criticalRate: 0.004,
    info: [
      "User {user} logged in successfully",
      "Session token refreshed for {user}",
      "MFA challenge completed for {user}",
      "User {user} signed out",
      "OAuth handshake completed for {user}",
    ],
    warn: [
      "Failed login attempt for {user}",
      "Password reset requested for {user}",
      "Account {user} locked after repeated failures",
      "MFA prompt timed out for {user}",
    ],
    error: [
      "Failed login attempt for {user} from {ip}",
      "MFA verification failed for {user}",
      "Invalid refresh token presented for {user}",
      "SSO assertion rejected for {user}",
    ],
    critical: ["Credential stuffing pattern detected for {user}", "Authentication cluster unhealthy"],
  },
  {
    service: "payments-api",
    sources: ["payments-01", "payments-02"],
    weight: 10,
    eventType: "payment",
    errorRate: 0,
    warnRate: 0,
    debugRate: 0,
    criticalRate: 0,
    request: {
      paths: [
        "/api/v1/payments/authorize",
        "/api/v1/payments/capture",
        "/api/v1/refunds",
        "/api/v1/checkout",
      ],
      statusWeights: [
        [200, 70],
        [201, 12],
        [400, 6],
        [402, 4],
        [409, 2],
        [429, 1],
        [500, 3],
        [502, 1],
        [503, 1],
      ],
    },
    info: [],
    warn: [],
    error: [],
    critical: [],
  },
  {
    service: "user-service",
    sources: ["user-service-01", "user-service-02"],
    weight: 8,
    eventType: "account",
    errorRate: 0.05,
    warnRate: 0.12,
    debugRate: 0.02,
    criticalRate: 0.002,
    info: [
      "User profile updated for {user}",
      "Email verification sent to {user}",
      "Preferences synced for {user}",
      "Directory sync completed",
    ],
    warn: ["Profile validation rejected for {user}", "Duplicate email attempt for {user}"],
    error: ["Account update failed for {user}", "User record conflict for {user}"],
    critical: ["User data integrity violation detected"],
  },
  {
    service: "search",
    sources: ["search-node-01", "search-node-02", "search-node-03"],
    weight: 7,
    eventType: "search",
    errorRate: 0.05,
    warnRate: 0.1,
    debugRate: 0.06,
    criticalRate: 0.002,
    info: [
      "Search query completed in {duration}ms",
      "Index refresh completed",
      "Suggestion index updated",
      "Query cache warmed",
    ],
    warn: ["Search query exceeded soft timeout ({duration}ms)", "Partial shard response for query"],
    error: ["Search query failed: shard unavailable", "Index refresh failed"],
    critical: ["Search cluster split-brain detected"],
  },
  {
    service: "database",
    sources: ["db-primary", "db-replica"],
    weight: 8,
    eventType: "database",
    errorRate: 0.08,
    warnRate: 0.18,
    debugRate: 0.01,
    criticalRate: 0.008,
    info: [
      "Checkpoint completed",
      "Vacuum finished on orders table",
      "Connection pool healthy",
      "Replica caught up with primary",
    ],
    warn: [
      "Slow query detected ({duration}ms)",
      "Replication lag {duration}ms",
      "Connection pool above 80% capacity",
    ],
    error: [
      "Connection pool exhausted",
      "Replication lag critical ({duration}ms)",
      "Deadlock detected on orders table",
    ],
    critical: ["Replica lag exceeds threshold", "Database failover initiated"],
  },
  {
    service: "notifications",
    sources: ["notify-worker-01", "notify-worker-02"],
    weight: 5,
    eventType: "notification",
    errorRate: 0.06,
    warnRate: 0.15,
    debugRate: 0.02,
    criticalRate: 0.003,
    info: [
      "Email notification queued for {user}",
      "Push notification batch sent",
      "SMS delivered to {user}",
      "Notification digest compiled",
    ],
    warn: ["Email delivery delayed for {user}", "SMS provider throttling response"],
    error: ["SMS delivery failed for {user}", "Push notification rejected"],
    critical: ["Notification queue backlog exceeds threshold"],
  },
  {
    service: "billing",
    sources: ["billing-worker-01"],
    weight: 4,
    eventType: "billing",
    errorRate: 0.05,
    warnRate: 0.1,
    debugRate: 0.01,
    criticalRate: 0.003,
    info: [
      "Invoice generated for customer {customer}",
      "Subscription renewed for customer {customer}",
      "Dunning email sent to customer {customer}",
    ],
    warn: [
      "Invoice retry scheduled for customer {customer}",
      "Payment method expiring for customer {customer}",
    ],
    error: [
      "Invoice generation failed for customer {customer}",
      "Billing sync failed for customer {customer}",
    ],
    critical: ["Billing batch aborted after repeated failures"],
  },
  {
    service: "kubernetes",
    sources: ["k8s-node-01", "k8s-node-02", "k8s-node-03"],
    weight: 7,
    eventType: "system",
    errorRate: 0.04,
    warnRate: 0.16,
    debugRate: 0.03,
    criticalRate: 0.004,
    info: [
      "Pod {pod} scheduled on {source}",
      "Deployment rollout completed for {pod}",
      "ConfigMap reloaded for {pod}",
      "Horizontal pod autoscaler adjusted {pod}",
    ],
    warn: [
      "Liveness probe failed for pod {pod}",
      "Node pressure detected on {source}",
      "Pod {pod} restarted",
    ],
    error: ["CrashLoopBackOff detected for pod {pod}", "Image pull failed for {pod}"],
    critical: ["Node {source} not ready", "Cluster autoscaler failure"],
  },
  {
    service: "firewall",
    sources: ["firewall-edge-01"],
    weight: 5,
    eventType: "security",
    errorRate: 0.02,
    warnRate: 0.26,
    debugRate: 0,
    criticalRate: 0.004,
    info: [
      "Allowed outbound session to {ip}",
      "Firewall policy reloaded",
      "VPN tunnel established from {ip}",
    ],
    warn: [
      "Blocked inbound connection from {ip}",
      "IDS signature matched from {ip}",
      "Rate limit exceeded for {ip}",
    ],
    error: ["Firewall policy rejected connection from {ip}", "TLS inspection failure for {ip}"],
    critical: ["Intrusion detection alert for {ip}"],
  },
]

const USERS = [
  "jordan.blake",
  "maya.okafor",
  "sam.rivera",
  "avery.chen",
  "taylor.reed",
  "priya.nair",
  "liam.oconnor",
  "noah.kim",
]

const REGIONS = ["us-east-1", "us-west-2", "eu-west-1", "ap-south-1"]
const METHODS = ["GET", "GET", "GET", "POST", "POST", "PUT", "DELETE"]

function mulberry32(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)]!
}

function int(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1))
}

function weightedStatus(profile: RequestProfile, rng: () => number): number {
  const total = profile.statusWeights.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = rng() * total
  for (const [status, weight] of profile.statusWeights) {
    roll -= weight
    if (roll <= 0) return status
  }
  return 200
}

function profileFor(rng: () => number): Profile {
  const total = PROFILES.reduce((sum, profile) => sum + profile.weight, 0)
  let roll = rng() * total
  for (const profile of PROFILES) {
    roll -= profile.weight
    if (roll <= 0) return profile
  }
  return PROFILES[0]!
}

function randomIp(rng: () => number): string {
  const kind = rng()
  if (kind < 0.5) return `10.${int(rng, 0, 255)}.${int(rng, 0, 255)}.${int(rng, 1, 254)}`
  if (kind < 0.8) return `172.${int(rng, 16, 31)}.${int(rng, 0, 255)}.${int(rng, 1, 254)}`
  return `192.168.${int(rng, 0, 255)}.${int(rng, 1, 254)}`
}

function durationFor(service: string, rng: () => number): number {
  const heavy = service === "payments-api" || service === "search" || service === "database"
  const base = service === "database" ? 40 : 8
  return Math.round(base + Math.pow(rng(), 3) * (heavy ? 2400 : 600))
}

interface Incident {
  fromHoursAgo: number
  toHoursAgo: number
  services: string[]
  kind: "outage" | "attack"
}

const INCIDENTS: Incident[] = [
  { fromHoursAgo: 42, toHoursAgo: 46, services: ["database", "payments-api", "edge-proxy"], kind: "outage" },
  { fromHoursAgo: 150, toHoursAgo: 152, services: ["authentication", "firewall"], kind: "attack" },
  { fromHoursAgo: 100, toHoursAgo: 101, services: ["kubernetes"], kind: "outage" },
]

function activeIncident(service: string, hoursAgo: number): Incident | undefined {
  return INCIDENTS.find(
    (incident) =>
      hoursAgo >= incident.fromHoursAgo &&
      hoursAgo <= incident.toHoursAgo &&
      incident.services.includes(service)
  )
}

function pickLevel(profile: Profile, rng: () => number, hoursAgo: number): Level {
  let errorRate = profile.errorRate
  let criticalRate = profile.criticalRate
  const incident = activeIncident(profile.service, hoursAgo)
  if (incident) {
    errorRate = Math.min(0.85, errorRate * 4 + 0.15)
    criticalRate = criticalRate * 4
  }
  const roll = rng()
  if (roll < criticalRate) return "CRITICAL"
  if (roll < criticalRate + errorRate) return "ERROR"
  if (roll < criticalRate + errorRate + profile.warnRate) return "WARN"
  if (roll < criticalRate + errorRate + profile.warnRate + profile.debugRate) return "DEBUG"
  return "INFO"
}

function render(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)
}

function templatesFor(profile: Profile, level: Level): string[] {
  switch (level) {
    case "CRITICAL":
      return profile.critical.length > 0 ? profile.critical : profile.error
    case "ERROR":
      return profile.error
    case "WARN":
      return profile.warn
    default:
      return profile.info.length > 0 ? profile.info : profile.warn
  }
}

function buildRecord(
  profile: Profile,
  timestamp: Date,
  hoursAgo: number,
  rng: () => number
): LogRecord {
  const source = pick(profile.sources, rng)
  const user = rng() < 0.3 ? "" : pick(USERS, rng)
  const ip = randomIp(rng)
  const region = pick(REGIONS, rng)
  const environment = rng() < 0.94 ? "production" : rng() < 0.6 ? "staging" : "development"
  const traceId = Array.from({ length: 16 }, () => "0123456789abcdef"[int(rng, 0, 15)]).join("")
  const duration = durationFor(profile.service, rng)
  const values: Record<string, string> = {
    user,
    ip,
    source,
    duration: String(duration),
    order: `A${int(rng, 10000, 99999)}`,
    customer: `C${int(rng, 1000, 9999)}`,
    pod: `${source}-${traceId.slice(0, 5)}`,
  }

  let level: Level
  let message: string
  const attributes: Record<string, string> = { region, environment, trace_id: traceId }

  if (profile.request) {
    const path = pick(profile.request.paths, rng)
    const method = pick(METHODS, rng)
    const status = weightedStatus(profile.request, rng)
    level = status >= 500 ? "ERROR" : status >= 400 ? "WARN" : "INFO"
    const incident = activeIncident(profile.service, hoursAgo)
    if (incident && rng() < 0.2) level = "ERROR"
    message =
      level === "ERROR" && rng() < 0.35
        ? `Upstream error ${method} ${path} ${status} after ${duration}ms`
        : `${method} ${path} ${status} in ${duration}ms`
    attributes.path = path
    attributes.status_code = String(status)
    attributes.method = method
  } else {
    level = pickLevel(profile, rng, hoursAgo)
    const templates = templatesFor(profile, level)
    message = render(pick(templates.length > 0 ? templates : profile.info, rng), values)
    if (profile.service === "database" || profile.service === "search") {
      attributes.status_code = level === "ERROR" ? "500" : "200"
    }
  }

  return {
    timestamp: toClickHouseDate(timestamp),
    tenant_id: "",
    source,
    service: profile.service,
    level,
    message,
    event_type: profile.eventType,
    user,
    ip,
    duration_ms: duration,
    attributes,
  }
}

function hourlyVolume(rng: () => number, hourOfDay: number): number {
  const diurnal = 130 * Math.sin(((hourOfDay - 9) / 24) * Math.PI * 2)
  const noise = (rng() * 2 - 1) * 70
  return Math.max(70, Math.round(320 + diurnal + noise))
}

async function clearLogs(tenantId: string): Promise<void> {
  await clickhouse.command({
    query: "ALTER TABLE logs DELETE WHERE tenant_id = {tenant:String}",
    query_params: { tenant: tenantId },
    clickhouse_settings: { mutations_sync: "2" },
  })
}

function makeRecord(profile: Profile, timestamp: Date, hoursAgo: number, rng: () => number, tenantId: string): LogRecord {
  const record = buildRecord(profile, timestamp, hoursAgo, rng)
  record.tenant_id = tenantId
  return record
}

export async function seedLogs(tenantId: string): Promise<number> {
  const rng = mulberry32(42)
  await clearLogs(tenantId)

  const now = Date.now()
  const start = now - HISTORY_DAYS * 24 * 60 * 60 * 1000
  let batch: LogRecord[] = []
  let total = 0
  let lastReport = 0

  for (let hour = 0; hour < HISTORY_DAYS * 24; hour += 1) {
    const hourStart = start + hour * 60 * 60 * 1000
    const hoursAgo = Math.round((now - hourStart) / (60 * 60 * 1000))
    const date = new Date(hourStart)
    const volume = hourlyVolume(rng, date.getHours())
    for (let i = 0; i < volume; i += 1) {
      const timestamp = new Date(hourStart + rng() * 60 * 60 * 1000)
      const profile = profileFor(rng)
      batch.push(makeRecord(profile, timestamp, hoursAgo, rng, tenantId))
      if (batch.length >= BATCH_SIZE) {
        await clickhouse.insert({ table: "logs", values: batch, format: "JSONEachRow" })
        total += batch.length
        batch = []
        if (total - lastReport >= 20000) {
          lastReport = total
          console.log(`  inserted ${total.toLocaleString()} log records`)
        }
      }
    }
  }

  if (batch.length > 0) {
    await clickhouse.insert({ table: "logs", values: batch, format: "JSONEachRow" })
    total += batch.length
  }
  return total
}
