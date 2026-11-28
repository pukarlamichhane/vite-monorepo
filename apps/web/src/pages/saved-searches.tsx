import * as React from "react"
import { useNavigate } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Bookmark, ExternalLink, Pencil, Plus, Search, Share2, Trash2 } from "lucide-react"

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
import { Textarea } from "@workspace/ui/components/textarea"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingCards, PageHeader } from "@/components/page"
import { ShareDialog } from "@/components/share-dialog"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { rangeLabel, formatRelative, TIME_RANGES } from "@/lib/format"
import type { SavedSearch, Visibility } from "@/lib/types"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

type Scope = "all" | "mine" | "shared"

export function SavedSearchesPage() {
  const { has } = useAuth()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [scope, setScope] = React.useState<Scope>("all")
  const [editing, setEditing] = React.useState<SavedSearch | "new" | null>(null)
  const [deleting, setDeleting] = React.useState<SavedSearch | null>(null)
  const [sharing, setSharing] = React.useState<SavedSearch | null>(null)

  const query = useQuery({
    queryKey: ["saved-searches", scope],
    queryFn: () => apiGet<{ items: SavedSearch[] }>("/saved-searches", { scope }),
  })

  const remove = useMutation({
    mutationFn: (item: SavedSearch) => apiDelete(`/saved-searches/${item.id}`),
    onSuccess: () => {
      toast.success("Saved search deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["saved-searches"] })
    },
    onError: (error) => toast.error("Could not delete", { description: errorMessage(error) }),
  })

  const items = query.data?.items ?? []

  return (
    <div>
      <PageHeader
        eyebrow="Investigate"
        title="Saved searches"
        description="Reusable queries and filters for the investigations your team runs most often."
        actions={
          has("saved_searches.write") ? (
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus className="size-3.5" />
              New saved search
            </Button>
          ) : null
        }
      />

      <div className="mb-4 inline-flex h-8 items-center gap-0.5 rounded-lg bg-muted p-0.5">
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

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingCards />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="size-5" />}
          title="No saved searches yet"
          description="Save a query from the Log Explorer or create one here to keep recurring investigations close at hand."
          action={
            has("saved_searches.write") ? (
              <Button size="sm" onClick={() => setEditing("new")}>
                <Plus className="size-3.5" />
                Create saved search
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="group transition-colors hover:border-ring/40">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="line-clamp-1">{item.name}</CardTitle>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.permissions.includes("SHARE") || item.permissions.includes("MANAGE_ACCESS") ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Share saved search"
                        onClick={() => setSharing(item)}
                      >
                        <Share2 className="size-3.5" />
                      </Button>
                    ) : null}
                    {item.permissions.includes("EDIT") ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Edit saved search"
                        onClick={() => setEditing(item)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                    ) : null}
                    {item.permissions.includes("DELETE") ? (
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        aria-label="Delete saved search"
                        onClick={() => setDeleting(item)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Badge variant={item.visibility === "TENANT" ? "info" : "muted"}>
                    {item.visibility === "TENANT" ? "Tenant" : "Private"}
                  </Badge>
                  <Badge variant="outline">{rangeLabel(item.time_range)}</Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {item.owner_name ?? "Unknown"} · {formatRelative(item.updated_at)}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="rounded-lg border border-border bg-muted/30 px-2.5 py-2">
                  <code className="line-clamp-2 font-mono text-[11px] text-foreground">
                    {item.query || <span className="text-muted-foreground">No query text</span>}
                  </code>
                </div>
                {Object.entries(item.filters).length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(item.filters).flatMap(([field, values]) =>
                      values.map((value) => (
                        <Badge key={`${field}:${value}`} variant="secondary">
                          <span className="text-muted-foreground">{field}:</span> {value}
                        </Badge>
                      ))
                    )}
                  </div>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => navigate(`/logs?saved=${item.id}`)}
                >
                  <ExternalLink className="size-3.5" />
                  Open in explorer
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {editing ? (
        <SavedSearchDialog
          key={editing === "new" ? "new" : editing.id}
          item={editing === "new" ? null : editing}
          open={Boolean(editing)}
          onOpenChange={(open) => (!open ? setEditing(null) : undefined)}
          onSaved={() => {
            void queryClient.invalidateQueries({ queryKey: ["saved-searches"] })
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete saved search?"
        description={
          deleting
            ? `“${deleting.name}” will be removed for everyone it was shared with. This cannot be undone.`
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
          resourceType="SAVED_SEARCH"
          resourceId={sharing.id}
          resourceName={sharing.name}
        />
      ) : null}
    </div>
  )
}

function SavedSearchDialog({
  item,
  open,
  onOpenChange,
  onSaved,
}: {
  item: SavedSearch | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState(item?.name ?? "")
  const [query, setQuery] = React.useState(item?.query ?? "")
  const [timeRange, setTimeRange] = React.useState(item?.time_range ?? "24h")
  const [visibility, setVisibility] = React.useState<Visibility>(item?.visibility ?? "PRIVATE")
  const [saving, setSaving] = React.useState(false)

  const save = async () => {
    setSaving(true)
    try {
      const body = {
        name: name.trim(),
        query,
        filters: item?.filters ?? {},
        time_range: timeRange,
        visibility,
      }
      if (item) await apiPut(`/saved-searches/${item.id}`, body)
      else await apiPost("/saved-searches", body)
      toast.success(item ? "Saved search updated" : "Saved search created")
      onSaved()
      onOpenChange(false)
    } catch (error) {
      toast.error("Could not save", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? "Edit saved search" : "New saved search"}</DialogTitle>
          <DialogDescription>
            Queries use the explorer syntax: field filters, free text and boolean operators.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ss-name">Name</Label>
            <Input
              id="ss-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Failed logins by source"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ss-query">Query</Label>
            <Textarea
              id="ss-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="font-mono text-xs"
              placeholder="level:ERROR AND service:authentication"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ss-range">Default time range</Label>
              <Select
                id="ss-range"
                value={timeRange}
                onChange={(event) => setTimeRange(event.target.value)}
              >
                {TIME_RANGES.map((range) => (
                  <option key={range.value} value={range.value}>
                    {range.label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ss-visibility">Visibility</Label>
              <Select
                id="ss-visibility"
                value={visibility}
                onChange={(event) => setVisibility(event.target.value as Visibility)}
              >
                <option value="PRIVATE">Private</option>
                <option value="TENANT">Tenant</option>
              </Select>
            </div>
          </div>
          {item && Object.keys(item.filters).length > 0 ? (
            <p className="flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-2 text-[11px] text-muted-foreground">
              <Search className="size-3" />
              Existing facet filters are preserved when you edit this search.
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving || !name.trim()}>
            {saving ? "Saving…" : item ? "Save changes" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
