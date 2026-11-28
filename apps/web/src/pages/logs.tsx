import * as React from "react"
import { useSearchParams } from "react-router-dom"
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query"
import {
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Copy,
  Download,
  Filter,
  Search,
  SlidersHorizontal,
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
import { Label } from "@workspace/ui/components/label"
import { Select } from "@workspace/ui/components/select"
import { Skeleton } from "@workspace/ui/components/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table"
import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import { Chart, baseTooltip, chartTheme } from "@/components/chart"
import { DateRangePicker } from "@/components/date-range-picker"
import { PageHeader } from "@/components/page"
import { apiGet, apiPost, downloadExport } from "@/lib/api"
import { presetRange, type DateRange } from "@/lib/date-range"
import { errorMessage } from "@/lib/errors"
import { formatDateTime, formatDuration, formatNumber, levelVariant, TIME_RANGES } from "@/lib/format"
import type {
  FacetValue,
  LogRecord,
  SavedSearch,
  SearchResponse,
  Stream,
  Visibility,
} from "@/lib/types"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

const FACET_FIELDS = [
  { field: "level", label: "Level" },
  { field: "source", label: "Source" },
  { field: "service", label: "Service" },
  { field: "event_type", label: "Event type" },
  { field: "user", label: "User" },
] as const

type FacetField = (typeof FACET_FIELDS)[number]["field"]
type FilterState = Partial<Record<FacetField, string[]>>

const PAGE_SIZES = [25, 50, 100, 200]

function parseBucket(value: string): Date | null {
  const normalized = value.replace(/\.(\d{3})\d*Z$/, ".$1Z")
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

function compactFilters(filters: FilterState): Record<string, string[]> | undefined {
  const entries = Object.entries(filters).filter(([, values]) => (values?.length ?? 0) > 0)
  if (entries.length === 0) return undefined
  return Object.fromEntries(entries) as Record<string, string[]>
}

export function LogsPage() {
  const [searchParams] = useSearchParams()
  const { has } = useAuth()
  const toast = useToast()

  const initialLevels = searchParams.getAll("levels")
  const [range, setRange] = React.useState<DateRange>(() => presetRange("24h"))
  const [queryText, setQueryText] = React.useState(() => searchParams.get("q") ?? "")
  const [appliedQuery, setAppliedQuery] = React.useState(() => searchParams.get("q") ?? "")
  const [filters, setFilters] = React.useState<FilterState>(() => ({
    level: initialLevels.length > 0 ? initialLevels : undefined,
  }))
  const [page, setPage] = React.useState(1)
  const [limit, setLimit] = React.useState(50)
  const [selected, setSelected] = React.useState<LogRecord | null>(null)
  const [helpOpen, setHelpOpen] = React.useState(false)
  const [activeSavedName, setActiveSavedName] = React.useState<string | null>(null)

  const paramQuery = searchParams.get("q") ?? ""
  const lastParamQuery = React.useRef(paramQuery)
  React.useEffect(() => {
    if (paramQuery === lastParamQuery.current) return
    lastParamQuery.current = paramQuery
    setQueryText(paramQuery)
    setAppliedQuery(paramQuery)
    setPage(1)
  }, [paramQuery])

  const savedId = searchParams.get("saved")
  const streamId = searchParams.get("stream")
  const appliedPreset = React.useRef<string | null>(null)

  React.useEffect(() => {
    if ((!savedId && !streamId) || appliedPreset.current === (savedId ?? streamId)) return
    const key = savedId ?? streamId ?? ""
    appliedPreset.current = key
    const load = async () => {
      try {
        if (savedId) {
          const saved = await apiGet<SavedSearch>(`/saved-searches/${savedId}`)
          setQueryText(saved.query)
          setAppliedQuery(saved.query)
          setFilters(saved.filters as FilterState)
          setRange(presetRange(saved.time_range))
          setActiveSavedName(saved.name)
        } else if (streamId) {
          const stream = await apiGet<Stream>(`/streams/${streamId}`)
          setQueryText(stream.query)
          setAppliedQuery(stream.query)
          setFilters(stream.filters as FilterState)
          setActiveSavedName(stream.name)
        }
        setPage(1)
      } catch (error) {
        toast.error("Could not load saved view", { description: errorMessage(error) })
      }
    }
    void load()
  }, [savedId, streamId, toast])

  const search = useQuery({
    queryKey: ["logs", appliedQuery, range.from, range.to, filters, page, limit],
    queryFn: () =>
      apiPost<SearchResponse>("/logs/search", {
        query: appliedQuery || undefined,
        from: range.from,
        to: range.to,
        page,
        limit,
        filters: compactFilters(filters),
      }),
    placeholderData: keepPreviousData,
  })

  const facetQueries = useQueries({
    queries: FACET_FIELDS.map((facet) => ({
      queryKey: ["facets", facet.field, range.from, range.to],
      queryFn: () =>
        apiGet<{ field: string; values: FacetValue[] }>("/logs/facets", {
          field: facet.field,
          from: range.from,
          to: range.to,
        }),
      staleTime: 30_000,
    })),
  })

  const data = search.data
  const theme = chartTheme()

  const histogramOption = React.useMemo(() => {
    const buckets = data?.histogram.buckets ?? []
    return {
      animationDuration: 250,
      grid: { left: 8, right: 8, top: 8, bottom: 0, containLabel: true },
      tooltip: {
        trigger: "axis",
        ...baseTooltip(),
        valueFormatter: (value: number) => formatNumber(value),
      },
      xAxis: {
        type: "category",
        data: buckets.map((bucket) => bucket.bucket),
        axisLine: { lineStyle: { color: theme.grid } },
        axisTick: { show: false },
        axisLabel: { show: false },
      },
      yAxis: {
        type: "value",
        splitNumber: 2,
        splitLine: { lineStyle: { color: theme.grid } },
        axisLabel: {
          color: theme.muted,
          fontSize: 9,
          formatter: (value: number) => formatNumber(value),
        },
      },
      series: [
        {
          type: "bar",
          barCategoryGap: "18%",
          itemStyle: { color: theme.palette[0], borderRadius: [2, 2, 0, 0] },
          data: buckets.map((bucket) => bucket.count),
        },
      ],
    }
  }, [data, theme])

  const onHistogramClick = React.useCallback(
    (params: unknown) => {
      if (!data) return
      const dataIndex = (params as { dataIndex?: number }).dataIndex
      if (dataIndex === undefined) return
      const bucket = data.histogram.buckets[dataIndex]
      if (!bucket) return
      const start = parseBucket(bucket.bucket)
      if (!start) return
      const end = new Date(start.getTime() + data.histogram.bucket_seconds * 1000)
      setRange({ from: start.toISOString(), to: end.toISOString(), preset: null })
      setPage(1)
    },
    [data]
  )

  const activeFilterCount = Object.values(filters).reduce((sum, values) => sum + (values?.length ?? 0), 0)
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1

  const toggleFilter = (field: FacetField, value: string) => {
    setFilters((current) => {
      const values = current[field] ?? []
      const next = values.includes(value)
        ? values.filter((item) => item !== value)
        : [...values, value]
      return { ...current, [field]: next.length > 0 ? next : undefined }
    })
    setPage(1)
  }

  const removeFilter = (field: FacetField, value: string) => {
    setFilters((current) => {
      const next = (current[field] ?? []).filter((item) => item !== value)
      return { ...current, [field]: next.length > 0 ? next : undefined }
    })
    setPage(1)
  }

  const clearFilters = () => {
    setFilters({})
    setPage(1)
  }

  const runSearch = () => {
    setAppliedQuery(queryText)
    setPage(1)
    setActiveSavedName(null)
  }

  const exportLogs = async (format: "csv" | "json") => {
    const params = new URLSearchParams()
    params.set("format", format)
    params.set("from", range.from)
    params.set("to", range.to)
    if (appliedQuery) params.set("query", appliedQuery)
    const compact = compactFilters(filters)
    if (compact) params.set("filters", JSON.stringify(compact))
    params.set("limit", "5000")
    try {
      await downloadExport(`/logs/export?${params.toString()}`, `logs-${format}.${format}`)
      toast.success(`Exported ${format.toUpperCase()}`)
    } catch (error) {
      toast.error("Export failed", { description: errorMessage(error) })
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Investigate"
        title="Log Explorer"
        description="Search across every event with field filters, free-text terms and boolean expressions."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void exportLogs("csv")}
              disabled={!has("logs.export")}
            >
              <Download className="size-3.5" />
              CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void exportLogs("json")}
              disabled={!has("logs.export")}
            >
              <Download className="size-3.5" />
              JSON
            </Button>
            <SaveSearchButton
              defaultRange={range.preset ?? "24h"}
              query={appliedQuery}
              filters={filters}
              disabled={!has("saved_searches.write")}
            />
          </>
        }
      />

      <Card className="mb-3">
        <CardContent className="space-y-3 p-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <form
              className="flex min-w-0 flex-1 items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                runSearch()
              }}
            >
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={queryText}
                  onChange={(event) => setQueryText(event.target.value)}
                  placeholder='level:ERROR AND (service:payments-api OR source:edge-proxy) "timeout"'
                  className="h-9 pl-8 font-mono text-xs"
                />
              </div>
              <Button type="submit" size="sm" className="h-9">
                Search
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setHelpOpen(true)}
                aria-label="Search syntax help"
              >
                <CircleHelp className="size-4" />
              </Button>
            </form>
            <div className="flex items-center gap-2">
              <DateRangePicker value={range} onChange={(next) => { setRange(next); setPage(1) }} align="right" />
              <div className="hidden h-4 w-px bg-border sm:block" />
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Filter className="size-3.5" />
                {activeFilterCount} filter{activeFilterCount === 1 ? "" : "s"}
                {activeFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="ml-1 text-foreground underline underline-offset-2"
                  >
                    clear
                  </button>
                ) : null}
              </span>
            </div>
          </div>

          {activeSavedName || activeFilterCount > 0 || appliedQuery ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeSavedName ? (
                <Badge variant="secondary">
                  <span className="text-muted-foreground">view:</span> {activeSavedName}
                </Badge>
              ) : null}
              {appliedQuery ? (
                <Badge variant="outline" className="max-w-md">
                  <span className="truncate font-mono">{appliedQuery}</span>
                  <button
                    type="button"
                    aria-label="Clear query"
                    onClick={() => {
                      setQueryText("")
                      setAppliedQuery("")
                      setPage(1)
                    }}
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ) : null}
              {Object.entries(filters).flatMap(([field, values]) =>
                (values ?? []).map((value) => (
                  <Badge key={`${field}:${value}`} variant="muted">
                    <span className="text-muted-foreground">{field}:</span> {value}
                    <button
                      type="button"
                      aria-label={`Remove ${field} filter`}
                      onClick={() => removeFilter(field as FacetField, value)}
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                ))
              )}
            </div>
          ) : null}

          <div className="rounded-lg border border-border/70 bg-muted/20 px-1 py-1">
            {search.isPending ? (
              <Skeleton className="h-20 w-full" />
            ) : (
              <Chart option={histogramOption} height={96} onEvents={{ click: onHistogramClick }} />
            )}
            <p className="px-2 pb-1 text-[10px] text-muted-foreground">
              Click a bar to zoom into that bucket.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-3 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <div className="hidden lg:block">
          <div className="sticky top-[4.5rem] space-y-2">
            <div className="flex items-center justify-between px-1">
              <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                <SlidersHorizontal className="size-3" />
                Facets
              </p>
            </div>
            {FACET_FIELDS.map((facet, index) => (
              <FacetSection
                key={facet.field}
                label={facet.label}
                values={facetQueries[index]?.data?.values ?? []}
                loading={facetQueries[index]?.isPending ?? false}
                selected={filters[facet.field] ?? []}
                onToggle={(value) => toggleFilter(facet.field, value)}
              />
            ))}
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs text-muted-foreground">
              {search.isFetching ? "Searching…" : data ? `${formatNumber(data.total)} events` : "—"}
              {data ? <span className="ml-2 text-[11px]">in {data.took_ms} ms</span> : null}
            </p>
            <div className="ml-auto flex items-center gap-2">
              <Label htmlFor="page-size" className="text-[11px]">
                Rows
              </Label>
              <Select
                id="page-size"
                value={String(limit)}
                onChange={(event) => {
                  setLimit(Number(event.target.value))
                  setPage(1)
                }}
                className="h-7 w-16 text-xs"
              >
                {PAGE_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <Card>
            <CardContent className="p-0">
              {search.isError ? (
                <div className="p-6 text-center text-xs text-destructive">{errorMessage(search.error)}</div>
              ) : search.isPending ? (
                <div className="space-y-2 p-3">
                  {Array.from({ length: 8 }).map((_, index) => (
                    <Skeleton key={index} className="h-8 w-full" />
                  ))}
                </div>
              ) : data && data.data.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-36">Time</TableHead>
                      <TableHead className="w-20">Level</TableHead>
                      <TableHead className="w-32">Service</TableHead>
                      <TableHead className="w-36">Source</TableHead>
                      <TableHead>Message</TableHead>
                      <TableHead className="w-20 text-right">Duration</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.data.map((log, index) => (
                      <TableRow
                        key={`${log.timestamp}-${index}`}
                        className="cursor-pointer"
                        onClick={() => setSelected(log)}
                      >
                        <TableCell className="font-mono text-[11px] text-muted-foreground">
                          {formatDateTime(log.timestamp)}
                        </TableCell>
                        <TableCell>
                          <Badge variant={levelVariant(log.level)}>{log.level}</Badge>
                        </TableCell>
                        <TableCell className="max-w-32 truncate text-xs">{log.service}</TableCell>
                        <TableCell className="max-w-36 truncate font-mono text-[11px] text-muted-foreground">
                          {log.source}
                        </TableCell>
                        <TableCell className="max-w-0">
                          <p className="truncate text-xs text-foreground">{log.message}</p>
                        </TableCell>
                        <TableCell className="text-right font-mono text-[11px] text-muted-foreground">
                          {formatDuration(log.duration_ms)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="flex flex-col items-center justify-center gap-1 px-6 py-14 text-center">
                  <Search className="size-5 text-muted-foreground" />
                  <p className="text-sm font-medium">No matching events</p>
                  <p className="text-xs text-muted-foreground">
                    Broaden the time range or remove a few filters.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          {data && data.total > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-muted-foreground">
                Page {page} of {formatNumber(totalPages)} · {formatNumber(data.total)} events
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  <ChevronLeft className="size-3.5" />
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <LogDetailDialog log={selected} onClose={() => setSelected(null)} />

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Search syntax</DialogTitle>
            <DialogDescription>
              Terms combine free text with field filters and boolean operators.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs text-muted-foreground">
            {[
              ["timeout", "Free text across message, source, service and user"],
              ['level:ERROR', "Filter by a field value"],
              ['service:payments*', "Prefix wildcard matching"],
              ['level:ERROR AND service:payments-api', "Both conditions must match"],
              ['(level:ERROR OR level:CRITICAL)', "Group conditions with parentheses"],
              ['NOT source:healthcheck', "Exclude matching events"],
              ['"connection refused"', "Exact phrase match"],
            ].map(([syntax, description]) => (
              <div key={syntax} className="flex flex-col gap-0.5 rounded-md border border-border px-2.5 py-2">
                <code className="font-mono text-[11px] text-foreground">{syntax}</code>
                <span>{description}</span>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button onClick={() => setHelpOpen(false)}>Got it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function FacetSection({
  label,
  values,
  loading,
  selected,
  onToggle,
}: {
  label: string
  values: FacetValue[]
  loading: boolean
  selected: string[]
  onToggle: (value: string) => void
}) {
  const [expanded, setExpanded] = React.useState(false)
  const visible = expanded ? values : values.slice(0, 6)
  const max = values[0]?.count ?? 1

  return (
    <div className="rounded-lg border border-border bg-card p-2">
      <p className="mb-1 px-1 text-[11px] font-medium text-foreground">{label}</p>
      {loading ? (
        <div className="space-y-1 p-1">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-4 w-full" />
          ))}
        </div>
      ) : values.length === 0 ? (
        <p className="px-1 py-1 text-[10px] text-muted-foreground">No values</p>
      ) : (
        <div className="space-y-0.5">
          {visible.map((value) => {
            const active = selected.includes(value.value)
            return (
              <button
                key={value.value}
                type="button"
                onClick={() => onToggle(value.value)}
                className={cn(
                  "relative flex w-full items-center gap-1.5 overflow-hidden rounded px-1.5 py-1 text-left transition-colors",
                  active ? "bg-primary/10" : "hover:bg-muted"
                )}
              >
                <span
                  className={cn(
                    "absolute inset-y-0 left-0 bg-primary/5",
                    active ? "bg-primary/10" : ""
                  )}
                  style={{ width: `${Math.max(4, (value.count / max) * 100)}%` }}
                />
                <span
                  className={cn(
                    "relative z-10 flex size-3 shrink-0 items-center justify-center rounded-sm border",
                    active ? "border-primary bg-primary text-primary-foreground" : "border-border"
                  )}
                >
                  {active ? <span className="size-1.5 rounded-[1px] bg-current" /> : null}
                </span>
                <span className="relative z-10 min-w-0 flex-1 truncate text-[11px] text-foreground">
                  {value.value || "(empty)"}
                </span>
                <span className="relative z-10 text-[10px] tabular-nums text-muted-foreground">
                  {formatNumber(value.count)}
                </span>
              </button>
            )
          })}
          {values.length > 6 ? (
            <button
              type="button"
              onClick={() => setExpanded((current) => !current)}
              className="px-1.5 pt-0.5 text-[10px] text-muted-foreground hover:text-foreground"
            >
              {expanded ? "Show less" : `Show ${values.length - 6} more`}
            </button>
          ) : null}
        </div>
      )}
    </div>
  )
}

function LogDetailDialog({ log, onClose }: { log: LogRecord | null; onClose: () => void }) {
  const toast = useToast()
  if (!log) return null

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(log, null, 2))
      toast.success("Log copied to clipboard")
    } catch {
      toast.error("Could not copy log")
    }
  }

  const fields: { label: string; value: React.ReactNode }[] = [
    { label: "Timestamp", value: formatDateTime(log.timestamp) },
    { label: "Level", value: <Badge variant={levelVariant(log.level)}>{log.level}</Badge> },
    { label: "Service", value: log.service },
    { label: "Source", value: log.source },
    { label: "Event type", value: log.event_type },
    { label: "User", value: log.user || "—" },
    { label: "IP address", value: log.ip },
    { label: "Duration", value: formatDuration(log.duration_ms) },
  ]

  return (
    <Dialog open={Boolean(log)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Badge variant={levelVariant(log.level)}>{log.level}</Badge>
            <span className="truncate">{log.service}</span>
          </DialogTitle>
          <DialogDescription>
            {formatDateTime(log.timestamp)} · {log.source}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border bg-muted/30 p-3 font-mono text-xs leading-relaxed text-foreground">
          {log.message}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {fields.map((field) => (
            <div key={field.label} className="rounded-lg border border-border px-2.5 py-2">
              <p className="text-[10px] tracking-wide text-muted-foreground uppercase">{field.label}</p>
              <div className="mt-0.5 text-xs text-foreground">{field.value}</div>
            </div>
          ))}
        </div>

        {Object.keys(log.attributes ?? {}).length > 0 ? (
          <div>
            <p className="mb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              Attributes
            </p>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {Object.entries(log.attributes).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-center justify-between gap-2 rounded-md border border-border px-2 py-1.5 text-[11px]"
                >
                  <span className="font-mono text-muted-foreground">{key}</span>
                  <span className="truncate font-mono text-foreground">{value}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => void copy()}>
            <Copy className="size-3.5" />
            Copy JSON
          </Button>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SaveSearchButton({
  query,
  filters,
  defaultRange,
  disabled,
}: {
  query: string
  filters: FilterState
  defaultRange: string
  disabled: boolean
}) {
  const toast = useToast()
  const [open, setOpen] = React.useState(false)
  const [name, setName] = React.useState("")
  const [timeRange, setTimeRange] = React.useState(defaultRange)
  const [visibility, setVisibility] = React.useState<Visibility>("PRIVATE")
  const [saving, setSaving] = React.useState(false)

  const save = async () => {
    if (!name.trim()) return
    setSaving(true)
    try {
      await apiPost("/saved-searches", {
        name: name.trim(),
        query,
        filters: compactFilters(filters) ?? {},
        time_range: timeRange,
        visibility,
      })
      toast.success("Saved search created")
      setOpen(false)
      setName("")
    } catch (error) {
      toast.error("Could not save search", { description: errorMessage(error) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)} disabled={disabled} variant="secondary">
        <Filter className="size-3.5" />
        Save search
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save this search</DialogTitle>
            <DialogDescription>
              Saved searches keep the query, filters and default time range for quick reuse.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="saved-name">Name</Label>
              <Input
                id="saved-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Payments errors in production"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="saved-range">Default time range</Label>
                <Select
                  id="saved-range"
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
                <Label htmlFor="saved-visibility">Visibility</Label>
                <Select
                  id="saved-visibility"
                  value={visibility}
                  onChange={(event) => setVisibility(event.target.value as Visibility)}
                >
                  <option value="PRIVATE">Private</option>
                  <option value="TENANT">Tenant</option>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="saved-preview">Query preview</Label>
              <Textarea
                id="saved-preview"
                readOnly
                value={query || "(no query — filters and time range only)"}
                className="font-mono text-xs"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void save()} disabled={saving || !name.trim()}>
              {saving ? "Saving…" : "Save search"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
