import { format, formatDistanceToNowStrict } from "date-fns"

export const TIME_RANGES = [
  { value: "15m", label: "Last 15 minutes", ms: 15 * 60 * 1000 },
  { value: "1h", label: "Last hour", ms: 60 * 60 * 1000 },
  { value: "6h", label: "Last 6 hours", ms: 6 * 60 * 60 * 1000 },
  { value: "24h", label: "Last 24 hours", ms: 24 * 60 * 60 * 1000 },
  { value: "7d", label: "Last 7 days", ms: 7 * 24 * 60 * 60 * 1000 },
  { value: "30d", label: "Last 30 days", ms: 30 * 24 * 60 * 60 * 1000 },
] as const

export type TimeRangeValue = (typeof TIME_RANGES)[number]["value"]

export function timeRangeMs(value: string): number {
  return TIME_RANGES.find((range) => range.value === value)?.ms ?? 24 * 60 * 60 * 1000
}

export function rangeFrom(value: string): string {
  return new Date(Date.now() - timeRangeMs(value)).toISOString()
}

export function rangeLabel(value: string): string {
  return TIME_RANGES.find((range) => range.value === value)?.label ?? value
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value)
}

export function formatCompact(value: number): string {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(
    value
  )
}

export function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return format(date, "yyyy-MM-dd HH:mm:ss")
}

export function formatShortTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return format(date, "HH:mm:ss")
}

export function formatRelative(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return formatDistanceToNowStrict(date, { addSuffix: true })
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms)) return "—"
  if (ms < 1) return `${ms.toFixed(2)} ms`
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(2)} s`
  return `${(ms / 60_000).toFixed(1)} min`
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${(bytes / 1024 ** exponent).toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400)
  const hours = Math.floor((seconds % 86_400) / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

export function levelVariant(level: string): "destructive" | "warning" | "info" | "success" | "muted" {
  switch (level.toUpperCase()) {
    case "ERROR":
      return "destructive"
    case "WARN":
    case "WARNING":
      return "warning"
    case "CRITICAL":
      return "destructive"
    case "DEBUG":
      return "muted"
    default:
      return "success"
  }
}

export function percent(part: number, total: number): string {
  if (total <= 0) return "0%"
  return `${((part / total) * 100).toFixed(1)}%`
}
