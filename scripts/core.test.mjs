import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
after(() => server.close())
const { editorState, outline, appearance, presentation, countWords } = await server.ssrLoadModule('/src/editor.ts')
const { note, fileNote, formatName } = await server.ssrLoadModule('/src/files.ts')
const { tableHtml } = await server.ssrLoadModule('/src/render.ts')
const { format } = await server.ssrLoadModule('/src/format.ts')

test('switching views retains the exact source and cursor', () => {
  const text = '# 散记\n\n**粗体**和$y=x^2$\n\n- [x] 写完\n\n|a|b|\n|---|---|\n|1|2|'
  const doc = note('散记.md', text)
  let state = editorState(doc, false, () => {})
  state = state.update({ selection: { anchor: 4 } }).state
  for (const source of [true, false, true, false]) {
    state = state.update({ effects: presentation.reconfigure(appearance(doc, source)) }).state
    assert.equal(state.doc.toString(), text)
    assert.equal(state.selection.main.head, 4)
  }
})

test('outline skips fenced code and resolves formatted headings', () => {
  const text = '# 首页\n\n```python\n# 忽略\n```\n\n## **二级** [节](https://example.org)'
  const state = editorState(note('x.md', text), false, () => {})
  assert.deepEqual(outline(state).map(x => [x.level, x.text]), [[1, '首页'], [2, '二级 节']])
})

test('selection formatting can be toggled without eating surrounding text', () => {
  const editor = {
    state: editorState(note('x.md', '测试中文段落'), false, () => {}),
    dispatch(tr) { this.state = this.state.update(tr).state },
    focus() {}
  }
  editor.dispatch({ selection: { anchor: 2, head: 4 } })
  format(editor, 'bold')
  assert.equal(editor.state.doc.toString(), '测试**中文**段落')
  format(editor, 'bold')
  assert.equal(editor.state.doc.toString(), '测试中文段落')
  format(editor, 'task')
  assert.equal(editor.state.doc.toString(), '- [ ] 测试中文段落')
  format(editor, 'task')
  assert.equal(editor.state.doc.toString(), '测试中文段落')
})

test('strict UTF-8, line endings, safe name and word counts', async () => {
  const doc = await fileNote(new File(['\uFEFF# 文稿\r\n'], 'x.md'))
  assert.equal(doc.text, '# 文稿\n')
  assert.ok(doc.bom && doc.crlf)
  await assert.rejects(fileNote(new File([Uint8Array.from([0xff])], 'x.md')), /UTF-8/)
  assert.equal(formatName('读书/摘录'), '读书_摘录.md')
  assert.equal(countWords('阅读 **Markdown** [链接](https://example.org)'), 5)
})

test('rendering escapes raw HTML and rejects executable links', () => {
  const html = tableHtml('<script>alert(1)</script>\n\n[bad](javascript:alert(1))\n\n![图](foo.png)')
  assert.ok(!/<script|href="javascript:/i.test(html))
  assert.match(html, /&lt;script&gt;/)
  assert.match(html, /data-path="foo.png"/)
})
