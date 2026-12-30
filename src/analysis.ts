import { parser as commonmark, Table, TaskList, Strikethrough } from '@lezer/markdown'

const parser = commonmark.configure([Table, TaskList, Strikethrough])

export function outlineText(source: string, tree = parser.parse(source)) {
  const headings: { level: number, text: string, pos: number }[] = []
  tree.iterate({
    enter({ name, from, to }) {
      if (name === 'FencedCode' || name === 'CodeBlock') return false
      if (!/^(ATX|Setext)Heading/.test(name)) return
      const text = source.slice(from, to).split('\n')[0].replace(/^#+\s*|\s+#+$/g, '')
        .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1').replace(/[*`~]/g, '')
      headings.push({ level: Number(name.slice(-1)), text: text || '无标题', pos: from })
    }
  })
  return headings
}

export function countWords(text: string) {
  return text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*[-*+]\s+\[[ xX]\]/gm, '')
    .match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{Script=Latin}\p{N}]+|\p{L}/gu)?.length ?? 0
}

export function analyze(text: string) {
  return { headings: outlineText(text), words: countWords(text) }
}

export function literalMatch(text: string, query: string) {
  if (!query) return
  const found = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu').exec(text)
  if (found) return { from: found.index, to: found.index + found[0].length }
}
