import './style.css'
import './writing.css'
import './article.css'
import { EditorView, type ViewUpdate } from '@codemirror/view'
import type { EditorState } from '@codemirror/state'
import { undo, redo, undoDepth, redoDepth } from '@codemirror/commands'
import { openSearchPanel, SearchQuery, setSearchQuery } from '@codemirror/search'
import { analyze, literalMatch } from './analysis'
import { editorState, presentation, appearance, outline, countWords } from './editor'
import { $, mount, menuItem as item, cut, popup, hidePopup, dialog, field, toast, report } from './shell'
import { icon, escape } from './icons'
import { detach, exportHtml, fileNote, formatName, host, loadDrafts, native, note, openFile, removeDraft, saveDraft, waitForWrites, writeMarkdown, type Note } from './files'
import { renderArticle, buildHtml, dataUrl } from './render'
import { format, replace } from './format'
import { syncFocus } from './live'

mount()

const app = $('#app')
const dialogBox = $<HTMLDialogElement>('dialog')
const reader = $('#reader')
const article = $('article')
const mobile = matchMedia('(max-width: 860px)')
const prefs = {
  dark: false, sidebar: true, zoom: 100, width: 760, serif: false, spacing: 1.9,
  ...JSON.parse(localStorage.getItem('preferences') || '{}')
}
const tool = (action: string) => $<HTMLButtonElement>(`[data-action="${action}"]`)
let notes: Note[] = []
let current: Note
let view: EditorView
let source = false
let reading = false
let headings: ReturnType<typeof outline> = []
let words: number | undefined
let analysisId = 0
let analysisTimer = 0
let worker: Worker | undefined
let workerFailed = false
let savedRatio = 0
const sessions = new Map<string, { state: EditorState, scroll: number }>()
const pending = new Map<Note, number>()
const failed = new Set<Note>()
const saving = new Set<Note>()
let saveTimer = 0

function preferences() {
  document.documentElement.classList.toggle('dark', prefs.dark)
  document.documentElement.classList.toggle('serif', prefs.serif)
  if (!mobile.matches) app.classList.toggle('collapsed', !prefs.sidebar)
  document.documentElement.style.setProperty('--size', 17 * prefs.zoom / 100 + 'px')
  document.documentElement.style.setProperty('--width', prefs.width + 'px')
  document.documentElement.style.setProperty('--leading', String(prefs.spacing))
  tool('theme').innerHTML = icon(prefs.dark ? 'sun' : 'moon')
  tool('theme').title = prefs.dark ? '浅色模式' : '深色模式'
  tool('theme').setAttribute('aria-label', tool('theme').title)
  $('#zoom').innerHTML = prefs.zoom + '%' + icon('chevron-down')
  localStorage.setItem('preferences', JSON.stringify(prefs))
  view?.requestMeasure()
}
preferences()
mobile.addEventListener('change', () => {
  app.classList.remove('drawer')
  preferences()
})

function status() {
  const { modified, native, handle } = current
  const lost = failed.has(current)
  const progress = saveTimer || pending.has(current) || saving.has(current)
  const text = lost ? '草稿保存失败，请另存为' : progress ? '保存中…' :
    !modified && (native || handle) ? '已保存到文件' : '仅存本机草稿'
  $('#saved').innerHTML = icon(lost ? 'x' : progress ? 'dots' : 'circle-check') + text
  $('#saved').classList.toggle('warning', lost)
  $('#saved').title = '草稿自动保存在此设备，点击或按 Ctrl + S 保存到文件'
  $('#filename').innerHTML = icon('file-text') + '<span>' + escape(current.name) + '</span>'
  document.title = (modified ? '• ' : '') + current.name + ' · 墨页'
}

