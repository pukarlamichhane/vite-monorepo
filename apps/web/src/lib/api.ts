const TOKEN_KEY = "loglens.token"

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

export class ApiError extends Error {
  readonly status: number
  readonly code?: string

  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
    this.code = code
  }
}

interface ApiOptions {
  method?: string
  body?: unknown
  query?: Record<string, string | number | undefined>
  signal?: AbortSignal
}

function buildUrl(path: string, query?: ApiOptions["query"]): string {
  const url = new URL(`/api/v1${path}`, window.location.origin)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") url.searchParams.set(key, String(value))
    }
  }
  return url.pathname + url.search
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers = new Headers()
  const token = getToken()
  if (token) headers.set("Authorization", `Bearer ${token}`)
  if (options.body !== undefined) headers.set("Content-Type", "application/json")

  const response = await fetch(buildUrl(path, options.query), {
    method: options.method ?? (options.body === undefined ? "GET" : "POST"),
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  })

  if (response.status === 401 && path !== "/auth/login") {
    setToken(null)
    window.dispatchEvent(new Event("loglens:auth-expired"))
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`
    let code: string | undefined
    try {
      const payload = (await response.json()) as { error?: { message?: string; code?: string } }
      if (payload.error?.message) message = payload.error.message
      code = payload.error?.code
    } catch {
      // non-JSON error body
    }
    throw new ApiError(message, response.status, code)
  }

  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export function apiGet<T>(path: string, query?: ApiOptions["query"]): Promise<T> {
  return api<T>(path, { query })
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return api<T>(path, { method: "POST", body })
}

export function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return api<T>(path, { method: "PUT", body })
}

export function apiDelete<T>(path: string): Promise<T> {
  return api<T>(path, { method: "DELETE" })
}

export async function downloadExport(path: string, fallbackName: string): Promise<void> {
  const token = getToken()
  const response = await fetch(buildUrl(path), {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!response.ok) {
    let message = `Export failed (${response.status})`
    try {
      const payload = (await response.json()) as { error?: { message?: string } }
      if (payload.error?.message) message = payload.error.message
    } catch {
      // ignore
    }
    throw new ApiError(message, response.status)
  }
  const blob = await response.blob()
  const disposition = response.headers.get("Content-Disposition") ?? ""
  const match = /filename="?([^";]+)"?/.exec(disposition)
  const filename = match?.[1] ?? fallbackName
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
