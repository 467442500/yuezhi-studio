import type { Frame } from './model'

export const clamp = (n: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(max, n)) * 100) / 100
export function bound(b: Frame): Frame {
  const width = clamp(b.width, 4, 100),
    height = clamp(b.height, 4, 100)
  return { width, height, x: clamp(b.x, 0, 100 - width), y: clamp(b.y, 0, 100 - height) }
}
export function scaled(b: Frame, factor: number): Frame {
  const zoom = Math.max(
    4 / Math.min(b.width, b.height),
    Math.min(factor, 100 / Math.max(b.width, b.height)),
  )
  const width = b.width * zoom,
    height = b.height * zoom
  return bound({ width, height, x: b.x + (b.width - width) / 2, y: b.y + (b.height - height) / 2 })
}
export const corners = ['nw', 'ne', 'sw', 'se'] as const
export type Handle = (typeof corners)[number] | 'move'
export interface Gesture {
  id: string
  pointer: number
  part: Handle
  box: Frame
  startX: number
  startY: number
  w: number
  h: number
  keepRatio?: boolean
  others: Frame[]
}
export interface PlacementPreview {
  box: Frame
  lineX?: number
  lineY?: number
}

// Compare in screen pixels so snapping feels the same on a phone or a wide canvas.
function snapAxis(start: number, size: number, pixels: number, others: [number, number][]) {
  let best = (5 * 100) / pixels
  let line: number | undefined
  let position = start
  function test(target: number, offset: number) {
    const next = target - offset,
      distance = Math.abs(next - start)
    if (distance < best && next >= -0.001 && next + size <= 100.001) {
      best = distance
      line = target
      position = next
    }
  }
  test(50, size / 2)
  test(0, 0)
  test(100, size)
  for (const [origin, length] of others) {
    test(origin + length / 2, size / 2)
    for (const edge of [origin, origin + length]) {
      test(edge, 0)
      test(edge, size)
    }
  }
  return { position, line }
}
export function dragged(
  g: Gesture,
  e: Pick<PointerEvent, 'clientX' | 'clientY' | 'altKey' | 'shiftKey'>,
): PlacementPreview {
  const dx = (100 * (e.clientX - g.startX)) / g.w,
    dy = (100 * (e.clientY - g.startY)) / g.h
  const { x, y, width, height } = g.box
  if (!dx && !dy) return { box: g.box }
  if (g.part === 'move') {
    const box = bound({ ...g.box, x: x + dx, y: y + dy })
    if (e.altKey) return { box }
    const sx = snapAxis(
      box.x,
      width,
      g.w,
      g.others.map((b) => [b.x, b.width]),
    )
    const sy = snapAxis(
      box.y,
      height,
      g.h,
      g.others.map((b) => [b.y, b.height]),
    )
    return {
      box: bound({ ...box, x: dx ? sx.position : x, y: dy ? sy.position : y }),
      lineX: dx ? sx.line : undefined,
      lineY: dy ? sy.line : undefined,
    }
  }
  const west = g.part.includes('w'),
    north = g.part.includes('n')
  const maxW = west ? x + width : 100 - x,
    maxH = north ? y + height : 100 - y
  let w = clamp(width + (west ? -dx : dx), 4, maxW)
  let h = clamp(height + (north ? -dy : dy), 4, maxH)
  if (g.keepRatio || e.shiftKey) {
    // Project onto the original diagonal with the opposite corner fixed.
    const horizontal = (width * g.w) ** 2,
      vertical = (height * g.h) ** 2
    const requested = ((horizontal * w) / width + (vertical * h) / height) / (horizontal + vertical)
    const zoom = Math.max(4 / width, 4 / height, Math.min(requested, maxW / width, maxH / height))
    w = width * zoom
    h = height * zoom
  }
  return {
    box: bound({ x: west ? x + width - w : x, y: north ? y + height - h : y, width: w, height: h }),
  }
}