async function persist(doc: Note) {
  pending.set(doc, (pending.get(doc) ?? 0) + 1)
  if (doc === current) status()
  try {
    const fork = await saveDraft(doc)
    failed.delete(doc)
    if (fork) {
      const session = sessions.get(fork.previousId)
      if (session && doc !== current) sessions.set(doc.id, session)
      sessions.delete(fork.previousId)
      if (fork.remote) notes.push(fork.remote)
      if (doc === current) localStorage.setItem('active', doc.id)
      documentList()
      toast('另一窗口已修改或移除草稿，本次编辑已保留为「' + doc.name + '」。请另存为文件。', true)
    }
  } catch (error) {
    failed.add(doc)
    report(error)
  } finally {
    const left = pending.get(doc)! - 1
    if (left) pending.set(doc, left)
    else pending.delete(doc)
    if (doc === current) status()
  }
}

function flush() {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = 0
    void persist(current)
  }
}
function changed(update: ViewUpdate) {
  if (update.docChanged) {
    const first = !saveTimer
    current.text = update.state.doc.toString()
    current.modified = true
    clearTimeout(saveTimer)
    saveTimer = window.setTimeout(flush, 240)
    if (first) status()
    for (const h of headings) h.pos = update.changes.mapPos(h.pos)
    scheduleAnalysis(false)
  }
  if (update.docChanged || update.selectionSet) info()
}

function documentList() {
  $('#documents').innerHTML = notes.map(doc => `
    <div class="file${doc === current ? ' active' : ''}" data-id="${doc.id}">
      <button data-action="choose" title="${escape(doc.name)}">${icon('file-text')}<span>${escape(doc.name)}</span></button>
      <button data-action="docMenu" aria-label="文稿操作" title="文稿操作">${icon('dots')}</button>
    </div>`).join('')
  $('#documents .active').scrollIntoView({ block: 'nearest' })
}

function scheduleAnalysis(switched: boolean) {
  const id = ++analysisId
  clearTimeout(analysisTimer)
  const text = current.text
  if (text.length < 16000) {
    words = countWords(text)
    showOutline(outline(view.state))
    return
  }
  if (switched) {
    words = undefined
    headings = []
    $('#outline').innerHTML = '<small>正在生成大纲…</small>'
  }
  analysisTimer = window.setTimeout(() => {
    if (!workerFailed && !worker) {
      try {
        worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data }) => applyAnalysis(data.id, data)
        worker.onerror = () => {
          workerFailed = true
          worker?.terminate()
          worker = undefined
          applyAnalysis(analysisId, analyze(current.text))
        }
      } catch { workerFailed = true }
    }
    if (worker) worker.postMessage({ id, text })
    else applyAnalysis(id, analyze(text))
  }, switched ? 0 : 180)
}

function applyAnalysis(id: number, result: ReturnType<typeof analyze>) {
  if (id !== analysisId) return
  words = result.words
  showOutline(result.headings)
  scrollOutline()
  info()
}

function showOutline(next: typeof headings) {
  const previous = headings
  headings = next
  if ($('#outline button') && headings.length === previous.length &&
      headings.every((h,i) => previous[i].level === h.level && previous[i].text === h.text)) return
  $('#outline').innerHTML = headings.map((h, i) => `<button data-action="jump" data-index="${i}" style="padding-left:${14 + (h.level - 1) * 14}px" title="${escape(h.text)}">${escape(h.text)}</button>`).join('') || '<small>输入标题后会在这里显示</small>'
  highlight()
}

function highlight(index = 0) {
  if (!headings.length) return
  $('#outline .active')?.classList.remove('active')
  $('#outline').children[index]?.classList.add('active')
}

function scrollOutline() {
  if (!headings.length) return
  const scroller = reading ? reader : view.scrollDOM
  const end = scroller.scrollTop > 0 && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= 2
  let index = 0
  if (reading) {
    const limit = reader.getBoundingClientRect().top + 95
    article.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((h, i) => { if (h.getBoundingClientRect().top <= limit) index = i })
  } else {
    const pos = view.lineBlockAtHeight(Math.max(0, scroller.scrollTop + 55)).from
    index = headings.findLastIndex(h => h.pos <= pos)
  }
  highlight(end ? headings.length - 1 : Math.max(0, index))
}

