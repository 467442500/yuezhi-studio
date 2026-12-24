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
  motion = '',
) {
  if (!p) return rect(x, y, width, height, '#eeedf5')
  const scale = fit ? 'xMidYMid meet' : `x${align(p.x)}Y${align(p.y)} slice`
  const end = motion ? `>${motion}</image>` : '/>'
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="${scale}" href="${esc(asset(p.src))}"${end}`
}
// On the clipboard, reuse a frame after it has completely left the viewport.
// This avoids embedding large base64 photos twice. Short strips need real copies
// when both ends are visible at the same time.
function loopFrames(
  w: Work,
  y: number,
  height: number,
  cell: number,
  width: number,
  clipboard: boolean,
) {
  const n = w.photos.length
  if (!n) return ''
  const extra = Math.ceil(360 / cell)
  const compact = clipboard && n > extra
  return Array.from({ length: n + (compact ? 0 : extra) }, (_, i) => {
    const x = i * cell
    let motion = ''
    if (compact && i < extra) {
      const step = w.reverse ? n - i - 1 : i + 1
      const positions = [x, x + n * cell]
      if (w.reverse) positions.reverse()
      motion = `<animate attributeName="x" calcMode="discrete" values="${positions.join(';')}" keyTimes="0;${step / n}" dur="${n * w.speed}s" repeatCount="indefinite"/>`
    }
    return picture(w.photos[i % n], x, y, width, height, w.fit, motion)
  }).join('')
}
function strip(w: Work, y: number, height: number, cell: number, clipboard: boolean) {
  const length = w.photos.length * cell
  const images = loopFrames(w, y, height, cell, cell - 5, clipboard)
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
function clipboardPhoto(pic: Picture, fit: boolean, height: number) {
  return `<img alt="照片" src="${esc(asset(pic.src))}" style="display:block;width:100%;height:auto;aspect-ratio:360/${height};object-fit:${fit ? 'contain' : 'cover'};object-position:${pic.x}% ${pic.y}%"/>`
}
function markup(w: Work, clipboard: boolean) {
  let content = ''
  switch (w.kind) {
    case 'roll':
      content = head(208) + strip(w, 0, 208, 158, clipboard) + '</svg>'
      break
    case 'swipe':
      content = `<section style="display:flex;overflow-x:auto;gap:6px;scroll-snap-type:x mandatory;overscroll-behavior-x:contain">${w.photos.map((p) => `<section style="flex:0 0 92%;scroll-snap-align:center">${clipboard ? clipboardPhoto(p, w.fit, 248) : head(248) + picture(p, 0, 0, 360, 248, w.fit) + '</svg>'}</section>`).join('')}</section><p style="text-align:center;font-size:13px;letter-spacing:2px;color:${w.color};margin:12px 0">← 左右滑动查看更多 →</p>`
      break
    case 'reveal':
      content = reveal(w)
      break
    case 'quiz':
      content = quiz(w)
      break
  }
  if (clipboard && w.kind !== 'swipe') return content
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
export function face(b: Block, mode: Output = 'interactive', clipboard = false) {
  const v = b.item
  switch (v.kind) {
    case 'overlay':
      return overlayMarkup(v, mode, b.appearance, clipboard)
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
      return framed(
        clipboard && v.kind === 'expand' && v.photos[0]
          ? clipboardPhoto(v.photos[0], v.fit, 173)
          : coverMarkup(v),
        b.appearance,
      )
    default:
      return framed(mode === 'static' ? plain(v) : markup(v, clipboard), b.appearance)
  }
}
export function inside(b: Block, theme?: Theme) {
  const w = b.item
  return w.kind === 'letter' || (w.kind === 'expand' && w.body.trim()) ? intro(w, theme) : ''
}
// A click on the cover changes the height of the SVG in normal document flow.
// Its bottom margin cancels out the spacer when open, so the real HTML (including
// nested albums and quizzes) determines the final height. No script, selectors
// or cross-component ID references are needed. Without animation the text is open.
function wechatFold(cover: string, hint: string, color: string, content: string) {
  const space = 32768
  const bar = 48
  const open = space + bar
  const control = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="${open}" style="display:block;overflow:visible;margin-bottom:-${space}px;pointer-events:none">
<animate attributeName="height" values="${bar};${bar}" begin="0s" dur=".01s" fill="freeze"/>
<animate attributeName="height" to="${open}" begin="click" dur=".01s" restart="never" fill="freeze"/>
<g role="button" aria-label="${hint}" style="cursor:pointer;pointer-events:all">
<rect y="-420" width="100%" height="468" fill="#fff" fill-opacity="0"/>
<g transform="translate(-66 0)"><rect x="50%" y="7" width="132" height="34" rx="17" fill="${color}"/></g>
<text x="50%" y="29" text-anchor="middle" font-size="14" fill="white">${hint}　⌄</text>
<animate attributeName="opacity" to="0" begin="click" dur=".15s" fill="freeze"/>
</g></svg>`
  return `<section data-yz-fold="1" style="overflow:hidden;line-height:0">${cover}<section style="min-height:${bar}px">${control}<section style="overflow:hidden;line-height:1.6">${content}</section></section></section>`
}
function renderBlock(b: Block, mode: Output, theme?: Theme, clipboard = false): string {
  const w = b.item
  if (clipboard && w.kind === 'text' && w.role === 'title' && w.font) {
    // Use one element for the heading and its spacing. Quotes keep their inner padding.
    const css = inlineStyle({
      margin: 0,
      paddingBottom: b.space + 'px',
      whiteSpace: 'pre-wrap',
      font:
        (w.bold ? 700 : 400) +
        ' ' +
        w.size +
        'px/' +
        (w.leading ?? 1.85) +
        ' ' +
        fonts[w.font].replaceAll(', ', ','),
      letterSpacing: (w.tracking ?? 0) + 'px',
      textAlign: w.align,
      color: w.color,
    })
    return `<p style="${css}">${esc(w.content)}</p>`
  }
  let html = face(b, mode, clipboard)
  if (w.kind === 'letter' || w.kind === 'expand') {
    const content =
      inside(b, theme) + b.children.map((c) => renderBlock(c, mode, theme, clipboard)).join('')
    if (mode === 'interactive') {
      const hint = w.kind === 'letter' ? '拆开来信' : '展开详情'
      html = clipboard
        ? wechatFold(html, hint, w.color, content)
        : `<details><summary style="cursor:pointer;list-style:none;display:block;text-align:center">${html}<span style="display:inline-block;background:${w.color};color:white;font-size:14px;border-radius:22px;padding:8px 26px;margin:12px 0">${hint}　⌄</span></summary>${content}</details>`
    } else {
      if (mode === 'static') html = w.kind === 'letter' ? '' : plain({ ...w, body: '' })
      html += content
    }
  }
  return `<section style="padding-bottom:${b.space}px${clipboard ? '' : ';overflow-wrap:anywhere'}">${html}</section>`
}
export function articleBody(a: Article, mode: Output = 'interactive') {
  return a.blocks.map((b) => renderBlock(b, mode, a.theme)).join('')
}

