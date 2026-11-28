import { badRequest } from "../lib/errors.js"
import { chooseBucketSeconds } from "../lib/time.js"
import { ParamCollector, dimensionSql, escapeLike, fieldSql, FILTERABLE_FIELDS } from "./fields.js"

interface TermNode {
  type: "term"
  field?: string
  value: string
}

interface BinaryNode {
  type: "and" | "or"
  left: AstNode
  right: AstNode
}

interface NotNode {
  type: "not"
  node: AstNode
}

type AstNode = TermNode | BinaryNode | NotNode

type TokenKind = "term" | "and" | "or" | "not" | "lparen" | "rparen"

interface Token {
  kind: TokenKind
  value?: string
}

const MAX_QUERY_LENGTH = 2000
const MAX_TOKENS = 200

function tokenize(input: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < input.length) {
    const ch = input[i]
    if (/\s/.test(ch)) {
      i += 1
      continue
    }
    if (ch === "(") {
      tokens.push({ kind: "lparen" })
      i += 1
      continue
    }
    if (ch === ")") {
      tokens.push({ kind: "rparen" })
      i += 1
      continue
    }
    let raw = ""
    while (i < input.length && !/\s/.test(input[i])) {
      const current = input[i]
      if (current === "(" || current === ")") break
      if (current === '"' || current === "'") {
        const quote = current
        raw += current
        i += 1
        while (i < input.length && input[i] !== quote) {
          if (input[i] === "\\" && i + 1 < input.length) {
            raw += input[i + 1]
            i += 2
          } else {
            raw += input[i]
            i += 1
          }
        }
        if (i < input.length) {
          raw += input[i]
          i += 1
        }
      } else {
        raw += current
        i += 1
      }
    }
    if (raw.length === 0) continue
    const lower = raw.toLowerCase()
    if (lower === "and") tokens.push({ kind: "and" })
    else if (lower === "or") tokens.push({ kind: "or" })
    else if (lower === "not") tokens.push({ kind: "not" })
    else tokens.push({ kind: "term", value: raw })
    if (tokens.length > MAX_TOKENS) throw badRequest("Query is too complex")
  }
  return tokens
}

function unquote(value: string): string {
  if (value.length >= 2) {
    const first = value[0]
    const last = value[value.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return value.slice(1, -1)
    }
  }
  return value
}

function splitTerm(raw: string): TermNode {
  let quote: string | null = null
  let separator = -1
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (quote) {
      if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === ":") {
      separator = i
      break
    }
  }
  if (separator > 0) {
    const field = raw.slice(0, separator)
    const value = unquote(raw.slice(separator + 1))
    if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(field)) {
      throw badRequest(`Invalid field in query: ${field}`)
    }
    return { type: "term", field, value }
  }
  return { type: "term", value: unquote(raw) }
}

class QueryParser {
  private position = 0
  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  parse(): AstNode | null {
    if (this.tokens.length === 0) return null
    const node = this.parseOr()
    if (this.position < this.tokens.length) {
      throw badRequest("Unexpected token in query")
    }
    return node
  }

  private peek(): Token | undefined {
    return this.tokens[this.position]
  }

  private parseOr(): AstNode {
    let node = this.parseAnd()
    while (this.peek()?.kind === "or") {
      this.position += 1
      node = { type: "or", left: node, right: this.parseAnd() }
    }
    return node
  }

  private parseAnd(): AstNode {
    let node = this.parseUnary()
    for (;;) {
      const token = this.peek()
      if (!token || token.kind === "or" || token.kind === "rparen") break
      if (token.kind === "and") this.position += 1
      node = { type: "and", left: node, right: this.parseUnary() }
    }
    return node
  }

  private parseUnary(): AstNode {
    if (this.peek()?.kind === "not") {
      this.position += 1
      return { type: "not", node: this.parseUnary() }
    }
    return this.parsePrimary()
  }

  private parsePrimary(): AstNode {
    const token = this.peek()
    if (!token) throw badRequest("Incomplete query")
    if (token.kind === "lparen") {
      this.position += 1
      const node = this.parseOr()
      if (this.peek()?.kind !== "rparen") throw badRequest("Missing closing parenthesis")
      this.position += 1
      return node
    }
    if (token.kind === "term" && token.value !== undefined) {
      this.position += 1
      return splitTerm(token.value)
    }
    throw badRequest("Unexpected token in query")
  }
}

function containsWildcard(value: string): boolean {
  return value.includes("*") || value.includes("?")
}

