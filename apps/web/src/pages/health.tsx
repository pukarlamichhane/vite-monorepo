import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import {
  Activity,
  Database,
  HardDrive,
  RefreshCw,
  Server,
  Users,
  Wifi,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"

import { ErrorState, LoadingRows, PageHeader, StatValue } from "@/components/page"
import { apiGet } from "@/lib/api"
import { formatBytes, formatNumber, formatUptime } from "@/lib/format"
import type { HealthResponse } from "@/lib/types"

export function HealthPage() {
  const query = useQuery({
    queryKey: ["health"],
    queryFn: () => apiGet<HealthResponse>("/health"),
    refetchInterval: 15_000,
  })

  const data = query.data

  return (
    <div>
      <PageHeader
        eyebrow="System"
        title="System health"
        description="Live status of the API, MongoDB metadata store and ClickHouse analytics engine."
        actions={
          <>
            {data ? (
              <Badge variant={data.status === "ok" ? "success" : "warning"}>
                {data.status === "ok" ? "All systems operational" : "Degraded"}
              </Badge>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw className={`size-3.5 ${query.isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending || !data ? (
        <LoadingRows rows={8} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatValue
              label="API uptime"
              value={formatUptime(data.uptime_seconds)}
              icon={<Activity className="size-4" />}
              hint={`Node ${data.node.version}`}
              tone="success"
            />
            <StatValue
              label="Events (24h)"
              value={formatNumber(data.clickhouse.ingestion_last_day)}
              icon={<Wifi className="size-4" />}
              hint={`${formatNumber(data.clickhouse.ingestion_last_hour)} in the last hour`}
            />
            <StatValue
              label="Stored events"
              value={formatNumber(data.clickhouse.storage.rows)}
              icon={<Database className="size-4" />}
              hint={formatBytes(data.clickhouse.storage.bytes)}
            />
            <StatValue
              label="Realtime clients"
              value={formatNumber(data.realtime.connections)}
              icon={<Users className="size-4" />}
              hint="WebSocket connections"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <ServiceCard
              title="API server"
              ok
              icon={<Server className="size-4" />}
              rows={[
                ["Runtime", `Node ${data.node.version}`],
                ["Memory (RSS)", `${data.node.memory_mb} MB`],
                ["Uptime", formatUptime(data.uptime_seconds)],
              ]}
            />
            <ServiceCard
              title="MongoDB"
              ok={data.mongo.ok}
              icon={<Database className="size-4" />}
              rows={[
                ["Status", data.mongo.ok ? "Connected" : "Unavailable"],
                ["Latency", `${data.mongo.latency_ms} ms`],
              ]}
            />
            <ServiceCard
              title="ClickHouse"
              ok={data.clickhouse.ok}
              icon={<HardDrive className="size-4" />}
              rows={[
                ["Version", data.clickhouse.version ?? "—"],
                ["Latency", `${data.clickhouse.latency_ms} ms`],
                ["Parts", formatNumber(data.clickhouse.storage.parts)],
                ...(data.clickhouse.error ? [["Error", data.clickhouse.error] as [string, string]] : []),
              ]}
            />
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Workspace inventory</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  ["Users", data.counts.users],
                  ["Dashboards", data.counts.dashboards],
                  ["Visualizations", data.counts.visualizations],
                  ["Saved searches", data.counts.saved_searches],
                  ["Streams", data.counts.streams],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-lg border border-border px-3 py-2">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="mt-0.5 text-lg font-semibold text-foreground tabular-nums">
                      {formatNumber(Number(value))}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <p className="text-[10px] text-muted-foreground">
            Refreshes every 15 seconds. Last update{" "}
            {query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toLocaleTimeString() : "—"}.
          </p>
        </div>
      )}
    </div>
  )
}

function ServiceCard({
  title,
  ok,
  icon,
  rows,
}: {
  title: string
  ok: boolean
  icon: React.ReactNode
  rows: [string, string][]
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-1.5">
            <span className="text-muted-foreground">{icon}</span>
            {title}
          </CardTitle>
          <Badge variant={ok ? "success" : "destructive"}>{ok ? "Healthy" : "Down"}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <dl className="space-y-1.5 text-[11px]">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="max-w-40 truncate text-right text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  )
}
