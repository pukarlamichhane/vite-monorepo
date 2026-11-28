import * as React from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import GridLayout, { type Layout } from "react-grid-layout"
import {
  ArrowLeft,
  Download,
  ExternalLink,
  GripVertical,
  LayoutDashboard,
  LineChart,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Table2,
  Trash2,
  X,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent } from "@workspace/ui/components/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Select } from "@workspace/ui/components/select"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { cn } from "@workspace/ui/lib/utils"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { DateRangePicker } from "@/components/date-range-picker"
import { EmptyState, ErrorState } from "@/components/page"
import { ShareDialog } from "@/components/share-dialog"
import { VisualizationPanel } from "@/components/visualization-panel"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { presetRange, type DateRange } from "@/lib/date-range"
import { downloadJson, slugifyFilename } from "@/lib/download"
import { errorMessage } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import type { Dashboard, LayoutItem, Visualization } from "@/lib/types"
import { vizTypeLabel } from "@/lib/viz"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

const REFRESH_OPTIONS = [
  { value: 0, label: "Refresh off" },
  { value: 5, label: "Every 5s" },
  { value: 10, label: "Every 10s" },
  { value: 15, label: "Every 15s" },
  { value: 30, label: "Every 30s" },
  { value: 60, label: "Every 1m" },
  { value: 300, label: "Every 5m" },
]

function defaultLayout(visualizations: Visualization[]): LayoutItem[] {
  const columns = 2
  return visualizations.map((viz, index) => ({
    visualization_id: viz.id,
    x: (index % columns) * 6,
    y: Math.floor(index / columns) * 4,
    w: 6,
    h: viz.type === "metric" || viz.type === "gauge" ? 3 : 4,
  }))
}

function useWidth() {
  const [element, setElement] = React.useState<HTMLDivElement | null>(null)
  const [width, setWidth] = React.useState(0)
  React.useLayoutEffect(() => {
    if (!element) return
    const observer = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => observer.disconnect()
  }, [element])
  return [setElement, width] as const
}

