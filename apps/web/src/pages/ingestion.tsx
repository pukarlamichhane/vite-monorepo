import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { AlertTriangle, Check, Copy, KeyRound, Plus, Terminal, Trash2 } from "lucide-react"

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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/page"
import { apiDelete, apiGet, apiPost } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatRelative } from "@/lib/format"
import type { IngestionInfo, IngestionKey, IngestionKeyCreated } from "@/lib/types"
import { useToast } from "@/providers/toast"

export function IngestionPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = React.useState(false)
  const [createdKey, setCreatedKey] = React.useState<string | null>(null)
  const [deleting, setDeleting] = React.useState<IngestionKey | null>(null)

  const query = useQuery({
    queryKey: ["ingestion"],
    queryFn: () => apiGet<IngestionInfo>("/ingestion"),
  })

  const remove = useMutation({
    mutationFn: (key: IngestionKey) => apiDelete(`/ingestion/keys/${key.id}`),
    onSuccess: () => {
      toast.success("API key revoked")
      setDeleting(null)
      void queryClient.invalidateQueries({ queryKey: ["ingestion"] })
    },
    onError: (error) => toast.error("Could not revoke key", { description: errorMessage(error) }),
  })

  const data = query.data
  const endpoint = data ? `${window.location.origin}${data.endpoint}` : ""
  const sampleKey = data?.demo_api_key ?? "<your-api-key>"
  const sampleCurl = data
    ? `curl -X POST ${endpoint} \\
  -H "Content-Type: application/json" \\
  -H "${data.header}: ${sampleKey}" \\
  -d '{"source":"web-server-01","service":"authentication","level":"ERROR","message":"Failed login attempt","user":"admin","ip":"192.168.1.10","event_type":"authentication"}'`
    : ""

  return (
    <div>
      <PageHeader
        eyebrow="Data"
        title="Ingestion"
        description="Send structured log events over HTTP with an API key. Batches of up to 5,000 events are accepted."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-3.5" />
            New API key
          </Button>
        }
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending || !data ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5">
                  <Terminal className="size-3.5 text-muted-foreground" />
                  HTTP endpoint
                </CardTitle>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  POST a single event, an array, or <code>{"{ logs: [...] }"}</code>.
                </p>
              </CardHeader>
              <CardContent className="space-y-2">
                <CodeRow label="Endpoint" value={endpoint} />
                <CodeRow label="Header" value={data.header} />
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-muted-foreground">Example</span>
                    <CopyButton value={sampleCurl} label="Copy command" />
                  </div>
                  <pre className="max-h-52 overflow-auto rounded-lg border border-border bg-muted/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap">
                    {sampleCurl}
                  </pre>
                </div>
                {data.demo_api_key ? (
                  <p className="flex items-start gap-1.5 rounded-md bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                    A demo key is enabled in development. Create your own key and revoke the demo key
                    before going to production.
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Payload fields</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="space-y-1.5 text-[11px]">
                  {[
                    ["source", "required"],
                    ["message", "required"],
                    ["service", "defaults to unknown"],
                    ["level", "INFO · WARN · ERROR…"],
                    ["event_type", "defaults to application"],
                    ["timestamp", "defaults to now"],
                    ["user / ip / duration_ms", "optional"],
                    ["attributes", "string map"],
                  ].map(([field, note]) => (
                    <div key={field} className="flex items-baseline justify-between gap-2">
                      <dt className="font-mono text-foreground">{field}</dt>
                      <dd className="text-right text-muted-foreground">{note}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5">
                <KeyRound className="size-3.5 text-muted-foreground" />
                API keys
              </CardTitle>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Keys are hashed at rest. The full secret is shown only once after creation.
              </p>
            </CardHeader>
            <CardContent className="p-0">
              {data.keys.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<KeyRound className="size-5" />}
                    title="No API keys"
                    description="Create a key to authenticate ingestion requests."
                    action={
                      <Button size="sm" onClick={() => setCreateOpen(true)}>
                        <Plus className="size-3.5" />
                        New API key
                      </Button>
                    }
                  />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Prefix</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead>Last used</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.keys.map((key) => (
                      <TableRow key={key.id}>
                        <TableCell className="text-xs font-medium text-foreground">{key.name}</TableCell>
                        <TableCell className="font-mono text-[11px] text-muted-foreground">
                          {key.prefix}…
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {formatRelative(key.created_at)}
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground">
                          {key.last_used_at ? formatRelative(key.last_used_at) : "Never"}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end">
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              aria-label="Revoke key"
                              title="Revoke"
                              onClick={() => setDeleting(key)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <CreateKeyDialog
        open={createOpen}
        created={createdKey}
        onCreated={setCreatedKey}
        onOpenChange={(open) => {
          setCreateOpen(open)
          if (!open) setCreatedKey(null)
        }}
        onDone={() => {
          setCreateOpen(false)
          setCreatedKey(null)
          void queryClient.invalidateQueries({ queryKey: ["ingestion"] })
        }}
      />

      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(open) => (!open ? setDeleting(null) : undefined)}
        title="Revoke API key?"
        description={
          deleting
            ? `“${deleting.name}” will stop accepting ingestion requests immediately. This cannot be undone.`
            : ""
        }
        confirmLabel="Revoke key"
        destructive
        loading={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}

function CodeRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="mb-1 block text-[11px] font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1.5">
        <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground">{value}</code>
        <CopyButton value={value} label="Copy" />
      </div>
    </div>
  )
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const toast = useToast()
  const [copied, setCopied] = React.useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error("Clipboard unavailable", { description: "Select and copy the text manually." })
    }
  }

  return (
    <Button variant="ghost" size="icon-xs" aria-label={label} title={label} onClick={() => void copy()}>
      {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
    </Button>
  )
}

function CreateKeyDialog({
  open,
  created,
  onCreated,
  onOpenChange,
  onDone,
}: {
  open: boolean
  created: string | null
  onCreated: (key: string) => void
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const toast = useToast()
  const [name, setName] = React.useState("")
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (open && !created) setName("")
  }, [open, created])

  const submit = async () => {
    setSaving(true)
    try {
      const result = await apiPost<IngestionKeyCreated>("/ingestion/keys", { name: name.trim() })
      onCreated(result.key)
    } catch (error) {
      toast.error("Could not create key", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{created ? "API key created" : "New API key"}</DialogTitle>
          <DialogDescription>
            {created
              ? "Copy the secret now. It will not be shown again."
              : "Give the key a name that identifies the system that will use it."}
          </DialogDescription>
        </DialogHeader>
        {created ? (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/50 p-2.5">
              <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-foreground">
                {created}
              </code>
              <CopyButton value={created} label="Copy key" />
            </div>
            <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-3 shrink-0" />
              Store this key in your secret manager. Only a hash is kept on the server.
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="key-name">Key name</Label>
            <Input
              id="key-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="CI pipeline"
              onKeyDown={(event) => {
                if (event.key === "Enter" && name.trim()) void submit()
              }}
              autoFocus
            />
          </div>
        )}
        <DialogFooter>
          {created ? (
            <Button onClick={onDone}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={() => void submit()} disabled={saving || !name.trim()}>
                {saving ? "Creating…" : "Create key"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