function info() {
  const { doc, selection } = view.state
  const { from, to, head } = selection.main
  const line = doc.lineAt(head)
  const block = line.text.match(/^(#{1,6})\s+/)
  $('.heading-menu span').textContent = block ? '标题 ' + block[1].length : '正文'
  tool('undo').disabled = undoDepth(view.state) === 0
  tool('redo').disabled = redoDepth(view.state) === 0
  const selectionCount = !reading && from < to ? '选中 ' + countWords(doc.sliceString(from, to)) + ' / ' : ''
  $('#counter').textContent = selectionCount + (words ?? '…') + ' 字'
  $('#position').textContent = reading ? '阅读模式' : `行 ${line.number}，列 ${head - line.from + 1}`
  if (view.hasFocus) highlight(Math.max(0, headings.findLastIndex(h => h.pos <= head)))
}

function switchTo(doc: Note, focus = false) {
  if (current && current !== doc) {
    flush()
    view.contentDOM.blur()
    if (current.id !== doc.id) sessions.set(current.id, { state: view.state, scroll: view.scrollDOM.scrollTop })
  }
  const same = current === doc
  current = doc
  if (!same) {
    const cached = sessions.get(doc.id)
    const state = cached?.state || editorState(doc, source, changed)
    if (view) view.setState(state)
    else {
      view = new EditorView({ state, parent: $('#editor') })
      view.scrollDOM.addEventListener('scroll', scrollOutline)
    }
    if (cached) view.dispatch({ effects: presentation.reconfigure(appearance(doc, source)) })
    view.scrollDOM.scrollTop = cached?.scroll || 0
    if (reading) {
      reader.scrollTop = 0
      void renderArticle(article, current).catch(report)
    }
  }
  localStorage.setItem('active', doc.id)
  app.classList.remove('drawer')
  documentList()
  if (!same) scheduleAnalysis(true)
  scrollOutline()
  info()
  status()
  if (focus && !reading) view.focus()
  syncFocus(view)
}

function add(doc: Note, focus = true) {
  if (reading) mode('edit')
  notes.unshift(doc)
  switchTo(doc, focus)
  void persist(doc)
}

async function acceptFile(file: Note) {
  let previous = file.diskId ? notes.find(n => n.diskId === file.diskId) : undefined
  if (file.handle) {
    for (const doc of notes) {
      if (doc.handle && await file.handle.isSameEntry(doc.handle)) { previous = doc; break }
    }
  }
  if (!previous) { add(file, false); return }
  const old = previous
  if (old.modified && old.text !== file.text) {
    switchTo(old)
    dialog('已有未写入文件的草稿', '<p>要打开磁盘上的版本吗？当前草稿会保留为独立副本。</p>', '打开磁盘版本', () => {
      old.name = old.name.replace(/(\.[^.]+)$/, '（草稿）$1')
      detach(old)
      void persist(old)
      add(file, false)
    })
  } else if (file.text === old.text) {
    Object.assign(old, { native: file.native, handle: file.handle, stamp: file.stamp, bom: file.bom, crlf: file.crlf, modified: false })
    switchTo(old)
    void persist(old)
  } else {
    file.id = old.id
    file.revision = old.revision
    file.created = old.created
    sessions.delete(file.id)
    notes[notes.indexOf(old)] = file
    switchTo(file)
    void persist(file)
  }
}

function blank() {
  let name = '未命名.md'
  for (let i = 2; notes.some(doc => doc.name === name); i++) name = '未命名 ' + i + '.md'
  return note(name)
}

function mode(id: string, restoreScroll = true) {
  const wasReading = reading
  const previous = wasReading ? reader : view?.scrollDOM
  if (previous) savedRatio = previous.scrollTop / Math.max(previous.scrollHeight - previous.clientHeight, 1)
  reading = id === 'read'
  const change = source !== (id === 'source')
  source = id === 'source'
  reader.hidden = !reading
  $('#editor').hidden = reading
  app.classList.toggle('reading', reading)
  for (const key of ['edit', 'source', 'read']) {
    const el = $(`.modes [data-action="${key}"]`)
    el.classList.toggle('active', id === key)
    el.setAttribute('aria-pressed', String(id === key))
  }
  if (!view) return
  if (change) view.dispatch({ effects: presentation.reconfigure(appearance(current, source)) })
  if (reading) {
    void renderArticle(article, current).catch(report)
    reader.focus()
  } else {
    view.requestMeasure()
    view.focus()
  }
  syncFocus(view)
  info()
  if (restoreScroll) requestAnimationFrame(() => {
    const scroller = reading ? reader : view.scrollDOM
    scroller.scrollTop = savedRatio * (scroller.scrollHeight - scroller.clientHeight)
    scrollOutline()
  })
}

async function save(asCopy = false) {
  const doc = current
  if (saving.has(doc)) return
  saving.add(doc)
  status()
  try {
    const previousId = doc.id
    flush()
    if (pending.has(doc)) await waitForWrites()
    if (previousId !== doc.id && !asCopy) return
    const before = doc.text
    let output = { ...doc }
    if (doc.example && before.includes('](morning.jpg)')) {
      const photo = await dataUrl(await (await fetch('/morning.jpg')).blob())
      output = { ...doc, text: before.replace(/(!\[[^\]\n]*\]\()morning\.jpg\)/g, '$1' + photo + ')') }
    }
    const result = await writeMarkdown(output, asCopy)
    if (!result) return
    Object.assign(doc, result)
    doc.modified = before !== doc.text
    if (notes.includes(doc)) await persist(doc)
    documentList()
    toast(result.native || result.handle ? '已保存 ' + doc.name : '已下载 Markdown 文件')
  } finally {
    saving.delete(doc)
    status()
  }
}

function askName(doc: Note) {
  const box = dialog('重命名文稿', field('文稿名称', 'name', doc.name) + '<small>重命名仅更改草稿，之后保存时可选择新路径。</small>', '确定', data => {
    const name = formatName(String(data.get('name')))
    if (doc.name === name) return
    doc.name = name
    detach(doc)
    documentList()
    void persist(doc)
  })
  const input = box.querySelector('input')!
  input.setSelectionRange(0, input.value.lastIndexOf('.'))
}

function remove(doc: Note) {
  dialog('移除文稿', `<p>确定移除「${escape(doc.name)}」的本地草稿？尚未保存到文件的内容将丢失。磁盘上的原文件会保留。</p>`, '移除', () => {
    flush()
    void removeDraft(doc).then(() => {
      notes = notes.filter(file => file !== doc)
      if (!notes.length) add(blank())
      else if (doc === current) switchTo(notes[0])
      else documentList()
      failed.delete(doc)
      sessions.delete(doc.id)
    }).catch(report)
  })
}

function searchAll() {
  const box = dialog('搜索文稿', `<input type="text" placeholder="搜索标题或正文…" aria-label="搜索标题或正文"><div class="results"></div>`)
  const input = box.querySelector('input')!
  const results = $('.results')
  const find = () => {
    const q = input.value.trim()
    results.innerHTML = notes.map(doc => {
      const match = literalMatch(doc.text, q)
      if (!match && !doc.name.toLowerCase().includes(q.toLowerCase())) return ''
      const start = Math.max(0, (match?.from ?? 0) - 14)
      const snippet = (a: number, b: number) => escape(doc.text.slice(a, b).replace(/\n+/g, ' '))
      const summary = match ? snippet(start, match.from) + '<mark>' + snippet(match.from, match.to) +
        '</mark>' + snippet(match.to, match.to + 45) : snippet(0, 65)
      return `<button type="button" data-action="choose" data-id="${doc.id}">${icon('file-text')}<span>${escape(doc.name)}<small>${summary}</small></span></button>`
    }).join('') || '<small>没有匹配的文稿</small>'
  }
  input.oninput = find
  input.onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault()
      results.querySelector('button')?.click()
    }
  }
  find()
}

