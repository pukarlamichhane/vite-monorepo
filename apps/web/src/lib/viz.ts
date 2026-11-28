import type { AggregationFunction, VisualizationType } from "./types"

export const VIZ_TYPES: { value: VisualizationType; label: string; description: string }[] = [
  { value: "line", label: "Line", description: "Trend of a value over time" },
  { value: "area", label: "Area", description: "Filled trend over time" },
  { value: "bar", label: "Bar", description: "Compare categories or time buckets" },
  { value: "hbar", label: "Horizontal bar", description: "Rank categories from top to bottom" },
  { value: "pie", label: "Pie", description: "Share of total across categories" },
  { value: "donut", label: "Donut", description: "Share of total with a hub" },
  { value: "metric", label: "Metric", description: "A single aggregated number" },
  { value: "table", label: "Table", description: "Raw aggregated rows" },
  { value: "heatmap", label: "Heatmap", description: "Intensity across two dimensions" },
  { value: "gauge", label: "Gauge", description: "A value against a maximum" },
  { value: "markdown", label: "Markdown", description: "Free-form notes and context" },
]

export const DIMENSION_FIELDS = [
  { value: "source", label: "Source" },
  { value: "service", label: "Service" },
  { value: "level", label: "Level" },
  { value: "event_type", label: "Event type" },
  { value: "user", label: "User" },
  { value: "ip", label: "IP address" },
  { value: "attributes.region", label: "Region" },
  { value: "attributes.environment", label: "Environment" },
  { value: "attributes.status_code", label: "Status code" },
  { value: "attributes.path", label: "Path" },
]

export const FILTER_FIELDS = [
  ...DIMENSION_FIELDS,
  { value: "message", label: "Message" },
  { value: "duration_ms", label: "Duration (ms)" },
]

export const AGGREGATIONS: { value: AggregationFunction; label: string; needsField: boolean }[] = [
  { value: "count", label: "Count", needsField: false },
  { value: "count_distinct", label: "Distinct count", needsField: true },
  { value: "sum", label: "Sum", needsField: false },
  { value: "avg", label: "Average", needsField: false },
  { value: "min", label: "Minimum", needsField: false },
  { value: "max", label: "Maximum", needsField: false },
]

export const INTERVALS = [
  { value: 0, label: "Auto" },
  { value: 60, label: "1 minute" },
  { value: 300, label: "5 minutes" },
  { value: 600, label: "10 minutes" },
  { value: 900, label: "15 minutes" },
  { value: 1800, label: "30 minutes" },
  { value: 3600, label: "1 hour" },
  { value: 10800, label: "3 hours" },
  { value: 21600, label: "6 hours" },
  { value: 43200, label: "12 hours" },
  { value: 86400, label: "1 day" },
]

export function vizTypeLabel(type: VisualizationType): string {
  return VIZ_TYPES.find((item) => item.value === type)?.label ?? type
}

export function fieldLabel(field: string): string {
  return (
    FILTER_FIELDS.find((item) => item.value === field)?.label ??
    field.replace("attributes.", "").replace("_", " ")
  )
}

export function describeAggregation(
  aggregation: { function: AggregationFunction; field?: string },
  groupBy: string[] = []
): string {
  const fn = AGGREGATIONS.find((item) => item.value === aggregation.function)?.label ?? aggregation.function
  const target =
    aggregation.function === "count"
      ? ""
      : aggregation.field
        ? ` of ${fieldLabel(aggregation.field)}`
        : aggregation.function === "count_distinct"
          ? ""
          : " of Duration (ms)"
  const grouped = groupBy.length > 0 ? ` by ${groupBy.map(fieldLabel).join(", ")}` : ""
  return `${fn}${target}${grouped}`
}
