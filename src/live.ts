import { Decoration, EditorView, ViewPlugin, WidgetType, type ViewUpdate } from '@codemirror/view'
import { EditorState, StateEffect, StateField, type Range } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { setImage, tableHtml, typeset } from './render'
import type { Note } from './files'

type Kind = 'task' | 'bullet' | 'rule' | 'image' | 'table' | 'math'

class Preview extends WidgetType {
  constructor(readonly kind: Kind, readonly text: string, readonly note: Note, readonly extra = '') {
    super()
  }

  eq(other: Preview) {
    return this.kind === other.kind && this.text === other.text && this.extra === other.extra && this.note === other.note
  }

  toDOM(view: EditorView) {
    const root = document.createElement('span')
    root.className = 'preview-' + this.kind
    if (this.kind === 'task') {
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.checked = this.text.toLowerCase() === '[x]'
      input.setAttribute('aria-label', input.checked ? '标记为未完成' : '标记为已完成')
      input.onmousedown = e => e.preventDefault()
      input.onchange = () => {
        const pos = view.posAtDOM(root)
        view.dispatch({ changes: { from: pos + 1, to: pos + 2, insert: input.checked ? 'x' : ' ' }, userEvent: 'input' })
      }
      root.append(input)
    } else if (this.kind === 'bullet') {
      root.textContent = '•'
    } else if (this.kind === 'rule') {
      root.append(document.createElement('hr'))
    } else if (this.kind === 'image') {
      const img = document.createElement('img')
      img.alt = this.extra
      img.onload = () => view.requestMeasure()
      root.append(img)
      void setImage(img, this.text, this.note)
    } else if (this.kind === 'math') {
      const display = this.text.startsWith('$$')
      const len = display ? 2 : 1
      root.textContent = this.text.slice(len, -len)
      if (display) root.classList.add('display')
      void typeset(root).then(() => view.requestMeasure())
    } else {
      root.innerHTML = tableHtml(this.text)
      root.querySelectorAll<HTMLImageElement>('img').forEach(img => void setImage(img, img.dataset.path!, this.note))
      root.querySelectorAll<HTMLElement>('.tex').forEach(el => void typeset(el))
    }
    if (this.kind !== 'task') {
      root.title = '点击编辑'
      root.onmousedown = e => {
        e.preventDefault()
        const at = view.posAtDOM(root)
        view.dispatch({ selection: { anchor: at } })
        view.focus()
      }
    }
    return root
  }
}

const focus = StateEffect.define<boolean>()
const focused = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(focus)) return effect.value
    return value
  }
})
export const trackFocus = [focused, EditorView.focusChangeEffect.of((_s, value) => focus.of(value))]
export const syncFocus = (view: EditorView) => {
  if (view.state.field(focused) !== view.hasFocus) view.dispatch({ effects: focus.of(view.hasFocus) })
}

function activeLine(state: EditorState) {
  return state.field(focused) ? state.doc.lineAt(state.selection.main.head).from : -1
}

