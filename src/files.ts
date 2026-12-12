import { createStore, del, entries, get, set, setMany } from 'idb-keyval'
import { samples } from './samples'

export interface Note {
  id: string
  name: string
  text: string
  created: number
  modified?: boolean
  example?: boolean
  bom?: boolean
  crlf?: boolean
  native?: string
  diskId?: string
  handle?: FileSystemFileHandle
  stamp?: number
}

export function note(name: string, text = ''): Note {
  return { id: crypto.randomUUID(), name, text, created: Date.now() }
}

const store = createStore('moye', 'drafts')
// This transaction waits for preceding read/write transactions in the same store.
export const waitForWrites = () => get('barrier', store)
export const saveDraft = (file: Note) => set(file.id, file, store)
export const removeDraft = (file: Note) => del(file.id, store)

export async function loadDrafts(): Promise<Note[]> {
  const docs = (await entries<string, Note>(store)).map(([, file]) => file)
  if (docs.length) return docs.sort((a, b) => b.created - a.created)
  const first = samples.map(([name, text], i) => ({ ...note(name, text), created: Date.now() - i, example: true }))
  await setMany(first.map(file => [file.id, file]), store)
  return first
}

interface WebView {
  postMessage(message: object): void
  addEventListener(type: 'message', cb: (event: MessageEvent) => void): void
}
export const host = globalThis.location?.origin === 'https://moye.local'
  ? (window as Window & { chrome?: { webview?: WebView } }).chrome?.webview
  : undefined
const pending = new Map<string, { resolve: (result: any) => void, reject: (error: Error) => void }>()
host?.addEventListener('message', event => {
  const { id, error, result } = event.data
  const request = pending.get(id)
  if (!request) return
  pending.delete(id)
  if (error) request.reject(new Error(error))
  else request.resolve(result)
})

export function native<T>(action: string, data: object = {}) {
  return new Promise<T>((resolve, reject) => {
    const id = crypto.randomUUID()
    pending.set(id, { resolve, reject })
    host!.postMessage({ action, id, ...data })
  })
}

export function normalize(input: Note) {
  input.bom = input.text.startsWith('\uFEFF')
  input.crlf = input.text.includes('\r\n')
  input.text = input.text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  return input
}

export async function fileNote(file: File, handle?: FileSystemFileHandle) {
  if (!/\.(md|markdown|txt|mdown)$/i.test(file.name)) throw new Error('请选择 Markdown 或 TXT 文件')
  if (file.size > 20 * 1024 * 1024) throw new Error('文稿超过 20 MB，暂时无法打开')
  const data = await file.arrayBuffer()
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
  } catch {
    throw new Error('请先将文件转为 UTF-8 编码')
  }
  return normalize({ ...note(file.name, text), handle, stamp: file.lastModified })
}

const types: FilePickerAcceptType[] = [{ description: 'Markdown', accept: { 'text/markdown': ['.md', '.markdown', '.mdown'], 'text/plain': ['.txt'] } }]

export async function openFile(startup = false) {
  if (host) {
    const data = await native<{name: string, text: string, native: string, diskId: string} | null>(startup ? 'startup' : 'open')
    return data && normalize({ ...note(data.name), ...data })
  }
  if ('showOpenFilePicker' in window) {
    const [handle] = await window.showOpenFilePicker({ types })
    return fileNote(await handle.getFile(), handle)
  }
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.md,.markdown,.mdown,.txt'
  const selected = new Promise<File | null>(resolve => {
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
  })
  input.click()
  const file = await selected
  return file && fileNote(file)
}

function download(name: string, body: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export async function writeMarkdown(doc: Note, asCopy: boolean): Promise<Partial<Note> | null> {
  const text = (doc.bom ? '\uFEFF' : '') + (doc.crlf ? doc.text.replace(/\n/g, '\r\n') : doc.text)
  if (host) {
    return native<{name: string, native: string} | null>('save', { name: doc.name, text, token: asCopy ? null : doc.native })
  }
  if ('showSaveFilePicker' in window) {
    const existing = !asCopy && doc.handle
    const handle = existing || await window.showSaveFilePicker({ suggestedName: doc.name, types })
    if (existing) {
      if (await handle.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('没有写入权限，请尝试另存为')
      if ((await handle.getFile()).lastModified !== doc.stamp) throw new Error('原文件已被其他程序修改，请另存为或重新打开')
    }
    const writer = await handle.createWritable()
    await writer.write(text)
    await writer.close()
    return { handle, name: handle.name, stamp: (await handle.getFile()).lastModified }
  }
  download(doc.name, text, 'text/markdown;charset=utf-8')
  return {}
}

export async function exportHtml(name: string, text: string) {
  const filename = name.replace(/\.[^.]+$/, '') + '.html'
  if (host) return native<boolean>('html', { name: filename, text })
  download(filename, text, 'text/html;charset=utf-8')
  return true
}

export function formatName(name: string) {
  const clean = name.trim().replace(/[\\/:*?"<>|\x00-\x1F]/g, '_').replace(/[ .]+$/, '')
  if (!clean) throw new Error('请输入文稿名称')
  return /\.(md|markdown|txt|mdown)$/i.test(clean) ? clean : clean + '.md'
}
