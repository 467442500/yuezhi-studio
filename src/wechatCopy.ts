import { asDataURL, asset } from './asset'
import { allPhotos, replacePhotos, type Article } from './article'
import { articleBody, wechatBody } from './effects'
import { prepareWechat } from './wechatImages'

export const validLink = (s: string) => /^https:\/\/mmbiz\.qpic\.cn\/[^\s<>"']+$/.test(s)

// Never mount clipboard HTML. Reject the entire batch if any image is missing
// its hosted URL, otherwise later URLs could silently shift to the wrong photo.
export function matchWechatImages(work: Article, html: string, text: string) {
  const template = document.createElement('template')
  template.innerHTML = html
  const images = Array.from(template.content.querySelectorAll('img,image'))
  const normalize = (s: string) => s.trim().replace(/^http:/, 'https:')
  const urls = images.length
    ? images.map(
        (el) =>
          ['data-src', 'src', 'href', 'xlink:href']
            .map((key) => normalize(el.getAttribute(key) ?? ''))
            .find(validLink) ?? '',
      )
    : text.trim().split(/\s+/).map(normalize)
  if (!urls.every(validLink))
    throw Error('请只粘贴微信正文图片或 mmbiz.qpic.cn 图片地址。原地址未变。')
  const photos = allPhotos(work)
  if (urls.length === photos.length) return urls
  const unique = Array.from(new Set(photos.map((p) => p.src)))
  if (urls.length !== unique.length)
    throw Error(
      '识别到 ' +
        urls.length +
        ' 张，需要 ' +
        photos.length +
        ' 张' +
        (unique.length !== photos.length ? '（去重后 ' + unique.length + ' 张）' : '') +
        '。原地址未变。',
    )
  const bySrc = new Map(unique.map((src, i) => [src, urls[i]]))
  return photos.map((p) => bySrc.get(p.src)!)
}

export function withLinks(work: Article, links: string[]) {
  return replacePhotos(
    work,
    allPhotos(work).map((p, i) => ({ ...p, src: links[i].trim() })),
  )
}

export async function inlineArticle(work: Article, signal?: AbortSignal) {
  const cache = new Map<string, Promise<string>>()
  async function load(src: string) {
    if (!/^\/album\/[\w-]+\.jpg$/.test(src)) throw Error('图片来源无效，请换图后重试。')
    const r = await fetch(src, { signal })
    if (!r.ok) throw Error('读取示例照片失败，请检查页面连接后重试。')
    return asDataURL(await r.blob())
  }
  const photos = await Promise.all(
    allPhotos(work).map(async (p) => {
      const src = asset(p.src)
      if (src.startsWith('data:')) return src === p.src ? p : { ...p, src }
      if (!cache.has(src)) cache.set(src, load(src))
      return { ...p, src: await cache.get(src)! }
    }),
  )
  return replacePhotos(work, photos)
}

export async function forClipboard(
  work: Article,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
) {
  const links = allPhotos(work).map((p) => p.wx?.trim() ?? '')
  if (links.every(validLink)) return withLinks(work, links)
  const local = await inlineArticle(work, signal)
  return (await prepareWechat(local, signal, progress)).doc
}

type CopyMode = 'interactive' | 'expanded' | 'static'
function formats(work: Article, mode: CopyMode) {
  const html = wechatBody(work, mode)
  const plain = articleBody(
    withLinks(
      work,
      allPhotos(work).map(() => ''),
    ),
    'static',
  )
  const temp = document.createElement('template')
  temp.innerHTML = plain.replace(/<\/p>/g, '</p>\n')
  return { html, text: temp.content.textContent?.trim() || work.title }
}

function legacyCopy({ html, text }: ReturnType<typeof formats>) {
  let written = false
  function write(event: ClipboardEvent) {
    if (!event.clipboardData) return
    event.preventDefault()
    event.clipboardData.setData('text/plain', text)
    event.clipboardData.setData('text/html', html)
    written = true
  }
  document.addEventListener('copy', write)
  try {
    return document.execCommand('copy') && written
  } catch {
    return false
  } finally {
    document.removeEventListener('copy', write)
  }
}

// Start the clipboard write in the click handler, before any decoding or resizing.
// WebKit in particular requires the user gesture even for slow image processing.
export async function writeArticle(work: Article | Promise<Article>, mode: CopyMode) {
  const pending = Promise.resolve(work).then((doc) => formats(doc, mode))
  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    const html = pending.then((data) => new Blob([data.html], { type: 'text/html' }))
    const plain = pending.then((data) => new Blob([data.text], { type: 'text/plain' }))
    try {
      await Promise.all([
        html,
        plain,
        navigator.clipboard.write([new ClipboardItem({ 'text/html': html, 'text/plain': plain })]),
      ])
      return
    } catch {
      // A browser without support for promised clipboard data can still fire a copy event.
      await Promise.allSettled([html, plain])
    }
  }
  if (!legacyCopy(await pending))
    throw Error('未能复制，请允许浏览器访问剪贴板，或从「导出整篇」下载网页。')
}
