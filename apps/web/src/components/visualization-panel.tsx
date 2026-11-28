import { useQuery } from "@tanstack/react-query"
import { AlertCircle } from "lucide-react"
import { format } from "date-fns"

import { Skeleton } from "@workspace/ui/components/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"
import { cn } from "@workspace/ui/lib/utils"

import { Chart, baseTooltip, chartTheme } from "@/components/chart"
import { Markdown } from "@/components/markdown"
import { apiPost } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatCompact, formatNumber } from "@/lib/format"
import type { Visualization, VizQueryResponse } from "@/lib/types"
import { describeAggregation, fieldLabel } from "@/lib/viz"

interface VisualizationPanelProps {
  visualization: Visualization
  from: string
  to: string
  dashboardId?: string
  refreshInterval?: number
  className?: string
  onOpen?: () => void
  forceTable?: boolean
}

export type VisualizationLike = Pick<Visualization, "type" | "config" | "style" | "markdown">

function bucketFormat(bucketSeconds?: number) {
  if (!bucketSeconds) return (value: string) => value
  if (bucketSeconds < 3600) return (value: string) => format(new Date(value), "HH:mm")
  if (bucketSeconds < 86400) return (value: string) => format(new Date(value), "MMM d HH:mm")
  return (value: string) => format(new Date(value), "MMM d")
}

function seriesKey(row: VizQueryResponse["rows"][number], groupBy: string[]): string {
  const parts = [row.d0, row.d1].filter((value): value is string => Boolean(value))
  if (parts.length === 0) return "Events"
  return parts.map((value, index) => `${fieldLabel(groupBy[index] ?? "")}: ${value}`).join(" · ")
}

export function VisualizationPanel({
  visualization,
  from,
  to,
  dashboardId,
  refreshInterval = 0,
  className,
  onOpen,
  forceTable = false,
}: VisualizationPanelProps) {
  const query = useQuery({
    queryKey: ["viz-query", visualization.id, from, to, dashboardId ?? null],
    queryFn: () =>
      apiPost<VizQueryResponse>(`/visualizations/${visualization.id}/query`, {
        from,
        to,
        dashboardId,
      }),
    enabled: visualization.type !== "markdown",
    refetchInterval: refreshInterval > 0 ? refreshInterval * 1000 : false,
    staleTime: 10_000,
    retry: 1,
  })

  if (visualization.type === "markdown") {
    return (
      <div className={cn("h-full overflow-auto p-1", className)}>
        <Markdown content={visualization.markdown ?? ""} />
      </div>
    )
  }

  if (query.isPending) {
    return (
      <div className={cn("flex h-full flex-col gap-2 p-1", className)}>
        <Skeleton className="h-full min-h-24 w-full flex-1" />
      </div>
    )
  }

  if (query.isError) {
    return (
      <div
        className={cn(
          "flex h-full flex-col items-center justify-center gap-2 rounded-lg bg-destructive/5 p-4 text-center",
          className
        )}
      >
        <AlertCircle className="size-4 text-destructive" />
        <p className="text-xs text-muted-foreground">{errorMessage(query.error, "Query failed")}</p>
      </div>
    )
  }

  return (
    <VisualizationView
      visualization={visualization}
      result={query.data}
      className={className}
      onOpen={onOpen}
      forceTable={forceTable}
    />
  )
}

