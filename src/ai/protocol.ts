import { z } from 'zod'
import {
  allPhotos,
  makeBlock,
  insert,
  move,
  remove,
  changeList,
  getList,
  walk,
  container,
  problem,
  type Article,
  type Block,
} from '../article'
import {
  createLayer,
  createWork,
  screenBox,
  shownPhotos,
  type Layer,
  type Picture,
  type Work,
} from '../model'
import { paragraphStyle, themed, themes, type Theme } from '../design'

const num = (min: number, max: number) => z.number().min(min).max(max)
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/)
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/)
const font = z.enum(['sans', 'serif', 'kai'])
const align = z.enum(['left', 'center', 'right'])
const percent = num(0, 100)
const photo = z.union([id, z.strictObject({ ref: id, x: percent, y: percent })])
const appearance = z.strictObject({
  radius: num(0, 60).optional(),
  opacity: num(5, 100).optional(),
  shadow: z.boolean().optional(),
})
const placement = appearance.extend({ width: num(20, 100).optional(), align: align.optional() })
const theme = z.strictObject({
  accent: color,
  ink: color,
  font,
  size: num(13, 22),
  leading: num(1.2, 2.5),
  tracking: num(0, 5),
})
const text = (n: number) => z.string().max(n)
const album = {
  photos: z.array(photo).min(2).max(12).optional(),
  fit: z.boolean().optional(),
  speed: num(1, 30).optional(),
  reverse: z.boolean().optional(),
}
const quiz = {
  quiz: text(64),
  options: z.tuple([text(20), text(20)]),
  feedback: z.tuple([text(100), text(100)]),
}
const reveal = { question: text(64), answer: text(150) }
const effect = { color: color.optional() }
const frame = z
  .strictObject({ x: percent, y: percent, width: num(4, 100), height: num(4, 100) })
  .refine(
    (b) => b.x + b.width <= 100.0001 && b.y + b.height <= 100.0001,
    '图层超出底图，请缩小尺寸或调整位置',
  )
