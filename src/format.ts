import type { EditorView } from '@codemirror/view'
import { EditorSelection } from '@codemirror/state'

export const wrappers: Record<string, string> = { bold: '**', italic: '*', strike: '~~', code: '`', math: '$' }
const prefixes: Record<string, string> = { p: '', quote: '> ', task: '- [ ] ', ul: '- ', ol: '1. ' }
const linePrefix = /^(\s*)(#{1,6}\s+|>\s?|[-+*]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/

export function replace(view: EditorView, from: number, to: number, text: string, start = text.length, end = start) {
  view.dispatch({
    changes: { from, to, insert: text },
    selection: EditorSelection.range(from + start, from + end),
    userEvent: 'input', scrollIntoView: true
  })
  view.focus()
}

export function format(view: EditorView, id: string) {
  const { doc, selection } = view.state
  const { from, to } = selection.main
  const selected = doc.sliceString(from, to)
  const wrap = wrappers[id]
  if (wrap) {
    const len = wrap.length
    if (from >= len && doc.sliceString(from - len, from) === wrap && doc.sliceString(to, to + len) === wrap) {
      replace(view, from - len, to + len, selected, 0, selected.length)
    } else if (selected.length >= 2 * len && selected.startsWith(wrap) && selected.endsWith(wrap)) {
      replace(view, from, to, selected.slice(len, -len), 0, selected.length - 2 * len)
    } else {
      const word = selected || ({ bold: '粗体', italic: '斜体', strike: '删除线', code: '代码', math: 'E=mc^2' }[id]!)
      replace(view, from, to, wrap + word + wrap, len, len + word.length)
    }
    return
  }
  if (id === 'table' || id === 'fence' || id === 'rule') {
    const body = id === 'table' ? '| 项目 | 内容 |\n| --- | --- |\n| 示例 | 说明 |'
      : id === 'fence' ? '```\n' + (selected || '代码') + '\n```' : '---'
    const prefix = doc.lineAt(from).from < from ? '\n\n' : ''
    const text = prefix + body + '\n\n'
    const start = prefix.length + (id === 'table' ? 2 : 4)
    if (id === 'rule') replace(view, from, to, text)
    else replace(view, from, to, text, start, start + (id === 'fence' && selected ? selected.length : 2))
    return
  }
  if (!(id in prefixes) && !/^h[1-6]$/.test(id)) return
  const first = doc.lineAt(from)
  const last = doc.lineAt(to > from && doc.lineAt(to).from === to ? to - 1 : to)
  const lines = doc.sliceString(first.from, last.to).split('\n')
  const marker = prefixes[id] ?? '#'.repeat(Number(id[1])) + ' '
  const toggle = marker && lines.every(line => {
    const current = line.match(linePrefix)?.[2]
    return id === 'ol' ? /^\d+[.)] /.test(current ?? '') : current === marker
  })
  const output = lines.map((line, i) => {
    // Applying the task format must never reset a completed item.
    if (id === 'task' && /^\s*[-+*]\s+\[[xX]\]\s+/.test(line)) return line
    const plain = line.replace(linePrefix, '$1')
    const prefix = toggle ? '' : id === 'ol' ? (i + 1) + '. ' : marker
    return plain.replace(/^(\s*)/, '$1' + prefix)
  }).join('\n')
  const pos = Math.max(0, from - first.from + output.length - lines[0].length)
  if (from === to) replace(view, first.from, last.to, output, pos)
  else replace(view, first.from, last.to, output, 0, output.length)
}
