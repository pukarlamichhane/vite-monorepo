import "dotenv/config"

function readInt(name: string, fallback: number): number {
  const raw = process.env[name]
  if (!raw) return fallback
  const value = Number.parseInt(raw, 10)
  return Number.isFinite(value) ? value : fallback
}

export const config = {
  port: readInt("PORT", 4020),
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5174",
  jwt: {
    secret: process.env.JWT_SECRET ?? "soar-dev-secret-change-me",
    expiresIn: process.env.JWT_EXPIRES_IN ?? "12h",
  },
  coreUrl: process.env.SOAR_CORE_URL ?? "http://localhost:8010",
  databaseUrl: process.env.DATABASE_URL ?? "postgresql://soar:soar@localhost:5433/soar",
  keycloak: {
    url: process.env.KEYCLOAK_URL ?? "http://localhost:8081",
    realm: process.env.KEYCLOAK_REALM ?? "loglens",
    clientId: process.env.KEYCLOAK_CLIENT_ID ?? "loglens-web",
  },
  secretsKey: process.env.SOAR_SECRETS_KEY ?? "soar-local-integration-key-change-me",
  seed: {
    client: process.env.SEED_CLIENT ?? "acme",
    adminEmail: process.env.SEED_ADMIN_EMAIL ?? "admin@soar.local",
    adminPassword: process.env.SEED_ADMIN_PASSWORD ?? "SoarAdmin123!",
    seniorEmail: process.env.SEED_SENIOR_EMAIL ?? "senior@soar.local",
    seniorPassword: process.env.SEED_SENIOR_PASSWORD ?? "SoarSenior123!",
    analystEmail: process.env.SEED_ANALYST_EMAIL ?? "analyst@soar.local",
    analystPassword: process.env.SEED_ANALYST_PASSWORD ?? "SoarAnalyst123!",
  },
} as const
