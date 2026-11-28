import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto"

import { config } from "../config.js"

const key = createHash("sha256").update(config.secretsKey).digest()

export function encryptSecrets(values: Record<string, string>): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  const payload = Buffer.from(JSON.stringify(values), "utf8")
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()])
  const tag = cipher.getAuthTag()
  return [iv, tag, encrypted].map((part) => part.toString("base64")).join(".")
}

export function decryptSecrets(value: string): Record<string, string> {
  try {
    const [ivRaw, tagRaw, dataRaw] = value.split(".")
    if (!ivRaw || !tagRaw || !dataRaw) return {}
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivRaw, "base64"))
    decipher.setAuthTag(Buffer.from(tagRaw, "base64"))
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataRaw, "base64")),
      decipher.final(),
    ])
    return JSON.parse(decrypted.toString("utf8")) as Record<string, string>
  } catch {
    return {}
  }
}