const layerBase = z.strictObject({
  id: id.optional(),
  box: frame.optional(),
  appearance: appearance.optional(),
  mask: z.enum(['rect', 'rounded', 'oval']).optional(),
  keepRatio: z.boolean().optional(),
})
const layerSpec = z.discriminatedUnion('kind', [
  layerBase.extend({ kind: z.enum(['carousel', 'roll', 'swipe']), ...album, ...effect }),
  layerBase.extend({ kind: z.literal('quiz'), ...quiz, ...effect }),
  layerBase.extend({ kind: z.literal('reveal'), ...reveal, ...effect }),
  layerBase.extend({
    kind: z.literal('caption'),
    text: text(60),
    font: font.optional(),
    bold: z.boolean().optional(),
    align: align.optional(),
    tracking: num(0, 10).optional(),
    ...effect,
  }),
  layerBase.extend({
    kind: z.literal('hotspot'),
    text: text(9),
    photo,
    invisible: z.boolean().optional(),
    ...effect,
  }),
  layerBase.extend({ kind: z.literal('sticker'), photo }),
])
const base = z.strictObject({ id: id.optional(), space: num(0, 56).optional() })
const graphic = base.extend({ appearance: placement.optional() })
const children = { children: z.array(z.unknown()).max(200).optional() }
const component = z.discriminatedUnion('kind', [
  base.extend({
    kind: z.literal('text'),
    content: text(20000),
    role: z.enum(['body', 'title', 'quote', 'note']).optional(),
    font: font.optional(),
    size: num(12, 36).optional(),
    leading: num(1.2, 2.5).optional(),
    tracking: num(0, 6).optional(),
    align: align.optional(),
    bold: z.boolean().optional(),
    ...effect,
  }),
  base.extend({ kind: z.literal('divider'), ...effect }),
  graphic.extend({ kind: z.literal('image'), photo, caption: text(160).optional() }),
  graphic.extend({ kind: z.enum(['roll', 'swipe']), ...album, ...effect }),
  graphic.extend({ kind: z.literal('quiz'), ...quiz, ...effect }),
  graphic.extend({ kind: z.literal('reveal'), ...reveal, ...effect }),
  graphic.extend({
    kind: z.literal('letter'),
    to: text(12),
    text: text(400),
    sender: text(14),
    ...children,
    ...effect,
  }),
  graphic.extend({
    kind: z.literal('expand'),
    photo,
    body: text(4000).optional(),
    fit: z.boolean().optional(),
    ...children,
    ...effect,
  }),
  graphic.extend({
    kind: z.literal('overlay'),
    photo: photo.optional(),
    caption: text(160).optional(),
    layers: z.array(layerSpec).max(32).optional(),
  }),
])
const index = z.number().int().min(0).max(200).optional()
const location = { parentId: id.optional(), index }
const target = { id, layerId: id.optional() }
const op = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('update'),
    ...target,
    changes: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({ op: z.literal('insert'), ...location, block: component }),
  z.strictObject({ op: z.literal('remove'), ...target }),
  z.strictObject({ op: z.literal('move'), ...target, ...location }),
  z.strictObject({ op: z.literal('addLayer'), id, layer: layerSpec, index }),
])
const planSpec = z.strictObject({
  version: z.literal(1),
  title: text(64).optional(),
  author: text(32).optional(),
  theme: z.union([z.string().min(1), theme]).optional(),
  blocks: z.array(component).min(1).max(200).optional(),
  ops: z.array(op).min(1).max(160).optional(),
})
type LayerSpec = z.infer<typeof layerSpec>
type NodeSpec = z.infer<typeof component>
type Ref = z.infer<typeof photo>
const sampleNames = ['lake', 'beach', 'town', 'sea', 'mountain', 'island', 'alps', 'valley']
export function library(doc: Article, uploads: Picture[] = []) {
  const photos = new Map<string, Picture>()
  for (const key of sampleNames)
    photos.set(key, { id: key, name: key + '.jpg', src: '/album/' + key + '.jpg', x: 50, y: 50 })
  for (const p of [...allPhotos(doc), ...uploads]) photos.set(p.id, p)
  return photos
}
export function contextOf(doc: Article, uploads: Picture[], focus: string, selected: string) {
  const selectedItem = walk(doc.blocks).find((r) => r.block.id === focus)?.block.item
  const layers = selectedItem?.kind === 'overlay' ? selectedItem.layers : undefined
  return {
    article: structure(doc),
    selectedId: focus || undefined,
    selectedLayerId: (layers?.find((l) => l.id === selected) ?? layers?.at(-1))?.id,
    assets: [...library(doc, uploads).values()].map((p) => ({
      ref: p.id,
      name: p.name.slice(0, 120),
      ...(p.original && { width: p.original.width, height: p.original.height }),
    })),
    attached: uploads.map((p) => p.id),
  }
}

function ref(p: Picture): Ref {
  return p.x === 50 && p.y === 50 ? p.id : { ref: p.id, x: p.x, y: p.y }
}
function effectFields(w: Work) {
  const { kind, color, photos, fit, speed, reverse, question, answer, quiz, options, feedback } = w
  if (kind === 'roll' || kind === 'swipe')
    return { kind, color, photos: photos.map(ref), fit, speed, reverse }
  if (kind === 'quiz') return { kind, color, quiz, options, feedback }
  if (kind === 'reveal') return { kind, color, question, answer }
  throw new Error('此互动无法放进图层')
}
function describeLayer(l: Layer) {
  const { data: d, id, box, mask, appearance, keepRatio } = l
  const fields = 'photos' in d ? effectFields(d) : 'photo' in d ? { ...d, photo: ref(d.photo) } : d
  return { ...fields, kind: l.carousel ? 'carousel' : d.kind, id, box, mask, appearance, keepRatio }
}
function describe(b: Block): Record<string, unknown> {
  const { item: w, id, space, appearance } = b,
    common = { id, space, appearance }
  switch (w.kind) {
    case 'image':
      return { ...common, kind: w.kind, photo: ref(w.photo), caption: w.caption }
    case 'text':
    case 'divider':
      return { id, space, ...w }
    case 'expand':
      return {
        ...common,
        kind: w.kind,
        photo: w.photos[0] && ref(w.photos[0]),
        body: w.body,
        color: w.color,
        fit: w.fit,
        children: b.children.map(describe),
      }
    case 'letter':
      return {
        ...common,
        kind: w.kind,
        to: w.to,
        text: w.text,
        sender: w.sender,
        color: w.color,
        children: b.children.map(describe),
      }
    case 'overlay':
      return {
        ...common,
        kind: w.kind,
        photo: w.photos[0] && ref(w.photos[0]),
        caption: w.body,
        layers: w.layers?.map(describeLayer),
      }
    default:
      return { ...common, ...effectFields(w) }
  }
}
export function structure(doc: Article) {
  return {
    version: 1,
    title: doc.title,
    author: doc.author,
    theme: doc.theme,
    blocks: doc.blocks.map(describe),
  }
}

