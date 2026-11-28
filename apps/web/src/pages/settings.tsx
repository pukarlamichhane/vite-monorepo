import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Info, Save } from "lucide-react"

import { Button } from "@workspace/ui/components/button"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Select } from "@workspace/ui/components/select"
import { Switch } from "@workspace/ui/components/switch"

import { ErrorState, LoadingRows, PageHeader } from "@/components/page"
import { apiGet, apiPut } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatRelative, TIME_RANGES } from "@/lib/format"
import type { Settings } from "@/lib/types"
import { useToast } from "@/providers/toast"

interface FormState {
  max_results: string
  query_timeout_seconds: string
  default_time_range: string
  refresh_intervals: string
  allow_export: boolean
}

export function SettingsPage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: ["settings"],
    queryFn: () => apiGet<Settings>("/settings"),
  })

  const [form, setForm] = React.useState<FormState | null>(null)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    if (!query.data) return
    setForm({
      max_results: String(query.data.max_results),
      query_timeout_seconds: String(query.data.query_timeout_seconds),
      default_time_range: query.data.default_time_range,
      refresh_intervals: query.data.refresh_intervals.join(", "),
      allow_export: query.data.allow_export,
    })
  }, [query.data])

  const refreshIntervals = React.useMemo(() => {
    if (!form) return []
    return form.refresh_intervals
      .split(",")
      .map((entry) => Number(entry.trim()))
      .filter((value) => Number.isInteger(value) && value >= 0 && value <= 3600)
  }, [form])

  const invalid =
    !form ||
    !Number.isInteger(Number(form.max_results)) ||
    Number(form.max_results) < 10 ||
    Number(form.max_results) > 50000 ||
    !Number.isInteger(Number(form.query_timeout_seconds)) ||
    Number(form.query_timeout_seconds) < 1 ||
    Number(form.query_timeout_seconds) > 300 ||
    refreshIntervals.length === 0

  const save = useMutation({
    mutationFn: () => {
      if (!form) throw new Error("Settings are not ready")
      return apiPut<Settings>("/settings", {
        max_results: Number(form.max_results),
        query_timeout_seconds: Number(form.query_timeout_seconds),
        default_time_range: form.default_time_range,
        refresh_intervals: refreshIntervals,
        allow_export: form.allow_export,
      })
    },
    onSuccess: () => {
      toast.success("Settings saved")
      void queryClient.invalidateQueries({ queryKey: ["settings"] })
    },
    onError: (error) => toast.error("Could not save settings", { description: errorMessage(error) }),
    onSettled: () => setSaving(false),
  })

  const update = (patch: Partial<FormState>) => {
    setForm((current) => (current ? { ...current, ...patch } : current))
  }

  return (
    <div>
      <PageHeader
        eyebrow="System"
        title="Settings"
        description="Tenant-wide query limits and defaults applied to every workspace user."
        actions={
          <Button
            size="sm"
            disabled={invalid || saving}
            onClick={() => {
              setSaving(true)
              save.mutate()
            }}
          >
            <Save className="size-3.5" />
            {saving ? "Saving…" : "Save settings"}
          </Button>
        }
      />

      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending || !form ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle>Query limits</CardTitle>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                These limits protect the analytics database from expensive searches.
              </p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="settings-max">Maximum results</Label>
                  <Input
                    id="settings-max"
                    type="number"
                    min={10}
                    max={50000}
                    value={form.max_results}
                    onChange={(event) => update({ max_results: event.target.value })}
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Row cap for log search results (10–50,000).
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="settings-timeout">Query timeout (seconds)</Label>
                  <Input
                    id="settings-timeout"
                    type="number"
                    min={1}
                    max={300}
                    value={form.query_timeout_seconds}
                    onChange={(event) => update({ query_timeout_seconds: event.target.value })}
                  />
                  <p className="text-[10px] text-muted-foreground">
                    ClickHouse stops long-running queries after this (1–300 s).
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-range">Default time range</Label>
                <Select
                  id="settings-range"
                  value={form.default_time_range}
                  onChange={(event) => update({ default_time_range: event.target.value })}
                >
                  {TIME_RANGES.map((range) => (
                    <option key={range.value} value={range.value}>
                      {range.label}
                    </option>
                  ))}
                </Select>
                <p className="text-[10px] text-muted-foreground">
                  Initial range for Log Explorer and new dashboards.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-refresh">Refresh intervals (seconds)</Label>
                <Input
                  id="settings-refresh"
                  value={form.refresh_intervals}
                  onChange={(event) => update({ refresh_intervals: event.target.value })}
                  placeholder="5, 10, 15, 30, 60, 300"
                />
                <p className="text-[10px] text-muted-foreground">
                  Comma-separated values offered in dashboard auto-refresh. Parsed:{" "}
                  {refreshIntervals.length > 0
                    ? refreshIntervals.map((value) => `${value}s`).join(", ")
                    : "none"}
                </p>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
                <div>
                  <p className="text-xs font-medium text-foreground">Allow exports</p>
                  <p className="text-[11px] text-muted-foreground">
                    Let users with export permission download logs and dashboards.
                  </p>
                </div>
                <Switch
                  checked={form.allow_export}
                  onCheckedChange={(checked) => update({ allow_export: checked })}
                  aria-label="Allow exports"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-1.5">
                <Info className="size-3.5 text-muted-foreground" />
                About these settings
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[11px] text-muted-foreground">
              <p>
                Settings apply to the whole organization. Values are enforced by the API, not only the
                interface.
              </p>
              <p>
                Retention and storage are configured on the{" "}
                <span className="text-foreground">Retention</span> page; ingestion keys live under{" "}
                <span className="text-foreground">Ingestion</span>.
              </p>
              {query.data?.updated_at ? (
                <p className="border-t border-border pt-2">
                  Last updated {formatRelative(query.data.updated_at)}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
