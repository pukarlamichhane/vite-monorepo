import "dotenv/config"

function readInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const value = Number.parseInt(raw, 10)
  return Number.isFinite(value) ? value : fallback
}

function readIdentifier(name: string, fallback: string): string {
  const value = process.env[name] ?? fallback
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error(`${name} must be a valid identifier`)
  }
  return value
}

export const config = {
  port: readInt("PORT", 4000),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  mongo: {
    url: process.env.MONGO_URL ?? "mongodb://localhost:27017",
    dbName: readIdentifier("MONGO_DB", "dashboard_platform"),
  },
  clickhouse: {
    url: process.env.CLICKHOUSE_URL ?? "http://localhost:8123",
    database: readIdentifier("CLICKHOUSE_DB", "log_analytics"),
    username: process.env.CLICKHOUSE_USER ?? "default",
    password: process.env.CLICKHOUSE_PASSWORD ?? "",
  },
  jwt: {
    secret: process.env.JWT_SECRET ?? "dev-only-secret-change-me",
    expiresIn: process.env.JWT_EXPIRES_IN ?? "12h",
  },
  keycloak: {
    url: process.env.KEYCLOAK_URL ?? "http://localhost:8081",
    realm: process.env.KEYCLOAK_REALM ?? "loglens",
    clientId: process.env.KEYCLOAK_CLIENT_ID ?? "loglens-web",
  },
  seed: {
    tenantId: process.env.SEED_TENANT_ID ?? "tenant_001",
    tenantName: process.env.SEED_TENANT_NAME ?? "Acme Security",
    adminEmail: process.env.SEED_ADMIN_EMAIL ?? "pukar@example.com",
    adminPassword: process.env.SEED_ADMIN_PASSWORD ?? "Password123!",
  },
} as const