function wildcardPattern(value: string): string {
  return value
    .split("")
    .map((ch) => {
      if (ch === "*") return "%"
      if (ch === "?") return "_"
      if (ch === "%" || ch === "_" || ch === "\\") return `\\${ch}`
      return ch
    })
    .join("")
}

function compileTerm(node: TermNode, params: ParamCollector): string {
  const value = node.value.trim()
  if (value.length === 0 || value === "*") return "1 = 1"

  if (!node.field) {
    const pattern = `%${escapeLike(value)}%`
    const param = params.add(pattern)
    return `(message ILIKE ${param} OR source ILIKE ${param} OR service ILIKE ${param} OR \`user\` ILIKE ${param})`
  }

  if (node.field === "timestamp" || node.field === "tenant_id") {
    throw badRequest(`Field "${node.field}" cannot be used in a query expression`)
  }
  if (!FILTERABLE_FIELDS.has(node.field)) {
    throw badRequest(`Unknown or non-searchable field: ${node.field}`)
  }

  const expression = fieldSql(node.field, params)

  if (node.field === "message" || node.field.startsWith("attributes.")) {
    const pattern = containsWildcard(value)
      ? wildcardPattern(value)
      : `%${escapeLike(value)}%`
    return `${expression} ILIKE ${params.add(pattern)}`
  }

  if (node.field === "ip") {
    return `toString(ip) = ${params.add(value)}`
  }

  if (node.field === "duration_ms") {
    if (!/^\d+(\.\d+)?$/.test(value)) {
      throw badRequest("duration_ms expects a numeric value")
    }
    return `duration_ms = toFloat64(${params.add(value)})`
  }

  if (node.field === "level") {
    return `${expression} = ${params.add(value.toUpperCase())}`
  }

  return `${expression} = ${params.add(value)}`
}

function compileAst(node: AstNode, params: ParamCollector): string {
  switch (node.type) {
    case "term":
      return compileTerm(node, params)
    case "not":
      return `NOT (${compileAst(node.node, params)})`
    case "and":
      return `(${compileAst(node.left, params)} AND ${compileAst(node.right, params)})`
    case "or":
      return `(${compileAst(node.left, params)} OR ${compileAst(node.right, params)})`
  }
}

export interface LogFilters {
  level?: string[]
  source?: string[]
  service?: string[]
  event_type?: string[]
  user?: string[]
}

export interface LogWhereInput {
  tenant_id: string
  from: string
  to: string
  query?: string
  filters?: LogFilters
}

export interface BuiltWhere {
  where: string
  params: Record<string, string | number>
}

const FILTER_KEYS = ["level", "source", "service", "event_type", "user"] as const

export function buildLogWhere(input: LogWhereInput): BuiltWhere {
  const params = new ParamCollector()
  const clauses: string[] = [
    `tenant_id = ${params.add(input.tenant_id)}`,
    `logs.timestamp >= parseDateTime64BestEffort(${params.add(input.from)}, 3)`,
    `logs.timestamp <= parseDateTime64BestEffort(${params.add(input.to)}, 3)`,
  ]

  const queryText = input.query?.trim() ?? ""
  if (queryText.length > MAX_QUERY_LENGTH) {
    throw badRequest(`Query cannot exceed ${MAX_QUERY_LENGTH} characters`)
  }
  if (queryText.length > 0) {
    const ast = new QueryParser(tokenize(queryText)).parse()
    if (ast) clauses.push(compileAst(ast, params))
  }

  if (input.filters) {
    for (const key of FILTER_KEYS) {
      const values = input.filters[key]
      if (!values || values.length === 0) continue
      if (values.length > 50) throw badRequest("Too many filter values")
      const expression = fieldSql(key, params)
      const placeholders = values.map((value) =>
        params.add(key === "level" ? value.toUpperCase() : value)
      )
      clauses.push(`${expression} IN (${placeholders.join(", ")})`)
    }
  }

  return { where: clauses.join(" AND "), params: params.values }
}

export const SEARCH_COLUMNS = `
  formatDateTime(timestamp, '%Y-%m-%dT%H:%i:%s.%fZ', 'UTC') AS timestamp,
  tenant_id,
  source,
  service,
  level,
  message,
  event_type,
  \`user\` AS user,
  toString(ip) AS ip,
  duration_ms,
  attributes
`

export function histogramBucketSeconds(fromMs: number, toMs: number): number {
  return chooseBucketSeconds(fromMs, toMs)
}

export const LOG_TABLE = "logs"

export { dimensionSql }