// Insert photo bytes once, after reshaping tags. A large gallery can contain
// tens of megabytes of data URLs and several references to the same frame.
function indexImages(a: Article) {
  const photos = allPhotos(a)
  const indexed = replacePhotos(
    a,
    photos.map((p, i) => ({ ...p, id: 'm' + i, src: 'yz-photo:' + i })),
  )
  function fill(html: string, editable = false) {
    return html.replace(
      /(src|href)="yz-photo:(\d+)"/g,
      (_, attr, i) =>
        `${attr}="${esc(asset(photos[Number(i)].src))}"` +
        (editable ? ` data-yz-photo="m${i}"` : ''),
    )
  }
  return { indexed, fill }
}
export function wechatBody(a: Article, mode: Output = 'interactive') {
  const { indexed, fill } = indexImages(a)
  const html = indexed.blocks.map((b) => renderBlock(b, mode, a.theme, true)).join('')
  // SVG is inline in HTML. Its namespace is implicit. Only shorten our generated
  // tags, never text, user-supplied attributes or embedded picture data.
  const body = html
    .replaceAll('<svg xmlns="http://www.w3.org/2000/svg"', '<svg')
    .replaceAll(
      'style="display:block;width:100%;overflow:hidden;font-family:sans-serif" >',
      'style="display:block;overflow:hidden;font-family:sans-serif">',
    )
    .replaceAll('<rect x="0" y="0" ', '<rect ')
    .replaceAll('<image x="0" y="0" ', '<image ')
    .replaceAll(' rx="0"/>', '/>')
    .replaceAll('<text text-anchor="middle" ', '<text ')
    .replaceAll(' font-weight="400">', '>')
    .replaceAll('<svg ', '<svg text-anchor="middle" ')
    .replace(/>\n +</g, '><')
  return `<section data-yz-body="1" style="overflow-wrap:anywhere">${fill(body)}</section>`
}
export function fullArticle(a: Article, mode: Output = 'interactive') {
  const title = a.theme ? `color:${a.theme.accent};font-family:${fonts[a.theme.font]};` : ''
  return `<article style="max-width:677px;margin:0 auto;overflow-wrap:anywhere"><h1 style="${title}font-size:23px;line-height:1.45;margin:0 0 10px">${esc(a.title)}</h1>${a.author ? `<p style="font-size:14px;color:${a.theme?.accent ?? '#596e93'};margin:0 0 20px">${esc(a.author)}</p>` : ''}${articleBody(a, mode)}</article>`
}
export function standalone(a: Article) {
  // Store only editable settings. Reference the actual rendered images instead of
  // duplicating base64 bytes, filenames, account links or draft identifiers.
  const { indexed, fill } = indexImages(a)
  const settings = esc(JSON.stringify(structure(indexed)))
  const body = fill(fullArticle(indexed), true)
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
function layerAlbum(w: Work, carousel: boolean, aspect: number, clipboard: boolean) {
  const n = w.photos.length
  if (!n) return ''
  // Use local SVG coordinates. Percentage animations can resolve to zero inside
  // a closed letter or before the underlying image finishes loading.
  const height = +(360 / aspect).toFixed(4)
  const cell = carousel ? 360 : 144
  const frames = loopFrames(w, 0, height, cell, carousel ? cell : cell - 4, clipboard)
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
export function layerMarkup(
  l: Layer,
  aspect: number,
  editing = false,
  expanded = false,
  clipboard = false,
): string {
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
      if (clipboard) {
        const h = +((200 * l.box.height) / (aspect * l.box.width)).toFixed(3)
        const start = d.invisible
          ? ''
          : `<g transform="translate(0 ${(h - 56) / 2})">${rect(5, 4, 190, 48, d.color, 24)}${label(d.text, 100, 35, 18, 'white', 600)}</g>`
        return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" data-yz-hotspot="1" viewBox="0 0 200 ${h}" style="${fillLayer}overflow:hidden"><g ${clickable} aria-label="${esc(d.text)}">${start}<rect width="200" height="${h}" fill="#fff" fill-opacity="0" pointer-events="all"/>${picture(d.photo, 200, 0, 200, h, false)}<animateTransform attributeName="transform" type="translate" from="0 0" to="-200 0" dur=".2s" begin="click" fill="freeze" restart="never"/></g></svg>`
      }
      return `<details style="${fillLayer}"><summary aria-label="${esc(d.text)}" style="${fillLayer}cursor:pointer;list-style:none;">${d.invisible ? (editing ? '<div style="height:100%;display:grid;place-items:center;background:#6249ee55;color:white;font-size:13px">透明热区</div>' : '') : button}</summary><section style="position:absolute;inset:0;pointer-events:none">${layerPhoto(d.photo)}</section></details>`
    }
    case 'roll':
      return layerAlbum(d, !!l.carousel, (aspect * l.box.width) / l.box.height, clipboard)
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
function overlayMarkup(w: Work, mode: Output, appearance?: Placement, clipboard = false) {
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
      if (clipboard) {
        const aspect = overlayAspect(w)
        const ratio = +((aspect * width) / height).toFixed(6)
        const top = +((y - 100) / aspect).toFixed(5)
        return `<section style="display:flex;height:0;align-items:flex-start;overflow:visible"><section data-yz-box="${x},${y},${width},${height}" style="flex:none;width:${width}%;min-width:0;aspect-ratio:${ratio};margin-left:${x}%;margin-top:${top}%;overflow:hidden;transform:translate(0,0);${inlineStyle(layerStyle(l))}">${layerMarkup(l, aspect, false, mode === 'expanded', true)}</section></section>`
      }
      return `<section style="position:absolute;left:${x}%;top:${y}%;width:${width}%;height:${height}%;overflow:hidden;${inlineStyle(layerStyle(l))};isolation:isolate">${layerMarkup(l, overlayAspect(w), false, mode === 'expanded', clipboard)}</section>`
    })
    .join('')
  const content = baseMarkup(w.photos[0], flat) + layers
  const body = flat
    ? content
    : framed(
        `<section ${clipboard ? 'data-yz-overlay="1" ' : ''}style="${clipboard ? '' : 'position:relative;'}width:100%;overflow:hidden;isolation:isolate;line-height:0">${content}</section>`,
        appearance,
      )
  return (
    body +
    (w.body
      ? `<p style="${textStyle}text-align:center;color:#777985;font-size:13px;padding-top:6px">${esc(w.body)}</p>`
      : '')
  )
}
