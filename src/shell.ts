import { button as b, icon, escape } from './icons'

export const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!

const divider = '<span class="divider"></span>'
const group = (text: string) => `<div class="group">${text}</div>`
const section = (id: string, title: string) => `<button data-action="${id}" class="section" aria-expanded="true">${icon('chevron-down')}${title}</button>`

export function mount() {
  $('#app').innerHTML = `
    <div class="scrim" data-action="sidebar"></div>
    <aside>
      <header><span class="brand">${icon('feather')}墨页</span>${b('sidebar', 'layout-sidebar', '收起侧栏  Ctrl + \\\\')}</header>
      <button data-action="search" class="searchbar">${icon('search')}搜索文稿<kbd>Ctrl K</kbd></button>
      <section class="files">
        <div class="section-title">${section('files', '我的文稿')}
          ${b('open', 'folder-open', '打开文件  Ctrl + O')}${b('new', 'plus', '新建文稿  Ctrl + N')}
        </div>
        <nav id="documents" aria-label="我的文稿"></nav>
      </section>
      <section class="outline">
        <div class="section-title">${section('outline', '文档大纲')}</div>
        <nav id="outline" aria-label="文档大纲"></nav>
      </section>
      <footer>
        <button class="preferences" data-action="settings">${icon('settings')}偏好设置</button>
        ${b('theme', 'moon', '深色模式')}
      </footer>
    </aside>
    <main>
      <header class="bar">
        ${b('sidebar', 'layout-sidebar', '展开侧栏  Ctrl + \\\\')}
        <div class="formats" role="toolbar" aria-label="编辑工具">
          ${group(b('undo','arrow-back-up','撤销  Ctrl + Z') + b('redo','arrow-forward-up','重做  Ctrl + Y'))}
          ${divider}
          <button class="heading-menu" data-action="headings" title="段落格式"><span>正文</span>${icon('chevron-down')}</button>
          ${divider}
          ${group(b('bold','bold','粗体  Ctrl + B') + b('italic','italic','斜体  Ctrl + I') + b('strike','strikethrough','删除线  Ctrl + Shift + X') + b('code','code','行内代码  Ctrl + E'))}
          ${divider}
          ${group(b('quote','blockquote','引用') + b('ul','list','无序列表') + b('ol','list-numbers','有序列表') + b('task','checkbox','任务列表'))}
          ${divider}
          ${group(b('link','link','插入链接  Ctrl + L') + b('image','photo','插入图片') + b('table','table','插入表格'))}
        </div>
        <button class="read-title" data-action="edit" title="返回编辑">${icon('pencil')}返回编辑</button>
        <div class="spacer"></div>
        <div class="modes" role="group" aria-label="视图模式">
          ${b('edit','pencil','即时渲染') + b('source','code','源码模式  Ctrl + /') + b('read','eye','阅读模式  Ctrl + Shift + R')}
        </div>
        ${b('more','dots','更多操作')}
      </header>
      <div class="canvas">
        <div id="editor"></div>
        <div id="reader" tabindex="0" hidden><article class="article"></article></div>
      </div>
      <footer class="status">
        <button data-action="docMenu" id="filename" title="文稿操作"></button>
        <button data-action="save" id="saved" title="保存到文件  Ctrl + S"></button>
        <div class="spacer"></div>
        <span id="counter"></span>${divider}<span id="position"></span>${divider}<span class="encoding">UTF-8</span>${divider}
        <button data-action="zoom" id="zoom" title="缩放"></button>
        ${b('focus','arrows-maximize','专注模式  F8')}
      </footer>
    </main>
    <button class="leave-focus" data-action="focus" title="退出专注模式  Esc">${icon('arrows-minimize')}</button>
    <div id="popup" class="popup" hidden></div>
    <dialog></dialog>
    <div id="toast" role="status" hidden></div>
    <div class="drop-tip">松开以打开文稿或插入图片</div>`
}

export function menuItem(id: string, name: string, text: string, shortcut = '') {
  return `<button data-action="${id}">${name ? icon(name) : ''}${text}<kbd>${shortcut}</kbd></button>`
}

export const cut = '<hr>'
export function popup(button: HTMLElement, html: string) {
  const box = $('#popup')
  box.innerHTML = html
  box.hidden = false
  const r = button.getBoundingClientRect()
  box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - box.offsetWidth - 8)) + 'px'
  box.style.top = (r.bottom + box.offsetHeight > innerHeight - 12 ? Math.max(8, r.top - box.offsetHeight - 6) : r.bottom + 6) + 'px'
}
export function hidePopup() {
  $('#popup').hidden = true
}

let timeout = 0
export function toast(message: string, error = false) {
  const el = $('#toast')
  el.hidden = false
  el.classList.toggle('error', error)
  el.textContent = message
  clearTimeout(timeout)
  timeout = window.setTimeout(() => { el.hidden = true }, error ? 6000 : 2400)
}
export function report(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return
  console.error(error)
  toast(error instanceof Error ? error.message : String(error), true)
}

export function dialog(title: string, contents: string, submit = '', done?: (form: FormData) => void) {
  const box = $<HTMLDialogElement>('dialog')
  box.innerHTML = `<form>
    <header>${title}${b('close', 'x', '关闭')}</header>
    ${contents}
    ${submit ? `<footer><button type="button" data-action="close">取消</button><button type="submit" class="primary">${submit}</button></footer>` : ''}
  </form>`
  box.querySelector('form')!.onsubmit = event => {
    event.preventDefault()
    try {
      done?.(new FormData(box.querySelector('form')!))
      box.close()
    } catch (error) {
      const message = box.querySelector('small')
      if (message) message.textContent = (error as Error).message
      else report(error)
    }
  }
  box.showModal()
  box.querySelector<HTMLInputElement>('input[type=text]')?.focus()
  return box
}
export function field(label: string, name: string, value: string, hint = '', required = true) {
  return `<label>${label}<input type="text" name="${name}" placeholder="${hint}" value="${escape(value)}" ${required ? 'required' : ''}></label>`
}
