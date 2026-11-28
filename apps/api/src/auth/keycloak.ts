import { createRemoteJWKSet, jwtVerify } from "jose"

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
