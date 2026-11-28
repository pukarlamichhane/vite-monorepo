import * as React from "react"
import { Link, useNavigate } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bookmark,
  CircleAlert,
  LayoutDashboard,
  Radio,
  RefreshCw,
  Search,
  XCircle,
} from "lucide-react"
import { formatDistanceToNow } from "date-fns"

import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Skeleton } from "@workspace/ui/components/skeleton"

import { Chart, baseTooltip, chartTheme } from "@/components/chart"
import { DateRangePicker } from "@/components/date-range-picker"
import { ErrorState, PageHeader, StatValue } from "@/components/page"
import { apiGet } from "@/lib/api"
import { presetRange, type DateRange } from "@/lib/date-range"
import { formatCompact, formatNumber, formatRelative, levelVariant, percent } from "@/lib/format"
import type { OverviewResponse } from "@/lib/types"
import { Badge } from "@workspace/ui/components/badge"

export function OverviewPage() {
  const [range, setRange] = React.useState<DateRange>(() => presetRange("24h"))
  const navigate = useNavigate()

  const query = useQuery({
    queryKey: ["overview", range.from, range.to],
    queryFn: () => apiGet<OverviewResponse>("/overview", { from: range.from, to: range.to }),
  })

  const data = query.data
  const theme = chartTheme()

  const delta = React.useMemo(() => {
    if (!data) return null
    const previous = data.totals.previous_events
    if (previous === 0) return null
    return ((data.totals.events - previous) / previous) * 100
  }, [data])

  const trendOption = React.useMemo(() => {
    if (!data) return {}
    return {
      animationDuration: 300,
      color: theme.palette,
      grid: { left: 8, right: 12, top: 12, bottom: 4, containLabel: true },
      tooltip: {
        trigger: "axis",
        ...baseTooltip(),
        valueFormatter: (value: number) => formatNumber(value),
      },
      xAxis: {
        type: "category",
        data: data.trend.map((item) => item.bucket),
        boundaryGap: false,
        axisLine: { lineStyle: { color: theme.grid } },
        axisTick: { show: false },
        axisLabel: {
          color: theme.muted,
          fontSize: 10,
          hideOverlap: true,
          formatter: (value: string) => {
            const date = new Date(value)
            return Number.isNaN(date.getTime()) ? value : `${date.getHours()}:00`
          },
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
      series: [
        {
          name: "Events",
          type: "line",
          smooth: true,
          showSymbol: false,
          lineStyle: { width: 2 },
          areaStyle: { opacity: 0.16 },
          data: data.trend.map((item) => item.count),
        },
      ],
    }
  }, [data, theme])

  const levelOption = React.useMemo(() => {
    if (!data) return {}
    const colors: Record<string, string> = {
      CRITICAL: "#dc2626",
      ERROR: "#ef4444",
      WARN: "#f59e0b",
      INFO: "#10b981",
      DEBUG: "#64748b",
    }
    return {
      animationDuration: 300,
      tooltip: { trigger: "item", ...baseTooltip(), valueFormatter: (value: number) => formatNumber(value) },
      legend: {
        type: "scroll",
        orient: "vertical",
        right: 0,
        top: "middle",
        icon: "circle",
        itemWidth: 8,
        itemHeight: 8,
        textStyle: { color: theme.text, fontSize: 11 },
        formatter: (name: string) => {
          const row = data.by_level.find((item) => item.level === name)
          return `${name}  ${formatCompact(row?.count ?? 0)}`
        },
      },
      series: [
        {
          type: "pie",
          radius: ["50%", "74%"],
          center: ["34%", "50%"],
          itemStyle: { borderColor: theme.dark ? "#171717" : "#ffffff", borderWidth: 2 },
          label: { show: false },
          data: data.by_level.map((item) => ({
            name: item.level,
            value: item.count,
            itemStyle: { color: colors[item.level] ?? "#64748b" },
          })),
        },
      ],
    }
  }, [data, theme])

  const sourceOption = React.useMemo(() => {
    if (!data) return {}
    const ordered = data.top_sources.slice().reverse()
    return {
      animationDuration: 300,
      grid: { left: 8, right: 30, top: 8, bottom: 8, containLabel: true },
      tooltip: { trigger: "axis", ...baseTooltip(), valueFormatter: (value: number) => formatNumber(value) },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: theme.grid } },
        axisLabel: { color: theme.muted, fontSize: 10, formatter: (value: number) => formatCompact(value) },
      },
      yAxis: {
        type: "category",
        data: ordered.map((item) => item.source),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: theme.text, fontSize: 10, width: 100, overflow: "truncate" },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 14,
          itemStyle: { color: theme.palette[0], borderRadius: [0, 3, 3, 0] },
          data: ordered.map((item) => item.count),
          label: {
            show: true,
            position: "right",
            color: theme.muted,
            fontSize: 10,
            formatter: (params: { value: number }) => formatCompact(params.value),
          },
        },
      ],
    }
  }, [data, theme])

  return (
    <div>
      <PageHeader
        eyebrow="Workspace overview"
        title="Operational overview"
        description="A live pulse of log volume, error pressure and the assets your team relies on."
        actions={
          <>
            <DateRangePicker value={range} onChange={setRange} align="right" />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw className={query.isFetching ? "size-3.5 animate-spin" : "size-3.5"} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => navigate("/logs")}>
              <Search className="size-3.5" />
              Open explorer
            </Button>
          </>
        }
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending || !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-24 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-72 rounded-xl" />
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatValue
              label="Events"
              value={formatNumber(data.totals.events)}
              icon={<BarChart3 className="size-4" />}
              hint={
                delta === null ? (
                  "Current range"
                ) : (
                  <span className="inline-flex items-center gap-1">
                    {delta >= 0 ? (
                      <ArrowUpRight className="size-3 text-emerald-500" />
                    ) : (
                      <ArrowDownRight className="size-3 text-emerald-500" />
                    )}
                    {Math.abs(delta).toFixed(1)}% vs previous period
                  </span>
                )
              }
            />
            <StatValue
              label="Errors"
              value={formatNumber(data.totals.errors)}
              tone="destructive"
              icon={<CircleAlert className="size-4" />}
              hint={`${percent(data.totals.errors, data.totals.events)} of all events`}
            />
            <StatValue
              label="Warnings"
              value={formatNumber(data.totals.warnings)}
              tone="warning"
              icon={<AlertTriangle className="size-4" />}
              hint={`${percent(data.totals.warnings, data.totals.events)} of all events`}
            />
            <StatValue
              label="Critical"
              value={formatNumber(data.totals.criticals)}
              tone="destructive"
              icon={<XCircle className="size-4" />}
              hint={`${percent(data.totals.criticals, data.totals.events)} of all events`}
            />
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Event volume</CardTitle>
                <p className="mt-1 text-xs text-muted-foreground">
                  Hourly buckets across the selected range
                </p>
              </div>
              <span className="text-[11px] text-muted-foreground">
                {formatNumber(data.totals.events)} events
              </span>
            </CardHeader>
            <CardContent>
              <Chart option={trendOption} height={260} />
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle>Severity split</CardTitle>
              </CardHeader>
              <CardContent>
                <Chart option={levelOption} height={220} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Top sources</CardTitle>
              </CardHeader>
              <CardContent>
                <Chart option={sourceOption} height={220} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Recent errors</CardTitle>
                <Link
                  to="/logs?levels=ERROR"
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  View all <ArrowRight className="size-3" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-2">
                {data.recent_errors.length === 0 ? (
                  <p className="py-8 text-center text-xs text-muted-foreground">
                    No errors in this range. Nice.
                  </p>
                ) : (
                  data.recent_errors.map((error, index) => (
                    <button
                      key={`${error.timestamp}-${index}`}
                      type="button"
                      onClick={() =>
                        navigate(
                          `/logs?q=${encodeURIComponent(error.message.slice(0, 100))}&levels=${encodeURIComponent(error.level)}`
                        )
                      }
                      className="w-full rounded-lg border border-border/70 px-2.5 py-2 text-left transition-colors hover:bg-muted/40"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant={levelVariant(error.level)}>{error.level}</Badge>
                        <span className="truncate text-[11px] text-muted-foreground">
                          {error.service} · {error.source}
                        </span>
                        <span className="ml-auto shrink-0 text-[10px] text-muted-foreground">
                          {formatRelative(error.timestamp)}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-xs text-foreground">{error.message}</p>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Your workspace</CardTitle>
                <span className="text-[11px] text-muted-foreground">Jump back in</span>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { to: "/dashboards", label: "Dashboards", value: data.counts.dashboards, icon: LayoutDashboard },
                  { to: "/visualizations", label: "Visualizations", value: data.counts.visualizations, icon: BarChart3 },
                  { to: "/saved-searches", label: "Saved searches", value: data.counts.saved_searches, icon: Bookmark },
                  { to: "/streams", label: "Streams", value: data.counts.streams, icon: Radio },
                ].map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="group flex flex-col gap-2 rounded-lg border border-border p-3 transition-colors hover:border-ring/40 hover:bg-muted/40"
                  >
                    <item.icon className="size-4 text-muted-foreground transition-colors group-hover:text-foreground" />
                    <span className="text-lg font-semibold tabular-nums">{item.value}</span>
                    <span className="text-[11px] text-muted-foreground">{item.label}</span>
                  </Link>
                ))}
              </CardContent>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader className="flex-row items-center justify-between">
                <CardTitle>Recent activity</CardTitle>
                <Link
                  to="/audit"
                  className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Audit log <ArrowRight className="size-3" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.recent_audit.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">No audit activity yet.</p>
                ) : (
                  data.recent_audit.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2">
                      <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/40" />
                      <div className="min-w-0">
                        <p className="truncate text-xs text-foreground">
                          <span className="font-medium">{entry.actor_name}</span>{" "}
                          <span className="text-muted-foreground">
                            {entry.action.replaceAll("_", " ").toLowerCase()}
                          </span>
                          {entry.resource_name ? ` · ${entry.resource_name}` : ""}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {entry.created_at ? formatDistanceToNow(new Date(entry.created_at), { addSuffix: true }) : ""}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}