export function parseJSON(raw: string): unknown {
  try {
    return JSON.parse(
      raw
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, ''),
    )
  } catch {
    throw new Error('没有得到完整的 JSON，请重试或缩短请求。')
  }
}
export function reason(e: unknown) {
  if (e instanceof z.ZodError) {
    const issue = e.issues[0]
    return '格式不正确 · ' + (issue.path.join('.') || '指令') + ' · ' + issue.message.slice(0, 200)
  }
  return e instanceof Error ? e.message : '无法修改文章，请重试'
}
function merge(original: Record<string, unknown>, changes: Record<string, unknown>) {
  if (
    Object.keys(changes).some((k) =>
      ['id', 'kind', '__proto__', 'constructor', 'prototype'].includes(k),
    )
  )
    throw new Error('不能直接修改标识或类型，请用插入和删除操作。')
  const next = { ...original, ...changes }
  for (const k of ['appearance', 'box']) {
    const delta = changes[k]
    if (typeof delta === 'object' && delta && !Array.isArray(delta))
      next[k] = { ...(original[k] as object), ...delta }
  }
  return next
}
function lookupTheme(input: string | Theme) {
  if (typeof input !== 'string') return input
  const match = themes.find((t) => t.name === input)
  if (!match) throw new Error('未知风格，请选择现有风格或填写完整配色。')
  return match.style
}

