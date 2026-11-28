import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto"

export function createWebhookSecret(): string {
  return `whsec_${createHash("sha256").update(randomUUID()).digest("hex").slice(0, 40)}`
}

export function signWebhook(secret: string, body: string): string {
  return `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`
}

export function verifyWebhookSignature(secret: string, body: string, signature: string): boolean {
  const expected = signWebhook(secret, body)
  const left = Buffer.from(expected)
  const right = Buffer.from(signature)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}
