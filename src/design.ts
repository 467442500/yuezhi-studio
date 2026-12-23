import type { Block, Item } from './article'
import type { Layer } from './model'

export const fonts = {
  sans: 'PingFang SC, Microsoft YaHei, sans-serif',
  serif: 'Songti SC, STSong, SimSun, Noto Serif CJK SC, serif',
  kai: 'Kaiti SC, STKaiti, KaiTi, KaiTi_GB2312, cursive, serif',
}
export type Font = keyof typeof fonts
export type Align = 'left' | 'center' | 'right'
export interface Appearance {
  radius?: number
  opacity?: number
  shadow?: boolean
}
export interface Placement extends Appearance {
  width?: number
  align?: Align
}
export interface Theme {
  accent: string
  ink: string
  font: Font
  size: number
  leading: number
  tracking: number
}
export const themes: { name: string; style: Theme }[] = [
  {
    name: '简洁日常',
    style: {
      accent: '#6351e8',
      ink: '#252632',
      font: 'sans',
      size: 16,
      leading: 1.85,
      tracking: 0,
    },
  },
  {
    name: '山野手记',
    style: { accent: '#197261', ink: '#243f38', font: 'serif', size: 17, leading: 2, tracking: 1 },
  },
  {
    name: '暖色来信',
    style: {
      accent: '#ad4c31',
      ink: '#49332b',
      font: 'kai',
      size: 18,
      leading: 1.9,
      tracking: 0.5,
    },
  },
  {
    name: '蓝调杂志',
    style: { accent: '#2154a3', ink: '#202d45', font: 'sans', size: 16, leading: 1.7, tracking: 1 },
  },
]
export const defaultTheme = themes[0].style
export const roles = { body: '正文', title: '小标题', quote: '引语', note: '注释' }
export type TextRole = keyof typeof roles
export type Paragraph = Extract<Item, { kind: 'text' }>
export function paragraphCSS(v: Paragraph) {
  return {
    ...(v.font && { fontFamily: fonts[v.font] }),
    lineHeight: v.leading ?? 1.85,
    letterSpacing: (v.tracking ?? 0) + 'px',
    textAlign: v.align,
    fontSize: v.size + 'px',
    fontWeight: v.bold ? 700 : 400,
    color: v.color,
    ...(v.role === 'quote' && {
      padding: '10px 14px',
      borderLeft: '3px solid ' + v.color,
      background: v.color + '0a',
    }),
  }
}
export function paragraphStyle(role: TextRole, theme = defaultTheme) {
  const { font, size, ink, accent, leading, tracking } = theme
  const base = { font, size, leading, tracking, color: ink, align: 'left' as const, bold: false }
  switch (role) {
    case 'title':
      return { ...base, size: size + 5, bold: true, leading: 1.5, color: accent }
    case 'quote':
      return {
        ...base,
        align: 'center' as const,
        color: accent,
        leading: 2,
        tracking: Math.max(1, tracking),
      }
    case 'note':
      return {
        ...base,
        size: Math.max(12, size - 3),
        align: 'center' as const,
        color: '#717281',
        leading: 1.6,
      }
    case 'body':
      return base
  }
}
export function roleOf(v: Paragraph): TextRole {
  return (
    v.role ??
    (v.bold && v.size >= 18
      ? 'title'
      : v.size < 15
        ? 'note'
        : v.align === 'center'
          ? 'quote'
          : 'body')
  )
}

// Applying a preset is one undoable edit. Tuning a single theme setting
// afterwards leaves the other paragraph and interaction settings alone.
export function themed(block: Block, theme: Theme, previous?: Theme): Block {
  let item = block.item
  if (item.kind === 'text') {
    const role = roleOf(item)
    const base = paragraphStyle(role, theme)
    const before = previous && paragraphStyle(role, previous)
    const delta = Object.fromEntries(
      Object.entries(base).filter(([k, v]) => !before || before[k as keyof typeof base] !== v),
    )
    item = { ...item, ...delta, role: previous ? item.role : role }
  } else if (!previous || previous.accent !== theme.accent) {
    if ('photos' in item) {
      item = {
        ...item,
        color: theme.accent,
        layers: item.layers?.map((l) =>
          'photos' in l.data || l.data.kind === 'hotspot'
            ? { ...l, data: { ...l.data, color: theme.accent } }
            : l,
        ),
      }
    } else if (item.kind === 'divider') item = { ...item, color: theme.accent }
  }
  return { ...block, item, children: block.children.map((c) => themed(c, theme, previous)) }
}
export function surfaceStyle(style?: Appearance, fallback = '0') {
  return {
    borderRadius: style?.radius == null ? fallback : style.radius + 'px',
    opacity: (style?.opacity ?? 100) / 100,
    boxShadow: style?.shadow ? '0 5px 14px rgba(36,30,65,0.18)' : 'none',
  }
}
export function layerStyle(l: Layer) {
  const style = surfaceStyle(l.appearance, '9% / 13%')
  if (l.mask !== 'rounded') style.borderRadius = l.mask === 'oval' ? '50%' : '0'
  return style
}
export function blockStyle(a: Placement) {
  const { width = 100, align = 'center' } = a
  return {
    ...surfaceStyle(a),
    width: width + '%',
    marginLeft: align === 'left' ? '0' : 'auto',
    marginRight: align === 'right' ? '0' : 'auto',
    overflow: 'hidden',
  }
}
// Only pass styles built from numeric controls and predefined options.
export function inlineStyle(style: Record<string, number | string>) {
  return Object.entries(style)
    .map(([k, v]) => k.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()) + ':' + v)
    .join(';')
}