// Parse an entire transaction in memory. No write or partial result escapes before validation.
export function applyPlan(
  doc: Article,
  raw: unknown,
  uploads: Picture[] = [],
  mode: 'replace' | 'edit' | 'auto' = 'auto',
) {
  const plan = planSpec.parse(raw)
  if (plan.blocks && (plan.ops || mode === 'edit'))
    throw new Error('修改模式只接受局部操作，已保留整篇原稿。')
  if (!plan.blocks && mode === 'replace') throw new Error('写整篇需要提供 blocks。')
  if (
    !plan.blocks &&
    !plan.ops &&
    plan.theme === undefined &&
    plan.title === undefined &&
    plan.author === undefined
  )
    throw new Error('没有可执行的修改。')
  const assets = library(doc, uploads)
  const currentTheme = plan.theme ? lookupTheme(plan.theme) : doc.theme
  function resolve(value: Ref): Picture {
    const key = typeof value === 'string' ? value : value.ref
    const p = assets.get(key)
    if (!p) throw new Error('找不到图片 ' + key + '，请先添加素材。')
    return {
      ...p,
      x: typeof value === 'string' ? 50 : value.x,
      y: typeof value === 'string' ? 50 : value.y,
    }
  }
  function albumPhotos(values: Ref[]) {
    const photos = values.map(resolve)
    if (new Set(photos.map((p) => p.id)).size !== photos.length)
      throw new Error('同一相册请使用不同的照片。')
    return photos
  }
  function interaction(
    s: Extract<NodeSpec | LayerSpec, { kind: 'roll' | 'swipe' | 'carousel' | 'quiz' | 'reveal' }>,
  ): Work {
    const w = createWork(s.kind === 'carousel' ? 'roll' : s.kind)
    w.color = s.color ?? currentTheme?.accent ?? w.color
    if (s.kind === 'quiz') return { ...w, quiz: s.quiz, options: s.options, feedback: s.feedback }
    if (s.kind === 'reveal') return { ...w, question: s.question, answer: s.answer }
    return {
      ...w,
      photos: s.photos ? albumPhotos(s.photos) : shownPhotos(w),
      speed: s.speed ?? (s.kind === 'carousel' ? 2 : 4),
      fit: s.fit ?? false,
      reverse: s.reverse ?? false,
    }
  }
  function layer(s: LayerSpec, i: number, tv: boolean): Layer {
    const l = createLayer(s.kind, i)
    const { id, box, appearance, mask, keepRatio, kind, ...fields } = s
    if (id) l.id = id
    const screen = tv && i === 0 && ['roll', 'swipe', 'carousel'].includes(kind)
    l.box = box ?? (screen ? screenBox : l.box)
    l.mask = mask ?? (screen ? 'rounded' : l.mask)
    l.appearance = appearance
    l.keepRatio = keepRatio
    switch (s.kind) {
      case 'sticker':
        l.data = { kind: s.kind, photo: resolve(s.photo) }
        break
      case 'hotspot':
        l.data = {
          kind: s.kind,
          photo: resolve(s.photo),
          text: s.text,
          invisible: s.invisible ?? false,
          color: s.color ?? currentTheme?.accent ?? '#6351e8',
        }
        break
      case 'caption':
        l.data = { kind: s.kind, ...fields, text: s.text, color: s.color ?? '#ffffff' }
        break
      default:
        l.data = interaction(s)
    }
    return l
  }
  let created = 0
  function build(s: NodeSpec, depth = 0): Block {
    if (depth > 12 || ++created > 600) throw new Error('一次操作最多处理 600 项，嵌套最多 12 层。')
    const b = makeBlock(s.kind)
    if (s.id) b.id = s.id
    b.space = s.space ?? 16
    if ('appearance' in s) b.appearance = s.appearance
    b.children = []
    switch (s.kind) {
      case 'text': {
        const { id, space, ...v } = s
        const role = v.role ?? 'body'
        b.item = { ...paragraphStyle(role, currentTheme), ...v, role }
        break
      }
      case 'divider':
        b.item = { kind: 'divider', color: s.color ?? currentTheme?.accent }
        break
      case 'image':
        b.item = { kind: 'image', photo: resolve(s.photo), caption: s.caption ?? '' }
        break
      case 'letter':
      case 'expand': {
        const w = createWork(s.kind)
        w.color = s.color ?? currentTheme?.accent ?? w.color
        b.item =
          s.kind === 'letter'
            ? { ...w, to: s.to, text: s.text, sender: s.sender, photos: [] }
            : { ...w, body: s.body ?? '', photos: [resolve(s.photo)], fit: s.fit ?? false }
        b.children = (s.children ?? []).map((child) => build(component.parse(child), depth + 1))
        break
      }
      case 'overlay': {
        const w = createWork('overlay')
        w.photos = s.photo ? [resolve(s.photo)] : []
        w.body = s.caption ?? ''
        w.layers = (s.layers ?? []).map((v, i) => layer(v, i, !s.photo))
        b.item = w
        break
      }
      default:
        b.item = interaction(s)
    }
    return b
  }
  let blocks = plan.blocks
    ? plan.blocks.map((s) => build(s))
    : plan.theme
      ? doc.blocks.map((b) => themed(b, currentTheme!))
      : doc.blocks
  function row(key: string) {
    const r = walk(blocks).find((r) => r.block.id === key)
    if (!r) throw new Error('找不到组件 ' + key + '，请重新读取画布。')
    return r
  }
  function destination(parent = '') {
    if (parent && !container(row(parent).block))
      throw new Error('只能放在信封、展开区或文章正文中。')
    return getList(blocks, parent)
  }
  function checkIndex(i: number, max: number) {
    if (i > max) throw new Error('插入位置超出范围。')
    return i
  }
  let selected = ''
  let selectedLayer = ''
  for (const action of plan.ops ?? []) {
    selectedLayer = ''
    if (action.op === 'insert') {
      const list = destination(action.parentId)
      const added = build(action.block)
      selected = added.id
      blocks = insert(
        blocks,
        action.parentId ?? '',
        checkIndex(action.index ?? list.length, list.length),
        [added],
      )
      continue
    }
    const r = row(action.id),
      b = r.block
    selected = b.id
    if (action.op === 'addLayer' || action.layerId) {
      const w = b.item
      if (w.kind !== 'overlay') throw new Error('请在图片叠加组件中操作图层。')
      const layers = [...(w.layers ?? [])]
      if (action.op === 'addLayer') {
        const i = checkIndex(action.index ?? layers.length, layers.length)
        layers.splice(i, 0, layer(action.layer, i, !w.photos.length))
        selectedLayer = layers[i].id
      } else {
        const i = layers.findIndex((l) => l.id === action.layerId)
        if (i < 0) throw new Error('找不到指定图层，请重新读取画布。')
        const l = layers[i]
        if (action.op === 'remove') layers.splice(i, 1)
        else if (action.op === 'move') {
          if (action.parentId) throw new Error('图层只能在同一底图内移动。')
          layers.splice(i, 1)
          layers.splice(checkIndex(action.index ?? layers.length, layers.length), 0, l)
          selectedLayer = l.id
        } else {
          layers[i] = layer(
            layerSpec.parse(merge(describeLayer(l), action.changes)),
            i,
            !w.photos.length,
          )
          selectedLayer = l.id
        }
      }
      blocks = changeList(blocks, r.parent, (list) =>
        list.map((v) => (v === b ? { ...b, item: { ...w, layers } } : v)),
      )
    } else if (action.op === 'remove') {
      blocks = remove(blocks, r)
      selected = r.parent
    } else if (action.op === 'move') {
      const parent = action.parentId ?? ''
      const list = destination(parent)
      const at = checkIndex(
        action.index ?? list.length - (r.parent === parent ? 1 : 0),
        list.length - (r.parent === parent ? 1 : 0),
      )
      if (parent === b.id || walk(b.children).some((c) => c.block.id === parent))
        throw new Error('不能把组件放进自身。')
      blocks = move(blocks, b.id, parent, at + (r.parent === parent && r.index < at ? 1 : 0))
    } else {
      const updated = merge(describe(b), action.changes)
      if (b.item.kind === 'text' && 'role' in action.changes) {
        for (const k of Object.keys(paragraphStyle('body')))
          if (!(k in action.changes)) delete updated[k]
      }
      const next = build(component.parse(updated))
      blocks = changeList(blocks, r.parent, (list) => list.map((v) => (v === b ? next : v)))
    }
  }
  const title = plan.title ?? doc.title
  if (!title.trim()) throw new Error('文章需要标题。')
  if (!blocks.length) throw new Error('文章至少需要一个组件。')
  const rows = walk(blocks)
  if (rows.length > 300 || rows.some((r) => r.depth > 12)) throw new Error('文章过长或嵌套过深。')
  if (new Set(rows.map((r) => r.block.id)).size !== rows.length) throw new Error('组件 ID 重复。')
  for (const { block: b, path } of rows) {
    const error = problem(b)
    if (error) throw new Error('第 ' + path + ' 项 · ' + error)
    const layers = b.item.kind === 'overlay' ? (b.item.layers ?? []) : []
    if (layers.length > 32 || new Set(layers.map((l) => l.id)).size !== layers.length)
      throw new Error('图层过多或 ID 重复。')
  }
  return {
    doc: { ...doc, title, author: plan.author ?? doc.author, theme: currentTheme, blocks },
    selected,
    selectedLayer,
    message: plan.blocks
      ? '已生成 ' + rows.length + ' 个组件'
      : '已更新文章' + (plan.ops ? '，完成 ' + plan.ops.length + ' 处编辑' : ''),
  }
}
