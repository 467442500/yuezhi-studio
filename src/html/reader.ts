import { readPhoto, type Picture } from '../model'
import { block } from '../article'
import { paragraphStyle, type Font, type TextRole, type Paragraph } from '../design'

export const style = (el: Element) => (el as HTMLElement | SVGElement).style
export const number = (value: string | null, min: number, max: number, fallback: number) => {
  const n = parseFloat(value ?? '')
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

export function color(value: string | null, fallback: string) {
  if (!value) return fallback
  if (/^#[\da-f]{6}$/i.test(value)) return value
  const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(value)
  if (short)
    return (
      '#' +
      short
        .slice(1)
        .map((c) => c + c)
        .join('')
    )
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(value)
  if (!rgb) return fallback
  return (
    '#' +
    rgb
      .slice(1)
      .map((c) => Math.min(255, Number(c)).toString(16).padStart(2, '0'))
      .join('')
  )
}
export function font(value: string): Font {
  if (/kaiti|楷体|cursive/i.test(value)) return 'kai'
  return /song|宋体|\bserif\b/i.test(value.replace(/sans-serif/gi, '')) ? 'serif' : 'sans'
}
export function paragraph(text: string, el?: Element, role: TextRole = 'body') {
  const p: Paragraph = { kind: 'text', content: text, role, ...paragraphStyle(role) }
  if (el) {
    const s = style(el)
    p.color = color(s.color, p.color)
    if (s.fontFamily) p.font = font(s.fontFamily)
    if (s.fontSize.endsWith('px')) p.size = number(s.fontSize, 12, 36, p.size)
    p.leading = number(
      String(parseFloat(s.lineHeight) / (s.lineHeight.endsWith('px') ? p.size : 1)),
      1.2,
      2.5,
      p.leading ?? 1.85,
    )
    p.tracking = number(s.letterSpacing, 0, 6, p.tracking ?? 0)
    if (s.textAlign === 'left' || s.textAlign === 'center' || s.textAlign === 'right')
      p.align = s.textAlign
    if (s.fontWeight) p.bold = s.fontWeight === 'bold' || parseInt(s.fontWeight) >= 600
    if (
      el.matches('strong,b') ||
      (el.matches('p') && el.querySelector('strong,b')?.textContent?.trim() === text.trim())
    )
      p.bold = true
  }
  return block(p)
}

function basename(src: string) {
  const part = src.split(/[?#]/)[0].split(/[\\/]/).pop() || ''
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}
function placeholder() {
  const canvas = document.createElement('canvas')
  canvas.width = 720
  canvas.height = 360
  const c = canvas.getContext('2d')!
  c.fillStyle = '#f3f2fa'
  c.fillRect(0, 0, 720, 360)
  c.fillStyle = '#685c90'
  c.textAlign = 'center'
  c.font = '26px sans-serif'
  c.fillText('缺少原图 · 请更换图片', 360, 188)
  return canvas.toDataURL()
}

// Resolve only embedded raster images or companion files selected by the user.
// A URL in a document never triggers a network or filesystem request.
export function photoReader(files: File[]) {
  const provided = new Map(files.map((f) => [f.name, f]))
  const missing = new Set<string>()
  const cache = new Map<string, Promise<Picture>>()
  let empty = ''
  let total = 0
  async function decode(src: string) {
    const embedded = src.startsWith('data:')
    const name = embedded ? '内嵌图片 ' + ++total : basename(src).slice(0, 160) || '未命名图片'
    try {
      if (!embedded) {
        const file = provided.get(name)
        if (file) return await readPhoto(file)
      } else {
        const match = /^data:image\/(png|jpeg|jpg|webp|avif|gif);base64,/i.exec(src)
        if (match) {
          const ext = match[1].toLowerCase().replace('jpg', 'jpeg')
          const raw = atob(src.slice(match[0].length))
          if (raw.length > 25 * 1024 * 1024) throw Error()
          const bytes = new Uint8Array(raw.length)
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
          return await readPhoto(
            new File([bytes], name + '.' + (ext === 'jpeg' ? 'jpg' : ext), {
              type: 'image/' + ext,
            }),
          )
        }
      }
    } catch {
      // Preserve the position and let the user replace a broken image on the canvas.
    }
    missing.add(name)
    empty ||= placeholder()
    return { name: '待补图 · ' + name, id: crypto.randomUUID(), src: empty, x: 50, y: 50 }
  }
  async function read(el: Element) {
    const urls = ['data-src', 'src', 'href', 'xlink:href'].map(
      (attr) => el.getAttribute(attr)?.trim() || '',
    )
    // A lazy-loaded article often puts a transparent pixel in src until it is opened.
    const src = urls.find(Boolean) || ''
    if (!cache.has(src)) cache.set(src, decode(src))
    const p = await cache.get(src)!
    const fit = el.getAttribute('preserveAspectRatio') || ''
    const pos = style(el).objectPosition.split(' ')
    return {
      ...p,
      id: crypto.randomUUID(),
      x: fit.includes('xMin') ? 0 : fit.includes('xMax') ? 100 : number(pos[0], 0, 100, 50),
      y: fit.includes('YMin') ? 0 : fit.includes('YMax') ? 100 : number(pos[1], 0, 100, 50),
    }
  }
  return { read, missing }
}
export type ReadPhoto = ReturnType<typeof photoReader>['read']
