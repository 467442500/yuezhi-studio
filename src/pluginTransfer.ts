import { z } from 'zod'
import { allPhotos, createArticle, replacePhotos, walk, type Article } from './article'
import { overlayAspect } from './model'
import { applyPlan, structure } from './ai/protocol'
import { inlineArticle, validLink } from './wechatCopy'
import { prepareWechat } from './wechatImages'
import { wechatBody } from './effects'
import type { Transfer } from './pluginQueue'

// A webpage may describe a project. It cannot supply HTML or code to run in another tab.
const packet = z.strictObject({
  format: z.literal('yuezhi-sync-1'),
  plan: z.unknown(),
  media: z.array(z.string().max(1_333_360)).max(3600),
  slots: z.array(z.number().int().nonnegative()).max(10000),
  aspects: z.array(z.number().positive().max(100000)).max(300),
})
export type Packet = z.infer<typeof packet>
export async function prepareTransfer(
  work: Article,
  signal: AbortSignal,
  report: (message: string) => void,
): Promise<Packet> {
  if (!work.title.trim()) throw Error('请先填写文章标题。')
  const local = await inlineArticle(work, signal)
  const { doc } = await prepareWechat(
    local,
    signal,
    (i, n) => report('正在生成配图副本 ' + (i + 1) + ' / ' + n),
    'upload',
  )
  signal.throwIfAborted()
  const media: string[] = [],
    slots: number[] = []
  const positions = new Map<string, number>()
  const indexed = replacePhotos(
    doc,
    allPhotos(doc).map((p, i) => {
      const src = p.wx && validLink(p.wx.trim()) ? p.wx.trim() : p.src
      if (!positions.has(src)) {
        positions.set(src, media.length)
        media.push(src)
      }
      slots.push(positions.get(src)!)
      return { ...p, id: 'pic' + i }
    }),
  )
  const aspects = walk(work.blocks).flatMap(({ block }) =>
    block.item.kind === 'overlay' ? [overlayAspect(block.item)] : [],
  )
  return { format: 'yuezhi-sync-1', plan: structure(indexed), media, slots, aspects }
}

export function renderTransfer(value: unknown): Transfer {
  const { plan, slots, media, aspects } = packet.parse(value)
  const photos: string[] = []
  const sources = media.map((s) => {
    if (validLink(s)) return s
    const match = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(s)
    if (!match) throw Error('配图来源无效，请重新准备文章。')
    const bytes = atob(match[2])
    if (
      bytes.length >= 1_000_000 ||
      !(match[1] === 'jpeg'
        ? bytes.startsWith('\xff\xd8\xff')
        : bytes.startsWith('\x89PNG\r\n\x1a\n'))
    )
      throw Error('配图副本的格式或大小不正确。')
    const id = photos.push(s) - 1
    return 'yz-upload:' + id
  })
  const assets = slots.map((n, i) => {
    if (!sources[n]) throw Error('配图不完整。')
    return { id: 'pic' + i, src: sources[n], name: '配图', x: 50, y: 50 }
  })
  const { doc } = applyPlan(createArticle(), plan, assets, 'replace')
  let index = 0
  for (const { block } of walk(doc.blocks))
    if (block.item.kind === 'overlay') {
      block.item.baseAspect = aspects[index++]
    }
  const used = allPhotos(doc)
  if (
    used.length !== assets.length ||
    used.some((p, i) => p.id !== assets[i].id) ||
    new Set(slots).size !== media.length ||
    index !== aspects.length
  )
    throw Error('图片和文章结构不匹配，请重新准备。')
  return { title: doc.title, author: doc.author, html: wechatBody(doc), photos, slots: used.length }
}
