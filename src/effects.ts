import { allPhotos, replacePhotos, type Article, type Block } from './article'
import { structure } from './ai/protocol'
import { asset } from './asset'
import {
  blockStyle,
  fonts,
  inlineStyle,
  layerStyle,
  paragraphCSS,
  type Theme,
  type Placement,
} from './design'
import { overlayAspect, shownPhotos, type Work, type Picture, type Layer } from './model'
import television from './tv.svg?raw'
import foldStyles from './folds.css?inline'

export const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
function wrap(str: string, limit: number) {
  const rows: string[] = []
  for (const p of str.split('\n')) {
    let row = '',
      width = 0
    for (const ch of p) {
      const size = /[ .,il]/.test(ch) ? 0.6 : 1
      if (width + size > limit) {
        rows.push(row)
        width = 0
        row = ''
      }
      width += size
      row += ch
    }
    rows.push(row)
  }
  return rows
}
const head = (height: number, attr = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 360 ${height}" style="display:block;width:100%;overflow:hidden;font-family:sans-serif" ${attr}>`
const rect = (x: number, y: number, width: number, height: number, color: string, r = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${r}" fill="${color}"/>`
function label(
  s: string,
  x: number,
  y: number,
  size = 16,
  color = '#272533',
  weight = 400,
  anchor = 'middle',
) {
  return `<text text-anchor="${anchor}" x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${weight}">${esc(s)}</text>`
}
const lines = (rows: string[], y: number, size: number, dy: number, bold = false, x = 180) =>
  rows
    .map((line, i) =>
      label(line, x, y + i * dy, size, '#272533', bold ? 700 : 400, x === 180 ? 'middle' : 'start'),
    )
    .join('')
const align = (n: number) => (n === 0 ? 'Min' : n === 100 ? 'Max' : 'Mid')
function picture(
  p: Picture | undefined,
  x: number,
  y: number,
  width: number,
  height: number,
  fit: boolean,
) {
  if (!p) return rect(x, y, width, height, '#eeedf5')
  const scale = fit ? 'xMidYMid meet' : `x${align(p.x)}Y${align(p.y)} slice`
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="${scale}" href="${esc(asset(p.src))}"/>`
}
function strip(w: Work, y: number, height: number, cell: number) {
  const length = w.photos.length * cell
  // A short sequence must still cover the full frame just before it loops.
  const copies = w.photos.length ? Math.ceil(360 / cell) : 0
  const images = [
    ...w.photos,
    ...Array.from({ length: copies }, (_, i) => w.photos[i % w.photos.length]),
  ]
    .map((p, i) => picture(p, i * cell, y, cell - 5, height, w.fit))
    .join('')
  return `<g>${images}<animateTransform attributeName="transform" type="translate" from="${w.reverse ? -length : 0} 0" to="${w.reverse ? 0 : -length} 0" dur="${w.speed * w.photos.length}s" repeatCount="indefinite"/></g>`
}
const clickable = 'style="cursor:pointer" role="button"'
const fade =
  '<animate attributeName="opacity" from="1" to="0" begin="click" dur=".34s" fill="freeze"/><set attributeName="visibility" to="hidden" begin="click+0.34s" fill="freeze"/>'
const btn = (s: string, y: number, color: string) =>
  rect(108, y, 144, 37, color, 19) + label(s, 180, y + 24, 14, 'white', 600)
function reveal(w: Work) {
  const q = wrap(w.question, 14),
    a = wrap(w.answer, 17)
  const top = q.length * 28 + 60,
    h = top + Math.max(177, a.length * 26 + 80)
  return (
    head(h) +
    rect(0, 0, 360, h, '#fff2c6', 14) +
    lines(q, 53, 19, 28, true) +
    rect(18, top, 324, h - top - 18, '#fffdf5', 13) +
    lines(a, top + (h - top - a.length * 26) / 2 + 9, 16, 26) +
    `<g ${clickable} aria-label="点击揭晓答案">${rect(18, top, 324, h - top - 18, '#fffdf5', 13)}
 <g transform="translate(180 ${top + 52}) rotate(7)"><path fill="#ffbd36" d="M0-35 9-27 24-28 26-14 36-4 29 8 29 24 14 25 3 36-10 29-25 29-27 14-36 3-29-9-29-24-13-26Z"/>${label('?', 0, 17, 49, '#543818', 800)}</g>
 ${btn('点击揭晓答案', top + 103, w.color)}${fade}</g></svg>`
  )
}
function quiz(w: Work) {
  const q = wrap(w.quiz, 14),
    choices = w.options.map((s) => wrap(s, 7)),
    answers = w.feedback.map((s) => wrap(s, 16))
  const start = q.length * 28 + 62,
    block = Math.max(choices[0].length, choices[1].length) * 23 + 80
  const h = start + Math.max(block, Math.max(answers[0].length, answers[1].length) * 24 + 15) + 74
  const option = (i: number) => {
    const x = i === 0 ? 16 : 186
    return `<g ${clickable} aria-label="${esc(w.options[i])}">${rect(x, start, 158, block, i ? '#ddd7ff' : '#ffcfb8', 12)}${label(i ? 'B' : 'A', x + 79, start + 39, 26, '#312549', 800)}${choices[i].map((line, j) => label(line, x + 79, start + 70 + j * 23, 15)).join('')}</g>`
  }
  const result = (i: number) =>
    `<g transform="translate(${i ? 720 : 360} 0)">${rect(16, start, 328, h - start - 18, 'white', 12)}${label(i ? '你选择了 B' : '你选择了 A', 180, start + 39, 16, w.color, 600)}${lines(answers[i], start + 79, 16, 24)}</g>`
  const move =
    '<animateTransform attributeName="transform" type="translate" to="-360 0" begin="click" dur=".25s" fill="freeze" restart="never"/>'
  // A click on B moves both nested groups. Its panel covers the default result.
  return (
    head(h) +
    rect(0, 0, 360, h, '#f8f5fe', 14) +
    lines(q, 52, 19, 28, true) +
    `<g>${option(0)}${result(0)}${label('选择一项，查看解析', 180, start + block + 42, 14, w.color).replace('<text ', '<text pointer-events="none" ')}<g>${option(1)}${result(1)}${move}</g>${move}</g></svg>`
  )
}
function markup(w: Work) {
  let content = ''
  switch (w.kind) {
    case 'roll':
      content = head(208) + strip(w, 0, 208, 158) + '</svg>'
      break
    case 'swipe':
      content = `<section style="display:flex;overflow-x:auto;gap:6px;scroll-snap-type:x mandatory;overscroll-behavior-x:contain">${w.photos.map((p) => `<section style="flex:0 0 92%;scroll-snap-align:center">${head(248) + picture(p, 0, 0, 360, 248, w.fit)}</svg></section>`).join('')}</section><p style="text-align:center;font-size:13px;letter-spacing:2px;color:${w.color};margin:12px 0">← 左右滑动查看更多 →</p>`
      break
    case 'reveal':
      content = reveal(w)
      break
    case 'quiz':
      content = quiz(w)
      break
  }
  return `<section style="width:100%;max-width:677px;margin:0 auto;line-height:1.6">${content}</section>`
}
function plain(w: Work) {
  const p = (s: string) => '<p style="white-space:pre-wrap;margin:12px 0">' + esc(s) + '</p>'
  const pics = shownPhotos(w)
    .map(
      (pic) =>
        `<img style="width:100%;display:block;margin-bottom:8px" alt="照片" src="${esc(asset(pic.src))}"/>`,
    )
    .join('')
  switch (w.kind) {
    case 'quiz':
      return p(w.quiz) + w.options.map((o, i) => p(o + '　' + w.feedback[i])).join('')
    case 'reveal':
      return p(w.question) + p(w.answer)
    case 'letter':
      return p(w.to) + p(w.text) + p(w.sender) + pics
    case 'expand':
      return pics + p(w.body)
    default:
      return pics
  }
}

function coverArt(w: Work) {
  const letter = w.kind === 'letter'
  const cover = letter
    ? `<path fill="#f0a16e" d="M42 88 180 12 318 88V198H42Z"/>
 ${rect(61, 40, 238, 124, '#fffef9', 4)}
 <path d="M72 52h216v95H72Z" stroke="#ebc8aa" fill="none"/>
 ${label(w.to, 180, 83, 17, '#5f4435', 600)}
 <path d="M42 88 180 158 318 88V198H42Z" fill="#f9ba92"/><path d="M42 198 180 124 318 198Z" fill="#ffd4ae"/>
 <circle cx="180" cy="139" r="18" fill="#be4738"/>
 <path d="M180 147C160 134 177 129 180 136 185 129 199 135 180 147Z" fill="#fff0d5"/>`
    : picture(w.photos[0], 0, 0, 360, 173, w.fit)
  return cover
}

type Output = 'interactive' | 'expanded' | 'static'
const textStyle = 'overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.85;margin:0;'
function coverMarkup(w: Work) {
  const letter = w.kind === 'letter'
  return (
    head(letter ? 206 : 173) +
    rect(0, 0, 360, 206, letter ? '#fff4e5' : '#f1f6ee') +
    coverArt(w) +
    '</svg>'
  )
}
function intro(w: Work, theme?: Theme) {
  const letter = w.kind === 'letter'
  const type = theme
    ? `font-family:${fonts[theme.font]};font-size:${theme.size}px;line-height:${theme.leading};letter-spacing:${theme.tracking}px;color:${theme.ink}`
    : ''
  return `<section style="background:${letter ? '#fff4e5' : '#f1f6ee'};padding:16px;font-size:16px;${textStyle}${type}">${letter ? `<strong style="color:${w.color}">${esc(w.to)}，</strong><p style="margin:12px 0">${esc(w.text)}</p><p style="text-align:right;margin:0">${esc(w.sender)}</p>` : esc(w.body)}</section>`
}
function framed(html: string, appearance?: Placement) {
  return appearance
    ? `<section style="${inlineStyle(blockStyle(appearance))}">${html}</section>`
    : html
}
export function face(b: Block, mode: Output = 'interactive') {
  const v = b.item
  switch (v.kind) {
    case 'overlay':
      return overlayMarkup(v, mode, b.appearance)
    case 'text':
      return `<p style="overflow-wrap:anywhere;white-space:pre-wrap;margin:0;${inlineStyle(paragraphCSS(v))}">${esc(v.content)}</p>`
    case 'image':
      return (
        framed(
          `<img alt="${esc(v.caption || '插图')}" src="${esc(asset(v.photo.src))}" style="display:block;width:100%;height:auto"/>`,
          b.appearance,
        ) +
        (v.caption
          ? `<p style="${textStyle}text-align:center;color:#777985;font-size:13px;padding-top:6px">${esc(v.caption)}</p>`
          : '')
      )
    case 'divider':
      return `<section style="padding:10px 0"><section style="border-top:1px solid ${v.color ?? '#dedee8'};width:70%;margin:auto"></section></section>`
    case 'letter':
    case 'expand':
      return framed(coverMarkup(v), b.appearance)
    default:
      return framed(mode === 'static' ? plain(v) : markup(v), b.appearance)
  }
}
export function inside(b: Block, theme?: Theme) {
  const w = b.item
  return w.kind === 'letter' || (w.kind === 'expand' && w.body.trim()) ? intro(w, theme) : ''
}
function renderBlock(b: Block, mode: Output, theme?: Theme): string {
  const w = b.item
  let html = face(b, mode)
  if (w.kind === 'letter' || w.kind === 'expand') {
    const content = inside(b, theme) + b.children.map((c) => renderBlock(c, mode, theme)).join('')
    if (mode === 'interactive') {
      const hint = w.kind === 'letter' ? '拆开来信' : '展开详情'
      html = `<details><summary style="cursor:pointer;list-style:none;display:block;text-align:center">${html}<span style="display:inline-block;background:${w.color};color:white;font-size:14px;border-radius:22px;padding:8px 26px;margin:12px 0">${hint}　⌄</span></summary>${content}</details>`
    } else {
      if (mode === 'static') html = w.kind === 'letter' ? '' : plain({ ...w, body: '' })
      html += content
    }
  }
  return `<section style="padding-bottom:${b.space}px;overflow-wrap:anywhere">${html}</section>`
}
export function articleBody(a: Article, mode: Output = 'interactive') {
  return a.blocks.map((b) => renderBlock(b, mode, a.theme)).join('')
}
export function fullArticle(a: Article, mode: Output = 'interactive') {
  const title = a.theme ? `color:${a.theme.accent};font-family:${fonts[a.theme.font]};` : ''
  return `<article style="max-width:677px;margin:0 auto;overflow-wrap:anywhere"><h1 style="${title}font-size:23px;line-height:1.45;margin:0 0 10px">${esc(a.title)}</h1>${a.author ? `<p style="font-size:14px;color:${a.theme?.accent ?? '#596e93'};margin:0 0 20px">${esc(a.author)}</p>` : ''}${articleBody(a, mode)}</article>`
}
export function standalone(a: Article) {
  // Store only editable settings. Reference the actual rendered images instead of
  // duplicating base64 bytes, filenames, account links or draft identifiers.
  const photos = allPhotos(a)
  const indexed = replacePhotos(
    a,
    photos.map((p, i) => ({ ...p, id: 'm' + i, src: 'yz-photo:' + i })),
  )
  const settings = esc(JSON.stringify(structure(indexed)))
  const body = fullArticle(indexed).replace(
    /(src|href)="yz-photo:(\d+)"/g,
    (_, attr, i) => `${attr}="${esc(asset(photos[Number(i)].src))}" data-yz-photo="m${i}"`,
  )
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(a.title)}</title><meta name="yuezhi-article-v1" content="${settings}"><style>${foldStyles}</style><body style="margin:28px auto;padding:0 16px;font:16px/1.6 sans-serif;max-width:540px;color:#202026;overflow-wrap:anywhere">${body}</body></html>`
}

// Layer geometry is relative to the underlying image, independent of the reader's width.
export function baseMarkup(p: Picture | undefined, flat = false) {
  return p
    ? `<img src="${esc(asset(p.src))}" alt="底图" style="display:block;width:100%;height:auto"/>`
    : flat
      ? ''
      : television
}
const fillLayer = 'width:100%;height:100%;display:block;'
function layerPhoto(p: Picture, fit = false) {
  return `<img alt="图层图片" src="${esc(asset(p.src))}" style="${fillLayer}object-fit:${fit ? 'contain' : 'cover'};object-position:${p.x}% ${p.y}%;"/>`
}
function layerAlbum(w: Work, carousel: boolean, aspect: number) {
  const n = w.photos.length
  if (!n) return ''
  // Use local SVG coordinates. Percentage animations can resolve to zero inside
  // a closed letter or before the underlying image finishes loading.
  const height = +(360 / aspect).toFixed(4)
  const cell = carousel ? 360 : 144
  const extra = carousel ? 1 : Math.ceil(360 / cell)
  const sequence = [...w.photos, ...Array.from({ length: extra }, (_, i) => w.photos[i % n])]
  const frames = sequence
    .map((p, i) => picture(p, i * cell, 0, carousel ? cell : cell - 4, height, w.fit))
    .join('')
  const at = (i: number) => (w.reverse ? i - n : -i) * cell + ' 0'
  const motion = carousel
    ? Array.from({ length: n }, (_, i) => [at(i), at(i)])
        .flat()
        .concat(at(n))
    : [at(0), at(n)]
  const times = carousel
    ? Array.from({ length: n }, (_, i) => [i / n, (i + 0.83) / n])
        .flat()
        .concat(1)
    : [0, 1]
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 ${height}" width="100%" height="100%" preserveAspectRatio="none" style="${fillLayer}overflow:hidden"><g>${frames}<animateTransform attributeName="transform" type="translate" values="${motion.join(';')}" keyTimes="${times.map((t) => +t.toFixed(5)).join(';')}" dur="${n * w.speed}s" repeatCount="indefinite"/></g></svg>`
}
export function layerMarkup(l: Layer, aspect: number, editing = false, expanded = false): string {
  const d = l.data
  switch (d.kind) {
    case 'caption': {
      const spacing = d.tracking ?? 0
      const width = Math.max(48, Array.from(d.text).length * (34 + spacing) + 12)
      const align = d.align === 'left' ? 'Min' : d.align === 'right' ? 'Max' : 'Mid'
      const font = d.font ? `font-family:${fonts[d.font]};` : ''
      return `<svg xmlns="http://www.w3.org/2000/svg" style="${fillLayer}${font}letter-spacing:${spacing}px" viewBox="0 0 ${width} 48" preserveAspectRatio="x${align}YMid meet">${label(d.text, width / 2, 35, 32, d.color, d.bold === false ? 400 : 700)}</svg>`
    }
    case 'sticker':
      return layerPhoto(d.photo)
    case 'hotspot': {
      const button = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 56" style="${fillLayer}">${rect(5, 4, 190, 48, d.color, 24)}${label(d.text, 100, 35, 18, 'white', 600)}</svg>`
      if (expanded) return layerPhoto(d.photo)
      return `<details style="${fillLayer}"><summary aria-label="${esc(d.text)}" style="${fillLayer}cursor:pointer;list-style:none;">${d.invisible ? (editing ? '<div style="height:100%;display:grid;place-items:center;background:#6249ee55;color:white;font-size:13px">透明热区</div>' : '') : button}</summary><section style="position:absolute;inset:0;pointer-events:none">${layerPhoto(d.photo)}</section></details>`
    }
    case 'roll':
      return layerAlbum(d, !!l.carousel, (aspect * l.box.width) / l.box.height)
    case 'swipe':
      return `<section style="display:flex;width:100%;height:100%;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none">${d.photos.map((p) => `<section style="flex:none;width:100%;height:100%;scroll-snap-align:start">${layerPhoto(p, d.fit)}</section>`).join('')}</section>`
    case 'reveal':
    case 'quiz':
      return (d.kind === 'reveal' ? reveal(d) : quiz(d)).replace(
        'width="100%"',
        'width="100%" height="100%"',
      )
    default:
      return ''
  }
}
function overlayMarkup(w: Work, mode: Output, appearance?: Placement) {
  const flat = mode === 'static'
  const layers = (w.layers ?? [])
    .map((l) => {
      const { x, y, width, height } = l.box
      const d = l.data
      if (flat) {
        if ('photos' in d) return plain(d)
        if ('photo' in d)
          return `<img src="${esc(asset(d.photo.src))}" style="width:100%;display:block" alt="插图"/>`
        return `<p>${esc(d.text)}</p>`
      }
      return `<section style="position:absolute;left:${x}%;top:${y}%;width:${width}%;height:${height}%;overflow:hidden;${inlineStyle(layerStyle(l))};isolation:isolate">${layerMarkup(l, overlayAspect(w), false, mode === 'expanded')}</section>`
    })
    .join('')
  const content = baseMarkup(w.photos[0], flat) + layers
  const body = flat
    ? content
    : framed(
        `<section style="position:relative;width:100%;overflow:hidden;isolation:isolate;line-height:0">${content}</section>`,
        appearance,
      )
  return (
    body +
    (w.body
      ? `<p style="${textStyle}text-align:center;color:#777985;font-size:13px;padding-top:6px">${esc(w.body)}</p>`
      : '')
  )
}
