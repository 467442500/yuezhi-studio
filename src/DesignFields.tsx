import { useState, type ReactNode } from 'react'
import { Check, ChevronDown, RotateCcw, Palette, SlidersHorizontal, Image } from 'lucide-react'
import { colors } from './model'
import { asset } from './asset'
import {
  defaultTheme,
  fonts,
  paragraphStyle,
  roleOf,
  roles,
  themes,
  type Appearance,
  type Align,
  type Font,
  type Paragraph,
  type Placement,
  type Theme,
  type TextRole,
} from './design'
import './design.css'

export function More({ title, children }: { title: string; children: ReactNode }) {
  const [open, toggle] = useState(false)
  return (
    <div className="fine-settings">
      <button aria-expanded={open} onClick={() => toggle(!open)}>
        <SlidersHorizontal size={15} />
        {title}
        <ChevronDown size={15} />
      </button>
      {open && <div>{children}</div>}
    </div>
  )
}
export function Slider({
  name,
  min,
  max,
  step = 1,
  value,
  set,
  unit = '',
  label,
  hint,
}: {
  name: string
  min: number
  max: number
  step?: number
  value: number
  set: (v: number) => void
  unit?: string
  label?: string
  hint?: string
}) {
  return (
    <label className="design-slider">
      <span>{name}</span>
      <input
        aria-label={label ?? name}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
      <span>{hint ?? value + unit}</span>
    </label>
  )
}
export function FontPicker({ value, set }: { value: Font; set: (font: Font) => void }) {
  return (
    <div className="choices font-picker">
      {(['sans', 'serif', 'kai'] as const).map((font, i) => (
        <button
          key={font}
          style={{ fontFamily: fonts[font] }}
          aria-pressed={font === value}
          onClick={() => set(font)}
        >
          {['黑体', '宋体', '楷体'][i]}
        </button>
      ))}
    </div>
  )
}
function Tint({ name, value, set }: { name: string; value: string; set: (v: string) => void }) {
  return (
    <label className="tint">
      {name}
      <span style={{ backgroundColor: value }} />
      <input type="color" aria-label={name} value={value} onChange={(e) => set(e.target.value)} />
    </label>
  )
}
export function Swatches({
  value,
  set,
  text,
}: {
  value: string
  set: (v: string) => void
  text?: boolean
}) {
  const palette = text ? ['#252632', ...colors.slice(0, 5)] : colors
  const labels = text
    ? ['墨色', '紫色', '绿色', '橙色', '蓝色', '粉色']
    : ['紫色', '绿色', '橙色', '蓝色', '粉色', '墨色']
  return (
    <div className="palette custom-palette">
      {palette.map((c, i) => (
        <button
          key={c}
          aria-label={labels[i]}
          aria-pressed={value === c}
          style={{ background: c }}
          onClick={() => set(c)}
        >
          {value === c && <Check />}
        </button>
      ))}
      <label
        title="自定义颜色"
        className="custom-tint"
        style={palette.includes(value) ? undefined : { background: value }}
      >
        <Palette size={16} />
        <input
          type="color"
          aria-label={text ? '自定义文字颜色' : '自定义强调色'}
          value={value}
          onChange={(e) => set(e.target.value)}
        />
      </label>
    </div>
  )
}
export function TextLayout({
  bold,
  align,
  set,
}: {
  bold: boolean
  align: Align
  set: (v: { bold?: boolean; align?: Align }) => void
}) {
  return (
    <div className="choices">
      {(['left', 'center', 'right'] as const).map((a, i) => (
        <button key={a} aria-pressed={align === a} onClick={() => set({ align: a })}>
          {['左对齐', '居中', '右对齐'][i]}
        </button>
      ))}
      <button aria-pressed={bold} onClick={() => set({ bold: !bold })}>
        <strong>加粗</strong>
      </button>
    </div>
  )
}
export function ThemeFields({
  theme,
  apply,
}: {
  theme?: Theme
  apply: (theme: Theme, field?: keyof Theme) => void
}) {
  const t = theme ?? defaultTheme
  return (
    <div className="themes">
      <h3>整篇风格</h3>
      <div className="theme-list">
        {themes.map(({ name, style }) => {
          const active =
            theme &&
            Object.keys(style).every((k) => style[k as keyof Theme] === theme[k as keyof Theme])
          return (
            <button
              key={name}
              aria-pressed={!!active}
              onClick={() => apply(style)}
              style={{
                color: style.accent,
                backgroundColor: style.accent + '0a',
                fontFamily: fonts[style.font],
              }}
            >
              <strong>{name}</strong>
              <span aria-hidden style={{ color: style.ink }}>
                <i />
                <i />
              </span>
              {active && <Check size={15} />}
            </button>
          )
        })}
      </div>
      <p className="sub">一键统一段落排版和互动强调色，可撤销。选好后还能单独修改。</p>
      <More title="自定义整篇风格">
        <div className="theme-tints">
          <Tint
            name="主题色"
            value={t.accent}
            set={(accent) => apply({ ...t, accent }, 'accent')}
          />
          <Tint name="正文颜色" value={t.ink} set={(ink) => apply({ ...t, ink }, 'ink')} />
        </div>
        <FontPicker value={t.font} set={(font) => apply({ ...t, font }, 'font')} />
        <Slider
          name="正文字号"
          unit="px"
          min={13}
          max={22}
          value={t.size}
          set={(size) => apply({ ...t, size }, 'size')}
        />
        <Slider
          name="正文行距"
          unit="倍"
          min={1.2}
          max={2.5}
          step={0.05}
          value={t.leading}
          set={(leading) => apply({ ...t, leading }, 'leading')}
        />
        <Slider
          name="整篇字距"
          unit="px"
          min={0}
          max={5}
          step={0.5}
          value={t.tracking}
          set={(tracking) => apply({ ...t, tracking }, 'tracking')}
        />
      </More>
    </div>
  )
}
export function ParagraphFields({
  v,
  set,
  theme,
}: {
  v: Paragraph
  set: (value: Paragraph, field?: string) => void
  theme?: Theme
}) {
  return (
    <>
      <label className="field">
        段落文字
        <textarea
          aria-label="段落文字"
          rows={4}
          value={v.content}
          placeholder="写下正文，可以分段…"
          onChange={(e) => set({ ...v, content: e.target.value }, 'content')}
        />
      </label>
      <h3>快速排版</h3>
      <div className="choices role-picker">
        {(Object.keys(roles) as TextRole[]).map((role) => (
          <button
            key={role}
            aria-pressed={roleOf(v) === role}
            onClick={() => set({ ...v, role, ...paragraphStyle(role, theme) })}
          >
            {roles[role]}
          </button>
        ))}
      </div>
      <h3>字体与字号</h3>
      <FontPicker value={v.font ?? 'sans'} set={(font) => set({ ...v, font })} />
      <Slider
        name="字号"
        min={12}
        max={36}
        value={v.size}
        unit="px"
        set={(size) => set({ ...v, size }, 'size')}
      />
      <TextLayout bold={v.bold} align={v.align} set={(changes) => set({ ...v, ...changes })} />
      <h3>文字颜色</h3>
      <Swatches value={v.color} text set={(color) => set({ ...v, color }, 'color')} />
      <More title="行距与字距">
        <Slider
          name="行距"
          unit="倍"
          min={1.2}
          max={2.5}
          step={0.05}
          value={v.leading ?? 1.85}
          set={(leading) => set({ ...v, leading }, 'leading')}
        />
        <Slider
          name="字距"
          unit="px"
          min={0}
          max={6}
          step={0.5}
          value={v.tracking ?? 0}
          set={(tracking) => set({ ...v, tracking }, 'tracking')}
        />
      </More>
    </>
  )
}
export function Finish({
  style = {},
  set,
  layer,
  rounded = true,
}: {
  style?: Appearance
  set: (v: Appearance, field?: string) => void
  layer?: boolean
  rounded?: boolean
}) {
  return (
    <>
      {rounded && (
        <Slider
          name="圆角"
          label={layer ? '图层圆角' : '画面圆角'}
          min={0}
          max={60}
          unit="px"
          value={style.radius ?? (layer ? 20 : 0)}
          hint={layer && style.radius == null ? '自动' : undefined}
          set={(radius) => set({ ...style, radius }, 'radius')}
        />
      )}
      <Slider
        name="不透明度"
        label={layer ? '图层不透明度' : '画面不透明度'}
        min={5}
        max={100}
        unit="%"
        value={style.opacity ?? 100}
        set={(opacity) => set({ ...style, opacity }, 'opacity')}
      />
      <label className="design-check">
        <input
          type="checkbox"
          checked={!!style.shadow}
          onChange={(e) => set({ ...style, shadow: e.target.checked })}
        />
        柔和阴影
      </label>
    </>
  )
}
const picturePresets = [
  ['铺满', { width: 100, radius: 0, shadow: false }],
  ['留白圆角', { width: 86, radius: 18, shadow: false }],
  ['投影卡片', { width: 92, radius: 12, shadow: true }],
] as const
export function PictureFields({
  style = {},
  photo,
  set,
  name,
}: {
  style?: Placement
  photo?: string
  set: (v?: Placement, field?: string) => void
  name: string
}) {
  return (
    <More title={name}>
      <div className="frame-presets">
        {picturePresets.map(([label, preset]) => (
          <button
            key={label}
            onClick={() => set({ ...style, ...preset, align: 'center' })}
            aria-pressed={
              (style.width ?? 100) === preset.width &&
              (style.radius ?? 0) === preset.radius &&
              !!style.shadow === preset.shadow
            }
          >
            <span
              aria-hidden
              style={{
                width: preset.width + '%',
                borderRadius: preset.radius / 2,
                boxShadow: preset.shadow ? '0 3px 7px #24222e48' : 'none',
              }}
            >
              {photo ? <img loading="lazy" alt="" src={asset(photo)} /> : <Image size={17} />}
            </span>
            {label}
          </button>
        ))}
      </div>
      <Slider
        name="宽度"
        label="画面宽度"
        min={20}
        max={100}
        value={style.width ?? 100}
        unit="%"
        set={(width) => set({ ...style, width }, 'width')}
      />
      <div className="choices">
        {(['left', 'center', 'right'] as const).map((align, i) => (
          <button
            key={align}
            aria-pressed={(style.align ?? 'center') === align}
            disabled={(style.width ?? 100) === 100 && align !== 'center'}
            title={(style.width ?? 100) === 100 ? '缩小宽度后可调整对齐位置' : undefined}
            onClick={() => set({ ...style, align })}
          >
            {['靠左', '居中', '靠右'][i]}
          </button>
        ))}
      </div>
      <Finish style={style} set={set} />
      <button className="restore-design" onClick={() => set()}>
        <RotateCcw size={14} />
        恢复默认样式
      </button>
    </More>
  )
}
