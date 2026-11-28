import * as React from "react"
import { LayoutGrid, Table2 } from "lucide-react"

import { cn } from "@workspace/ui/lib/utils"

export type ListView = "grid" | "table"

export function useListView(storageKey: string) {
  const [view, setView] = React.useState<ListView>(() =>
    localStorage.getItem(storageKey) === "table" ? "table" : "grid"
  )

  const update = React.useCallback(
    (next: ListView) => {
      localStorage.setItem(storageKey, next)
      setView(next)
    },
    [storageKey]
  )

  return [view, update] as const
}

export function ViewToggle({
  value,
  onChange,
}: {
  value: ListView
  onChange: (view: ListView) => void
}) {
  const options = [
    { value: "grid" as const, label: "Card view", icon: LayoutGrid },
    { value: "table" as const, label: "Table view", icon: Table2 },
  ]

  return (
    <div
      role="group"
      aria-label="List view"
      className="inline-flex h-8 items-center gap-0.5 rounded-md border border-border bg-background p-0.5"
    >
      {options.map((option) => {
        const Icon = option.icon
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={active}
            aria-label={option.label}
            title={option.label}
            className={cn(
              "flex h-7 w-7 items-center justify-center rounded transition-colors",
              active ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="size-3.5" />
          </button>
        )
      })}
    </div>
  )
}
