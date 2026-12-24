declare module 'gifenc' {
  export function GIFEncoder(): {
    writeFrame(
      indices: Uint8Array,
      width: number,
      height: number,
      options: { palette: number[][]; delay: number; repeat: number },
    ): void
    finish(): void
    bytesView(): Uint8Array
  }
  export function quantize(
    data: Uint8ClampedArray,
    count: number,
    options: { format: 'rgb444' },
  ): number[][]
  export function applyPalette(
    data: Uint8ClampedArray,
    palette: number[][],
    format: 'rgb444',
  ): Uint8Array
}
