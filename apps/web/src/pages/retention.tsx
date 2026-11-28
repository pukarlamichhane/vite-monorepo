import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Clock, Pencil, Plus, Play, Trash2 } from "lucide-react"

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
import { Switch } from "@workspace/ui/components/switch"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingCards, PageHeader } from "@/components/page"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import type { RetentionPolicy, RetentionResponse } from "@/lib/types"
import { useToast } from "@/providers/toast"

export function RetentionPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [creating, setCreating] = React.useState(false)
  const [editing, setEditing] = React.useState<RetentionPolicy | null>(null)
  const [deleting, setDeleting] = React.useState<RetentionPolicy | null>(null)
  const [applying, setApplying] = React.useState<RetentionPolicy | null>(null)

  const query = useQuery({
    queryKey: ["retention"],
    queryFn: () => apiGet<RetentionResponse>("/retention"),
  })

  const apply = useMutation({
    mutationFn: (policy: RetentionPolicy) =>
      apiPost<{ ok: boolean; table_ttl: string | null }>(`/retention/${policy.id}/apply`),
    onSuccess: () => {
      toast.success("Retention applied")
      setApplying(null)
      void queryClient.invalidateQueries({ queryKey: ["retention"] })
      void queryClient.invalidateQueries({ queryKey: ["tables"] })
    },
    onError: (error) => toast.error("Could not apply retention", { description: errorMessage(error) }),
  })

  const remove = useMutation({
    mutationFn: (policy: RetentionPolicy) => apiDelete(`/retention/${policy.id}`),
    onSuccess: () => {
      toast.success("Policy deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["retention"] })
    },
    onError: (error) => toast.error("Could not delete policy", { description: errorMessage(error) }),
  })

  const items = query.data?.items ?? []

  return (
    <div>
      <PageHeader
        eyebrow="Data"
        title="Retention"
        description="Define how long log data is kept. Table policies change ClickHouse TTL; tenant policies purge a workspace immediately."
        actions={
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-3.5" />
            New policy
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <Clock className="size-4" />
        </span>
        <div>
          <p className="text-xs font-medium text-foreground">Active table TTL</p>
          <p className="text-[11px] text-muted-foreground">
            {query.data?.table_ttl ?? "No TTL configured on the logs table"}
          </p>
        </div>
        <span className="ml-auto text-[11px] text-muted-foreground">
          Applies to the <code className="font-mono">logs</code> MergeTree table
        </span>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingCards count={3} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Clock className="size-5" />}
          title="No retention policies"
          description="Create a policy to expire old log partitions or purge a tenant's data."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((policy) => (
            <Card key={policy.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-1.5">
                      {policy.name}
                      {policy.is_default ? <Badge variant="info">Default</Badge> : null}
                    </CardTitle>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {policy.scope === "TABLE" ? "Table TTL" : "Tenant purge"} · updated{" "}
                      {formatRelative(policy.created_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Edit policy"
                      onClick={() => setEditing(policy)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Delete policy"
                      onClick={() => setDeleting(policy)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Badge variant={policy.scope === "TABLE" ? "outline" : "warning"}>
                    {policy.scope}
                  </Badge>
                  <Badge variant="muted">{policy.table}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">
                  {policy.days}
                  <span className="ml-1 text-xs font-normal text-muted-foreground">
                    day{policy.days === 1 ? "" : "s"}
                  </span>
                </p>
                <Button variant="outline" size="sm" className="w-full" onClick={() => setApplying(policy)}>
                  <Play className="size-3.5" />
                  Apply policy
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <RetentionDialog
        open={creating || Boolean(editing)}
        policy={editing}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false)
            setEditing(null)
          }
        }}
        onSaved={() => {
          setCreating(false)
          setEditing(null)
          void queryClient.invalidateQueries({ queryKey: ["retention"] })
        }}
      />

      <ConfirmDialog
        open={Boolean(applying)}
        onOpenChange={(open) => (!open ? setApplying(null) : undefined)}
        title="Apply retention policy?"
        description={
          applying
            ? applying.scope === "TABLE"
              ? `The logs table TTL will be set to ${applying.days} days. Older partitions are removed by ClickHouse in the background.`
              : `All events older than ${applying.days} days will be deleted immediately for this workspace. This cannot be undone.`
            : ""
        }
        confirmLabel="Apply policy"
        destructive={applying?.scope === "TENANT"}
        loading={apply.isPending}
        onConfirm={() => applying && apply.mutate(applying)}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete policy?"
        description={
          deleting
            ? `“${deleting.name}” will be removed. Existing TTL on the table is not reverted.`
            : ""
        }
        confirmLabel="Delete policy"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}

function RetentionDialog({
  open,
  policy,
  onOpenChange,
  onSaved,
}: {
  open: boolean
  policy: RetentionPolicy | null
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState("")
  const [scope, setScope] = React.useState<"TABLE" | "TENANT">("TABLE")
  const [days, setDays] = React.useState("90")
  const [isDefault, setIsDefault] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (!open) return
    setName(policy?.name ?? "")
    setScope(policy?.scope ?? "TABLE")
    setDays(String(policy?.days ?? 90))
    setIsDefault(policy?.is_default ?? false)
  }, [open, policy])

  const parsedDays = Number(days)

  const submit = async () => {
    setSaving(true)
    try {
      const body = {
        name: name.trim(),
        scope,
        table: "logs",
        days: parsedDays,
        is_default: isDefault,
      }
      if (policy) {
        await apiPut(`/retention/${policy.id}`, body)
        toast.success("Policy updated")
      } else {
        await apiPost("/retention", body)
        toast.success("Policy created")
      }
      onOpenChange(false)
      onSaved()
    } catch (error) {
      toast.error("Could not save policy", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{policy ? "Edit retention policy" : "New retention policy"}</DialogTitle>
          <DialogDescription>
            Table policies are applied to ClickHouse as a TTL. Tenant policies delete a workspace's
            events once, immediately.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="retention-name">Name</Label>
            <Input
              id="retention-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="90 day retention"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="retention-scope">Scope</Label>
              <Select
                id="retention-scope"
                value={scope}
                onChange={(event) => setScope(event.target.value as "TABLE" | "TENANT")}
              >
                <option value="TABLE">Table TTL</option>
                <option value="TENANT">Tenant purge</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="retention-days">Keep for (days)</Label>
              <Input
                id="retention-days"
                type="number"
                min={1}
                max={3650}
                value={days}
                onChange={(event) => setDays(event.target.value)}
              />
            </div>
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <div>
              <p className="text-xs font-medium text-foreground">Default policy</p>
              <p className="text-[11px] text-muted-foreground">Highlighted as the recommended policy.</p>
            </div>
            <Switch checked={isDefault} onCheckedChange={setIsDefault} aria-label="Default policy" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={saving || !name.trim() || !Number.isInteger(parsedDays) || parsedDays < 1}
          >
            {saving ? "Saving…" : policy ? "Save changes" : "Create policy"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
