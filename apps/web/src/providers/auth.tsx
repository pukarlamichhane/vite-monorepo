import * as React from "react"
import { Navigate, useLocation } from "react-router-dom"

import { ApiError, api, getToken, setToken } from "@/lib/api"
import type { AppUser, Organization, Session } from "@/lib/types"

interface AuthContextValue {
  session: Session | null
  user: AppUser | null
  organization: Organization | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  refresh: () => Promise<void>
  has: (permission: string) => boolean
  hasAny: (...permissions: string[]) => boolean
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined)

interface MeResponse {
  user: AppUser
  organization: Organization
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<Session | null>(null)
  const [loading, setLoading] = React.useState(true)

  const loadSession = React.useCallback(async () => {
    const token = getToken()
    if (!token) {
      setSession(null)
      setLoading(false)
      return
    }
    try {
      const me = await api<MeResponse>("/auth/me")
      setSession({ token, user: me.user, organization: me.organization })
    } catch {
      setToken(null)
      setSession(null)
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    void loadSession()
  }, [loadSession])

  React.useEffect(() => {
    const handleExpired = () => setSession(null)
    window.addEventListener("loglens:auth-expired", handleExpired)
    return () => window.removeEventListener("loglens:auth-expired", handleExpired)
  }, [])

  const login = React.useCallback(async (email: string, password: string) => {
    const result = await api<Session>("/auth/login", {
      method: "POST",
      body: { email, password },
    })
    setToken(result.token)
    setSession(result)
  }, [])

  const logout = React.useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" })
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
    }
    setToken(null)
    setSession(null)
  }, [])

  const refresh = React.useCallback(async () => {
    const me = await api<MeResponse>("/auth/me")
    setSession((current) => (current ? { ...current, user: me.user, organization: me.organization } : current))
  }, [])

  const value = React.useMemo<AuthContextValue>(() => {
    const permissions = session?.user.permissions ?? []
    return {
      session,
      user: session?.user ?? null,
      organization: session?.organization ?? null,
      loading,
      login,
      logout,
      refresh,
      has: (permission: string) => permissions.includes(permission),
      hasAny: (...required: string[]) => required.some((permission) => permissions.includes(permission)),
    }
  }, [session, loading, login, logout, refresh])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = React.useContext(AuthContext)
  if (!context) throw new Error("useAuth must be used within AuthProvider")
  return context
}

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-background">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="size-4 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" />
          Loading workspace…
        </div>
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }

  return <>{children}</>
}
