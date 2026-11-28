import * as React from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, BarChart3, LineChart, Plus, Save, Share2, Table2, Trash2, X } from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Select } from "@workspace/ui/components/select"
import { Skeleton } from "@workspace/ui/components/skeleton"
import { Switch } from "@workspace/ui/components/switch"
import { Textarea } from "@workspace/ui/components/textarea"
import { cn } from "@workspace/ui/lib/utils"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { DateRangePicker } from "@/components/date-range-picker"
import { Markdown } from "@/components/markdown"
import { ErrorState } from "@/components/page"
import { ShareDialog } from "@/components/share-dialog"
import {
  VisualizationView,
  type VisualizationLike,
} from "@/components/visualization-panel"
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api"
import { presetRange, type DateRange } from "@/lib/date-range"
import { errorMessage } from "@/lib/errors"
import type {
  AggregationFunction,
  Visualization,
  VisualizationType,
  VizConfig,
  VizFilter,
  VizQueryResponse,
  Visibility,
} from "@/lib/types"
import {
  AGGREGATIONS,
  DIMENSION_FIELDS,
  FILTER_FIELDS,
  INTERVALS,
  describeAggregation,
  fieldLabel,
  vizTypeLabel,
} from "@/lib/viz"
import { useAuth } from "@/providers/auth"
import { useToast } from "@/providers/toast"

type SortField = "value" | "bucket" | "label"

interface Draft {
  name: string
  description: string
  type: VisualizationType
  visibility: Visibility
  aggregation: AggregationFunction
  aggregationField: string
  groupBy: [string, string]
  intervalSeconds: number
  filters: VizFilter[]
  sortField: SortField
  sortDirection: "asc" | "desc"
  limit: string
  showLegend: boolean
  smooth: boolean
  stacked: boolean
  markdown: string
}

const NUMERIC_AGGREGATIONS: AggregationFunction[] = ["sum", "avg", "min", "max"]

function defaultDraft(): Draft {
  return {
    name: "",
    description: "",
    type: "line",
    visibility: "TENANT",
    aggregation: "count",
    aggregationField: "source",
    groupBy: ["", ""],
    intervalSeconds: 3600,
    filters: [],
    sortField: "bucket",
    sortDirection: "asc",
    limit: "",
    showLegend: true,
    smooth: true,
    stacked: false,
    markdown: "",
  }
}

function draftFromVisualization(viz: Visualization): Draft {
  return {
    name: viz.name,
    description: viz.description,
    type: viz.type,
    visibility: viz.visibility,
    aggregation: viz.config.aggregation.function,
    aggregationField: viz.config.aggregation.field ?? "source",
    groupBy: [viz.config.groupBy[0] ?? "", viz.config.groupBy[1] ?? ""],
    intervalSeconds: viz.config.intervalSeconds ?? 0,
    filters: viz.config.filters,
    sortField: viz.config.sort?.field ?? "value",
    sortDirection: viz.config.sort?.direction ?? "desc",
    limit: viz.config.limit ? String(viz.config.limit) : "",
    showLegend: viz.style.showLegend ?? true,
    smooth: viz.style.smooth ?? true,
    stacked: viz.style.stacked ?? false,
    markdown: viz.markdown ?? "",
  }
}

function buildConfig(draft: Draft): VizConfig {
  const groupBy = draft.groupBy.filter(Boolean).slice(0, 2)
  const aggregation = NUMERIC_AGGREGATIONS.includes(draft.aggregation)
    ? { function: draft.aggregation, field: "duration_ms" }
    : draft.aggregation === "count_distinct"
      ? { function: draft.aggregation, field: draft.aggregationField }
      : { function: draft.aggregation }

  const sortField: SortField =
    draft.sortField === "bucket" && draft.intervalSeconds === 0
      ? "value"
      : draft.sortField === "label" && groupBy.length === 0
        ? "value"
        : draft.sortField

  const parsedLimit = Number(draft.limit)
  return {
    table: "logs",
    filters: draft.filters,
    aggregation,
    groupBy,
    intervalSeconds: draft.intervalSeconds > 0 ? draft.intervalSeconds : undefined,
    sort: { field: sortField, direction: draft.sortDirection },
    limit: Number.isInteger(parsedLimit) && parsedLimit > 0 ? parsedLimit : undefined,
  }
}

function supportsInterval(type: VisualizationType): boolean {
  return type === "line" || type === "area" || type === "bar"
}

