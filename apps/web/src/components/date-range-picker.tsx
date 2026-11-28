import * as React from "react"
import { Calendar, Check, ChevronDown } from "lucide-react"
import { format, subDays } from "date-fns"

import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { cn } from "@workspace/ui/lib/utils"

import {
  customRange,
  describeRange,
  fromDateInput,
  presetRange,
  toDateInput,
  type DateRange,
} from "@/lib/date-range"
import { TIME_RANGES } from "@/lib/format"

interface DateRangePickerProps {
  value: DateRange
  onChange: (range: DateRange) => void
  align?: "left" | "right"
  className?: string
  disabled?: boolean
}

export function DateRangePicker({
  value,
  onChange,
  align = "left",
  className,
  disabled = false,
}: DateRangePickerProps) {
  const [open, setOpen] = React.useState(false)
  const [fromInput, setFromInput] = React.useState(toDateInput(value.from))
  const [toInput, setToInput] = React.useState(toDateInput(value.to))
  const [error, setError] = React.useState<string | null>(null)
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    setFromInput(toDateInput(value.from))
    setToInput(toDateInput(value.to))
    setError(null)
  }, [open, value.from, value.to])

  React.useEffect(() => {
    if (!open) return
    const handlePointer = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    window.addEventListener("mousedown", handlePointer)
    window.addEventListener("keydown", handleKey)
    return () => {
      window.removeEventListener("mousedown", handlePointer)
      window.removeEventListener("keydown", handleKey)
    }
  }, [open])

  const applyCustom = () => {
    const from = fromDateInput(fromInput)
    const to = fromDateInput(toInput)
    if (!from || !to) {
      setError("Pick both a start and end date")
      return
    }
    if (from.getTime() > to.getTime()) {
      setError("Start date must be before the end date")
      return
    }
    onChange(customRange(from, to))
    setOpen(false)
  }

  const selectPreset = (preset: string) => {
    onChange(presetRange(preset))
    setOpen(false)
  }

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="h-8 gap-2 font-normal"
      >
        <Calendar className="size-3.5 text-muted-foreground" />
        <span className="max-w-52 truncate">{describeRange(value)}</span>
        <ChevronDown className="size-3.5 text-muted-foreground" />
      </Button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose time range"
          className={cn(
            "absolute z-50 mt-2 w-[21rem] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl",
            align === "right" ? "right-0" : "left-0"
          )}
        >
          <div className="grid grid-cols-2 gap-1">
            {TIME_RANGES.map((range) => {
              const active = value.preset === range.value
              return (
                <button
                  key={range.value}
                  type="button"
                  onClick={() => selectPreset(range.value)}
                  className={cn(
                    "flex h-8 items-center justify-between rounded-md px-2.5 text-xs transition-colors",
                    active
                      ? "bg-accent font-medium text-accent-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {range.label}
                  {active ? <Check className="size-3.5" /> : null}
                </button>
              )
            })}
          </div>

          <div className="my-3 h-px bg-border" />

          <p className="mb-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Calendar range
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">From</span>
              <Input
                type="date"
                value={fromInput}
                max={toInput || format(new Date(), "yyyy-MM-dd")}
                onChange={(event) => {
                  setFromInput(event.target.value)
                  setError(null)
                }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">To</span>
              <Input
                type="date"
                value={toInput}
                min={fromInput}
                max={format(new Date(), "yyyy-MM-dd")}
                onChange={(event) => {
                  setToInput(event.target.value)
                  setError(null)
                }}
              />
            </label>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              className="text-[11px] text-muted-foreground hover:text-foreground"
              onClick={() => {
                const to = new Date()
                setFromInput(format(subDays(to, 7), "yyyy-MM-dd"))
                setToInput(format(to, "yyyy-MM-dd"))
                setError(null)
              }}
            >
              Last 7 days
            </button>
            <Button size="sm" onClick={applyCustom}>
              Apply range
            </Button>
          </div>
          {error ? <p className="mt-2 text-[11px] text-destructive">{error}</p> : null}
          <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
            Custom ranges include the full selected days. All times are shown in your local timezone.
          </p>
        </div>
      ) : null}
    </div>
  )
}
