import * as React from "react"
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react"

type ToastVariant = "success" | "error" | "info"

interface ToastItem {
  id: number
  title: string
  description?: string
  variant: ToastVariant
}

interface ToastOptions {
  description?: string
  duration?: number
}

interface ToastApi {
  success: (title: string, options?: ToastOptions) => void
  error: (title: string, options?: ToastOptions) => void
  info: (title: string, options?: ToastOptions) => void
}

const ToastContext = React.createContext<ToastApi | undefined>(undefined)

let nextId = 1

const STYLES: Record<ToastVariant, string> = {
  success: "border-emerald-500/40 text-emerald-500",
  error: "border-destructive/40 text-destructive",
  info: "border-sky-500/40 text-sky-500",
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([])

  const dismiss = React.useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id))
  }, [])

  const push = React.useCallback(
    (title: string, variant: ToastVariant, options?: ToastOptions) => {
      const id = nextId++
      setItems((current) => [...current.slice(-3), { id, title, variant, description: options?.description }])
      window.setTimeout(() => dismiss(id), options?.duration ?? 4500)
    },
    [dismiss]
  )

  const api = React.useMemo<ToastApi>(
    () => ({
      success: (title, options) => push(title, "success", options),
      error: (title, options) => push(title, "error", options),
      info: (title, options) => push(title, "info", options),
    }),
    [push]
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-[100] flex w-80 flex-col gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg ${STYLES[item.variant]}`}
          >
            <span className="mt-0.5">
              {item.variant === "success" ? (
                <CheckCircle2 className="size-4" />
              ) : item.variant === "error" ? (
                <AlertCircle className="size-4" />
              ) : (
                <Info className="size-4" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">{item.title}</p>
              {item.description ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
              ) : null}
            </div>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastApi {
  const context = React.useContext(ToastContext)
  if (!context) throw new Error("useToast must be used within ToastProvider")
  return context
}