function settings() {
  const select = (name: string, options: [number, string][]) => `<select name="${name}">${options.map(([value, label]) => `<option value="${value}" ${prefs[name] === value ? 'selected' : ''}>${label}</option>`).join('')}</select>`
  const box = dialog('偏好设置', `<div class="settings">
    <label>外观<select name="dark"><option value="0">浅色</option><option value="1" ${prefs.dark ? 'selected' : ''}>深色</option></select></label>
    <label>正文字体<select name="serif"><option value="0">黑体</option><option value="1" ${prefs.serif ? 'selected' : ''}>宋体</option></select></label>
    <label>正文宽度${select('width', [[640, '紧凑'], [760, '标准'], [900, '宽松']])}</label>
    <label>行距${select('spacing', [[1.6, '1.6 倍'], [1.9, '1.9 倍'], [2.2, '2.2 倍']])}</label>
    <label>缩放${select('zoom', zooms.map(n => [n, n + '%']))}</label>
    <small>文稿草稿自动存储在本机。请使用 Ctrl + S 将重要文稿保存为独立文件。</small>
    </div>`)
  box.querySelectorAll('select').forEach(select => {
    select.onchange = () => {
      prefs[select.name] = ['dark', 'serif'].includes(select.name) ? !!Number(select.value) : Number(select.value)
      preferences()
    }
  })
}

