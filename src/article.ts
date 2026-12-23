import { createStore, del, set, values } from 'idb-keyval'
import type { Font, Placement, TextRole, Theme } from './design'
import {
  createWork,
  defaultPhotos,
  meta,
  validate,
  workPhotos,
  replaceWorkPhotos,
  type Work,
  type Picture,
  type Kind,
} from './model'
export type Item =
  | Work
  | {
      kind: 'text'
      content: string
      role?: TextRole
      font?: Font
      leading?: number
      tracking?: number
      size: number
      bold: boolean
      align: 'left' | 'center' | 'right'
      color: string
    }
  | { kind: 'image'; photo: Picture; caption: string }
  | { kind: 'divider'; color?: string }
export interface Block {
  id: string
  item: Item
  children: Block[]
  appearance?: Placement
  space: number
}
export interface Article {
  version: 2
  id: string
  title: string
  author: string
  theme?: Theme
  blocks: Block[]
  updated: number
}
export type Component = Item['kind']
export const container = (b: Block) => b.item.kind === 'letter' || b.item.kind === 'expand'
export function nameOf(b: Block) {
  const k = b.item.kind
  return k === 'text' ? '文字' : k === 'image' ? '单图' : k === 'divider' ? '分隔线' : meta(k).name
}
export function block(item: Item): Block {
  const result: Block = { id: crypto.randomUUID(), item, children: [], space: 16 }
  if (item.kind === 'letter') {
    // Move the legacy built-in album into an independent, editable child.
    result.children = [
      block({
        ...createWork('roll'),
        photos: item.photos,
        fit: item.fit,
        speed: item.speed,
        reverse: item.reverse,
      }),
    ]
    result.item = { ...item, photos: [] }
  }
  return result
}
export function makeBlock(k: Component): Block {
  switch (k) {
    case 'text':
      return block({
        kind: k,
        role: 'body',
        content: '',
        size: 16,
        bold: false,
        align: 'left',
        color: '#252632',
      })
    case 'image':
      return block({ kind: k, photo: defaultPhotos('roll')[0], caption: '' })
    case 'divider':
      return block({ kind: k })
    default:
      return block(createWork(k))
  }
}
export function createArticle(w?: Work): Article {
  return {
    version: 2,
    id: w?.id ?? crypto.randomUUID(),
    title: w?.title ?? '',
    author: '',
    updated: w?.updated ?? Date.now(),
    blocks: w ? [block(w)] : [],
  }
}
export function example(): Article {
  const intro = block({
    kind: 'text',
    size: 16,
    bold: false,
    align: 'left',
    color: '#343643',
    content:
      '六月的风吹过操场，我们又站在了校门口。这一次，想把没来得及说的话和那几张照片，一起装进信里。',
  })
  const letter = makeBlock('letter')
  const quiz = block({
    ...createWork('quiz'),
    quiz: '还记得第一次班游去了哪里吗？',
    options: ['山里', '海边'],
    feedback: ['答对啦！那天大家一起爬到了山顶。', '海边是第二年去的。第一次我们登上了山顶。'],
  })
  letter.children.push(quiz)
  const heading = block({
    kind: 'text',
    size: 20,
    bold: true,
    align: 'left',
    color: '#262435',
    content: '下一站，山海之间',
  })
  const end = block({
    kind: 'text',
    size: 16,
    bold: false,
    align: 'center',
    color: '#6351e8',
    content: '愿我们在更大的世界里重逢。',
  })
  return {
    ...createArticle(),
    title: '这个夏天，写给未来的你',
    author: '毕业季特刊',
    blocks: [intro, letter, heading, makeBlock('swipe'), makeBlock('divider'), end],
  }
}
export function cloneBlock(b: Block): Block {
  return { ...b, id: crypto.randomUUID(), children: b.children.map(cloneBlock) }
}
export interface Row {
  block: Block
  parent: string
  index: number
  depth: number
  path: string
}
export function walk(blocks: Block[], parent = '', prefix = '', depth = 0): Row[] {
  return blocks.flatMap((b, i) => {
    const path = prefix + (i + 1)
    return [
      { block: b, index: i, depth, parent, path },
      ...walk(b.children, b.id, path + '.', depth + 1),
    ]
  })
}
export const getList = (blocks: Block[], parent: string) =>
  parent ? (walk(blocks).find((r) => r.block.id === parent)?.block.children ?? []) : blocks
export function changeList(blocks: Block[], parent: string, fn: (bs: Block[]) => Block[]): Block[] {
  if (!parent) return fn(blocks)
  return blocks.map((b) =>
    b.id === parent
      ? { ...b, children: fn(b.children) }
      : b.children.length
        ? { ...b, children: changeList(b.children, parent, fn) }
        : b,
  )
}
export function insert(blocks: Block[], parent: string, at: number, items: Block[]) {
  return changeList(blocks, parent, (bs) => [...bs.slice(0, at), ...items, ...bs.slice(at)])
}
export function remove(blocks: Block[], r: Row) {
  return changeList(blocks, r.parent, (bs) => bs.filter((b) => b.id !== r.block.id))
}
export function move(blocks: Block[], id: string, parent: string, at: number) {
  const rows = walk(blocks),
    from = rows.find((r) => r.block.id === id),
    target = rows.find((r) => r.block.id === parent)
  if (
    !from ||
    id === parent ||
    (parent && (!target || !container(target.block))) ||
    walk(from.block.children).some((r) => r.block.id === parent)
  )
    return blocks
  const pos = from.parent === parent && from.index < at ? at - 1 : at
  if (from.parent === parent && pos === from.index) return blocks
  return insert(remove(blocks, from), parent, pos, [from.block])
}
export function problem(b: Block) {
  const v = b.item
  if (v.kind === 'text') return v.content.trim() ? '' : '请填写段落文字'
  if (v.kind === 'divider' || v.kind === 'image') return ''
  if (v.kind === 'expand' && !v.body.trim() && !b.children.length) return '请填写正文或添加展开内容'
  return validate(v)
}
function pictures(item: Item) {
  switch (item.kind) {
    case 'image':
      return [item.photo]
    case 'text':
    case 'divider':
    case 'letter':
      return []
    default:
      return workPhotos(item)
  }
}
export function allPhotos(a: Article) {
  return walk(a.blocks).flatMap((r) => pictures(r.block.item))
}
export function replacePhotos(a: Article, photos: Picture[]): Article {
  let index = 0
  function apply(b: Block): Block {
    const item = b.item,
      count = pictures(item).length
    const updated = photos.slice(index, index + count)
    index += count
    return {
      ...b,
      item: !count
        ? item
        : item.kind === 'image'
          ? { ...item, photo: updated[0] }
          : 'photos' in item
            ? replaceWorkPhotos(item, updated)
            : item,
      children: b.children.map(apply),
    }
  }
  return { ...a, blocks: a.blocks.map(apply) }
}
export function cover(a: Article): Kind | undefined {
  for (const {
    block: { item },
  } of walk(a.blocks))
    if ('photos' in item) return item.kind
}
const db = createStore('yuezhi-studio', 'works')
export const allWorks = async () =>
  (await values<Work | Article>(db))
    .map((w) => ('blocks' in w ? w : createArticle(w)))
    .sort((a, b) => b.updated - a.updated)
export const writeWork = (a: Article) => set(a.id, a, db)
export const removeWork = (id: string) => del(id, db)
