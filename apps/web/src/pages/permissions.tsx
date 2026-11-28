import { useQuery } from "@tanstack/react-query"
import { Check, LayoutDashboard, Lock, Minus, ShieldCheck, Users } from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"

import { EmptyState, ErrorState, LoadingRows, PageHeader, StatValue } from "@/components/page"
import { apiGet } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import type { PermissionOverview } from "@/lib/types"

export function PermissionsPage() {
  const query = useQuery({
    queryKey: ["permissions-overview"],
    queryFn: () => apiGet<PermissionOverview>("/permissions/overview"),
  })

  const data = query.data
  const roles = data?.roles ?? []
  const catalog = data?.catalog ?? []

  return (
    <div>
      <PageHeader
        eyebrow="Access"
        title="Permissions"
        description="A tenant-wide view of role capabilities and per-resource grants. Resource sharing is managed from each dashboard, visualization, saved search or stream."
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending || !data ? (
        <LoadingRows rows={8} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatValue
              label="Roles"
              value={roles.length}
              icon={<ShieldCheck className="size-4" />}
              hint={`${roles.filter((role) => role.system).length} system roles`}
            />
            {data.summary.map((entry) => (
              <StatValue
                key={entry.resource_type}
                label={resourceLabel(entry.resource_type)}
                value={entry.grants}
                icon={<LayoutDashboard className="size-4" />}
                hint="resource grants"
              />
            ))}
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Role permission matrix</CardTitle>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Platform capabilities granted to each role. Edit roles to change these.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              <div className="max-h-[26rem] overflow-auto">
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-card">
                    <TableRow>
                      <TableHead className="min-w-52">Permission</TableHead>
                      {roles.map((role) => (
                        <TableHead key={role.id} className="text-center">
                          <span className="block text-foreground">{role.name}</span>
                          <span className="block font-mono text-[9px] normal-case">{role.key}</span>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {catalog.map((permission) => (
                      <TableRow key={permission.key}>
                        <TableCell>
                          <p className="text-xs text-foreground">{permission.label}</p>
                          <p className="font-mono text-[10px] text-muted-foreground">
                            {permission.key}
                          </p>
                        </TableCell>
                        {roles.map((role) => {
                          const granted = role.permissions.includes(permission.key)
                          return (
                            <TableCell key={role.id} className="text-center">
                              {granted ? (
                                <Check className="mx-auto size-3.5 text-emerald-500" />
                              ) : (
                                <Minus className="mx-auto size-3.5 text-muted-foreground/40" />
                              )}
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Resource grants</CardTitle>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Direct user and group permissions on shared resources.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {data.grants.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<Lock className="size-5" />}
                    title="No resource grants"
                    description="Resources shared with specific users or groups will appear here."
                  />
                </div>
              ) : (
                <div className="max-h-[28rem] overflow-auto">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-card">
                      <TableRow>
                        <TableHead>Resource</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Granted to</TableHead>
                        <TableHead>Permissions</TableHead>
                        <TableHead>Created</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.grants.map((grant) => (
                        <TableRow key={grant.id}>
                          <TableCell className="max-w-56 truncate text-xs text-foreground">
                            {grant.resource_name}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{resourceLabel(grant.resource_type)}</Badge>
                          </TableCell>
                          <TableCell>
                            <span className="inline-flex items-center gap-1.5 text-xs">
                              {grant.subject_type === "GROUP" ? (
                                <Users className="size-3 text-muted-foreground" />
                              ) : (
                                <ShieldCheck className="size-3 text-muted-foreground" />
                              )}
                              {grant.subject_name}
                            </span>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {grant.permissions.map((permission) => (
                                <Badge key={permission} variant="muted">
                                  {permission.toLowerCase()}
                                </Badge>
                              ))}
                            </div>
                          </TableCell>
                          <TableCell className="text-[11px] text-muted-foreground">
                            {formatRelative(grant.created_at)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

function resourceLabel(type: string): string {
  switch (type) {
    case "DASHBOARD":
      return "Dashboards"
    case "VISUALIZATION":
      return "Visualizations"
    case "SAVED_SEARCH":
      return "Saved searches"
    case "STREAM":
      return "Streams"
    default:
      return type
  }
}