async function insertImage(file: File) {
  if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(file.type)) throw new Error('请选择 PNG、JPEG、WebP、AVIF 或 GIF 图片')
  if (file.size > 4 * 1024 * 1024) throw new Error('图片超过 4 MB，建议改用图片链接')
  const doc = current
  const src = await dataUrl(file)
  if (current !== doc || reading) return
  const { from, to } = view.state.selection.main
  const alt = file.name.replace(/[[\]]/g, '')
  replace(view, from, to, `![${alt}](${src})\n`)
}

function link(image: boolean) {
  const { from, to } = view.state.selection.main
  const text = view.state.sliceDoc(from, to)
  const box = dialog(image ? '插入图片' : '插入链接', `
    ${image ? '<button class="pick" type="button">选择本地图片并嵌入</button><input type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" hidden>' : ''}
    ${field(image ? '图片说明' : '链接文字', 'text', text, '', false)}
    ${field(image ? '图片地址' : '链接地址', 'url', '', 'https://')}
    <small></small>`, '插入', data => {
      const url = String(data.get('url')).trim().replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')
      if (!url || /^(javascript|vbscript|file):/i.test(url)) throw new Error('请输入有效地址')
      const label = (String(data.get('text')) || (image ? '图片' : url)).replace(/[[\]]/g, '\\$&')
      replace(view, from, to, `${image ? '!' : ''}[${label}](${url})${image ? '\n' : ''}`)
    })
  if (image) {
    const picker = box.querySelector<HTMLInputElement>('input[type=file]')!
    box.querySelector<HTMLButtonElement>('.pick')!.onclick = () => picker.click()
    picker.onchange = () => {
      if (picker.files?.length) {
        box.close()
        void insertImage(picker.files[0]).catch(report)
      }
    }
  }
}

const zooms = [75, 85, 90, 100, 110, 125, 150, 175, 200]
function zoom(value: number) {
  prefs.zoom = value
  preferences()
}
let menuDoc: Note
function menu(id: string, target: HTMLElement) {
  if (id === 'headings') popup(target, item('p', '', '正文', 'Ctrl + 0') + [1,2,3,4,5,6].map(n => item('h' + n, '', '标题 ' + n, 'Ctrl + ' + n)).join(''))
  if (id === 'zoom') popup(target, zooms.map(n => item('zoom' + n, '', n + '%', n === prefs.zoom ? '✓' : '')).join(''))
  if (id === 'docMenu') {
    menuDoc = notes.find(n => n.id === target.closest<HTMLElement>('[data-id]')?.dataset.id) ?? current
    popup(target, item('rename','pencil','重命名') + item('copy','copy','创建副本') + cut + item('remove','trash','移除文稿'))
  }
  if (id === 'more') popup(target,
    item('new','file-plus','新建文稿','Ctrl N') + item('open','folder-open','打开文件','Ctrl O') +
    item('save','device-floppy','保存到文件','Ctrl S') + item('saveAs','copy','另存为','Ctrl Shift S') + cut +
    item('find','search','查找与替换','Ctrl F') +
    (reading ? '' : item('fence','code-dots','插入代码块') + item('math','math-function','插入公式') + item('rule','minus','插入分隔线')) + cut +
    item('export','file-export','导出 HTML') + item('print','printer','打印 / 保存为 PDF','Ctrl P') + cut +
    item('focus','focus-2','专注模式','F8') + item('settings','settings','偏好设置','Ctrl ,'))
}

