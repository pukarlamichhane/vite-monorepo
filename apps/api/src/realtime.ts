import type { Server as HttpServer } from "node:http"
import { Server } from "socket.io"

import { verifyToken } from "./auth/tokens.js"
import { config } from "./config.js"
import type { LogRecord } from "./types.js"

interface SocketData {
  tenant_id: string
  user_id: string
}

let io: Server | null = null

export function initRealtime(server: HttpServer): Server {
  io = new Server(server, {
    cors: { origin: config.corsOrigin },
    path: "/socket.io",
  })

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token
    if (typeof token !== "string" || token.length === 0) {
      next(new Error("Unauthorized"))
      return
    }
    try {
      const payload = verifyToken(token)
      const data = socket.data as SocketData
      data.tenant_id = payload.tenant_id
      data.user_id = payload.sub
      next()
    } catch {
      next(new Error("Unauthorized"))
    }
  })

  io.on("connection", (socket) => {
    const data = socket.data as SocketData
    socket.join(`tenant:${data.tenant_id}`)
    socket.emit("connected", {
      tenant_id: data.tenant_id,
      server_time: new Date().toISOString(),
    })
  })

  return io
}

export function emitLogs(tenantId: string, logs: LogRecord[]): void {
  io?.to(`tenant:${tenantId}`).emit("logs", logs)
}

export function realtimeClientCount(): number {
  return io?.engine?.clientsCount ?? 0
}
