import { endOfDay, format, startOfDay } from "date-fns"

import { TIME_RANGES, timeRangeMs } from "./format"

export interface DateRange {
  from: string
  to: string
  preset: string | null
}

export function presetRange(preset: string): DateRange {
  const to = new Date()
  return {
    from: new Date(to.getTime() - timeRangeMs(preset)).toISOString(),
    to: to.toISOString(),
    preset,
  }
}

export function customRange(from: Date, to: Date): DateRange {
  return {
    from: startOfDay(from).toISOString(),
    to: endOfDay(to).toISOString(),
    preset: null,
  }
}

export function isPresetAvailable(preset: string | null): boolean {
  return preset !== null && TIME_RANGES.some((range) => range.value === preset)
}

export function describeRange(range: DateRange): string {
  if (range.preset) {
    const match = TIME_RANGES.find((item) => item.value === range.preset)
    if (match) return match.label
  }
  const from = new Date(range.from)
  const to = new Date(range.to)
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return "Custom range"
  if (format(from, "yyyy-MM-dd") === format(to, "yyyy-MM-dd")) {
    return format(from, "MMM d, yyyy")
  }
  return `${format(from, "MMM d, yyyy")} – ${format(to, "MMM d, yyyy")}`
}

export function toDateInput(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return format(date, "yyyy-MM-dd")
}

export function fromDateInput(value: string): Date | null {
  if (!value) return null
  const [year, month, day] = value.split("-").map(Number)
  if (!year || !month || !day) return null
  const date = new Date(year, month - 1, day)
  return Number.isNaN(date.getTime()) ? null : date
}
