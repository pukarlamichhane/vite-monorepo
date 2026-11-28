import * as React from "react"
import { useNavigate } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { BarChart3, LineChart, PieChart, Plus, Search, Share2, Trash2 } from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingCards, PageHeader } from "@/components/page"
import { ShareDialog } from "@/components/share-dialog"
import { ViewToggle, useListView } from "@/components/view-toggle"
import { apiDelete, apiGet } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import type { Visualization, VisualizationType } from "@/lib/types"
import { describeAggregation, vizTypeLabel } from "@/lib/viz"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

type Scope = "all" | "mine" | "shared"

const TYPE_ICONS: Partial<Record<VisualizationType, React.ReactNode>> = {
  line: <LineChart className="size-3.5" />,
  area: <LineChart className="size-3.5" />,
  bar: <BarChart3 className="size-3.5" />,
  hbar: <BarChart3 className="size-3.5" />,
  pie: <PieChart className="size-3.5" />,
  donut: <PieChart className="size-3.5" />,
  metric: <BarChart3 className="size-3.5" />,
  gauge: <BarChart3 className="size-3.5" />,
  table: <BarChart3 className="size-3.5" />,
  heatmap: <BarChart3 className="size-3.5" />,
  markdown: <BarChart3 className="size-3.5" />,
}

export function VisualizationsPage() {
  const { has } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [scope, setScope] = React.useState<Scope>("all")
  const [search, setSearch] = React.useState("")
  const [deleting, setDeleting] = React.useState<Visualization | null>(null)
  const [sharing, setSharing] = React.useState<Visualization | null>(null)
  const [view, setView] = useListView("loglens:visualizations:view")

  const query = useQuery({
    queryKey: ["visualizations", scope],
    queryFn: () => apiGet<{ items: Visualization[] }>("/visualizations", { scope }),
  })

  const remove = useMutation({
    mutationFn: (item: Visualization) => apiDelete(`/visualizations/${item.id}`),
    onSuccess: () => {
      toast.success("Visualization deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["visualizations"] })
    },
    onError: (error) =>
      toast.error("Could not delete visualization", { description: errorMessage(error) }),
  })

  const canCreate = has("visualizations.create")

  const items = (query.data?.items ?? []).filter((item) => {
    if (!search.trim()) return true
    const needle = search.toLowerCase()
    return (
      item.name.toLowerCase().includes(needle) ||
      item.description.toLowerCase().includes(needle) ||
      vizTypeLabel(item.type).toLowerCase().includes(needle)
    )
  })

  const renderActions = (item: Visualization) => (
    <>
      {item.permissions.includes("SHARE") || item.permissions.includes("MANAGE_ACCESS") ? (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Share visualization"
          title="Share"
          onClick={() => setSharing(item)}
        >
          <Share2 className="size-3.5" />
        </Button>
      ) : null}
      {item.permissions.includes("DELETE") ? (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Delete visualization"
          title="Delete"
          onClick={() => setDeleting(item)}
        >
          <Trash2 className="size-3.5" />
        </Button>
      ) : null}
    </>
  )

  return (
    <div>
      <PageHeader
        eyebrow="Analyze"
        title="Visualizations"
        description="Reusable charts and metrics built from aggregated log queries. Add them to any dashboard."
        actions={
          canCreate ? (
            <Button size="sm" onClick={() => navigate("/visualizations/new")}>
              <Plus className="size-3.5" />
              New visualization
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-muted p-0.5">
          {(["all", "mine", "shared"] as Scope[]).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setScope(value)}
              className={`h-7 rounded-md px-3 text-xs font-medium capitalize transition-colors ${
                scope === value
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {value}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search visualizations…"
              className="pl-8"
            />
          </div>
          <ViewToggle value={view} onChange={setView} />
        </div>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingCards />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="size-5" />}
          title={search ? "No visualizations match this search" : "No visualizations yet"}
          description={
            search
              ? "Try a different name or chart type."
              : "Build a chart from aggregated log fields, then drop it onto a dashboard."
          }
          action={
            canCreate && !search ? (
              <Button size="sm" onClick={() => navigate("/visualizations/new")}>
                <Plus className="size-3.5" />
                Create visualization
              </Button>
            ) : null
          }
        />
      ) : view === "table" ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Visualization</TableHead>
                <TableHead className="w-28">Type</TableHead>
                <TableHead>Aggregation</TableHead>
                <TableHead className="w-24">Visibility</TableHead>
                <TableHead className="w-36">Owner</TableHead>
                <TableHead className="w-32">Updated</TableHead>
                <TableHead className="w-24 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow
                  key={item.id}
                  className="cursor-pointer"
                  onClick={() => navigate(`/visualizations/${item.id}`)}
                >
                  <TableCell className="max-w-0">
                    <p className="truncate font-medium text-foreground">{item.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.description || "No description"}
                    </p>
                  </TableCell>
                  <TableCell>
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded border border-border bg-muted/50">
                        {TYPE_ICONS[item.type] ?? <BarChart3 className="size-3" />}
                      </span>
                      {vizTypeLabel(item.type)}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-0 truncate text-xs text-muted-foreground">
                    {describeAggregation(item.config.aggregation, item.config.groupBy)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={item.visibility === "TENANT" ? "info" : "muted"}>
                      {item.visibility === "TENANT" ? "Tenant" : "Private"}
                    </Badge>
                  </TableCell>
                  <TableCell className="truncate text-xs text-muted-foreground">
                    {item.owner_name ?? "Unknown"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {formatRelative(item.updated_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div
                      className="flex items-center justify-end gap-0.5"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {renderActions(item)}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="transition-colors hover:border-ring/40">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    className="flex min-w-0 items-center gap-2 text-left"
                    onClick={() => navigate(`/visualizations/${item.id}`)}
                  >
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      {TYPE_ICONS[item.type] ?? <BarChart3 className="size-3.5" />}
                    </span>
                    <CardTitle className="line-clamp-1 hover:underline">{item.name}</CardTitle>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">{renderActions(item)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Badge variant="outline">{vizTypeLabel(item.type)}</Badge>
                  <Badge variant={item.visibility === "TENANT" ? "info" : "muted"}>
                    {item.visibility === "TENANT" ? "Tenant" : "Private"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
                  {item.description || describeAggregation(item.config.aggregation, item.config.groupBy)}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {describeAggregation(item.config.aggregation, item.config.groupBy)}
                </p>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>{item.owner_name ?? "Unknown"}</span>
                  <span>{formatRelative(item.updated_at)}</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => navigate(`/visualizations/${item.id}`)}
                >
                  {item.permissions.includes("EDIT") ? "Open builder" : "Open visualization"}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete visualization?"
        description={
          deleting
            ? `“${deleting.name}” will be deleted and removed from every dashboard that uses it. This cannot be undone.`
            : ""
        }
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />

      {sharing ? (
        <ShareDialog
          open={Boolean(sharing)}
          onOpenChange={(open) => (!open ? setSharing(null) : undefined)}
          resourceType="VISUALIZATION"
          resourceId={sharing.id}
          resourceName={sharing.name}
        />
      ) : null}
    </div>
  )
}