export function DashboardViewPage() {
  const { id = "" } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { has } = useAuth()
  const [containerRef, width] = useWidth()

  const [range, setRange] = React.useState<DateRange>(() => presetRange("24h"))
  const [refresh, setRefresh] = React.useState(0)
  const [panelView, setPanelView] = React.useState<"chart" | "table">("chart")
  const [layout, setLayout] = React.useState<LayoutItem[]>([])
  const [addOpen, setAddOpen] = React.useState(false)
  const [removeTarget, setRemoveTarget] = React.useState<Visualization | null>(null)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [shareOpen, setShareOpen] = React.useState(false)
  const initialized = React.useRef<string | null>(null)

  const query = useQuery({
    queryKey: ["dashboard", id],
    queryFn: () => apiGet<Dashboard>(`/dashboards/${id}`),
    enabled: Boolean(id),
  })

  const data = query.data
  const visualizations = data?.visualizations ?? []

  React.useEffect(() => {
    if (!data) return
    if (initialized.current !== data.id) {
      initialized.current = data.id
      setRange(presetRange(data.time_range))
      setRefresh(data.refresh_interval)
    }
    setLayout((current) => {
      const next = data.layout.length > 0 ? data.layout : defaultLayout(data.visualizations ?? [])
      if (
        current.length === next.length &&
        current.every(
          (item, index) =>
            item.visualization_id === next[index]?.visualization_id &&
            item.x === next[index]?.x &&
            item.y === next[index]?.y &&
            item.w === next[index]?.w &&
            item.h === next[index]?.h
        )
      ) {
        return current
      }
      return next
    })
  }, [data])

  const saveLayout = useMutation({
    mutationFn: (items: LayoutItem[]) => apiPut(`/dashboards/${id}`, { layout: items }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard", id] })
      toast.success("Layout saved")
    },
    onError: (error) => toast.error("Could not save layout", { description: errorMessage(error) }),
  })

  const reorderPanels = useMutation({
    mutationFn: (visualizationIds: string[]) =>
      apiPut(`/dashboards/${id}`, { visualization_ids: visualizationIds }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dashboard", id] })
      toast.success("Panel order saved")
    },
    onError: (error) => toast.error("Could not save panel order", { description: errorMessage(error) }),
  })

  const addPanel = useMutation({
    mutationFn: (visualizationId: string) =>
      apiPost(`/dashboards/${id}/panels`, { visualization_id: visualizationId }),
    onSuccess: () => {
      toast.success("Panel added")
      void queryClient.invalidateQueries({ queryKey: ["dashboard", id] })
    },
    onError: (error) => toast.error("Could not add panel", { description: errorMessage(error) }),
  })

  const removePanel = useMutation({
    mutationFn: (visualizationId: string) =>
      apiDelete(`/dashboards/${id}/panels/${encodeURIComponent(visualizationId)}`),
    onSuccess: () => {
      toast.success("Panel removed")
      setRemoveTarget(null)
      void queryClient.invalidateQueries({ queryKey: ["dashboard", id] })
    },
    onError: (error) => toast.error("Could not remove panel", { description: errorMessage(error) }),
  })

  const deleteDashboard = useMutation({
    mutationFn: () => apiDelete(`/dashboards/${id}`),
    onSuccess: () => {
      toast.success("Dashboard deleted")
      void queryClient.invalidateQueries({ queryKey: ["dashboards"] })
      navigate("/dashboards")
    },
    onError: (error) => toast.error("Could not delete dashboard", { description: errorMessage(error) }),
  })

  const narrow = width > 0 && width < 700

  const rglLayout = React.useMemo<Layout[]>(() => {
    if (narrow) {
      let y = 0
      return visualizations.map((viz) => {
        const item = layout.find((entry) => entry.visualization_id === viz.id)
        const height = item?.h ?? 4
        const next: Layout = { i: viz.id, x: 0, y, w: 12, h: height, minH: 2 }
        y += height
        return next
      })
    }
    return visualizations.map((viz, index) => {
      const item =
        layout.find((entry) => entry.visualization_id === viz.id) ??
        defaultLayout([viz])[0] ?? {
          visualization_id: viz.id,
          x: 0,
          y: index * 4,
          w: 6,
          h: 4,
        }
      return {
        i: viz.id,
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
        minW: 2,
        minH: 2,
      }
    })
  }, [layout, narrow, visualizations])

  const persistLayout = (next: Layout[]) => {
    if (narrow) {
      const ordered = [...next]
        .sort((a, b) => a.y - b.y || a.x - b.x)
        .map((item) => item.i)
        .filter((itemId) => visualizations.some((viz) => viz.id === itemId))
      if (ordered.length === 0) return
      queryClient.setQueryData<Dashboard>(["dashboard", id], (current) =>
        current
          ? {
              ...current,
              visualization_ids: ordered,
              visualizations: ordered
                .map((vizId) => current.visualizations?.find((viz) => viz.id === vizId))
                .filter((viz): viz is Visualization => Boolean(viz)),
            }
          : current
      )
      reorderPanels.mutate(ordered)
      return
    }
    const mapped: LayoutItem[] = next
      .map((item) => ({
        visualization_id: item.i,
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
      }))
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .filter((item) => visualizations.some((viz) => viz.id === item.visualization_id))
    setLayout(mapped)
    saveLayout.mutate(mapped)
  }

  const exportDashboard = async () => {
    try {
      const payload = await apiGet<unknown>(`/dashboards/${id}/export`)
      downloadJson(`${slugifyFilename(data?.name ?? "dashboard")}.json`, payload)
      toast.success("Dashboard exported")
    } catch (error) {
      toast.error("Could not export dashboard", { description: errorMessage(error) })
    }
  }

  if (query.isError) {
    return (
      <div>
        <Button variant="ghost" size="sm" onClick={() => navigate("/dashboards")} className="mb-4">
          <ArrowLeft className="size-3.5" />
          Back to dashboards
        </Button>
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </div>
    )
  }

  if (query.isPending || !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      </div>
    )
  }

  const canEdit = data.permissions.includes("EDIT")
  const canDelete = data.permissions.includes("DELETE")

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <Link
              to="/dashboards"
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-3" />
              Dashboards
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight">{data.name}</h1>
              <Badge variant={data.visibility === "TENANT" ? "info" : "muted"}>
                {data.visibility === "TENANT" ? "Tenant" : "Private"}
              </Badge>
              <span className="text-[11px] text-muted-foreground">
                {data.owner_name ?? "Unknown"} · updated {formatRelative(data.updated_at)}
              </span>
            </div>
            {data.description ? (
              <p className="mt-1 max-w-3xl text-xs text-muted-foreground">{data.description}</p>
            ) : null}
          </div>

          <div className="flex items-center gap-1">
            {data.permissions.includes("SHARE") || data.permissions.includes("MANAGE_ACCESS") ? (
              <Button variant="ghost" size="icon-sm" aria-label="Share dashboard" onClick={() => setShareOpen(true)}>
                <Share2 className="size-3.5" />
              </Button>
            ) : null}
            {has("dashboards.export") ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Export dashboard"
                onClick={() => void exportDashboard()}
              >
                <Download className="size-3.5" />
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Delete dashboard"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-border bg-muted/30 px-3 py-2">
          <DateRangePicker value={range} onChange={setRange} align="right" />
          <Select
            value={String(refresh)}
            onChange={(event) => setRefresh(Number(event.target.value))}
            className="w-32"
            aria-label="Auto refresh interval"
          >
            {REFRESH_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Refresh panels"
            onClick={() => void queryClient.invalidateQueries({ queryKey: ["viz-query"] })}
          >
            <RefreshCw className="size-3.5" />
          </Button>

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <div
              role="group"
              aria-label="Panel view"
              className="inline-flex h-8 items-center gap-0.5 rounded-md border border-border bg-background p-0.5"
            >
              <button
                type="button"
                onClick={() => setPanelView("chart")}
                aria-pressed={panelView === "chart"}
                aria-label="Chart view"
                title="Chart view"
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded transition-colors",
                  panelView === "chart"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <LineChart className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPanelView("table")}
                aria-pressed={panelView === "table"}
                aria-label="Table view"
                title="Table view"
                className={cn(
                  "flex h-7 w-7 items-center justify-center rounded transition-colors",
                  panelView === "table"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Table2 className="size-3.5" />
              </button>
            </div>
            {canEdit ? (
              <Button size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="size-3.5" />
                Add panel
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {visualizations.length === 0 ? (
        <div className="rounded-lg border border-border bg-card">
          <EmptyState
            icon={<LayoutDashboard className="size-5" />}
            title="This dashboard is empty"
            description="Add visualizations to turn this canvas into an operational view."
            action={
              canEdit ? (
                <Button size="sm" onClick={() => setAddOpen(true)}>
                  <Plus className="size-3.5" />
                  Add your first panel
                </Button>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-muted/20 p-2 md:p-3">
          <div ref={containerRef} className="w-full">
            {width > 0 ? (
            <GridLayout
              className="layout"
              layout={rglLayout}
              width={width}
              cols={12}
              rowHeight={56}
              margin={[12, 12]}
              containerPadding={[0, 0]}
              isDraggable={canEdit}
              isResizable={canEdit && !narrow}
              draggableHandle=".panel-drag-handle"
              draggableCancel=".panel-no-drag"
              onDragStop={persistLayout}
              onResizeStop={persistLayout}
              compactType="vertical"
              useCSSTransforms
            >
              {visualizations.map((viz) => (
                <div key={viz.id} className="group">
                  <Card className="flex h-full flex-col overflow-hidden rounded-md shadow-xs">
                    <div
                      className={cn(
                        "flex h-8 shrink-0 items-center gap-1.5 border-b border-border bg-card px-2",
                        canEdit ? "panel-drag-handle cursor-grab active:cursor-grabbing" : ""
                      )}
                    >
                      {canEdit ? (
                        <GripVertical className="size-3.5 shrink-0 text-muted-foreground" />
                      ) : null}
                      <p className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                        {viz.name}
                      </p>
                      <span className="hidden shrink-0 rounded border border-border px-1 py-px text-[9px] font-medium tracking-wide text-muted-foreground uppercase sm:inline">
                        {vizTypeLabel(viz.type)}
                      </span>
                      <Link
                        to={`/visualizations/${viz.id}`}
                        className="panel-no-drag rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100 focus-visible:opacity-100"
                        aria-label={`Open ${viz.name}`}
                      >
                        <ExternalLink className="size-3" />
                      </Link>
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => setRemoveTarget(viz)}
                          className="panel-no-drag rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
                          aria-label={`Remove ${viz.name}`}
                        >
                          <X className="size-3.5" />
                        </button>
                      ) : null}
                    </div>
                    <CardContent className="min-h-0 flex-1 bg-card p-1.5">
                      <VisualizationPanel
                        visualization={viz}
                        from={range.from}
                        to={range.to}
                        dashboardId={id}
                        refreshInterval={refresh}
                        className="h-full"
                        forceTable={panelView === "table"}
                      />
                    </CardContent>
                  </Card>
                </div>
              ))}
            </GridLayout>
            ) : null}
          </div>
        </div>
      )}

      <p className="px-1 text-[10px] text-muted-foreground">
        {canEdit
          ? narrow
            ? "Drag panels by their header to reorder them. Order saves automatically."
            : "Drag panels by their header and resize from the bottom-right corner. Changes save automatically."
          : "Panels share the dashboard time range above."}
      </p>

      <AddPanelDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        dashboard={data}
        addingId={addPanel.isPending ? (addPanel.variables as string | undefined) ?? null : null}
        onAdd={(visualizationId) => addPanel.mutate(visualizationId)}
      />

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => (!open ? setRemoveTarget(null) : undefined)}
        title="Remove panel?"
        description={
          removeTarget
            ? `“${removeTarget.name}” will be removed from this dashboard. The visualization itself is not deleted.`
            : ""
        }
        confirmLabel="Remove panel"
        destructive
        loading={removePanel.isPending}
        onConfirm={() => removeTarget && removePanel.mutate(removeTarget.id)}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete dashboard?"
        description={`“${data.name}” and its layout will be deleted permanently. Visualizations are kept.`}
        confirmLabel="Delete dashboard"
        destructive
        loading={deleteDashboard.isPending}
        onConfirm={() => deleteDashboard.mutate()}
      />

      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        resourceType="DASHBOARD"
        resourceId={data.id}
        resourceName={data.name}
      />
    </div>
  )
}

function AddPanelDialog({
  open,
  onOpenChange,
  dashboard,
  addingId,
  onAdd,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dashboard: Dashboard
  addingId: string | null
  onAdd: (visualizationId: string) => void
}) {
  const [search, setSearch] = React.useState("")
  const query = useQuery({
    queryKey: ["visualizations", "all"],
    queryFn: () => apiGet<{ items: Visualization[] }>("/visualizations", { scope: "all" }),
    enabled: open,
  })

  const existing = new Set(dashboard.visualization_ids)
  const items = (query.data?.items ?? []).filter((viz) => {
    if (!search.trim()) return true
    const needle = search.toLowerCase()
    return (
      viz.name.toLowerCase().includes(needle) ||
      viz.description.toLowerCase().includes(needle) ||
      vizTypeLabel(viz.type).toLowerCase().includes(needle)
    )
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add a panel</DialogTitle>
          <DialogDescription>
            Choose an existing visualization. Panels can be rearranged after they are added.
          </DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search visualizations…"
            className="pl-8"
          />
        </div>
        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
          {query.isPending ? (
            Array.from({ length: 5 }).map((_, index) => <Skeleton key={index} className="h-12 w-full" />)
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No visualizations match this search.
            </p>
          ) : (
            items.map((viz) => {
              const added = existing.has(viz.id)
              return (
                <div
                  key={viz.id}
                  className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">{viz.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {vizTypeLabel(viz.type)} · {viz.owner_name ?? "Unknown"}
                    </p>
                  </div>
                  <Badge variant={viz.visibility === "TENANT" ? "info" : "muted"}>
                    {viz.visibility === "TENANT" ? "Tenant" : "Private"}
                  </Badge>
                  <Button
                    size="xs"
                    variant={added ? "secondary" : "outline"}
                    disabled={added || addingId === viz.id}
                    onClick={() => onAdd(viz.id)}
                  >
                    {added ? "Added" : addingId === viz.id ? "Adding…" : "Add"}
                  </Button>
                </div>
              )
            })
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
