import MarkdownIt from 'markdown-it'
import { host, native, type Note } from './files'
import { escape } from './icons'
import articleCss from './article.css?inline'

const md = new MarkdownIt({ html: false, breaks: true })
export const formula = /^(?:\$\$([\s\S]+?)\$\$|\$([^\s$](?:[^\n$]*?[^\s$])?)\$)/
md.inline.ruler.before('escape', 'math', (state, silent) => {
  if (state.src[state.pos] !== '$') return false
  const hit = formula.exec(state.src.slice(state.pos, state.posMax))
  if (!hit) return false
  if (!silent) {
    const token = state.push('math', 'span', 0)
    token.content = hit[1] ?? hit[2]
    token.block = !!hit[1]
  }
  state.pos += hit[0].length
  return true
})
md.renderer.rules.math = (tokens, i) => `<span class="tex${tokens[i].block ? ' display' : ''}">${escape(tokens[i].content)}</span>`

md.renderer.rules.image = (tokens, i) => {
  const token = tokens[i]
  return `<img alt="${escape(token.content)}" data-path="${escape(String(token.attrGet('src') || ''))}">`
}
md.renderer.rules.link_open = (tokens, i, options, _env, renderer) => {
  tokens[i].attrSet('target', '_blank')
  tokens[i].attrSet('rel', 'noopener noreferrer')
  return renderer.renderToken(tokens, i, options)
}

export async function typeset(el: HTMLElement, print = false) {
  const { default: katex } = await import('katex')
  if (!print) await import('katex/dist/katex.min.css')
  el.innerHTML = katex.renderToString(el.textContent || '', {
    displayMode: el.classList.contains('display'), output: print ? 'mathml' : 'htmlAndMathml',
    trust: false, throwOnError: false, maxExpand: 500, maxSize: 20, strict: 'ignore'
  })
}

export function dataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function setImage(img: HTMLImageElement, path: string, doc: Note, embed = false) {
  img.referrerPolicy = 'no-referrer'
  img.draggable = false
  img.onerror = () => {
    img.classList.add('missing')
    img.title = '无法加载图片，点击编辑地址'
  }
  try {
    if (doc.example && path === 'morning.jpg') {
      img.src = embed ? await dataUrl(await (await fetch('/morning.jpg')).blob()) : '/morning.jpg'
    } else if (/^(?:https?:\/\/|data:image\/(?:png|jpe?g|gif|webp|avif);base64,)/i.test(path)) {
      img.src = path
    } else if (host && doc.native) {
      const src = await native<string | null>('image', { token: doc.native, path: decodeURIComponent(path) })
      if (src) img.src = src
    }
  } catch { /* Leave the alt text visible if the file is unavailable. */ }
  if (!img.hasAttribute('src')) {
    img.alt = img.alt || path
    img.classList.add('missing')
    img.title = '图片不可用 · ' + path
  }
}

export function tableHtml(text: string) {
  return md.render(text)
}

export async function renderArticle(article: HTMLElement, doc: Note, embed = false) {
  article.innerHTML = md.render(doc.text)
  article.querySelectorAll('li').forEach(li => {
    const node = li.querySelector(':scope > p')?.firstChild || li.firstChild
    if (node?.nodeType !== Node.TEXT_NODE) return
    const check = /^\[([ xX])\]\s+/.exec(node.textContent || '')
    if (!check) return
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = check[1] !== ' '
    input.toggleAttribute('checked', input.checked)
    input.disabled = true
    li.classList.add('task')
    node.textContent = node.textContent!.slice(check[0].length)
    node.parentNode!.insertBefore(input, node)
  })
  await Promise.all([
    ...Array.from(article.querySelectorAll<HTMLElement>('.tex'), el => typeset(el, embed)),
    ...Array.from(article.querySelectorAll('img'), img => {
      const path = img.dataset.path!
      delete img.dataset.path
      return setImage(img, path, doc, embed)
    })
  ])
}

export async function buildHtml(doc: Note) {
  const article = document.createElement('article')
  await renderArticle(article, doc, true)
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${escape(doc.name)}</title>
<style>${articleCss}
body { margin: 0; padding: 6vw; color: #333; background: white; }
.article { max-width: 780px; margin: auto; }
</style></head><body><article class="article">${article.innerHTML}</article></body></html>`
}