async function run(id: string, target?: HTMLElement) {
  if (id === 'close') { dialogBox.close(); return }
  if (id === 'choose') {
    const doc = notes.find(n => n.id === target?.closest<HTMLElement>('[data-id]')?.dataset.id)
    const q = target?.closest('.results') ? dialogBox.querySelector('input')!.value.trim() : ''
    if (dialogBox.open) dialogBox.close()
    if (!doc) return
    switchTo(doc)
    if (q) {
      const query = new SearchQuery({ search: q, literal: true })
      const match = literalMatch(doc.text, q)
      if (match) {
        if (reading) mode('edit', false)
        view.focus()
        view.dispatch({
          selection: { anchor: match.from, head: match.to },
          effects: [setSearchQuery.of(query), EditorView.scrollIntoView(match.from, { y: 'center' })]
        })
      }
    }
    return
  }
  if (id === 'jump') {
    const index = Number(target!.dataset.index)
    const pos = headings[index].pos
    if (reading) article.querySelectorAll('h1,h2,h3,h4,h5,h6')[index]?.scrollIntoView()
    else {
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 44 }) })
    }
    app.classList.remove('drawer')
    highlight(index)
    return
  }
  if (id === 'sidebar') {
    if (mobile.matches) app.classList.toggle('drawer')
    else { prefs.sidebar = !prefs.sidebar; preferences() }
  } else if (id === 'files' || id === 'outline') {
    const closed = target!.closest('section')!.classList.toggle('folded')
    target!.setAttribute('aria-expanded', String(!closed))
  } else if (id === 'theme') { prefs.dark = !prefs.dark; preferences() }
  else if (id === 'focus') { app.classList.toggle('focus'); view.requestMeasure() }
  else if (id === 'settings') settings()
  else if (id === 'search') searchAll()
  else if (/^zoom\d+$/.test(id)) zoom(Number(id.slice(4)))
  else if (['headings','zoom','more','docMenu'].includes(id)) menu(id, target!)
  else if (['edit','source','read'].includes(id)) mode(id)
  else if (id === 'new') add(blank())
  else if (id === 'rename') askName(menuDoc)
  else if (id === 'copy') add({ ...note(menuDoc.name.replace(/(\.[^.]+)$/, ' 副本$1'), menuDoc.text), example: menuDoc.example })
  else if (id === 'remove') remove(menuDoc)
  else if (id === 'open') {
    const file = await openFile()
    if (file) await acceptFile(file)
  } else if (id === 'save' || id === 'saveAs') await save(id === 'saveAs')
  else if (id === 'export') {
    if (await exportHtml(current.name, await buildHtml(current))) toast('已导出 HTML')
  } else if (id === 'print') {
    if (!reading) await renderArticle(article, current)
    await Promise.all(Array.from(article.querySelectorAll('img'), img => img.decode().catch(() => {})))
    if (host) await native('print')
    else window.print()
  } else if (id === 'find') {
    if (reading) mode('edit')
    openSearchPanel(view)
  } else if (!reading) {
    if (id === 'undo' || id === 'redo') {
      if (id === 'undo') undo(view)
      else redo(view)
      view.focus()
    } else if (id === 'link' || id === 'image') link(id === 'image')
    else format(view, id)
  }
}

const shortcuts: Record<string, string> = {
  n:'new', o:'open', s:'save', 'shift+s':'saveAs', k:'search', f:'find', p:'print', 'shift+z':'redo',
  b:'bold', i:'italic', e:'code', 'shift+x':'strike', l:'link', ',':'settings', '\\':'sidebar',
  '0':'p', '1':'h1', '2':'h2', '3':'h3', '4':'h4', '5':'h5', '6':'h6'
}

