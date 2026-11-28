import * as React from "react"
import { Navigate, useLocation, useNavigate } from "react-router-dom"
import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"

import { errorMessage } from "@/lib/errors"
import { useAuth } from "@/providers/auth"

const DEMO_ACCOUNTS = [
  { email: "pukar@example.com", role: "Super admin", tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  { email: "admin@acme.io", role: "Admin", tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  { email: "analyst@acme.io", role: "Analyst", tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  { email: "viewer@acme.io", role: "Viewer", tone: "bg-muted text-muted-foreground" },
]

const DEMO_PASSWORD = "Password123!"

export function LoginPage() {
  const { session, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = React.useState("pukar@example.com")
  const [password, setPassword] = React.useState(DEMO_PASSWORD)
  const [showPassword, setShowPassword] = React.useState(false)
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  if (session) {
    return <Navigate to="/" replace />
  }

  const from = (location.state as { from?: string } | null)?.from ?? "/"

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)
    setLoading(true)
    try {
      await login(email.trim(), password)
      navigate(from, { replace: true })
    } catch (cause) {
      setError(errorMessage(cause, "Could not sign in"))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-neutral-950 p-10 text-white lg:flex lg:flex-col">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(56,189,248,0.28),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(99,102,241,0.32),transparent_45%)]" />
        <div className="absolute inset-0 opacity-[0.05] [background-image:linear-gradient(to_right,white_1px,transparent_1px),linear-gradient(to_bottom,white_1px,transparent_1px)] [background-size:48px_48px]" />
        <div className="relative z-10 flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20 backdrop-blur">
            <Activity className="size-5" />
          </span>
          <div>
            <p className="text-sm font-semibold tracking-tight">LogLens</p>
            <p className="text-[10px] tracking-[0.18em] text-white/50 uppercase">Observability platform</p>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-lg">
          <h1 className="text-3xl leading-tight font-semibold tracking-tight">
            Find the signal in every log line.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-white/60">
            Centralized log search, live operational dashboards and tenant-aware access control, backed
            by ClickHouse and MongoDB.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3 text-xs">
            {[
              "ClickHouse log search with facets",
              "Drag-and-drop dashboards",
              "Streams, saved searches and exports",
              "RBAC with per-resource grants",
            ].map((feature) => (
              <div
                key={feature}
                className="flex items-start gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-white/70 backdrop-blur-sm"
              >
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-sky-300" />
                {feature}
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-[11px] text-white/40">
          <span>106k seeded events · 14 days of history</span>
          <span>ClickHouse 25.8</span>
        </div>
      </div>

      <div className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-7 flex items-center gap-2.5 lg:hidden">
            <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white">
              <Activity className="size-5" />
            </span>
            <div>
              <p className="text-sm font-semibold tracking-tight">LogLens</p>
              <p className="text-[10px] tracking-[0.16em] text-muted-foreground uppercase">Observability</p>
            </div>
          </div>

          <h2 className="text-xl font-semibold tracking-tight">Sign in to your workspace</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Use a seeded account to explore Acme Security.
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="pl-8"
                  placeholder="you@company.com"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <div className="relative">
                <LockKeyhole className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="px-8"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                </button>
              </div>
            </div>

            {error ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                {error}
              </div>
            ) : null}

            <Button type="submit" className="h-9 w-full" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
              {loading ? null : <ArrowRight className="size-4" />}
            </Button>
          </form>

          <div className="mt-7">
            <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Demo accounts
            </p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => {
                    setEmail(account.email)
                    setPassword(DEMO_PASSWORD)
                    setError(null)
                  }}
                  className="flex flex-col items-start gap-1 rounded-lg border border-border px-2.5 py-2 text-left transition-colors hover:border-ring/50 hover:bg-muted/50"
                >
                  <span className="w-full truncate text-[11px] font-medium text-foreground">
                    {account.email}
                  </span>
                  <span className={`rounded px-1 py-0.5 text-[9px] font-medium ${account.tone}`}>
                    {account.role}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[10px] text-muted-foreground">
              All demo passwords are <code className="rounded bg-muted px-1">{DEMO_PASSWORD}</code>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
