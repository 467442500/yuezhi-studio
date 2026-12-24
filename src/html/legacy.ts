import { block, type Block } from '../article'
import { createWork, type Layer, type Work } from '../model'
import { themes, defaultTheme, type Placement } from '../design'
import { style, number, color, font, paragraph, type ReadPhoto } from './reader'

// V1.0 and V1.1 exported only the reader view. Reconstruct known components
// from its geometry and visible text, never from executable code or raw markup.
function frame(el: Element): Placement {
  const s = style(el)
  return {
    ...(s.borderRadius.endsWith('px') && { radius: number(s.borderRadius, 0, 60, 0) }),
    opacity: Math.round(number(s.opacity, 0.05, 1, 1) * 100),
    shadow: !!s.boxShadow && s.boxShadow !== 'none',
  }
}
function unpack(el: Element) {
  const s = style(el)
  if (!s.marginLeft || !s.marginRight || !el.firstElementChild) return { face: el }
  const appearance: Placement = {
    ...frame(el),
    width: number(s.width, 20, 100, 100),
    align: s.marginLeft !== 'auto' ? 'left' : s.marginRight !== 'auto' ? 'right' : 'center',
  }
  return { face: el.firstElementChild, appearance }
}
const lines = (items: Element[]) => items.map((e) => e.textContent).join('')
const directText = (el: Element) => Array.from(el.querySelectorAll(':scope > text'))

async function effect(el: Element, read: ReadPhoto): Promise<Work | undefined> {
  const buttons = Array.from(el.querySelectorAll('g[role="button"]'))
  if (buttons.length === 2) {
    const svg = buttons[0].closest('svg')!
    const panels = buttons.map((b) => b.nextElementSibling)
    if (!panels[0] || !panels[1]) return
    const w = createWork('quiz')
    w.quiz = lines(directText(svg))
    for (const i of [0, 1]) {
      w.options[i] = buttons[i].getAttribute('aria-label') || lines(directText(buttons[i]).slice(1))
      const labels = directText(panels[i]!)
      w.feedback[i] = lines(labels.slice(1))
      w.color = color(labels[0]?.getAttribute('fill'), w.color)
    }
    return w
  }
  if (buttons.length === 1 && buttons[0].getAttribute('aria-label') === '点击揭晓答案') {
    const labels = directText(buttons[0].closest('svg')!)
    const w = createWork('reveal')
    w.question = lines(labels.filter((e) => e.getAttribute('font-size') === '19'))
    w.answer = lines(labels.filter((e) => e.getAttribute('font-size') === '16'))
    w.color = color(
      buttons[0].querySelector('rect[width="144"]')?.getAttribute('fill') ?? null,
      w.color,
    )
    return w
  }
  const motion = el.querySelector('animateTransform[repeatCount="indefinite"]')
  const images = Array.from(el.querySelectorAll('image, img'))
  const swipe = style(el).overflowX === 'auto' || !!el.querySelector('[style*="scroll-snap-type"]')
  if (!motion && !swipe) return
  // Looping albums append enough frames to fill the viewport beyond the last photo.
  const compact = !!el.querySelector('image > animate[attributeName="x"]')
  const count =
    images.length - (motion && !compact ? (images[1]?.getAttribute('x') === '360' ? 1 : 3) : 0)
  if (count < 2 || count > 12) return
  const w = createWork(motion ? 'roll' : 'swipe')
  w.photos = await Promise.all(images.slice(0, count).map(read))
  w.fit =
    !!images[0].getAttribute('preserveAspectRatio')?.includes('meet') ||
    style(images[0]).objectFit === 'contain'
  if (motion) {
    w.reverse = (motion.getAttribute('from') || motion.getAttribute('values') || '').startsWith('-')
    w.speed = number(String(parseFloat(motion.getAttribute('dur') || '') / count), 1, 30, 4)
  } else {
    const hint = el.querySelector('p')
    if (hint) w.color = color(style(hint).color, w.color)
  }
  return w
}

async function readLayer(el: Element, read: ReadPhoto): Promise<Layer | undefined> {
  const d = el.firstElementChild
  if (!d) return
  const s = style(el)
  const [x, y, wBox, hBox] = el.getAttribute('data-yz-box')?.split(',') ?? []
  const width = number(wBox ?? s.width, 4, 100, 50),
    height = number(hBox ?? s.height, 4, 100, 50)
  const base: Omit<Layer, 'data'> = {
    id: crypto.randomUUID(),
    box: {
      x: number(x ?? s.left, 0, 100 - width, 0),
      y: number(y ?? s.top, 0, 100 - height, 0),
      width,
      height,
    },
    mask: s.borderRadius === '50%' ? 'oval' : parseFloat(s.borderRadius) ? 'rounded' : 'rect',
    appearance: frame(el),
  }
  if (d.localName === 'img') return { ...base, data: { kind: 'sticker', photo: await read(d) } }
  const hotspot = d.hasAttribute('data-yz-hotspot')
  if (d.localName === 'details' || hotspot) {
    const img = d.querySelector('img,image')
    if (!img) return
    return {
      ...base,
      data: {
        kind: 'hotspot',
        photo: await read(img),
        invisible: !d.querySelector(hotspot ? 'text' : 'svg'),
        color: color(d.querySelector('rect')?.getAttribute('fill') ?? null, '#6351e8'),
        text: d.querySelector('summary,g[role="button"]')?.getAttribute('aria-label') || '点击查看',
      },
    }
  }
  const w = await effect(d, read)
  if (w)
    return {
      ...base,
      data: w,
      carousel: w.kind === 'roll' && d.querySelector('image')?.getAttribute('width') === '360',
    }
  const label = d.querySelector('text')
  if (!label) return
  const pos = d.getAttribute('preserveAspectRatio') || ''
  return {
    ...base,
    data: {
      kind: 'caption',
      text: label.textContent || '',
      color: color(label.getAttribute('fill'), '#ffffff'),
      font: font(style(d).fontFamily),
      bold: Number(label.getAttribute('font-weight')) >= 600,
      tracking: number(style(d).letterSpacing, 0, 10, 0),
      align: pos.includes('xMin') ? 'left' : pos.includes('xMax') ? 'right' : 'center',
    },
  }
}

