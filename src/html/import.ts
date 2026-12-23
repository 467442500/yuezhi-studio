import {
  allPhotos,
  block,
  createArticle,
  replacePhotos,
  walk,
  type Article,
  type Block,
} from '../article'
import { applyPlan } from '../ai/protocol'
import type { Picture } from '../model'
import { legacyArticle } from './legacy'
import { paragraph, photoReader, style, type ReadPhoto } from './reader'

async function restore(root: DocumentFragment, settings: string, read: ReadPhoto) {
  const images = new Map<string, Picture>()
  for (const el of root.querySelectorAll(
    'article img[data-yz-photo], article image[data-yz-photo]',
  )) {
    const id = el.getAttribute('data-yz-photo')!
    if (images.has(id)) continue
    images.set(id, { ...(await read(el)), id })
  }
  const { doc } = applyPlan(createArticle(), JSON.parse(settings), [...images.values()], 'replace')
  // Never take over identifiers belonging to other projects or uploaded assets.
  return replacePhotos(
    doc,
    allPhotos(doc).map((p) => ({ ...p, id: crypto.randomUUID() })),
  )
}

const skip =
  'script,style,noscript,iframe,frame,object,embed,link,base,template,form,input,button,textarea,select,nav,footer,canvas,audio,video,[hidden],[aria-hidden="true"]'
const container =
  'p,section,article,div,main,header,aside,blockquote,pre,h1,h2,h3,h4,h5,h6,ul,ol,li,figure,figcaption,details,summary,table,thead,tbody,tr,dt,dd,dl'
async function genericArticle(root: DocumentFragment, read: ReadPhoto, fallback: string) {
  const scope = root.querySelector('#js_content') || root.querySelector('article,main') || root
  const h =
    root.querySelector('#activity-name') || scope.querySelector('h1') || root.querySelector('h1')
  const byline = root.querySelector('[rel="author"],[itemprop="author"],.author,#js_name')
  const title =
    h?.textContent?.trim() || root.querySelector('title')?.textContent?.trim() || fallback
  const author =
    root.querySelector('meta[name="author"]')?.getAttribute('content') ||
    byline?.textContent?.trim() ||
    ''
  const blocks: Block[] = []
  let buffer = ''
  function flush(el?: Element) {
    const text = buffer.trim()
    buffer = ''
    if (!text) return
    const role = el?.matches('h1,h2,h3,h4,h5,h6,summary')
      ? 'title'
      : el?.closest('blockquote')
        ? 'quote'
        : el?.matches('figcaption,small')
          ? 'note'
          : 'body'
    const child =
      el?.children.length === 1 &&
      el.firstElementChild?.matches('span,strong,b,em') &&
      el.firstElementChild.textContent?.trim() === text
        ? el.firstElementChild
        : undefined
    const item = paragraph(text, el, role)
    if (child && item.item.kind === 'text') {
      const s = style(child)
      const part = paragraph(text, child, role).item
      if (part.kind === 'text') {
        if (s.color) item.item.color = part.color
        if (s.fontSize) item.item.size = part.size
        if (s.fontFamily) item.item.font = part.font
        if (part.bold) item.item.bold = true
      }
    }
    blocks.push(item)
  }
  async function visit(node: Node, parent?: Element, depth = 0) {
    if (depth > 100 || blocks.length > 300) throw Error('网页结构过大，请分段导入正文。')
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = node.textContent || ''
      buffer +=
        parent?.matches('pre') || (parent && style(parent).whiteSpace.startsWith('pre'))
          ? raw
          : raw.replace(/[ \r\n\t]+/g, ' ')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    if (
      el === h ||
      el === byline ||
      el.matches('title,meta') ||
      style(el)?.display === 'none' ||
      style(el)?.visibility === 'hidden'
    )
      return
    if (el.localName === 'br') {
      buffer += '\n'
      return
    }
    if (el.matches('hr,img,image,svg')) {
      flush(parent)
      if (el.localName === 'hr') blocks.push(block({ kind: 'divider' }))
      else if (el.localName === 'svg') {
        for (const pic of el.querySelectorAll('image')) await visit(pic, parent, depth + 1)
        const text = Array.from(el.querySelectorAll('text'))
          .map((t) => t.textContent)
          .join(' ')
          .trim()
        if (text) blocks.push(paragraph(text))
      } else {
        const caption = el.closest('figure')?.querySelector('figcaption')?.textContent?.trim() || ''
        blocks.push(block({ kind: 'image', photo: await read(el), caption: caption.slice(0, 160) }))
      }
      return
    }
    if (el.matches('figcaption') && el.closest('figure')?.querySelector('img')) return
    const separate = el.matches(container)
    if (separate) flush(parent)
    if (el.localName === 'li')
      buffer =
        el.parentElement?.localName === 'ol'
          ? String(Array.from(el.parentElement.children).indexOf(el) + 1) + '. '
          : '• '
    if (el.matches('th,td') && buffer.trim()) buffer += '　'
    for (const child of el.childNodes) await visit(child, separate ? el : parent, depth + 1)
    if (separate) flush(el)
  }
  for (const node of scope.childNodes) await visit(node)
  flush()
  return { ...createArticle(), title: title.slice(0, 64), author: author.slice(0, 32), blocks }
}

export async function importHTML(raw: string, filename: string, companions: File[] = []) {
  if (!/<[a-z][\w:-]*(?:\s|\/?>)/i.test(raw))
    throw Error('没有识别到 HTML 标签，请选择文章网页或粘贴 HTML 源码。')
  // Template contents are inert. Never attach them to the page, render the source
  // with innerHTML, follow its links, or evaluate scripts from the input document.
  const template = document.createElement('template')
  template.innerHTML = raw
  const root = template.content
  if (
    root.querySelector('#root') &&
    root.querySelector('script') &&
    !root.querySelector('article,main,p,h1')
  )
    throw Error('这是应用页面，请选择「下载整篇网页」生成的文章文件。')
  root.querySelectorAll(skip).forEach((el) => el.remove())
  const { read, missing } = photoReader(companions)
  const settings = root.querySelector('meta[name="yuezhi-article-v1"]')?.getAttribute('content')
  const article = root.querySelector('article')
  let doc: Article | undefined
  let format = '跃纸文章'
  if (settings) {
    try {
      doc = await restore(root, settings, read)
    } catch {
      /* A modified file may still contain a complete legacy reader view. */
    }
  }
  if (!doc) {
    try {
      const legacy = await legacyArticle(article ?? root, read)
      if (legacy) {
        doc = { ...createArticle(), ...legacy }
        format = '旧版跃纸文章'
      }
    } catch {
      /* Unknown components can still be imported as editable text and images. */
    }
  }
  const fallback = filename.replace(/\.html?$/i, '') || '导入的文章'
  if (!doc) {
    format = '普通 HTML'
    doc = await genericArticle(root, read, fallback)
  }
  if (!doc.blocks.length)
    throw Error('没有找到可编辑的正文或图片，请选择包含文章内容的 HTML 文件。')
  const rows = walk(doc.blocks)
  if (rows.length > 300) throw Error('这次导入超过 300 个组件，请分段导入。')
  if (!doc.title.trim()) doc.title = fallback.slice(0, 64)
  return { doc, format, missing: [...missing], count: rows.length, photos: allPhotos(doc).length }
}
export type Imported = Awaited<ReturnType<typeof importHTML>>
