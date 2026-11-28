import { badRequest } from "./errors.js"

const MAX_RANGE_DAYS = 365

export interface ResolvedTimeRange {
  from: string
  to: string
  fromMs: number
  toMs: number
}

export function resolveTimeRange(fromRaw?: string, toRaw?: string): ResolvedTimeRange {
  const now = new Date()
  const to = toRaw ? new Date(toRaw) : now
  const from = fromRaw ? new Date(fromRaw) : new Date(to.getTime() - 24 * 60 * 60 * 1000)

  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw badRequest("Invalid time range")
  }
  if (from.getTime() >= to.getTime()) {
    throw badRequest("`from` must be before `to`")
  }
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * 24 * 60 * 60 * 1000) {
    throw badRequest(`Time range cannot exceed ${MAX_RANGE_DAYS} days`)
  }
  return {
    from: from.toISOString(),
    to: to.toISOString(),
    fromMs: from.getTime(),
    toMs: to.getTime(),
  }
}

export function toClickHouseDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) throw badRequest("Invalid timestamp")
  return date.toISOString().replace("T", " ").replace("Z", "")
}

export function chooseBucketSeconds(fromMs: number, toMs: number): number {
  const seconds = (toMs - fromMs) / 1000
  if (seconds <= 60 * 60) return 60
  if (seconds <= 6 * 60 * 60) return 300
  if (seconds <= 24 * 60 * 60) return 900
  if (seconds <= 7 * 24 * 60 * 60) return 3600
  if (seconds <= 30 * 24 * 60 * 60) return 21600
  return 86400
}

export const ALLOWED_BUCKETS = [60, 300, 600, 900, 1800, 3600, 10800, 21600, 43200, 86400, 604800]

export function normalizeBucket(value: number | undefined, fromMs: number, toMs: number): number {
  if (value === undefined) return chooseBucketSeconds(fromMs, toMs)
  if (!Number.isInteger(value) || !ALLOWED_BUCKETS.includes(value)) {
    throw badRequest(`Interval must be one of: ${ALLOWED_BUCKETS.join(", ")} seconds`)
  }
  return value
}