async function readBlock(el: Element, read: ReadPhoto, depth: number): Promise<Block> {
  if (depth > 12) throw Error('这篇文章嵌套超过 12 层。')
  const first = el.localName === 'p' ? el : el.firstElementChild
  if (!first) throw Error('缺少组件。')
  const space = number(style(el).paddingBottom, 0, 56, 16)
  const fold = first.hasAttribute('data-yz-fold')
  if (first.localName === 'details' || fold) {
    const summary = fold ? first : first.firstElementChild
    const cover = summary?.firstElementChild
    if (!summary || !cover) throw Error('缺少封面。')
    const { face, appearance } = unpack(cover)
    const picture = face.localName === 'img' ? face : face.querySelector('image')
    const w = createWork(picture ? 'expand' : 'letter')
    const hint = summary.querySelector('span')
    if (fold)
      w.color = color(
        first.querySelector('rect[width="132"]')?.getAttribute('fill') ?? null,
        w.color,
      )
    else if (hint) w.color = color(style(hint).backgroundColor, w.color)
    const rest = fold
      ? Array.from(first.lastElementChild?.lastElementChild?.children ?? [])
      : Array.from(first.children).slice(1)
    const intro = rest[0] && style(rest[0]).backgroundColor ? rest.shift() : undefined
    if (picture) {
      w.photos = [await read(picture)]
      w.fit =
        !!picture.getAttribute('preserveAspectRatio')?.includes('meet') ||
        style(picture).objectFit === 'contain'
      w.body = intro?.textContent || ''
    } else {
      w.to = intro?.querySelector('strong')?.textContent?.replace(/，$/, '') || ''
      const ps = intro?.querySelectorAll('p')
      w.text = ps?.[0]?.textContent || ''
      w.sender = ps?.[1]?.textContent || ''
    }
    const b = block(w)
    b.children = await Promise.all(rest.map((child) => readBlock(child, read, depth + 1)))
    return { ...b, space, appearance }
  }
  const { face, appearance } = unpack(first)
  const caption = first.nextElementSibling?.textContent || ''
  if (face.localName === 'p') {
    const s = style(face)
    const role = s.borderLeftWidth
      ? 'quote'
      : parseInt(s.fontSize) < 15
        ? 'note'
        : parseInt(s.fontWeight) >= 600 && parseInt(s.fontSize) >= 18
          ? 'title'
          : 'body'
    return { ...paragraph(face.textContent || '', face, role), space }
  }
  if (face.localName === 'img')
    return { ...block({ kind: 'image', caption, photo: await read(face) }), appearance, space }
  const overlay = face.hasAttribute('data-yz-overlay')
  if (style(face).position === 'relative' || overlay) {
    const base = face.firstElementChild
    if (!base) throw Error('缺少底图。')
    const w = createWork('overlay')
    w.body = caption
    w.photos = base.localName === 'img' ? [await read(base)] : []
    w.layers = []
    for (const node of Array.from(face.children).slice(1)) {
      const l = await readLayer(overlay ? (node.firstElementChild ?? node) : node, read)
      if (!l) throw Error('无法识别图层。')
      w.layers.push(l)
    }
    return { ...block(w), appearance, space }
  }
  const line = face.firstElementChild
  if (line && style(line).borderTopWidth)
    return {
      ...block({ kind: 'divider', color: color(style(line).borderTopColor, '#dedee8') }),
      space,
    }
  const w = await effect(face, read)
  if (!w) throw Error('无法识别组件。')
  return { ...block(w), appearance, space }
}

export async function legacyArticle(article: Element | DocumentFragment, read: ReadPhoto) {
  if (article.children.length === 1 && article.firstElementChild?.hasAttribute('data-yz-body')) {
    const sections = Array.from(article.firstElementChild.children)
    if (!sections.length) return
    const blocks = await Promise.all(sections.map((el) => readBlock(el, read, 0)))
    return { title: '', author: '', blocks, theme: undefined }
  }
  // 「复制 HTML 源码」 emits only the body sections, without an article wrapper.
  const fragment = article.nodeType === Node.DOCUMENT_FRAGMENT_NODE
  const title = article.querySelector(':scope > h1')
  if (!fragment && (!title || style(article as Element).maxWidth !== '677px')) return
  const sections = Array.from(article.children).filter((el) => el.localName === 'section')
  if (
    fragment &&
    (sections.length !== article.children.length ||
      !sections.every((el) => style(el).overflowWrap === 'anywhere') ||
      Array.from(article.childNodes).some(
        (el) => el.nodeType === Node.TEXT_NODE && el.textContent?.trim(),
      ))
  )
    return
  if (!sections.length || !sections.every((el) => style(el).paddingBottom)) return
  const author = article.querySelector(':scope > p')?.textContent || ''
  const s = title && style(title)
  const accent = color(s?.color ?? null, defaultTheme.accent)
  const theme = s?.fontFamily
    ? themes.find((t) => t.style.accent === accent)?.style || {
        ...defaultTheme,
        accent,
        font: font(s.fontFamily),
      }
    : undefined
  const blocks = await Promise.all(sections.map((el) => readBlock(el, read, 0)))
  return { title: title?.textContent || '', author, theme, blocks }
}
