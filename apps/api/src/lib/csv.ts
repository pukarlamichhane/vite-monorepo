export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return ""
    const text = typeof value === "object" ? JSON.stringify(value) : String(value)
    if (/[",\n\r]/.test(text)) {
      return `"${text.replaceAll('"', '""')}"`
    }
    return text
  }
  const header = columns.join(",")
  const lines = rows.map((row) => columns.map((column) => escape(row[column])).join(","))
  return [header, ...lines].join("\r\n")
}
