import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Database, Pencil, Plus, ServerCog, Trash2, Zap } from "lucide-react"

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
import { Switch } from "@workspace/ui/components/switch"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingCards, PageHeader } from "@/components/page"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import type { DataSource, DataSourceTestResult } from "@/lib/types"
import { useToast } from "@/providers/toast"

export function DataSourcesPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [creating, setCreating] = React.useState(false)
  const [editing, setEditing] = React.useState<DataSource | null>(null)
  const [deleting, setDeleting] = React.useState<DataSource | null>(null)
  const [testingId, setTestingId] = React.useState<string | null>(null)

  const query = useQuery({
    queryKey: ["data-sources"],
    queryFn: () => apiGet<{ items: DataSource[] }>("/data-sources"),
  })

  const test = useMutation({
    mutationFn: (source: DataSource) =>
      apiPost<DataSourceTestResult>(`/data-sources/${source.id}/test`),
    onMutate: (source) => setTestingId(source.id),
    onSuccess: (result) => {
      toast.success("Connection succeeded", {
        description: `ClickHouse ${result.version ?? ""} responded in ${result.latency_ms} ms`,
      })
      void queryClient.invalidateQueries({ queryKey: ["data-sources"] })
    },
    onError: (error) => toast.error("Connection failed", { description: errorMessage(error) }),
    onSettled: () => setTestingId(null),
  })

  const remove = useMutation({
    mutationFn: (source: DataSource) => apiDelete(`/data-sources/${source.id}`),
    onSuccess: () => {
      toast.success("Data source deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["data-sources"] })
    },
    onError: (error) => toast.error("Could not delete data source", { description: errorMessage(error) }),
  })

  const items = query.data?.items ?? []

  return (
    <div>
      <PageHeader
        eyebrow="Data"
        title="Data sources"
        description="ClickHouse clusters that store log events. The default source serves every query in this workspace."
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            Add data source
          </Button>
        }
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingCards count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Database className="size-5" />}
          title="No data sources"
          description="Add a ClickHouse endpoint to start ingesting and querying logs."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((source) => (
            <Card key={source.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-1.5">
                      <ServerCog className="size-3.5 text-muted-foreground" />
                      {source.name}
                    </CardTitle>
                    <p className="mt-1 font-mono text-[10px] text-muted-foreground">
                      {source.type}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Test connection"
                      title="Test connection"
                      disabled={testingId === source.id}
                      onClick={() => test.mutate(source)}
                    >
                      <Zap className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Edit data source"
                      onClick={() => setEditing(source)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    {!source.is_default ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Delete data source"
                        onClick={() => setDeleting(source)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  {source.is_default ? <Badge variant="info">Default</Badge> : null}
                  <Badge variant={source.status === "CONNECTED" ? "success" : "muted"}>
                    {source.status === "CONNECTED" ? "Connected" : "Not tested"}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <dl className="space-y-1 text-[11px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Host</dt>
                    <dd className="truncate font-mono text-foreground">
                      {source.host}:{source.port}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Database</dt>
                    <dd className="truncate font-mono text-foreground">{source.database}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">User</dt>
                    <dd className="truncate font-mono text-foreground">{source.username}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Added</dt>
                    <dd className="text-foreground">{formatRelative(source.created_at)}</dd>
                  </div>
                </dl>
                <div className="flex gap-1.5 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    disabled={testingId === source.id}
                    onClick={() => test.mutate(source)}
                  >
                    <Zap className="size-3.5" />
                    {testingId === source.id ? "Testing…" : "Test"}
                  </Button>
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => setEditing(source)}>
                    Edit
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <DataSourceDialog
        open={creating || Boolean(editing)}
        source={editing}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false)
            setEditing(null)
          }
        }}
        onSaved={() => {
          setCreating(false)
          setEditing(null)
          void queryClient.invalidateQueries({ queryKey: ["data-sources"] })
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete data source?"
        description={
          deleting
            ? `“${deleting.name}” will be removed. This does not delete any stored log data.`
            : ""
        }
        confirmLabel="Delete data source"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}

function DataSourceDialog({
  open,
  source,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  source: DataSource | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState("")
  const [host, setHost] = React.useState("")
  const [port, setPort] = React.useState("8123")
  const [database, setDatabase] = React.useState("")
  const [username, setUsername] = React.useState("")
  const [isDefault, setIsDefault] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    setName(source?.name ?? "")
    setHost(source?.host ?? "localhost")
    setPort(String(source?.port ?? 8123))
    setDatabase(source?.database ?? "log_analytics")
    setUsername(source?.username ?? "default")
    setIsDefault(source?.is_default ?? false)
  }, [open, source])

  const submit = async () => {
    setSaving(true)
    try {
      const body = {
        name: name.trim(),
        host: host.trim(),
        port: Number(port),
        database: database.trim(),
        username: username.trim(),
        is_default: isDefault,
      }
      if (source) {
        await apiPut(`/data-sources/${source.id}`, body)
        toast.success("Data source updated")
      } else {
        await apiPost("/data-sources", body)
        toast.success("Data source added")
      }
      onOpenChange(false)
      onSaved()
    } catch (error) {
      toast.error("Could not save data source", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{source ? "Edit data source" : "Add data source"}</DialogTitle>
          <DialogDescription>
            Connection settings for a ClickHouse HTTP endpoint. Credentials are managed server-side.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ds-name">Name</Label>
            <Input id="ds-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ds-host">Host</Label>
              <Input id="ds-host" value={host} onChange={(event) => setHost(event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ds-port">Port</Label>
              <Input
                id="ds-port"
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(event) => setPort(event.target.value)}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ds-database">Database</Label>
              <Input
                id="ds-database"
                value={database}
                onChange={(event) => setDatabase(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ds-username">Username</Label>
              <Input
                id="ds-username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <div>
              <p className="text-xs font-medium text-foreground">Default source</p>
              <p className="text-[11px] text-muted-foreground">
                Queries and ingestion use this connection.
              </p>
            </div>
            <Switch checked={isDefault} onCheckedChange={setIsDefault} aria-label="Default source" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={saving || !name.trim() || !host.trim() || !database.trim() || !username.trim()}
          >
            {saving ? "Saving…" : source ? "Save changes" : "Add data source"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