function events() {
  host?.addEventListener('message', async event => {
    if (event.data.action !== 'closing') return
    flush()
    let safe = false
    try {
      await waitForWrites()
      safe = !saveTimer && !failed.size && !pending.size && !saving.size
    } finally {
      host?.postMessage({ action: 'closed', safe: safe ? 'yes' : 'no' })
    }
  })
  document.addEventListener('keydown', e => {
    if (e.isComposing || dialogBox.open) return
    let action: string | undefined
    if (e.key === 'Escape') {
      if (!$('#popup').hidden) hidePopup()
      else if (app.classList.contains('drawer')) app.classList.remove('drawer')
      else if (app.classList.contains('focus')) action = 'focus'
      else if (reading) action = 'edit'
    }
    if (e.key === 'F8') action = 'focus'
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !(e.target instanceof HTMLInputElement)) {
      const key = (e.shiftKey ? 'shift+' : '') + e.key.toLowerCase()
      if (key === '/') action = source ? 'edit' : 'source'
      else if (key === 'shift+r') action = reading ? 'edit' : 'read'
      else if (['-', '=', '+'].includes(e.key)) {
        const index = zooms.indexOf(prefs.zoom) + (e.key === '-' ? -1 : 1)
        zoom(zooms[index] ?? prefs.zoom)
        e.preventDefault()
      } else action = shortcuts[key]
    }
    if (action) {
      e.preventDefault()
      e.stopPropagation()
      hidePopup()
      void run(action).catch(report)
    }
  }, true)
  document.addEventListener('mousedown', e => {
    const el = e.target as Element
    if (el.closest('.formats,.modes,.popup')) e.preventDefault()
    if (!el.closest('.popup,[data-action="more"],[data-action="headings"],[data-action="docMenu"],[data-action="zoom"]')) hidePopup()
  })
  document.addEventListener('click', e => {
    const el = e.target as HTMLElement
    if (el === dialogBox) { dialogBox.close(); return }
    const link = el.closest<HTMLElement>('[data-href]')
    if (link && (e.ctrlKey || e.metaKey) && /^https?:\/\//i.test(link.dataset.href!)) window.open(link.dataset.href, '_blank', 'noopener,noreferrer')
    const target = el.closest<HTMLElement>('[data-action]')
    if (!target) return
    const id = target.dataset.action!
    const toggle = !$('#popup').hidden && $('#popup').dataset.trigger === id
    hidePopup()
    $('#popup').dataset.trigger = id
    if (!toggle) void run(id, target).catch(report)
  })
  $('#documents').addEventListener('contextmenu', e => {
    const file = (e.target as HTMLElement).closest<HTMLElement>('.file')
    if (file) { e.preventDefault(); menu('docMenu', file.querySelector('[data-action=docMenu]')!) }
  })
  reader.addEventListener('scroll', scrollOutline)
  window.addEventListener('resize', hidePopup)
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
  window.addEventListener('beforeunload', e => {
    flush()
    if (!host && (failed.size || pending.size || saving.size)) { e.preventDefault(); e.returnValue = true }
  })
  document.addEventListener('dragover', e => {
    if (e.dataTransfer?.types.includes('Files')) {
      e.preventDefault()
      app.classList.add('dropping')
    }
  })
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) app.classList.remove('dropping') })
  document.addEventListener('drop', e => {
    app.classList.remove('dropping')
    const file = e.dataTransfer?.files[0]
    if (!file) return
    e.preventDefault()
    e.stopPropagation()
    if (file.type.startsWith('image/') && !reading) void insertImage(file).catch(report)
    else void fileNote(file).then(doc => add(doc, false)).catch(report)
  }, true)
  document.addEventListener('paste', e => {
    const file = e.clipboardData?.files[0]
    if (view.hasFocus && file?.type.startsWith('image/') && !reading) {
      e.preventDefault()
      e.stopPropagation()
      void insertImage(file).catch(report)
    }
  }, true)
}

async function init() {
  notes = await loadDrafts()
  mode('edit')
  switchTo(notes.find(doc => doc.id === localStorage.getItem('active')) || notes[0])
  events()
  if (host) {
    const file = await openFile(true)
    if (file) await acceptFile(file)
  }
}
void init().catch(report)
