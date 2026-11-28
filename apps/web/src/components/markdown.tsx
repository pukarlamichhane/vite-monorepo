import * as React from "react"

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g
  const nodes: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null
  let index = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index))
    const token = match[0]
    const key = `${keyPrefix}-${index++}`
    if (token.startsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith("`")) {
      nodes.push(
        <code key={key} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
          {token.slice(1, -1)}
        </code>
      )
    } else if (token.startsWith("*")) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
      if (link) {
        const href = link[2] ?? ""
        const safe = /^https?:\/\//i.test(href) ? href : undefined
        nodes.push(
          safe ? (
            <a
              key={key}
              href={safe}
              target="_blank"
              rel="noreferrer"
              className="text-sky-600 underline underline-offset-2 hover:text-sky-500 dark:text-sky-400"
            >
              {link[1]}
            </a>
          ) : (
            <span key={key}>{link[1]}</span>
          )
        )
      } else {
        nodes.push(token)
      }
    }
    lastIndex = match.index + token.length
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex))
  return nodes
}

function isBlockStart(line: string): boolean {
  return (
    /^#{1,4}\s/.test(line) ||
    /^```/.test(line) ||
    /^[-*]\s/.test(line) ||
    /^\d+\.\s/.test(line) ||
    /^>\s?/.test(line) ||
    /^---+$/.test(line)
  )
}

export function Markdown({ content, className }: { content: string; className?: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n")
  const blocks: React.ReactNode[] = []
  let index = 0
  let key = 0

  while (index < lines.length) {
    const line = lines[index] ?? ""

    if (line.trim() === "") {
      index += 1
      continue
    }

    if (line.startsWith("```")) {
      const language = line.slice(3).trim()
      const code: string[] = []
      index += 1
      while (index < lines.length && !lines[index]?.startsWith("```")) {
        code.push(lines[index] ?? "")
        index += 1
      }
      index += 1
      blocks.push(
        <pre
          key={`code-${key++}`}
          className="overflow-x-auto rounded-lg border border-border bg-muted/50 p-3 text-xs leading-relaxed"
        >
          <code className="font-mono" data-language={language || undefined}>
            {code.join("\n")}
          </code>
        </pre>
      )
      continue
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line)
    if (heading) {
      const level = heading[1]?.length ?? 1
      const text = heading[2] ?? ""
      const sizes = ["text-xl", "text-lg", "text-base", "text-sm"]
      blocks.push(
        React.createElement(
          `h${level}`,
          {
            key: `heading-${key++}`,
            className: `font-semibold tracking-tight text-foreground ${sizes[level - 1] ?? "text-sm"}`,
          },
          renderInline(text, `h-${key}`)
        )
      )
      index += 1
      continue
    }

    if (/^[-*]\s/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^[-*]\s/.test(lines[index] ?? "")) {
        items.push((lines[index] ?? "").replace(/^[-*]\s/, ""))
        index += 1
      }
      blocks.push(
        <ul key={`ul-${key++}`} className="list-disc space-y-1 pl-5">
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `li-${key}-${itemIndex}`)}</li>
          ))}
        </ul>
      )
      continue
    }

    if (/^\d+\.\s/.test(line)) {
      const items: string[] = []
      while (index < lines.length && /^\d+\.\s/.test(lines[index] ?? "")) {
        items.push((lines[index] ?? "").replace(/^\d+\.\s/, ""))
        index += 1
      }
      blocks.push(
        <ol key={`ol-${key++}`} className="list-decimal space-y-1 pl-5">
          {items.map((item, itemIndex) => (
            <li key={itemIndex}>{renderInline(item, `oli-${key}-${itemIndex}`)}</li>
          ))}
        </ol>
      )
      continue
    }

    if (/^>\s?/.test(line)) {
      const quote: string[] = []
      while (index < lines.length && /^>\s?/.test(lines[index] ?? "")) {
        quote.push((lines[index] ?? "").replace(/^>\s?/, ""))
        index += 1
      }
      blocks.push(
        <blockquote
          key={`quote-${key++}`}
          className="border-l-2 border-border pl-3 text-muted-foreground italic"
        >
          {renderInline(quote.join(" "), `q-${key}`)}
        </blockquote>
      )
      continue
    }

    if (/^---+$/.test(line)) {
      blocks.push(<hr key={`hr-${key++}`} className="border-border" />)
      index += 1
      continue
    }

    const paragraph: string[] = []
    while (index < lines.length) {
      const current = lines[index] ?? ""
      if (current.trim() === "" || isBlockStart(current)) break
      paragraph.push(current.trim())
      index += 1
    }
    blocks.push(<p key={`p-${key++}`}>{renderInline(paragraph.join(" "), `p-${key}`)}</p>)
  }

  return (
    <div className={className ?? "space-y-3 text-sm leading-relaxed text-muted-foreground"}>
      {blocks.length > 0 ? blocks : <p className="text-muted-foreground">Nothing to display yet.</p>}
    </div>
  )
}
