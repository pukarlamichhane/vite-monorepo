import type { Response } from "express"

type Listener = (event: string, data: unknown) => void

const listeners = new Map<string, Set<Listener>>()

export function subscribeExecution(executionId: string, listener: Listener): () => void {
  let set = listeners.get(executionId)
  if (!set) {
    set = new Set()
    listeners.set(executionId, set)
  }
  set.add(listener)
  return () => {
    set?.delete(listener)
    if (set && set.size === 0) listeners.delete(executionId)
  }
}

export function publishExecution(executionId: string, event: string, data: unknown): void {
  const set = listeners.get(executionId)
  if (!set) return
  for (const listener of set) {
    try {
      listener(event, data)
    } catch {
      // a broken SSE client must not interrupt execution
    }
  }
}

export function openExecutionStream(res: Response, executionId: string): () => void {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  })
  res.write(`event: stream.open\ndata: ${JSON.stringify({ executionId })}\n\n`)

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n")
  }, 15_000)

  const unsubscribe = subscribeExecution(executionId, (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
  })

  return () => {
    clearInterval(heartbeat)
    unsubscribe()
    res.end()
  }
}
