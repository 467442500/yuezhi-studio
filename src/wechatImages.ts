import { asDataURL } from './asset'
import { allPhotos, replacePhotos, type Article } from './article'
import type { Picture } from './model'

// The body-image endpoint requires strictly less than 1 MB per encoded file.
const LIMIT = 1_000_000
const MIN_QUALITY = 80
const MAX_QUALITY = 98

function imageBytes(p: Picture) {
  if (p.original) return p.original.bytes
  // Bundled examples and older drafts have a base64 data URL but no file metadata.
  const { src } = p
  const padding = src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0
  return ((src.length - src.indexOf(',') - 1) * 3) / 4 - padding
}
export const supported = (p: Picture) => /^data:image\/(jpeg|png);base64,/.test(p.src)

interface Encoded {
  src: string
  bytes: number
  width: number
  height: number
}
export interface WechatCopy extends Encoded {
  index: number
  name: string
  before: number
}
export interface WechatExport {
  doc: Article
  copies: WechatCopy[]
}

function transparent(ctx: CanvasRenderingContext2D) {
  const { width, height } = ctx.canvas
  // Limit temporary pixel allocations even for tall posters.
  const step = Math.max(1, Math.floor(500_000 / width))
  for (let y = 0; y < height; y += step) {
    const { data } = ctx.getImageData(0, y, width, Math.min(step, height - y))
    for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true
  }
  return false
}

// Every resize samples the original. Never feed a previous JPEG into the next pass.
async function compress(p: Picture, signal: AbortSignal): Promise<Encoded> {
  const image = new Image()
  image.src = p.src
  await image.decode()
  signal.throwIfAborted()
  const w = image.naturalWidth,
    h = image.naturalHeight
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: !p.src.startsWith('data:image/jpeg;') })
  if (!ctx || !w || !h) throw new Error('无法解码图片')
  function draw(scale: number) {
    signal.throwIfAborted()
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    ctx!.imageSmoothingEnabled = true
    ctx!.imageSmoothingQuality = 'high'
    ctx!.drawImage(image, 0, 0, canvas.width, canvas.height)
  }
  async function encode(quality?: number) {
    signal.throwIfAborted()
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(
        resolve,
        quality === undefined ? 'image/png' : 'image/jpeg',
        quality === undefined ? undefined : quality / 100,
      ),
    )
    signal.throwIfAborted()
    if (!blob?.size) throw new Error('无法编码图片')
    return { blob, width: canvas.width, height: canvas.height }
  }
  try {
    // Avoid allocating an unbounded bitmap for extremely large inputs.
    let scale = Math.min(1, 32767 / Math.max(w, h), Math.sqrt(32_000_000 / (w * h)))
    draw(scale)
    let fullPNG
    if (!p.src.startsWith('data:image/jpeg;')) {
      fullPNG = await encode()
      if (fullPNG.blob.size < LIMIT) return result(fullPNG)
    }
    const usePNG = fullPNG !== undefined && transparent(ctx)
    const trial = () => encode(usePNG ? undefined : MIN_QUALITY)
    let best = usePNG && fullPNG ? fullPNG : await trial()
    if (best.blob.size >= LIMIT) {
      // Find the largest dimensions that fit without dropping below the quality floor.
      let high = scale
      do {
        high = scale
        scale *= Math.min(0.9, Math.sqrt((LIMIT - 1) / best.blob.size) * 0.95)
        draw(scale)
        best = await trial()
        if (best.width === 1 && best.height === 1 && best.blob.size >= LIMIT)
          throw new Error('无法压缩图片')
      } while (best.blob.size >= LIMIT)
      for (let pass = 0; pass < 6 && (high - scale) * Math.max(w, h) > 1; pass++) {
        const mid = (scale + high) / 2
        draw(mid)
        const attempt = await trial()
        if (attempt.blob.size < LIMIT) {
          best = attempt
          scale = mid
        } else high = mid
      }
      if (!usePNG) draw(scale)
    }
    if (!usePNG) {
      let low = MIN_QUALITY,
        high = MAX_QUALITY
      while (low < high) {
        const quality = Math.ceil((low + high) / 2)
        const attempt = await encode(quality)
        if (attempt.blob.size < LIMIT) {
          best = attempt
          low = quality
        } else high = quality - 1
      }
    }
    return result(best)
  } finally {
    canvas.width = canvas.height = 0
  }
  async function result({
    blob,
    width,
    height,
  }: {
    blob: Blob
    width: number
    height: number
  }): Promise<Encoded> {
    if (blob.size >= LIMIT) throw new Error('图片体积超限')
    return { src: await asDataURL(blob), width, height, bytes: blob.size }
  }
}

export async function prepareCover(photo: Picture, signal: AbortSignal) {
  if (imageBytes(photo) < LIMIT && supported(photo)) return photo.src
  return (await compress(photo, signal)).src
}

export async function prepareWechat(
  local: Article,
  signal: AbortSignal,
  progress: (done: number, total: number) => void,
  mode: 'copy' | 'compatible' | 'upload' = 'copy',
): Promise<WechatExport> {
  const needsCopy = (p: Picture) =>
    imageBytes(p) >= LIMIT ||
    (mode === 'upload' && !supported(p)) ||
    (mode === 'compatible' && !supported(p) && !p.src.startsWith('data:image/gif;'))
  const pictures = allPhotos(local)
  const copies: WechatCopy[] = []
  const cache = new Map<string, Encoded>()
  const total = pictures.filter(needsCopy).length
  for (const [index, p] of pictures.entries()) {
    if (!needsCopy(p)) continue
    signal.throwIfAborted()
    progress(copies.length, total)
    try {
      const encoded = cache.get(p.src) ?? (await compress(p, signal))
      signal.throwIfAborted()
      cache.set(p.src, encoded)
      copies.push({ ...encoded, index, name: p.name, before: imageBytes(p) })
      // Replace only the temporary list, never the upload or the saved document.
      pictures[index] = { ...p, src: encoded.src, original: undefined }
    } catch {
      signal.throwIfAborted()
      throw new Error(`第 ${index + 1} 张图片「${p.name}」处理失败，请换图或重试。`)
    }
  }
  return { doc: copies.length ? replacePhotos(local, pictures) : local, copies }
}