export function ResultTable({
  result,
  className,
}: {
  result: VizQueryResponse
  className?: string
}) {
  const hasTime = result.kind === "timeseries"
  const groups = result.group_by
  const formatter = bucketFormat(result.bucket_seconds)

  return (
    <div className={cn("h-full overflow-auto rounded-md border border-border/70 bg-card", className)}>
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-card">
          <TableRow className="hover:bg-transparent">
            {hasTime ? <TableHead className="h-7 px-2.5 text-[10px]">Time</TableHead> : null}
            {groups.map((field, index) => (
              <TableHead key={`${field}-${index}`} className="h-7 px-2.5 text-[10px]">
                {fieldLabel(field)}
              </TableHead>
            ))}
            <TableHead className="h-7 px-2.5 text-right text-[10px]">Value</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {result.rows.slice(0, 500).map((row, index) => (
            <TableRow key={index}>
              {hasTime ? (
                <TableCell className="px-2.5 py-1 text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                  {row.bucket ? formatter(row.bucket) : "—"}
                </TableCell>
              ) : null}
              {groups.map((_, groupIndex) => (
                <TableCell key={groupIndex} className="max-w-56 truncate px-2.5 py-1 text-[11px]">
                  {(groupIndex === 0 ? row.d0 : row.d1) || "—"}
                </TableCell>
              ))}
              <TableCell className="px-2.5 py-1 text-right text-[11px] tabular-nums">
                {formatNumber(row.value)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function VisualizationView({
  visualization,
  result,
  className,
  onOpen,
  forceTable = false,
}: {
  visualization: VisualizationLike
  result: VizQueryResponse
  className?: string
  onOpen?: () => void
  forceTable?: boolean
}) {
  const meta = describeAggregation(visualization.config.aggregation, visualization.config.groupBy)
  const rows = result.rows
  const theme = chartTheme()

  if (rows.length === 0) {
    return (
      <div
        className={cn(
          "flex h-full flex-col items-center justify-center gap-1 p-4 text-center",
          className
        )}
      >
        <p className="text-xs font-medium text-foreground">No data in this range</p>
        <p className="text-[11px] text-muted-foreground">{meta}</p>
      </div>
    )
  }

  if (forceTable || visualization.type === "table") {
    return <ResultTable result={result} className={className} />
  }

  if (visualization.type === "metric") {
    return (
      <div
        className={cn("flex h-full flex-col justify-center gap-1", className)}
        onClick={onOpen}
        role={onOpen ? "button" : undefined}
      >
        <p className="text-3xl font-semibold tracking-tight tabular-nums text-foreground">
          {formatNumber(rows[0]?.value ?? 0)}
        </p>
        <p className="text-[11px] text-muted-foreground">{meta}</p>
      </div>
    )
  }

  if (result.kind === "timeseries") {
    const buckets = [...new Set(rows.map((row) => row.bucket ?? ""))].sort()
    const keys = [...new Set(rows.map((row) => seriesKey(row, result.group_by)))]
    const lookup = new Map<string, number>()
    for (const row of rows) {
      const key = `${row.bucket}|${seriesKey(row, result.group_by)}`
      lookup.set(key, (lookup.get(key) ?? 0) + row.value)
    }
    const isBar = visualization.type === "bar"
    const chartType = isBar ? "bar" : "line"
    const series = keys.map((key, index) => ({
      name: key,
      type: chartType,
      smooth: visualization.style.smooth ?? !isBar,
      stack: visualization.style.stacked ? "total" : undefined,
      showSymbol: false,
      lineStyle: { width: 2 },
      itemStyle: { color: theme.palette[index % theme.palette.length] },
      areaStyle:
        visualization.type === "area" || visualization.style.stacked
          ? { opacity: 0.18 }
          : undefined,
      data: buckets.map((bucket) => {
        const value = lookup.get(`${bucket}|${key}`)
        return value === undefined ? null : value
      }),
    }))

    const formatter = bucketFormat(result.bucket_seconds)
    return (
      <Chart
        className={className}
        option={{
          animationDuration: 300,
          color: theme.palette,
          grid: { left: 8, right: 12, top: keys.length > 1 ? 34 : 12, bottom: 4, containLabel: true },
          tooltip: { trigger: "axis", ...baseTooltip() },
          legend:
            keys.length > 1 && visualization.style.showLegend !== false
              ? {
                  top: 0,
                  left: 0,
                  type: "scroll",
                  icon: "circle",
                  itemWidth: 8,
                  itemHeight: 8,
                  textStyle: { color: theme.text, fontSize: 11 },
                }
              : undefined,
          xAxis: {
            type: "category",
            data: buckets,
            boundaryGap: isBar,
            axisLine: { lineStyle: { color: theme.grid } },
            axisTick: { show: false },
            axisLabel: {
              color: theme.muted,
              fontSize: 10,
              formatter: (value: string) => formatter(value),
              hideOverlap: true,
            },
          },
          yAxis: {
            type: "value",
            splitLine: { lineStyle: { color: theme.grid } },
            axisLabel: {
              color: theme.muted,
              fontSize: 10,
              formatter: (value: number) => formatCompact(value),
            },
          },
          series,
        }}
      />
    )
  }

  const labels = rows.map((row) => seriesKey(row, result.group_by))
  const values = rows.map((row) => row.value)

  if (visualization.type === "pie" || visualization.type === "donut") {
    return (
      <Chart
        className={className}
        option={{
          animationDuration: 300,
          color: theme.palette,
          tooltip: {
            trigger: "item",
            ...baseTooltip(),
            valueFormatter: (value: number) => formatNumber(value),
          },
          legend:
            visualization.style.showLegend === false
              ? undefined
              : {
                  type: "scroll",
                  orient: "vertical",
                  right: 0,
                  top: "middle",
                  icon: "circle",
                  itemWidth: 8,
                  itemHeight: 8,
                  textStyle: { color: theme.text, fontSize: 11 },
                },
          series: [
            {
              type: "pie",
              radius: visualization.type === "donut" ? ["48%", "72%"] : "72%",
              center: ["38%", "50%"],
              avoidLabelOverlap: true,
              itemStyle: {
                borderColor: theme.dark ? "#171717" : "#ffffff",
                borderWidth: 2,
              },
              label: { show: false },
              emphasis: { label: { show: false } },
              data: rows.map((row, index) => ({
                name: labels[index],
                value: row.value,
              })),
            },
          ],
        }}
      />
    )
  }

  if (visualization.type === "gauge") {
    const value = rows[0]?.value ?? 0
    const max = Math.max(value * 1.25, 10)
    return (
      <Chart
        className={className}
        option={{
          animationDuration: 300,
          series: [
            {
              type: "gauge",
              min: 0,
              max,
              radius: "92%",
              center: ["50%", "62%"],
              progress: { show: true, width: 10, itemStyle: { color: theme.palette[0] } },
              axisLine: { lineStyle: { width: 10, color: [[1, theme.grid]] } },
              axisTick: { show: false },
              splitLine: { show: false },
              axisLabel: { show: false },
              pointer: { show: false },
              detail: {
                valueAnimation: true,
                offsetCenter: [0, "0%"],
                formatter: (value: number) => formatCompact(value),
                color: theme.tooltipText,
                fontSize: 24,
                fontWeight: 600,
              },
              data: [{ value }],
            },
          ],
        }}
      />
    )
  }

  if (visualization.type === "heatmap" && result.group_by.length >= 2) {
    const xValues = [...new Set(rows.map((row) => row.d0 ?? ""))]
    const yValues = [...new Set(rows.map((row) => row.d1 ?? ""))]
    const data = rows.map((row) => [
      xValues.indexOf(row.d0 ?? ""),
      yValues.indexOf(row.d1 ?? ""),
      row.value,
    ])
    const max = Math.max(...values, 1)
    return (
      <Chart
        className={className}
        option={{
          animationDuration: 300,
          grid: { left: 8, right: 12, top: 12, bottom: 40, containLabel: true },
          tooltip: {
            ...baseTooltip(),
            formatter: (params: { value: [number, number, number] }) => {
              const [x, y, value] = params.value
              return `${xValues[x]} · ${yValues[y]}: <b>${formatNumber(value)}</b>`
            },
          },
          xAxis: {
            type: "category",
            data: xValues,
            axisLabel: { color: theme.muted, fontSize: 10, hideOverlap: true },
            axisLine: { lineStyle: { color: theme.grid } },
          },
          yAxis: {
            type: "category",
            data: yValues,
            axisLabel: { color: theme.muted, fontSize: 10, hideOverlap: true },
            axisLine: { lineStyle: { color: theme.grid } },
          },
          visualMap: {
            min: 0,
            max,
            calculable: true,
            orient: "horizontal",
            left: "center",
            bottom: 0,
            itemHeight: 80,
            textStyle: { color: theme.muted, fontSize: 10 },
            inRange: { color: ["#e0f2fe", "#38bdf8", "#1d4ed8"] },
          },
          series: [{ type: "heatmap", data, emphasis: { itemStyle: { borderColor: theme.text, borderWidth: 1 } } }],
        }}
      />
    )
  }

  if (visualization.type === "hbar") {
    const ordered = rows.slice().reverse()
    return (
      <Chart
        className={className}
        option={{
          animationDuration: 300,
          color: theme.palette,
          grid: { left: 8, right: 28, top: 8, bottom: 8, containLabel: true },
          tooltip: {
            trigger: "axis",
            axisPointer: { type: "shadow" },
            ...baseTooltip(),
            valueFormatter: (value: number) => formatNumber(value),
          },
          xAxis: {
            type: "value",
            splitLine: { lineStyle: { color: theme.grid } },
            axisLabel: {
              color: theme.muted,
              fontSize: 10,
              formatter: (value: number) => formatCompact(value),
            },
          },
          yAxis: {
            type: "category",
            data: ordered.map((row) => seriesKey(row, result.group_by)),
            axisLine: { show: false },
            axisTick: { show: false },
            axisLabel: { color: theme.text, fontSize: 10, width: 120, overflow: "truncate" },
          },
          series: [
            {
              type: "bar",
              barMaxWidth: 16,
              itemStyle: { color: theme.palette[0], borderRadius: [0, 4, 4, 0] },
              data: ordered.map((row) => row.value),
              label: {
                show: true,
                position: "right",
                color: theme.muted,
                fontSize: 10,
                formatter: (params: { value: number }) => formatCompact(params.value),
              },
            },
          ],
        }}
      />
    )
  }

  return (
    <Chart
      className={className}
      option={{
        animationDuration: 300,
        color: theme.palette,
        grid: { left: 8, right: 12, top: 12, bottom: 8, containLabel: true },
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          ...baseTooltip(),
          valueFormatter: (value: number) => formatNumber(value),
        },
        xAxis: {
          type: "category",
          data: labels,
          axisLine: { lineStyle: { color: theme.grid } },
          axisTick: { show: false },
          axisLabel: { color: theme.muted, fontSize: 10, hideOverlap: true, rotate: labels.length > 6 ? 28 : 0 },
        },
        yAxis: {
          type: "value",
          splitLine: { lineStyle: { color: theme.grid } },
          axisLabel: {
            color: theme.muted,
            fontSize: 10,
            formatter: (value: number) => formatCompact(value),
          },
        },
        series: [
          {
            type: "bar",
            barMaxWidth: 28,
            itemStyle: { color: theme.palette[0], borderRadius: [4, 4, 0, 0] },
            data: rows.map((row, index) => ({
              value: row.value,
              itemStyle: {
                color: theme.palette[index % theme.palette.length],
                borderRadius: [4, 4, 0, 0],
              },
            })),
          },
        ],
      }}
    />
  )
}
