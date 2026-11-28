import * as React from "react"
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom"
import {
  Activity,
  Archive,
  BarChart3,
  Bookmark,
  ChevronDown,
  Database,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Radio,
  ScrollText,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
  Table2,
  Upload,
  UserCog,
  Users,
  X,
} from "lucide-react"

import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

import { useTheme } from "@/components/theme-provider"
import { useAuth } from "@/providers/auth"

interface NavItem {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  permission: string
  end?: boolean
}

interface NavGroup {
  title: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: "Overview",
    items: [{ to: "/", label: "Overview", icon: Gauge, permission: "logs.read", end: true }],
  },
  {
    title: "Investigate",
    items: [
      { to: "/logs", label: "Log Explorer", icon: Search, permission: "logs.read" },
      { to: "/saved-searches", label: "Saved Searches", icon: Bookmark, permission: "saved_searches.read" },
      { to: "/streams", label: "Streams", icon: Radio, permission: "streams.read" },
    ],
  },
  {
    title: "Analyze",
    items: [
      { to: "/dashboards", label: "Dashboards", icon: LayoutDashboard, permission: "dashboards.read" },
      { to: "/visualizations", label: "Visualizations", icon: BarChart3, permission: "visualizations.read" },
    ],
  },
  {
    title: "Data",
    items: [
      { to: "/data-sources", label: "Data Sources", icon: Database, permission: "data_sources.manage" },
      { to: "/ingestion", label: "Ingestion", icon: Upload, permission: "ingestion.manage" },
      { to: "/retention", label: "Retention", icon: Archive, permission: "retention.manage" },
      { to: "/tables", label: "Tables", icon: Table2, permission: "tables.manage" },
    ],
  },
  {
    title: "Access",
    items: [
      { to: "/users", label: "Users", icon: Users, permission: "users.manage" },
      { to: "/roles", label: "Roles", icon: Shield, permission: "roles.manage" },
      { to: "/groups", label: "Groups", icon: UserCog, permission: "groups.manage" },
      { to: "/permissions", label: "Permissions", icon: ShieldCheck, permission: "permissions.manage" },
    ],
  },
  {
    title: "System",
    items: [
      { to: "/audit", label: "Audit Log", icon: ScrollText, permission: "audit.read" },
      { to: "/health", label: "System Health", icon: Activity, permission: "system.read" },
      { to: "/settings", label: "Settings", icon: Settings, permission: "settings.manage" },
    ],
  },
]

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-sm">
        <Activity className="size-4.5" />
      </span>
      {compact ? null : (
        <span className="min-w-0">
          <span className="block text-sm leading-tight font-semibold tracking-tight">LogLens</span>
          <span className="block text-[10px] leading-tight tracking-wide text-muted-foreground uppercase">
            Observability
          </span>
        </span>
      )}
    </Link>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { has, user } = useAuth()
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-4">
        <Brand />
      </div>
      <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => {
          const items = group.items.filter((item) => has(item.permission))
          if (items.length === 0) return null
          return (
            <div key={group.title}>
              <p className="mb-1 px-2 text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
                {group.title}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      cn(
                        "flex h-8 items-center gap-2 rounded-md px-2 text-[13px] font-medium transition-colors",
                        isActive
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                      )
                    }
                  >
                    <item.icon className="size-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          )
        })}
      </nav>
      <div className="shrink-0 border-t border-sidebar-border p-3">
        <div className="flex items-center gap-2 rounded-lg bg-sidebar-accent/50 px-2.5 py-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 text-[10px] font-semibold text-white">
            {(user?.name ?? "?")
              .split(" ")
              .map((part) => part[0])
              .join("")
              .slice(0, 2)
              .toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-foreground">{user?.name}</p>
            <p className="truncate text-[10px] text-muted-foreground">{user?.role_name}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = React.useState(false)
  const [userMenuOpen, setUserMenuOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const { theme, setTheme } = useTheme()
  const { user, organization, logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const menuRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    setMobileOpen(false)
  }, [location.pathname])

  React.useEffect(() => {
    if (!userMenuOpen) return
    const handlePointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setUserMenuOpen(false)
    }
    window.addEventListener("mousedown", handlePointer)
    return () => window.removeEventListener("mousedown", handlePointer)
  }, [userMenuOpen])

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault()
    const query = search.trim()
    navigate(query ? `/logs?q=${encodeURIComponent(query)}` : "/logs")
    setSearch("")
  }

  return (
    <div className="flex min-h-svh bg-background">
      <aside className="sticky top-0 hidden h-svh w-56 shrink-0 border-r border-sidebar-border bg-sidebar lg:block">
        <Sidebar />
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-64 border-r border-sidebar-border bg-sidebar shadow-xl">
            <button
              type="button"
              className="absolute top-3 right-3 z-10 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X className="size-4" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/85 px-3 backdrop-blur-sm md:px-5">
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-4" />
          </Button>

          <form onSubmit={submitSearch} className="relative hidden max-w-md flex-1 md:block">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search logs…"
              className="h-8 w-full rounded-lg border border-input bg-transparent pr-14 pl-8 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
            <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-border px-1 text-[10px] text-muted-foreground">
              Enter
            </kbd>
          </form>

          <div className="ml-auto flex items-center gap-1">
            <span className="mr-1 hidden items-center gap-1.5 rounded-md border border-border px-2 py-1 text-[11px] text-muted-foreground sm:flex">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {organization?.name ?? "Workspace"}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setUserMenuOpen((current) => !current)}
                className="flex h-8 items-center gap-1.5 rounded-lg px-1.5 hover:bg-muted"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
              >
                <span className="flex size-6 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 text-[10px] font-semibold text-white">
                  {(user?.name ?? "?")
                    .split(" ")
                    .map((part) => part[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase()}
                </span>
                <span className="hidden max-w-28 truncate text-xs font-medium sm:block">
                  {user?.name}
                </span>
                <ChevronDown className="size-3.5 text-muted-foreground" />
              </button>
              {userMenuOpen ? (
                <div
                  role="menu"
                  className="absolute top-10 right-0 z-50 w-56 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
                >
                  <div className="px-2 py-1.5">
                    <p className="truncate text-xs font-medium">{user?.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
                    <p className="mt-1 inline-flex rounded border border-border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                      {user?.role_name}
                    </p>
                  </div>
                  <div className="my-1 h-px bg-border" />
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    role="menuitem"
                  >
                    <LogOut className="size-3.5" />
                    Sign out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 md:px-5 md:py-6">
          {children}
        </main>
      </div>
    </div>
  )
}
