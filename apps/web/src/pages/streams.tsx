import * as React from "react"
import { useNavigate } from "react-router-dom"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ExternalLink, Pencil, Plus, Radio, Share2, Trash2, X } from "lucide-react"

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
import { formatRelative } from "@/lib/format"
import type { Stream, Visibility } from "@/lib/types"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

type Scope = "all" | "mine" | "shared"

const FILTER_FIELDS = ["level", "source", "service", "event_type", "user"] as const
type FilterField = (typeof FILTER_FIELDS)[number]
type FilterState = Partial<Record<FilterField, string[]>>

export function StreamsPage() {
  const { has } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [scope, setScope] = React.useState<Scope>("all")
  const [editing, setEditing] = React.useState<Stream | "new" | null>(null)
  const [deleting, setDeleting] = React.useState<Stream | null>(null)
  const [sharing, setSharing] = React.useState<Stream | null>(null)

  const query = useQuery({
    queryKey: ["streams", scope],
    queryFn: () => apiGet<{ items: Stream[] }>("/streams", { scope }),
  })

  const remove = useMutation({
    mutationFn: (item: Stream) => apiDelete(`/streams/${item.id}`),
    onSuccess: () => {
      toast.success("Stream deleted")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["streams"] })
    },
    onError: (error) => toast.error("Could not delete stream", { description: errorMessage(error) }),
  })

  const items = query.data?.items ?? []

  return (
    <div>
      <PageHeader
        eyebrow="Investigate"
        title="Streams"
        description="Standing views of your log traffic. Open a stream to explore the events that match its query and filters."
        actions={
          has("streams.write") ? (
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus className="size-3.5" />
              New stream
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
          icon={<Radio className="size-5" />}
          title="No streams yet"
          description="Create a stream to pin a slice of your logs — a service, an environment or an event category."
          action={
            has("streams.write") ? (
              <Button size="sm" onClick={() => setEditing("new")}>
                <Plus className="size-3.5" />
                Create stream
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <Card key={item.id} className="transition-colors hover:border-ring/40">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="line-clamp-1">{item.name}</CardTitle>
                  <div className="flex shrink-0 items-center gap-1">
                    {item.permissions.includes("SHARE") || item.permissions.includes("MANAGE_ACCESS") ? (
                      <Button variant="ghost" size="icon-xs" aria-label="Share stream" onClick={() => setSharing(item)}>
                        <Share2 className="size-3.5" />
                      </Button>
                    ) : null}
                    {item.permissions.includes("EDIT") ? (
                      <Button variant="ghost" size="icon-xs" aria-label="Edit stream" onClick={() => setEditing(item)}>
                        <Pencil className="size-3.5" />
                      </Button>
                    ) : null}
                    {item.permissions.includes("DELETE") ? (
                      <Button variant="ghost" size="icon-xs" aria-label="Delete stream" onClick={() => setDeleting(item)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <Badge variant={item.visibility === "TENANT" ? "info" : "muted"}>
                    {item.visibility === "TENANT" ? "Tenant" : "Private"}
                  </Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {item.owner_name ?? "Unknown"} · {formatRelative(item.updated_at)}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">
                  {item.description || "No description"}
                </p>
                <div className="rounded-lg border border-border bg-muted/30 px-2.5 py-2">
                  <code className="line-clamp-1 font-mono text-[11px] text-foreground">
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
                  onClick={() => navigate(`/logs?stream=${item.id}`)}
                >
                  <ExternalLink className="size-3.5" />
                  Explore stream
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {editing ? (
        <StreamDialog
          key={editing === "new" ? "new" : editing.id}
          item={editing === "new" ? null : editing}
          open={Boolean(editing)}
          onOpenChange={(open) => (!open ? setEditing(null) : undefined)}
          onSaved={() => void queryClient.invalidateQueries({ queryKey: ["streams"] })}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Delete stream?"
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
          resourceType="STREAM"
          resourceId={sharing.id}
          resourceName={sharing.name}
        />
      ) : null}
    </div>
  )
}

function StreamDialog({
  item,
  open,
  onOpenChange,
  onSaved,
}: {
  item: Stream | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState(item?.name ?? "")
  const [description, setDescription] = React.useState(item?.description ?? "")
  const [query, setQuery] = React.useState(item?.query ?? "")
  const [visibility, setVisibility] = React.useState<Visibility>(item?.visibility ?? "TENANT")
  const [filters, setFilters] = React.useState<FilterState>((item?.filters ?? {}) as FilterState)
  const [filterField, setFilterField] = React.useState<FilterField>("level")
  const [filterValue, setFilterValue] = React.useState("")
  const [saving, setSaving] = React.useState(false)

  const addFilter = () => {
    const value = filterValue.trim()
    if (!value) return
    setFilters((current) => {
      const values = current[filterField] ?? []
      return {
        ...current,
        [filterField]: values.includes(value) ? values : [...values, value],
      }
    })
    setFilterValue("")
  }

  const removeFilter = (field: FilterField, value: string) => {
    setFilters((current) => {
      const next = (current[field] ?? []).filter((entry) => entry !== value)
      return { ...current, [field]: next.length > 0 ? next : undefined }
    })
  }

  const save = async () => {
    setSaving(true)
    try {
      const body = {
        name: name.trim(),
        description,
        query,
        filters: Object.fromEntries(
          Object.entries(filters).filter(([, values]) => (values?.length ?? 0) > 0)
        ),
        visibility,
      }
      if (item) await apiPut(`/streams/${item.id}`, body)
      else await apiPost("/streams", body)
      toast.success(item ? "Stream updated" : "Stream created")
      onSaved()
      onOpenChange(false)
    } catch (error) {
      toast.error("Could not save stream", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? "Edit stream" : "New stream"}</DialogTitle>
          <DialogDescription>
            Streams combine a query with facet filters and stay available to everyone you share them with.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="stream-name">Name</Label>
            <Input
              id="stream-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Authentication failures"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stream-description">Description</Label>
            <Input
              id="stream-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Failed logins and suspicious authentication activity"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stream-query">Query</Label>
            <Textarea
              id="stream-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="font-mono text-xs"
              placeholder="event_type:authentication AND level:ERROR"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Filters</Label>
            <div className="flex gap-1.5">
              <Select
                value={filterField}
                onChange={(event) => setFilterField(event.target.value as FilterField)}
                className="w-32"
              >
                {FILTER_FIELDS.map((field) => (
                  <option key={field} value={field}>
                    {field.replace("_", " ")}
                  </option>
                ))}
              </Select>
              <Input
                value={filterValue}
                onChange={(event) => setFilterValue(event.target.value)}
                placeholder="Value"
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault()
                    addFilter()
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={addFilter} disabled={!filterValue.trim()}>
                Add
              </Button>
            </div>
            {Object.entries(filters).some(([, values]) => (values?.length ?? 0) > 0) ? (
              <div className="flex flex-wrap gap-1 pt-1">
                {Object.entries(filters).flatMap(([field, values]) =>
                  (values ?? []).map((value) => (
                    <Badge key={`${field}:${value}`} variant="secondary">
                      <span className="text-muted-foreground">{field}:</span> {value}
                      <button
                        type="button"
                        aria-label={`Remove ${field} filter`}
                        onClick={() => removeFilter(field as FilterField, value)}
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))
                )}
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="stream-visibility">Visibility</Label>
            <Select
              id="stream-visibility"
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
          <Button onClick={() => void save()} disabled={saving || !name.trim()}>
            {saving ? "Saving…" : item ? "Save changes" : "Create stream"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
