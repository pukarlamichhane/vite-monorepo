import * as React from "react"
import { useNavigate } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Copy,
  Download,
  FileJson,
  LayoutDashboard,
  Plus,
  Share2,
  Trash2,
  Upload,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Select } from "@workspace/ui/components/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"
import { Textarea } from "@workspace/ui/components/textarea"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingCards, PageHeader } from "@/components/page"
import { ShareDialog } from "@/components/share-dialog"
import { ViewToggle, useListView } from "@/components/view-toggle"
import { apiDelete, apiGet, apiPost } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatRelative, rangeLabel, TIME_RANGES } from "@/lib/format"
import type { Dashboard, Visibility } from "@/lib/types"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

type Scope = "all" | "mine" | "shared"

const REFRESH_OPTIONS = [
  { value: 0, label: "Off" },
  { value: 5, label: "5 seconds" },
  { value: 10, label: "10 seconds" },
  { value: 15, label: "15 seconds" },
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 300, label: "5 minutes" },
]

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function DashboardsPage() {
  const { has } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [scope, setScope] = React.useState<Scope>("all")
  const [creating, setCreating] = React.useState(false)
  const [importing, setImporting] = React.useState(false)
  const [deleting, setDeleting] = React.useState<Dashboard | null>(null)
  const [sharing, setSharing] = React.useState<Dashboard | null>(null)
  const [view, setView] = useListView("loglens:dashboards:view")

  const query = useQuery({
    queryKey: ["dashboards", scope],
    queryFn: () => apiGet<{ items: Dashboard[] }>("/dashboards", { scope }),
  })

  const remove = useMutation({
    mutationFn: (item: Dashboard) => apiDelete(`/dashboards/${item.id}`),
    onSuccess: () => {
      toast.success("Dashboard deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["dashboards"] })
    },
    onError: (error) => toast.error("Could not delete dashboard", { description: errorMessage(error) }),
  })

  const duplicate = useMutation({
    mutationFn: (item: Dashboard) => apiPost<Dashboard>(`/dashboards/${item.id}/duplicate`),
    onSuccess: (created) => {
      toast.success("Dashboard duplicated")
      void queryClient.invalidateQueries({ queryKey: ["dashboards"] })
      navigate(`/dashboards/${created.id}`)
    },
    onError: (error) => toast.error("Could not duplicate", { description: errorMessage(error) }),
  })

  const exportDashboard = async (item: Dashboard) => {
    try {
      const payload = await apiGet<unknown>(`/dashboards/${item.id}/export`)
      downloadJson(`${item.name.replace(/[^a-z0-9-_]+/gi, "-").toLowerCase()}.json`, payload)
      toast.success("Dashboard exported")
    } catch (error) {
      toast.error("Could not export dashboard", { description: errorMessage(error) })
    }
  }

  const items = query.data?.items ?? []

  const renderActions = (item: Dashboard) => (
    <>
      {has("dashboards.create") ? (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Duplicate dashboard"
          title="Duplicate"
          onClick={() => duplicate.mutate(item)}
          disabled={duplicate.isPending}
        >
          <Copy className="size-3.5" />
        </Button>
      ) : null}
      {has("dashboards.export") ? (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Export dashboard"
          title="Export JSON"
          onClick={() => void exportDashboard(item)}
        >
          <Download className="size-3.5" />
        </Button>
      ) : null}
      {item.permissions.includes("SHARE") || item.permissions.includes("MANAGE_ACCESS") ? (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Share dashboard"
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
          aria-label="Delete dashboard"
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
        title="Dashboards"
        description="Compose panels into shared operational views with a global time range and auto refresh."
        actions={
          <>
            {has("dashboards.import") ? (
              <Button variant="outline" size="sm" onClick={() => setImporting(true)}>
                <Upload className="size-3.5" />
                Import
              </Button>
            ) : null}
            {has("dashboards.create") ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="size-3.5" />
                New dashboard
              </Button>
            ) : null}
          </>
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
        <ViewToggle value={view} onChange={setView} />
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingCards />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<LayoutDashboard className="size-5" />}
          title="No dashboards yet"
          description="Create a dashboard, add visualizations and arrange the panels into a shared view."
          action={
            has("dashboards.create") ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <Plus className="size-3.5" />
                Create dashboard
              </Button>
            ) : null
          }
        />
      ) : view === "table" ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Dashboard</TableHead>
                <TableHead className="w-20 text-right">Panels</TableHead>
                <TableHead className="w-32">Time range</TableHead>
                <TableHead className="w-24">Visibility</TableHead>
                <TableHead className="w-36">Owner</TableHead>
                <TableHead className="w-32">Updated</TableHead>
                <TableHead className="w-32 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow
                  key={item.id}
                  className="cursor-pointer"
                  onClick={() => navigate(`/dashboards/${item.id}`)}
                >
                  <TableCell className="max-w-0">
                    <p className="truncate font-medium text-foreground">{item.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {item.description || "No description"}
                    </p>
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">
                    {item.visualization_ids.length}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {rangeLabel(item.time_range)}
                    {item.refresh_interval > 0 ? ` · ${item.refresh_interval}s` : ""}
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
                    className="min-w-0 text-left"
                    onClick={() => navigate(`/dashboards/${item.id}`)}
                  >
                    <CardTitle className="line-clamp-1 hover:underline">{item.name}</CardTitle>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">{renderActions(item)}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Badge variant={item.visibility === "TENANT" ? "info" : "muted"}>
                    {item.visibility === "TENANT" ? "Tenant" : "Private"}
                  </Badge>
                  <Badge variant="outline">{rangeLabel(item.time_range)}</Badge>
                  {item.refresh_interval > 0 ? (
                    <Badge variant="success">Auto {item.refresh_interval}s</Badge>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
                  {item.description || "No description"}
                </p>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>
                    {item.visualization_ids.length} panel{item.visualization_ids.length === 1 ? "" : "s"}
                  </span>
                  <span>
                    {item.owner_name ?? "Unknown"} · {formatRelative(item.updated_at)}
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => navigate(`/dashboards/${item.id}`)}
                >
                  Open dashboard
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CreateDashboardDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(dashboard) => {
          void queryClient.invalidateQueries({ queryKey: ["dashboards"] })
          navigate(`/dashboards/${dashboard.id}`)
        }}
      />

      <ImportDashboardDialog
        open={importing}
        onOpenChange={setImporting}
        onImported={(dashboard) => {
          void queryClient.invalidateQueries({ queryKey: ["dashboards"] })
          navigate(`/dashboards/${dashboard.id}`)
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete dashboard?"
        description={
          deleting
            ? `“${deleting.name}” and its layout will be deleted. Visualizations on it are kept. This cannot be undone.`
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
          resourceType="DASHBOARD"
          resourceId={sharing.id}
          resourceName={sharing.name}
        />
      ) : null}
    </div>
  )
}

function CreateDashboardDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (dashboard: Dashboard) => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [visibility, setVisibility] = React.useState<Visibility>("TENANT")
  const [timeRange, setTimeRange] = React.useState("24h")
  const [refresh, setRefresh] = React.useState(30)
  const [saving, setSaving] = React.useState(false)

  const submit = async () => {
    setSaving(true)
    try {
      const dashboard = await apiPost<Dashboard>("/dashboards", {
        name: name.trim(),
        description,
        visibility,
        time_range: timeRange,
        refresh_interval: refresh,
      })
      toast.success("Dashboard created")
      setName("")
      setDescription("")
      onOpenChange(false)
      onCreated(dashboard)
    } catch (error) {
      toast.error("Could not create dashboard", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New dashboard</DialogTitle>
          <DialogDescription>
            Start with a blank canvas, then add visualizations as panels.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="dash-name">Name</Label>
            <Input
              id="dash-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Service health"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dash-description">Description</Label>
            <Textarea
              id="dash-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What this dashboard is for"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="dash-range">Default time range</Label>
              <Select id="dash-range" value={timeRange} onChange={(event) => setTimeRange(event.target.value)}>
                {TIME_RANGES.map((range) => (
                  <option key={range.value} value={range.value}>
                    {range.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dash-refresh">Auto refresh</Label>
              <Select
                id="dash-refresh"
                value={String(refresh)}
                onChange={(event) => setRefresh(Number(event.target.value))}
              >
                {REFRESH_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dash-visibility">Visibility</Label>
            <Select
              id="dash-visibility"
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as Visibility)}
            >
              <option value="TENANT">Tenant — everyone can view</option>
              <option value="PRIVATE">Private — only owner and grantees</option>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving || !name.trim()}>
            {saving ? "Creating…" : "Create dashboard"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ImportDashboardDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: (dashboard: Dashboard) => void
}) {
  const toast = useToast()
  const [text, setText] = React.useState("")
  const [importing, setImporting] = React.useState(false)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const submit = async () => {
    setImporting(true)
    try {
      let payload: unknown
      try {
        payload = JSON.parse(text)
      } catch {
        throw new Error("The file does not contain valid JSON")
      }
      const dashboard = await apiPost<Dashboard>("/dashboards/import", payload)
      toast.success("Dashboard imported")
      setText("")
      onOpenChange(false)
      onImported(dashboard)
    } catch (error) {
      toast.error("Could not import dashboard", { description: errorMessage(error) })
    } finally {
      setImporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import dashboard</DialogTitle>
          <DialogDescription>
            Paste an exported dashboard JSON bundle or choose a `.json` file.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (event) => {
              const file = event.target.files?.[0]
              if (!file) return
              setText(await file.text())
            }}
          />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <FileJson className="size-3.5" />
            Choose JSON file
          </Button>
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="min-h-48 font-mono text-[11px]"
            placeholder='{"version":1,"dashboard":{…},"visualizations":[…]}'
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={importing || !text.trim()}>
            {importing ? "Importing…" : "Import dashboard"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