function build(state: EditorState, note: Note, start: number, end: number) {
  const { doc } = state
  const cursor = activeLine(state)
  const ranges: Range<Decoration>[] = []
  const lineClass = (pos: number, name: string) => {
    ranges.push(Decoration.line({ class: name }).range(doc.lineAt(pos).from))
  }
  const mark = (from: number, to: number, name: string, attributes?: Record<string, string>) => {
    if (to > from) ranges.push(Decoration.mark({ class: name, attributes }).range(from, to))
  }
  const hide = (from: number, to: number, widget?: Preview) => {
    if (to > from) ranges.push(Decoration.replace({ widget }).range(from, to))
  }
  const token = (from: number, to: number, show: boolean) => show ? mark(from, to, 'token') : hide(from, to)
  const blocks = new Set<number>()
  const tree = syntaxTree(state)
  tree.iterate({
    from: doc.line(start).from, to: doc.line(end).to,
    enter(ref) {
      const { name, from, to } = ref
      if (name === 'Document') return
      const first = doc.lineAt(from)
      const here = cursor >= first.from && cursor <= to
      const raw = () => doc.sliceString(from, to)
      const nextSpace = () => to < first.to && doc.sliceString(to, to + 1) === ' ' ? to + 1 : to
      if (/^(ATX|Setext)Heading/.test(name)) {
        lineClass(from, 'heading h' + name.slice(-1))
      } else if (name === 'HeaderMark') {
        token(from, nextSpace(), here)
      } else if (name === 'Blockquote') {
        const last = Math.min(end, doc.lineAt(to).number)
        for (let i = Math.max(start, first.number); i <= last; i++) lineClass(doc.line(i).from, 'quoted')
      } else if (name === 'QuoteMark') {
        token(from, nextSpace(), here)
      } else if (name === 'ListMark') {
        lineClass(from, 'list-row')
        if (here) mark(from, to, 'token')
        else if (ref.node.nextSibling?.name === 'Task') hide(from, nextSpace())
        else if (raw().length === 1) hide(from, to, new Preview('bullet', '', note))
        else mark(from, to, 'ordered')
      } else if (name === 'TaskMarker') {
        if (here) mark(from, to, 'token')
        else hide(from, to, new Preview('task', raw(), note))
        if (!here && raw().toLowerCase() === '[x]') mark(to, first.to, 'done')
      } else if (name === 'HorizontalRule') {
        if (!here) hide(from, to, new Preview('rule', '', note))
      } else if (name === 'FencedCode' || name === 'CodeBlock' || (name === 'Table' && here)) {
        const last = doc.lineAt(to)
        for (let i = Math.max(start, first.number); i <= Math.min(last.number, end); i++) {
          const line = doc.line(i)
          blocks.add(i)
          lineClass(line.from, 'code-line' + (i === first.number ? ' start' : '') + (i === last.number ? ' end' : ''))
          if (name === 'FencedCode' && (i === first.number || i === last.number) && /^\s*(```|~~~)/.test(line.text)) {
            lineClass(line.from, 'fence-line')
            if (!here) hide(line.from, line.to)
          }
        }
        return false
      } else if (name === 'Table') {
        hide(from, to, new Preview('table', raw(), note))
        return false
      } else if (name === 'Math') {
        if (!here) hide(from, to, new Preview('math', raw(), note))
        else mark(from, to, 'token')
        return false
      } else if (name === 'Image' || name === 'Link') {
        const url = ref.node.getChild('URL')
        if (!url) return
        const href = doc.sliceString(url.from, url.to)
        if (name === 'Image') {
          const widget = new Preview('image', href, note, raw().slice(2, raw().indexOf(']')))
          if (first.from === from && first.to === to) lineClass(from, 'image-row')
          if (here) {
            ranges.push(Decoration.widget({ widget, side: -1 }).range(from))
            mark(from, to, 'token image-markup')
          } else hide(from, to, widget)
          return false
        }
        const end = ref.node.getChildren('LinkMark')[1]
        if (end) {
          token(from, from + 1, here)
          mark(from + 1, end.from, 'inline-link', { 'data-href': href, title: 'Ctrl + 点击打开链接' })
          token(end.from, to, here)
        }
        return false
      } else if (name === 'StrongEmphasis' || name === 'Emphasis' || name === 'Strikethrough' || name === 'InlineCode') {
        mark(from, to, name)
      } else if (name === 'EmphasisMark' || name === 'StrikethroughMark' || name === 'CodeMark') {
        token(from, to, here)
      }
    }
  })
  for (let i = start; i <= end; i++) {
    const line = doc.line(i)
    if (!line.length && !blocks.has(i) && line.from !== cursor && doc.length) lineClass(line.from, 'spacer')
  }
  return Decoration.set(ranges, true)
}

export function livePreview(note: Note) {
  // Multiline replacements must be supplied as direct decorations. Keep them
  // in a state field and refresh the padded window after viewport changes.
  const move = StateEffect.define<{ first: number, last: number }>()
  function render(state: EditorState, first: number, last: number) {
    const start = Math.max(1, first - 120)
    const end = Math.min(state.doc.lines, last + 120)
    return { start, end, set: build(state, note, start, end) }
  }
  const decorations = StateField.define<ReturnType<typeof render>>({
    create: state => render(state, 1, 100),
    update(previous, tr) {
      for (const effect of tr.effects) {
        if (effect.is(move)) return render(tr.state, effect.value.first, effect.value.last)
      }
      if (tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state) || activeLine(tr.startState) !== activeLine(tr.state)) {
        const start = Math.min(previous.start, tr.newDoc.lines)
        const end = Math.min(previous.end, tr.newDoc.lines)
        return { start, end, set: build(tr.state, note, start, end) }
      }
      return previous
    },
    provide: field => EditorView.decorations.from(field, value => value.set)
  })
  const viewport = ViewPlugin.define(view => {
    let frame = 0
    function check() {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const range = view.state.field(decorations, false)
        if (!range) return
        const { doc } = view.state
        const first = doc.lineAt(view.viewport.from).number
        const last = doc.lineAt(view.viewport.to).number
        if ((range.start > 1 && first < range.start + 40) ||
            (range.end < doc.lines && last > range.end - 40)) {
          view.dispatch({ effects: move.of({ first, last }) })
        }
      })
    }
    check()
    return {
      update(update: ViewUpdate) { if (update.viewportChanged || update.docChanged) check() },
      destroy() { cancelAnimationFrame(frame) }
    }
  })
  return [
    decorations, viewport, EditorView.editorAttributes.of({ class: 'live' })
  ]
}
