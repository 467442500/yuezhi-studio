import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { asDataURL } from './asset'
import { allPhotos, block, replacePhotos, type Article, type Block } from './article'
import { fonts } from './design'
import { overlayAspect, type Layer, type Picture, type Work } from './model'
import { inlineArticle, validLink } from './wechatCopy'
import { prepareCover, prepareWechat } from './wechatImages'
import television from './tv.svg?raw'

type Context = CanvasRenderingContext2D
type Paint = (ctx: Context, frame: number, w: number, h: number) => void
const tv =
  'data:image/svg+xml;charset=utf-8,' +
  encodeURIComponent(television.replace('width="100%"', 'width="1200" height="880"'))

async function decode(src: string) {
  if (src !== tv && !/^data:image\/(?:jpeg|png|gif|webp|avif);base64,/i.test(src))
    throw Error('合成配图需要本地原图。')
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}

function photo(
  ctx: Context,
  img: HTMLImageElement,
  p: Picture | undefined,
  w: number,
  h: number,
  fit = false,
) {
  const size = (fit ? Math.min : Math.max)(w / img.naturalWidth, h / img.naturalHeight)
  const dw = img.naturalWidth * size,
    dh = img.naturalHeight * size
  ctx.drawImage(
    img,
    (w - dw) * (fit ? 0.5 : (p?.x ?? 50) / 100),
    (h - dh) * (fit ? 0.5 : (p?.y ?? 50) / 100),
    dw,
    dh,
  )
}

function layerFrame(ctx: Context, layer: Layer) {
  const { x, y, width, height } = layer.box
  const w = (ctx.canvas.width * width) / 100,
    h = (ctx.canvas.height * height) / 100
  ctx.translate((ctx.canvas.width * x) / 100, (ctx.canvas.height * y) / 100)
  ctx.globalAlpha = (layer.appearance?.opacity ?? 100) / 100
  ctx.beginPath()
  if (layer.mask === 'oval') ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, 2 * Math.PI)
  else if (layer.mask === 'rounded') {
    const r = layer.appearance?.radius
    const scale = ctx.canvas.width / 360
    ctx.roundRect(0, 0, w, h, r == null ? { x: w * 0.09, y: h * 0.13 } : r * scale)
  } else ctx.rect(0, 0, w, h)
  ctx.clip()
  return { w, h }
}

// Draw into the layer's actual aspect ratio rather than stretching the source.
function layerPaint(layer: Layer, paint: Paint): Paint {
  return (ctx, frame) => {
    ctx.save()
    const { w, h } = layerFrame(ctx, layer)
    paint(ctx, frame, w, h)
    ctx.restore()
  }
}

function caption(layer: Layer, d: Extract<Layer['data'], { kind: 'caption' }>): Paint {
  return layerPaint(layer, (ctx, _, w, h) => {
    const text = Array.from(d.text)
    const spacing = d.tracking ?? 0
    const scale = Math.min(h / 48, w / Math.max(48, text.length * (34 + spacing) + 12))
    ctx.font = (d.bold === false ? '400 ' : '700 ') + 32 * scale + 'px ' + fonts[d.font ?? 'sans']
    ctx.fillStyle = d.color
    const lengths = text.map((c) => ctx.measureText(c).width + spacing * scale)
    const spare = Math.max(0, w - lengths.reduce((a, b) => a + b, 0))
    let x = spare * (d.align === 'left' ? 0 : d.align === 'right' ? 1 : 0.5)
    text.forEach((c, i) => {
      ctx.fillText(c, x, h / 2 + 11 * scale)
      x += lengths[i]
    })
  })
}

