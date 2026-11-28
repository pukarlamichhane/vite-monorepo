import * as React from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Calendar, ChevronLeft, ChevronRight, Search, X } from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Select } from "@workspace/ui/components/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"

import { DateRangePicker } from "@/components/date-range-picker"
import { EmptyState, ErrorState, LoadingRows, PageHeader } from "@/components/page"
import { apiGet } from "@/lib/api"
import { presetRange, type DateRange } from "@/lib/date-range"
import { formatDateTime } from "@/lib/format"
import type { AuditLog } from "@/lib/types"

const RESOURCE_TYPES = [
  "USER",
  "ROLE",
  "GROUP",
  "DASHBOARD",
  "VISUALIZATION",
  "SAVED_SEARCH",
  "STREAM",
  "DATA_SOURCE",
  "RETENTION",
  "TABLE",
  "SETTINGS",
  "API_KEY",
  "SESSION",
]

export function AuditPage() {
  const [page, setPage] = React.useState(1)
  const [limit] = React.useState(25)
  const [search, setSearch] = React.useState("")
  const [resourceType, setResourceType] = React.useState("")
  const [range, setRange] = React.useState<DateRange | null>(() => presetRange("30d"))

  React.useEffect(() => {
    setPage(1)
  }, [search, resourceType, range])

  const query = useQuery({
    queryKey: ["audit", page, limit, search, resourceType, range?.from ?? null, range?.to ?? null],
    queryFn: () =>
      apiGet<{ items: AuditLog[]; total: number; page: number; limit: number }>("/audit", {
        page,
        limit,
        q: search.trim() || undefined,
        resource_type: resourceType || undefined,
        from: range?.from,
        to: range?.to,
      }),
    placeholderData: keepPreviousData,
  })

  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / limit))

  return (
    <div>
      <PageHeader
        eyebrow="System"
        title="Audit log"
        description="Every privileged action in the workspace, with actor, resource and payload details."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search actor, action, resource…"
            className="pl-8"
          />
        </div>
        <Select
          value={resourceType}
          onChange={(event) => setResourceType(event.target.value)}
          className="w-44"
          aria-label="Filter by resource type"
        >
          <option value="">All resources</option>
          {RESOURCE_TYPES.map((type) => (
            <option key={type} value={type}>
              {type.replace(/_/g, " ")}
            </option>
          ))}
        </Select>
        {range ? (
          <div className="flex items-center gap-1">
            <DateRangePicker value={range} onChange={setRange} />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Clear date filter"
              onClick={() => setRange(null)}
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setRange(presetRange("30d"))}>
            <Calendar className="size-3.5" />
            Any time
          </Button>
        )}
        <span className="ml-auto text-[11px] text-muted-foreground">
          {total} event{total === 1 ? "" : "s"}
        </span>
      </div>

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <LoadingRows rows={10} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No audit events match"
          description="Adjust the filters or widen the date range."
        />
      ) : (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Resource</TableHead>
                  <TableHead>Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap text-[11px] text-muted-foreground">
                      {formatDateTime(entry.created_at)}
                    </TableCell>
                    <TableCell className="text-xs text-foreground">{entry.actor_name}</TableCell>
                    <TableCell>
                      <Badge variant={actionVariant(entry.action)}>{entry.action}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-muted-foreground">
                          {entry.resource_type.replace(/_/g, " ")}
                        </span>
                        {entry.resource_name ? (
                          <span className="max-w-48 truncate text-xs text-foreground">
                            {entry.resource_name}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      {entry.details ? (
                        <details className="group">
                          <summary className="cursor-pointer list-none text-[11px] text-muted-foreground hover:text-foreground">
                            View
                          </summary>
                          <pre className="mt-1 max-h-40 max-w-72 overflow-auto rounded-md bg-muted p-2 font-mono text-[10px] whitespace-pre-wrap">
                            {JSON.stringify(entry.details, null, 2)}
                          </pre>
                        </details>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="mt-3 flex items-center justify-between">
            <p className="text-[11px] text-muted-foreground">
              Page {page} of {pages}
            </p>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1 || query.isFetching}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                <ChevronLeft className="size-3.5" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= pages || query.isFetching}
                onClick={() => setPage((current) => Math.min(pages, current + 1))}
              >
                Next
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function actionVariant(action: string): "destructive" | "warning" | "success" | "info" | "muted" {
  if (action.includes("DELETE") || action.includes("DISABLE")) return "destructive"
  if (action.includes("UPDATE") || action.includes("PERMISSIONS")) return "warning"
  if (action.includes("CREATE") || action.includes("IMPORT")) return "success"
  if (action.startsWith("AUTH_")) return "info"
  return "muted"
}
