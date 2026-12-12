import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { EditorView, keymap, lineNumbers, placeholder, type ViewUpdate } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab, insertNewlineAndIndent } from '@codemirror/commands'
import { search, searchKeymap } from '@codemirror/search'
import { markdown, insertNewlineContinueMarkup } from '@codemirror/lang-markdown'
import { javascriptLanguage } from '@codemirror/lang-javascript'
import { pythonLanguage } from '@codemirror/lang-python'
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { Table, TaskList, Strikethrough, type MarkdownConfig } from '@lezer/markdown'
import { livePreview, trackFocus } from './live'
import type { Note } from './files'
import { formula } from './render'

const math: MarkdownConfig = {
  defineNodes: ['Math'],
  parseInline: [{
    name: 'Math',
    parse(cx, next, pos) {
      if (next !== 36) return -1
      const hit = formula.exec(cx.slice(pos, cx.end))
      return hit ? cx.addElement(cx.elt('Math', pos, pos + hit[0].length)) : -1
    }
  }]
}

const language = markdown({
  extensions: [Table, TaskList, Strikethrough, math],
  codeLanguages(name) {
    if (/^(javascript|typescript|js|ts)$/i.test(name)) return javascriptLanguage
    if (/^(python|py)$/i.test(name)) return pythonLanguage
    return null
  },
  completeHTMLTags: false
})

const highlighter = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword], class: 'syntax-keyword' },
  { tag: [tags.string, tags.regexp], class: 'syntax-string' },
  { tag: [tags.number, tags.bool, tags.function(tags.variableName)], class: 'syntax-number' },
  { tag: [tags.comment, tags.processingInstruction], class: 'syntax-comment' },
  { tag: [tags.heading], class: 'syntax-title' },
  { tag: [tags.url, tags.link], class: 'syntax-url' }
])
const phrases = EditorState.phrases.of({
  Find: '查找', Replace: '替换为', next: '下一个', previous: '上一个', all: '全选',
  'match case': '区分大小写', regexp: '正则表达式', 'by word': '全字匹配',
  replace: '替换', 'replace all': '全部替换', close: '关闭', 'Go to line': '跳转到行', go: '跳转'
})

export const presentation = new Compartment()
function finishInline(view: EditorView) {
  const { doc, selection } = view.state
  const { head, empty } = selection.main
  if (!empty || !view.dom.classList.contains('live')) return false
  const line = doc.lineAt(head)
  if (!/^(\*{1,3}|~~|`{1,2}|\$)$/.test(doc.sliceString(head, line.to))) return false
  const node = syntaxTree(view.state).resolveInner(head, 1)
  if (!['EmphasisMark','StrikethroughMark','CodeMark','Math'].includes(node.name)) return false
  view.dispatch({ selection: { anchor: line.to } })
  return insertNewlineContinueMarkup(view) || insertNewlineAndIndent(view)
}
export function appearance(note: Note, source: boolean): Extension {
  return source ? [lineNumbers(), EditorView.editorAttributes.of({ class: 'source' })] : livePreview(note)
}

export function editorState(file: Note, source: boolean, onChange: (update: ViewUpdate) => void) {
  return EditorState.create({
    doc: file.text,
    extensions: [
      history(), trackFocus, keymap.of([{ key: 'Enter', run: finishInline }]), language, phrases, search({ top: true }),
      keymap.of([...historyKeymap, ...searchKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.lineWrapping, EditorView.contentAttributes.of({ 'aria-label': 'Markdown 正文', spellcheck: 'false' }),
      placeholder('从这里开始写作…'), syntaxHighlighting(highlighter),
      presentation.of(appearance(file, source)),
      EditorView.updateListener.of(onChange)
    ]
  })
}

export function outline(state: EditorState) {
  const headings: { level: number, text: string, pos: number }[] = []
  syntaxTree(state).iterate({
    enter({ name, from, to }) {
      if (name === 'FencedCode' || name === 'CodeBlock') return false
      if (!/^(ATX|Setext)Heading/.test(name)) return
      const text = state.sliceDoc(from, to).split('\n')[0].replace(/^#+\s*|\s+#+$/g, '')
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
