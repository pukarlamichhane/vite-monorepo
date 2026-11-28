import { createRemoteJWKSet, jwtVerify } from "jose"
import type { AuthRole } from "@workspace/schemas"

import { config } from "../config.js"
import { unauthorized } from "../lib/errors.js"

export interface KeycloakClaims {
  email?: string
  name?: string
  preferred_username?: string
  given_name?: string
  family_name?: string
  tenant?: string
  client?: string
  roles?: string[]
  realm_access?: { roles?: string[] }
}

const issuer = `${config.keycloak.url}/realms/${config.keycloak.realm}`
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null

function getJwks() {
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(`${issuer}/protocol/openid-connect/certs`))
  }
  return jwks
}

export function keycloakEnabled(): boolean {
  return Boolean(config.keycloak.url && config.keycloak.realm && config.keycloak.clientId)
}

export function keycloakConfig() {
  return {
    enabled: keycloakEnabled(),
    url: config.keycloak.url,
    realm: config.keycloak.realm,
    clientId: config.keycloak.clientId,
    issuer,
  }
}

export async function verifyKeycloakToken(token: string): Promise<KeycloakClaims> {
  if (!keycloakEnabled()) throw unauthorized("Keycloak SSO is not configured")
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer,
      audience: config.keycloak.clientId,
    })
    return payload as KeycloakClaims
  } catch {
    throw unauthorized("Invalid or expired Keycloak session")
  }
}

export function roleFromClaims(claims: KeycloakClaims): AuthRole {
  const roles = claims.realm_access?.roles ?? claims.roles ?? []
  if (roles.includes("super_admin")) return "super_admin"
  if (roles.includes("senior_analyst")) return "senior_analyst"
  return "analyst"
}

export function displayName(claims: KeycloakClaims): string {
  if (claims.name) return claims.name
  const combined = [claims.given_name, claims.family_name].filter(Boolean).join(" ").trim()
  if (combined) return combined
  return claims.preferred_username ?? claims.email ?? "Analyst"
}
