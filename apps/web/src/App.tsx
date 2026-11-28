import * as React from "react"
import { Link, Navigate, Outlet, Route, Routes } from "react-router-dom"
import { ShieldAlert } from "lucide-react"

import { Button } from "@workspace/ui/components/button"

import { AppShell } from "@/components/app-shell"
import { AuditPage } from "@/pages/audit"
import { DashboardViewPage } from "@/pages/dashboard-view"
import { DashboardsPage } from "@/pages/dashboards"
import { DataSourcesPage } from "@/pages/data-sources"
import { GroupsPage } from "@/pages/groups"
import { HealthPage } from "@/pages/health"
import { IngestionPage } from "@/pages/ingestion"
import { LoginPage } from "@/pages/login"
import { LogsPage } from "@/pages/logs"
import { OverviewPage } from "@/pages/overview"
import { PermissionsPage } from "@/pages/permissions"
import { RetentionPage } from "@/pages/retention"
import { RolesPage } from "@/pages/roles"
import { SavedSearchesPage } from "@/pages/saved-searches"
import { SettingsPage } from "@/pages/settings"
import { StreamsPage } from "@/pages/streams"
import { TablesPage } from "@/pages/tables"
import { UsersPage } from "@/pages/users"
import { VisualizationBuilderPage } from "@/pages/visualization-builder"
import { VisualizationsPage } from "@/pages/visualizations"
import { RequireAuth, useAuth } from "@/providers/auth"

function AppLayout() {
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  )
}

function Guard({ permission, children }: { permission: string; children: React.ReactNode }) {
  const { has } = useAuth()
  if (!has(permission)) return <ForbiddenPage />
  return <>{children}</>
}

function ForbiddenPage() {
  return (
    <div className="flex min-h-[60svh] flex-col items-center justify-center gap-3 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <ShieldAlert className="size-5" />
      </span>
      <div>
        <h1 className="text-lg font-semibold tracking-tight">You don&apos;t have access</h1>
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">
          Your role does not include the permission required for this page. Ask an administrator to
          grant access.
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={() => window.history.back()}>
        Go back
      </Button>
    </div>
  )
}

function NotFoundPage() {
  return (
    <div className="flex min-h-[60svh] flex-col items-center justify-center gap-3 text-center">
      <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">404</p>
      <h1 className="text-lg font-semibold tracking-tight">Page not found</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        The page you are looking for does not exist or has been moved.
      </p>
      <Button size="sm" render={<Link to="/" />}>
        Back to overview
      </Button>
    </div>
  )
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route
          index
          element={
            <Guard permission="logs.read">
              <OverviewPage />
            </Guard>
          }
        />
        <Route
          path="logs"
          element={
            <Guard permission="logs.read">
              <LogsPage />
            </Guard>
          }
        />
        <Route
          path="saved-searches"
          element={
            <Guard permission="saved_searches.read">
              <SavedSearchesPage />
            </Guard>
          }
        />
        <Route
          path="streams"
          element={
            <Guard permission="streams.read">
              <StreamsPage />
            </Guard>
          }
        />
        <Route
          path="dashboards"
          element={
            <Guard permission="dashboards.read">
              <DashboardsPage />
            </Guard>
          }
        />
        <Route
          path="dashboards/:id"
          element={
            <Guard permission="dashboards.read">
              <DashboardViewPage />
            </Guard>
          }
        />
        <Route
          path="visualizations"
          element={
            <Guard permission="visualizations.read">
              <VisualizationsPage />
            </Guard>
          }
        />
        <Route
          path="visualizations/new"
          element={
            <Guard permission="visualizations.create">
              <VisualizationBuilderPage />
            </Guard>
          }
        />
        <Route
          path="visualizations/:id"
          element={
            <Guard permission="visualizations.read">
              <VisualizationBuilderPage />
            </Guard>
          }
        />
        <Route
          path="data-sources"
          element={
            <Guard permission="data_sources.manage">
              <DataSourcesPage />
            </Guard>
          }
        />
        <Route
          path="ingestion"
          element={
            <Guard permission="ingestion.manage">
              <IngestionPage />
            </Guard>
          }
        />
        <Route
          path="retention"
          element={
            <Guard permission="retention.manage">
              <RetentionPage />
            </Guard>
          }
        />
        <Route
          path="tables"
          element={
            <Guard permission="tables.manage">
              <TablesPage />
            </Guard>
          }
        />
        <Route
          path="users"
          element={
            <Guard permission="users.manage">
              <UsersPage />
            </Guard>
          }
        />
        <Route
          path="roles"
          element={
            <Guard permission="roles.manage">
              <RolesPage />
            </Guard>
          }
        />
        <Route
          path="groups"
          element={
            <Guard permission="groups.manage">
              <GroupsPage />
            </Guard>
          }
        />
        <Route
          path="permissions"
          element={
            <Guard permission="permissions.manage">
              <PermissionsPage />
            </Guard>
          }
        />
        <Route
          path="audit"
          element={
            <Guard permission="audit.read">
              <AuditPage />
            </Guard>
          }
        />
        <Route
          path="health"
          element={
            <Guard permission="system.read">
              <HealthPage />
            </Guard>
          }
        />
        <Route
          path="settings"
          element={
            <Guard permission="settings.manage">
              <SettingsPage />
            </Guard>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