export function VisualizationBuilderPage() {
  const { id } = useParams()
  const isNew = !id || id === "new"
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const { has } = useAuth()

  const query = useQuery({
    queryKey: ["visualization", id],
    queryFn: () => apiGet<Visualization>(`/visualizations/${id}`),
    enabled: !isNew,
  })
  const existing = query.data

  const [draft, setDraft] = React.useState<Draft>(defaultDraft)
  const [range, setRange] = React.useState<DateRange>(() => presetRange("24h"))
  const [filterField, setFilterField] = React.useState("level")
  const [filterOperator, setFilterOperator] = React.useState<VizFilter["operator"]>("eq")
  const [filterValue, setFilterValue] = React.useState("")
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [shareOpen, setShareOpen] = React.useState(false)
  const [previewTable, setPreviewTable] = React.useState(false)
  const initialized = React.useRef<string | null>(null)

  React.useEffect(() => {
    if (!existing) return
    if (initialized.current === existing.id) return
    initialized.current = existing.id
    setDraft(draftFromVisualization(existing))
  }, [existing])

  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }))

  const config = React.useMemo(() => buildConfig(draft), [draft])
  const previewViz = React.useMemo<VisualizationLike>(
    () => ({
      type: draft.type,
      config,
      style: { showLegend: draft.showLegend, smooth: draft.smooth, stacked: draft.stacked },
      markdown: draft.markdown,
    }),
    [config, draft.type, draft.showLegend, draft.smooth, draft.stacked, draft.markdown]
  )

  const configKey = JSON.stringify(config)
  const preview = useQuery({
    queryKey: ["viz-preview", configKey, range.from, range.to],
    queryFn: () =>
      apiPost<VizQueryResponse>("/visualizations/preview", {
        config,
        from: range.from,
        to: range.to,
      }),
    enabled: draft.type !== "markdown",
    placeholderData: keepPreviousData,
    retry: false,
    staleTime: 10_000,
  })

  const save = useMutation({
    mutationFn: () => {
      const body = {
        name: draft.name.trim(),
        description: draft.description,
        type: draft.type,
        visibility: draft.visibility,
        config,
        style: {
          showLegend: draft.showLegend,
          smooth: draft.smooth,
          stacked: draft.stacked,
        },
        markdown: draft.markdown || undefined,
      }
      return isNew
        ? apiPost<Visualization>("/visualizations", body)
        : apiPut<Visualization>(`/visualizations/${id}`, body)
    },
    onSuccess: (viz) => {
      toast.success(isNew ? "Visualization created" : "Visualization saved")
      void queryClient.invalidateQueries({ queryKey: ["visualizations"] })
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] })
      if (isNew) {
        navigate(`/visualizations/${viz.id}`, { replace: true })
      } else {
        queryClient.setQueryData(["visualization", id], viz)
      }
    },
    onError: (error) =>
      toast.error("Could not save visualization", { description: errorMessage(error) }),
  })

  const remove = useMutation({
    mutationFn: () => apiDelete(`/visualizations/${id}`),
    onSuccess: () => {
      toast.success("Visualization deleted")
      void queryClient.invalidateQueries({ queryKey: ["visualizations"] })
      navigate("/visualizations")
    },
    onError: (error) =>
      toast.error("Could not delete visualization", { description: errorMessage(error) }),
  })

  const changeType = (type: VisualizationType) => {
    setDraft((current) => {
      const timed = supportsInterval(type)
      const keepInterval = current.intervalSeconds > 0 ? current.intervalSeconds : 3600
      return {
        ...current,
        type,
        intervalSeconds: timed ? keepInterval : 0,
        sortField: timed ? "bucket" : "value",
        sortDirection: timed ? "asc" : "desc",
      }
    })
  }

  const addFilter = () => {
    const raw = filterValue.trim()
    if (!raw) return
    let value: string | string[] = raw
    if (filterOperator === "in") {
      const values = raw
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
      if (values.length === 0) return
      value = values
    }
    setDraft((current) => ({
      ...current,
      filters: [...current.filters, { field: filterField, operator: filterOperator, value }],
    }))
    setFilterValue("")
  }

  const removeFilter = (index: number) => {
    setDraft((current) => ({
      ...current,
      filters: current.filters.filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  const canEdit = isNew ? has("visualizations.create") : Boolean(existing?.permissions.includes("EDIT"))
  const canDelete = !isNew && Boolean(existing?.permissions.includes("DELETE"))
  const canShare =
    !isNew &&
    Boolean(
      existing?.permissions.includes("SHARE") || existing?.permissions.includes("MANAGE_ACCESS")
    )
  const readOnly = !canEdit

  if (!isNew && query.isError) {
    return (
      <div>
        <Button variant="ghost" size="sm" onClick={() => navigate("/visualizations")} className="mb-4">
          <ArrowLeft className="size-3.5" />
          Back to visualizations
        </Button>
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      </div>
    )
  }

  if (!isNew && query.isPending) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <Skeleton className="h-[560px] w-full rounded-xl" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    )
  }

  const needsField = draft.aggregation === "count_distinct"
  const timed = supportsInterval(draft.type)
  const groupBy = draft.groupBy.filter(Boolean)
  const heatmapWarning = draft.type === "heatmap" && groupBy.length < 2
  const timedHint =
    draft.type === "line" || draft.type === "area" || draft.type === "bar"
      ? "Buckets the selected range into equal time slots."
      : "This chart aggregates across the range without a time axis."

  return (
    <div>
      <div className="mb-4">
        <Link
          to="/visualizations"
          className="mb-2 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3" />
          Visualizations
        </Link>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {isNew ? "New visualization" : (existing?.name ?? "Visualization")}
              </h1>
              <Badge variant="outline">{vizTypeLabel(draft.type)}</Badge>
              {!isNew ? (
                <Badge variant={draft.visibility === "TENANT" ? "info" : "muted"}>
                  {draft.visibility === "TENANT" ? "Tenant" : "Private"}
                </Badge>
              ) : null}
              {readOnly ? <Badge variant="muted">Read only</Badge> : null}
            </div>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              {describeAggregation(config.aggregation, config.groupBy)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <DateRangePicker value={range} onChange={setRange} align="right" />
            {canEdit ? (
              <Button
                size="sm"
                onClick={() => save.mutate()}
                disabled={save.isPending || !draft.name.trim()}
              >
                <Save className="size-3.5" />
                {save.isPending ? "Saving…" : isNew ? "Create" : "Save"}
              </Button>
            ) : null}
            {canShare ? (
              <Button variant="outline" size="icon-sm" aria-label="Share" onClick={() => setShareOpen(true)}>
                <Share2 className="size-3.5" />
              </Button>
            ) : null}
            {canDelete ? (
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Delete visualization"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="space-y-3">
          <Section title="Basics">
            <Field label="Name" htmlFor="viz-name">
              <Input
                id="viz-name"
                value={draft.name}
                onChange={(event) => update({ name: event.target.value })}
                placeholder="Error rate by service"
                disabled={readOnly}
              />
            </Field>
            <Field label="Description" htmlFor="viz-description">
              <Textarea
                id="viz-description"
                value={draft.description}
                onChange={(event) => update({ description: event.target.value })}
                placeholder="What this visualization shows"
                disabled={readOnly}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Chart type" htmlFor="viz-type">
                <Select
                  id="viz-type"
                  value={draft.type}
                  onChange={(event) => changeType(event.target.value as VisualizationType)}
                  disabled={readOnly}
                >
                  {VIZ_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Visibility" htmlFor="viz-visibility">
                <Select
                  id="viz-visibility"
                  value={draft.visibility}
                  onChange={(event) => update({ visibility: event.target.value as Visibility })}
                  disabled={readOnly}
                >
                  <option value="TENANT">Tenant</option>
                  <option value="PRIVATE">Private</option>
                </Select>
              </Field>
            </div>
          </Section>

          {draft.type === "markdown" ? (
            <Section title="Content" description="Markdown notes shown on dashboards.">
              <Textarea
                value={draft.markdown}
                onChange={(event) => update({ markdown: event.target.value })}
                placeholder={"## Release notes\n\n- Deploy **v2.4.1** at 14:00 UTC"}
                className="min-h-64 font-mono text-[12px]"
                disabled={readOnly}
              />
            </Section>
          ) : (
            <>
              <Section title="Query" description="Aggregate log fields into a single series or breakdown.">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Aggregation">
                    <Select
                      value={draft.aggregation}
                      onChange={(event) =>
                        update({ aggregation: event.target.value as AggregationFunction })
                      }
                      disabled={readOnly}
                    >
                      {AGGREGATIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label={needsField ? "Field (required)" : "Field"}
                    hint={
                      NUMERIC_AGGREGATIONS.includes(draft.aggregation)
                        ? "Numeric aggregations use Duration (ms)."
                        : undefined
                    }
                  >
                    <Select
                      value={
                        draft.aggregation === "count"
                          ? ""
                          : NUMERIC_AGGREGATIONS.includes(draft.aggregation)
                            ? "duration_ms"
                            : draft.aggregationField
                      }
                      onChange={(event) => update({ aggregationField: event.target.value })}
                      disabled={readOnly || draft.aggregation === "count" || NUMERIC_AGGREGATIONS.includes(draft.aggregation)}
                    >
                      {draft.aggregation === "count" ? (
                        <option value="">Not applicable</option>
                      ) : null}
                      {!needsField && draft.aggregation !== "count" ? (
                        <option value="duration_ms">Duration (ms)</option>
                      ) : null}
                      {DIMENSION_FIELDS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Group by">
                    <Select
                      value={draft.groupBy[0]}
                      onChange={(event) =>
                        update({
                          groupBy: [event.target.value, event.target.value ? draft.groupBy[1] : ""],
                        })
                      }
                      disabled={readOnly}
                    >
                      <option value="">No grouping</option>
                      {DIMENSION_FIELDS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Then by (optional)">
                    <Select
                      value={draft.groupBy[1]}
                      onChange={(event) => update({ groupBy: [draft.groupBy[0], event.target.value] })}
                      disabled={readOnly || !draft.groupBy[0]}
                    >
                      <option value="">None</option>
                      {DIMENSION_FIELDS.filter((option) => option.value !== draft.groupBy[0]).map(
                        (option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        )
                      )}
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Interval" hint={timedHint}>
                    <Select
                      value={String(timed ? draft.intervalSeconds : 0)}
                      onChange={(event) => update({ intervalSeconds: Number(event.target.value) })}
                      disabled={readOnly || !timed}
                    >
                      <option value="0">No time axis</option>
                      {INTERVALS.filter((option) => option.value > 0).map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Limit">
                    <Input
                      type="number"
                      min={1}
                      max={5000}
                      value={draft.limit}
                      onChange={(event) => update({ limit: event.target.value })}
                      placeholder="Default"
                      disabled={readOnly}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Field label="Sort by">
                    <Select
                      value={draft.sortField}
                      onChange={(event) => update({ sortField: event.target.value as SortField })}
                      disabled={readOnly}
                    >
                      <option value="value">Value</option>
                      <option value="label">Label</option>
                      {draft.intervalSeconds > 0 ? <option value="bucket">Time bucket</option> : null}
                    </Select>
                  </Field>
                  <Field label="Direction">
                    <Select
                      value={draft.sortDirection}
                      onChange={(event) =>
                        update({ sortDirection: event.target.value as "asc" | "desc" })
                      }
                      disabled={readOnly}
                    >
                      <option value="desc">Descending</option>
                      <option value="asc">Ascending</option>
                    </Select>
                  </Field>
                </div>

                {heatmapWarning ? (
                  <p className="rounded-md bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                    Heatmaps need two group-by fields. Pick a second dimension to render the grid.
                  </p>
                ) : null}
              </Section>

              <Section title="Filters" description="Narrow the events before aggregating.">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Field">
                    <Select
                      value={filterField}
                      onChange={(event) => {
                        const nextField = event.target.value
                        setFilterField(nextField)
                        if (nextField === "duration_ms" && filterOperator === "contains") {
                          setFilterOperator("eq")
                        }
                      }}
                      disabled={readOnly}
                    >
                      {FILTER_FIELDS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Operator">
                    <Select
                      value={filterOperator}
                      onChange={(event) => setFilterOperator(event.target.value as VizFilter["operator"])}
                      disabled={readOnly}
                    >
                      <option value="eq">Equals</option>
                      <option value="neq">Not equals</option>
                      {filterField !== "duration_ms" ? <option value="contains">Contains</option> : null}
                      <option value="in">In list</option>
                    </Select>
                  </Field>
                </div>
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Field
                      label="Value"
                      hint={filterOperator === "in" ? "Separate multiple values with commas." : undefined}
                    >
                      <Input
                        value={filterValue}
                        onChange={(event) => setFilterValue(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault()
                            addFilter()
                          }
                        }}
                        placeholder={filterOperator === "in" ? "ERROR, CRITICAL" : "ERROR"}
                        disabled={readOnly}
                      />
                    </Field>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={addFilter}
                    disabled={readOnly || !filterValue.trim()}
                  >
                    <Plus className="size-3.5" />
                    Add
                  </Button>
                </div>
                {draft.filters.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {draft.filters.map((filter, index) => (
                      <span
                        key={`${filter.field}-${filter.operator}-${index}`}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-1.5 py-1 text-[11px]"
                      >
                        <span className="font-medium text-foreground">{fieldLabel(filter.field)}</span>
                        <span className="text-muted-foreground">{filter.operator}</span>
                        <span className="max-w-40 truncate text-muted-foreground">
                          {Array.isArray(filter.value) ? filter.value.join(", ") : filter.value}
                        </span>
                        {!readOnly ? (
                          <button
                            type="button"
                            onClick={() => removeFilter(index)}
                            className="text-muted-foreground hover:text-destructive"
                            aria-label="Remove filter"
                          >
                            <X className="size-3" />
                          </button>
                        ) : null}
                      </span>
                    ))}
                  </div>
                ) : null}
              </Section>

              {draft.type !== "metric" && draft.type !== "gauge" && draft.type !== "table" ? (
                <Section title="Display">
                  <ToggleRow
                    label="Show legend"
                    checked={draft.showLegend}
                    disabled={readOnly}
                    onChange={(checked) => update({ showLegend: checked })}
                  />
                  {draft.type === "line" || draft.type === "area" ? (
                    <ToggleRow
                      label="Smooth lines"
                      checked={draft.smooth}
                      disabled={readOnly}
                      onChange={(checked) => update({ smooth: checked })}
                    />
                  ) : null}
                  {draft.type === "line" || draft.type === "area" || draft.type === "bar" ? (
                    <ToggleRow
                      label="Stack series"
                      checked={draft.stacked}
                      disabled={readOnly}
                      onChange={(checked) => update({ stacked: checked })}
                    />
                  ) : null}
                </Section>
              ) : null}
            </>
          )}
        </div>

        <Card className="lg:sticky lg:top-4">
          <CardHeader className="flex-row items-center justify-between gap-2 pb-2">
            <div className="min-w-0">
              <CardTitle>Live preview</CardTitle>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {draft.name.trim() || "Untitled visualization"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {draft.type !== "markdown" ? (
                <div
                  role="group"
                  aria-label="Preview view"
                  className="inline-flex h-7 items-center gap-0.5 rounded-md border border-border bg-background p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewTable(false)}
                    aria-pressed={!previewTable}
                    aria-label="Chart preview"
                    title="Chart preview"
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded transition-colors",
                      !previewTable
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <LineChart className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTable(true)}
                    aria-pressed={previewTable}
                    aria-label="Table preview"
                    title="Table preview"
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded transition-colors",
                      previewTable
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Table2 className="size-3.5" />
                  </button>
                </div>
              ) : null}
              {preview.data ? (
                <span className="hidden text-[10px] text-muted-foreground sm:inline">
                  {preview.data.rows.length} row{preview.data.rows.length === 1 ? "" : "s"} ·{" "}
                  {preview.data.took_ms} ms
                </span>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[420px] overflow-auto rounded-lg border border-border bg-background p-3">
              {draft.type === "markdown" ? (
                <Markdown content={draft.markdown} />
              ) : preview.isError ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                  <p className="text-xs font-medium text-foreground">Preview failed</p>
                  <p className="text-[11px] text-muted-foreground">{errorMessage(preview.error)}</p>
                </div>
              ) : preview.data ? (
                <VisualizationView
                  visualization={previewViz}
                  result={preview.data}
                  className="h-full"
                  forceTable={previewTable}
                />
              ) : (
                <Skeleton className="h-full w-full" />
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <BarChart3 className="size-3" />
                {describeAggregation(config.aggregation, config.groupBy)}
              </span>
              <span>Preview range only · dashboards use their own range</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete visualization?"
        description={
          existing
            ? `“${existing.name}” will be deleted and removed from every dashboard that uses it. This cannot be undone.`
            : ""
        }
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
        onConfirm={() => remove.mutate()}
      />

      {existing && canShare ? (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          resourceType="VISUALIZATION"
          resourceId={existing.id}
          resourceName={existing.name}
        />
      ) : null}
    </div>
  )
}

function Section({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle>{title}</CardTitle>
        {description ? <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p> : null}
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  )
}

function Field({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string
  hint?: string
  htmlFor?: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-[10px] text-muted-foreground">{hint}</p> : null}
    </div>
  )
}

function ToggleRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3", disabled && "opacity-60")}>
      <span className="text-xs text-foreground">{label}</span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}

const VIZ_TYPE_OPTIONS: { value: VisualizationType; label: string }[] = [
  { value: "line", label: "Line" },
  { value: "area", label: "Area" },
  { value: "bar", label: "Bar" },
  { value: "hbar", label: "Horizontal bar" },
  { value: "pie", label: "Pie" },
  { value: "donut", label: "Donut" },
  { value: "metric", label: "Metric" },
  { value: "table", label: "Table" },
  { value: "heatmap", label: "Heatmap" },
  { value: "gauge", label: "Gauge" },
  { value: "markdown", label: "Markdown" },
]
