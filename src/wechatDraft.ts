import { allPhotos, type Article } from './article'
import { wechatBody } from './effects'
import { type Picture } from './model'
import { prepareCover, prepareWechat } from './wechatImages'
import { inlineArticle, withLinks } from './wechatCopy'

export const localEditor =
  location.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
export type DraftMode = 'interactive' | 'expanded' | 'static'
export type SavedDraft = { id: string; cover: string }
interface DraftOptions {
  appid: string
  work: Article
  title: string
  author: string
  digest: string
  mode: DraftMode
  cover: number | Picture | 'previous'
  last?: SavedDraft
  update: boolean
}

export async function wxRequest<T>(route: string, data: object, signal: AbortSignal): Promise<T> {
  if (!localEditor) throw Error('请从本机服务打开编辑器。')
  const response = await fetch('/__yuezhi/wechat/' + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Yuezhi': '1' },
    body: JSON.stringify(data),
    redirect: 'error',
    signal,
  }).catch(() => {
    throw Error(
      route === 'draft'
        ? '未能确认结果，请先检查微信草稿箱，避免重复创建。'
        : '无法连接本机服务，请确认服务正在运行。',
    )
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('请从跃纸本机服务打开编辑器。')
  const result = await response.json()
  if (!response.ok || result.error) throw Error(result.error || '同步失败，请重新检查连接。')
  return result
}

function key(appid: string, work: Article) {
  return 'yuezhi-draft/' + appid + '/' + work.id
}
export function lastDraft(appid: string, work: Article): SavedDraft | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key(appid, work)) || 'null')
    if (value?.id && value.cover) return value
  } catch {
    /* Private browsing may block local storage. */
  }
}

function overLimit(content: string) {
  return [...content].length >= 20000 || new Blob([content]).size >= 1_000_000
}

export function draftIssue({ work, title, author, digest, cover, last, mode }: DraftOptions) {
  if (!title.trim() || [...title.trim()].length > 32) return '公众号标题需填写 1–32 个字。'
  if ([...author.trim()].length > 16) return '署名不能超过 16 字。'
  if ([...digest.trim()].length > 120) return '摘要不能超过 120 字。'
  const photos = allPhotos(work)
  if ((cover === 'previous' && !last) || (typeof cover === 'number' && !photos[cover]))
    return '请选择或上传一张封面。'
  // Check the shortest possible HTML before uploading any images. Check again with the real URLs.
  const html = wechatBody(
    withLinks(
      work,
      photos.map(() => 'https://mmbiz.qpic.cn/'),
    ),
    mode,
  )
  if (overLimit(html)) return '正文代码已超过微信限制，请减少组件或改用静态图文。'
}

export async function syncDraft(
  options: DraftOptions,
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  const problem = draftIssue(options)
  if (problem) throw Error(problem)
  const { appid, work, title, author, digest, mode, cover, last, update } = options
  progress('正在整理照片…')
  const local = await inlineArticle(work, signal)
  const { doc } = await prepareWechat(
    local,
    signal,
    (i, n) => progress('正在处理图片 ' + (i + 1) + ' / ' + n),
    'upload',
  )
  const photos = allPhotos(doc)
  const coverSrc =
    cover === 'previous'
      ? undefined
      : typeof cover === 'number'
        ? photos[cover].src
        : await prepareCover(cover, signal)
  const links = await uploadWechatImages(doc, appid, signal, progress)
  const content = wechatBody(withLinks(doc, links), mode)
  if (overLimit(content))
    throw Error('插入微信图片地址后正文过长，请减少组件或改用静态图文。尚未写入草稿。')
  let thumb = last?.cover
  if (coverSrc) {
    progress('正在上传封面到永久素材库…')
    const result = await wxRequest<{ cover: string }>('cover', { appid, src: coverSrc }, signal)
    thumb = result.cover
  }
  progress('正在写入微信草稿箱…')
  const { id } = await wxRequest<{ id: string }>(
    'draft',
    {
      appid,
      title: title.trim(),
      author: author.trim(),
      digest: digest.trim(),
      cover: thumb,
      content,
      previous: update ? last?.id : undefined,
    },
    signal,
  )
  try {
    localStorage.setItem(key(appid, work), JSON.stringify({ id, cover: thumb }))
    return true
  } catch {
    return false
  }
}

// Both actions receive prepared copies. Upload each unique file only once.
export async function uploadWechatImages(
  doc: Article,
  appid: string,
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  const photos = allPhotos(doc)
  const uploaded = new Map<string, string>()
  const unique = new Set(photos.map((p) => p.src))
  for (const src of unique) {
    signal.throwIfAborted()
    progress('正在上传正文图片 ' + (uploaded.size + 1) + ' / ' + unique.size)
    const result = await wxRequest<{ url: string }>('image', { appid, src }, signal)
    uploaded.set(src, result.url.replace(/^http:/, 'https:'))
  }
  return photos.map((p) => uploaded.get(p.src)!)
}