async function composite(work: Work, signal: AbortSignal): Promise<Picture> {
  const overlay = work.kind === 'overlay'
  const aspect = overlay ? overlayAspect(work) : 360 / 248
  const paints: Paint[] = []
  let frames = 1,
    delay = 2000
  async function album(
    photos: Picture[],
    style: Pick<Work, 'speed' | 'reverse' | 'fit'>,
    layer?: Layer,
  ) {
    if (!photos.length) return
    if (photos.length > frames) {
      frames = photos.length
      delay = style.speed * 1000
    }
    const images: HTMLImageElement[] = []
    for (const p of photos) {
      signal.throwIfAborted()
      images.push(await decode(p.src))
    }
    const draw: Paint = (ctx, frame, w, h) => {
      const i = (style.reverse ? images.length - (frame % images.length) : frame) % images.length
      photo(ctx, images[i], photos[i], w, h, !layer || style.fit)
    }
    paints.push(layer ? layerPaint(layer, draw) : draw)
  }
  if (overlay) {
    const base = work.photos[0]
    const bg = await decode(base?.src ?? tv)
    paints.push((ctx, _, w, h) => photo(ctx, bg, base, w, h))
    for (const l of work.layers ?? []) {
      const d = l.data
      if (d.kind === 'caption') paints.push(caption(l, d))
      if (d.kind === 'sticker') await album([d.photo], { fit: false, reverse: false, speed: 1 }, l)
      if (d.kind === 'roll' || d.kind === 'swipe') await album(d.photos, d, l)
    }
  } else await album(work.photos, work)

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('浏览器无法合成配图。')
  const generated = (src: string): Picture => ({
    id: crypto.randomUUID(),
    src,
    name: overlay ? '叠加图' : '相册',
    x: 50,
    y: 50,
  })
  try {
    const animated = frames > 1
    let width = Math.min(
      animated ? 720 : 1440,
      4096 * aspect,
      Math.sqrt((animated ? 2_000_000 / frames : 4_000_000) * aspect),
    )
    // Every attempt redraws from the input photos. No frame or layer goes into the saved article.
    for (let pass = 0; pass < 6; pass++) {
      const w = (canvas.width = Math.max(1, Math.floor(width)))
      const h = (canvas.height = Math.max(1, Math.round(w / aspect)))
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      const gif = GIFEncoder()
      for (let frame = 0; frame < frames; frame++) {
        signal.throwIfAborted()
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, w, h)
        for (const paint of paints) paint(ctx, frame, w, h)
        if (!animated) {
          const p = generated(canvas.toDataURL('image/png'))
          return { ...p, src: await prepareCover(p, signal) }
        }
        const pixels = ctx.getImageData(0, 0, w, h).data
        const palette = quantize(pixels, 256, { format: 'rgb444' })
        gif.writeFrame(applyPalette(pixels, palette, 'rgb444'), w, h, { palette, delay, repeat: 0 })
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      gif.finish()
      const bytes = gif.bytesView()
      if (bytes.length < 1_000_000)
        return generated(await asDataURL(new Blob([new Uint8Array(bytes)], { type: 'image/gif' })))
      width *= Math.min(0.9, Math.sqrt(980_000 / bytes.length) * 0.95)
    }
    throw Error('动图体积过大，请改用静态图文。')
  } finally {
    canvas.width = canvas.height = 0
  }
}

// The compatibility copy contains ordinary images and text. The original article,
// the interactive reading page, and any association with a remote draft stay intact.
export async function compatibleArticle(
  work: Article,
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  progress('正在整理配图…')
  const local = await inlineArticle(work, signal)
  const { doc } = await prepareWechat(local, signal, () => {}, 'compatible')
  let count = 0
  const image = (photo: Picture, caption = '') => block({ kind: 'image', photo, caption })
  async function convert(items: Block[]): Promise<Block[]> {
    const result: Block[] = []
    for (const b of items) {
      signal.throwIfAborted()
      const w = b.item
      if (w.kind === 'roll' || w.kind === 'overlay') {
        progress('正在合成第 ' + ++count + ' 组配图…')
        const flattened = image(await composite(w, signal), w.kind === 'overlay' ? w.body : '')
        result.push({ ...flattened, appearance: b.appearance, space: b.space })
        for (const { data } of w.layers ?? []) {
          if (data.kind === 'hotspot')
            result.push(image(data.photo, data.invisible ? '' : data.text))
          if (data.kind === 'reveal' || data.kind === 'quiz') result.push(block(data))
        }
      } else if (w.kind === 'letter' || w.kind === 'expand') {
        result.push({ ...b, children: await convert(b.children) })
      } else result.push(b)
    }
    return result
  }
  const result = { ...doc, blocks: await convert(doc.blocks) }
  signal.throwIfAborted()
  return replacePhotos(
    result,
    allPhotos(result).map((p) => (p.wx && validLink(p.wx.trim()) ? { ...p, src: p.wx.trim() } : p)),
  )
}
