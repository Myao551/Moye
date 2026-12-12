// Vite only includes this explicit subset of Tabler's MIT-licensed icons.
const icons = import.meta.glob<string>(
  '../node_modules/@tabler/icons/icons/outline/{feather,layout-sidebar,search,plus,folder-open,chevron-down,chevron-right,chevron-up,file-text,file-plus,dots,settings,moon,sun,arrow-back-up,arrow-forward-up,bold,italic,strikethrough,code,code-dots,blockquote,list,list-numbers,checkbox,link,photo,table,book,book-2,eye,pencil,edit,check,checks,circle-check,x,device-floppy,download,printer,copy,trash,focus-2,maximize,minimize,math-function,minus,keyboard,replace,writing,markdown,typography,zoom-in,zoom-out,chevrons-right,highlight,source-code,arrow-down,arrow-up,external-link,adjustments-horizontal,brand-html5,file-export,text-size,menu-2,braces,align-left,quote,arrows-maximize,arrows-minimize}.svg',
  { eager: true, query: '?raw', import: 'default' }
)

export function icon(name: string) {
  const svg = icons[`../node_modules/@tabler/icons/icons/outline/${name}.svg`]
  if (!svg) throw new Error('缺少图标 ' + name)
  return svg.replace('<svg', '<svg aria-hidden="true"')
}

export function button(id: string, name: string, label: string, text = '') {
  return `<button type="button" class="tool" data-action="${id}" title="${label}" aria-label="${label}">${icon(name)}${text}</button>`
}
export function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}
