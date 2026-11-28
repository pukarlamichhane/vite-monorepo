import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { DatabaseZap, RefreshCw, Sparkles } from "lucide-react"

import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"

import { ConfirmDialog } from "@/components/confirm-dialog"
import { ErrorState, LoadingRows, PageHeader, StatValue } from "@/components/page"
import { apiGet, apiPost } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatBytes, formatNumber } from "@/lib/format"
import type { TablesResponse } from "@/lib/types"
import { useToast } from "@/providers/toast"

export function TablesPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [optimizeOpen, setOptimizeOpen] = React.useState(false)

  const query = useQuery({
    queryKey: ["tables"],
    queryFn: () => apiGet<TablesResponse>("/tables"),
  })

  const optimize = useMutation({
    mutationFn: () => apiPost<{ ok: boolean }>("/tables/optimize"),
    onSuccess: () => {
      toast.success("Table optimized")
      setOptimizeOpen(false)
      void queryClient.invalidateQueries({ queryKey: ["tables"] })
      void queryClient.invalidateQueries({ queryKey: ["retention"] })
    },
    onError: (error) => toast.error("Optimize failed", { description: errorMessage(error) }),
  })

  const table = query.data?.tables[0]

  return (
    <div>
      <PageHeader
        eyebrow="Data"
        title="Tables"
        description="Inspect the ClickHouse storage layout used for log events, including columns, partitions and on-disk size."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
              disabled={query.isFetching}
            >
              <RefreshCw className={`size-3.5 ${query.isFetching ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setOptimizeOpen(true)} disabled={!table}>
              <Sparkles className="size-3.5" />
              Optimize table
            </Button>
          </>
        }
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending || !table ? (
        <LoadingRows rows={8} />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatValue
              label="Rows"
              value={formatNumber(table.rows)}
              icon={<DatabaseZap className="size-4" />}
              hint="active parts"
            />
            <StatValue label="On disk" value={formatBytes(table.bytes)} hint="compressed" />
            <StatValue label="Parts" value={formatNumber(table.parts)} hint="active partitions" />
            <StatValue
              label="TTL"
              value={<span className="text-sm">{table.ttl ?? "None"}</span>}
              hint="configured retention"
            />
          </div>

          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5">
                  {table.name}
                  <Badge variant="outline">{table.engine}</Badge>
                </CardTitle>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  ClickHouse {query.data.version}
                </p>
              </CardHeader>
              <CardContent>
                <dl className="space-y-2 text-[11px]">
                  <KeyValue label="Partition key" value={table.partition_key || "—"} mono />
                  <KeyValue label="Sorting key" value={table.sorting_key || "—"} mono />
                  <KeyValue label="Primary key" value={table.primary_key || "—"} mono />
                  <KeyValue label="Columns" value={String(table.columns.length)} />
                </dl>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle>Columns</CardTitle>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  Schema used by the query engine and ingestion API.
                </p>
              </CardHeader>
              <CardContent className="p-0">
                <div className="max-h-[32rem] overflow-auto">
                  <Table>
                    <TableHeader className="sticky top-0 z-10 bg-card">
                      <TableRow>
                        <TableHead className="w-12 text-right">#</TableHead>
                        <TableHead>Column</TableHead>
                        <TableHead>Type</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {table.columns.map((column) => (
                        <TableRow key={column.name}>
                          <TableCell className="text-right font-mono text-[10px] text-muted-foreground">
                            {column.position}
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-foreground">
                            {column.name}
                          </TableCell>
                          <TableCell className="font-mono text-[11px] text-muted-foreground">
                            {column.type}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={optimizeOpen}
        onOpenChange={setOptimizeOpen}
        title="Optimize table?"
        description={
          table
            ? `ClickHouse will merge parts of the ${table.name} table into a single part. This can take a while on large tables and uses additional disk space during the merge.`
            : ""
        }
        confirmLabel="Run OPTIMIZE"
        loading={optimize.isPending}
        onConfirm={() => optimize.mutate()}
      />
    </div>
  )
}

function KeyValue({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={`truncate text-right text-foreground ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  )
}
