import {
  memo,
  useState,
  useRef,
  type ChangeEvent,
  type PointerEvent,
  type KeyboardEvent,
} from 'react'
import {
  Plus,
  Copy,
  Trash2,
  ArrowDown,
  ArrowUp,
  ImagePlus,
  GalleryHorizontal,
  GalleryHorizontalEnd,
  Hand,
  MousePointerClick,
  CircleHelp,
  Vote,
  Image,
  Type,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  RotateCcw,
  Target,
  Layers3,
} from 'lucide-react'
import { asset } from './asset'
import {
  overlayAspect,
  createLayer,
  layerName,
  layerNames,
  photoTypes,
  photoHint,
  originalLabel,
  readPhoto,
  screenBox,
  type Frame,
  type Layer,
  type LayerKind,
  type Picture,
  type Work,
} from './model'
import { baseMarkup, layerMarkup } from './effects'
import { blockStyle, layerStyle, type Placement } from './design'
import { Finish, More, Slider, TextLayout, FontPicker } from './DesignFields'
import {
  bound,
  corners,
  dragged,
  scaled,
  type Handle,
  type Gesture,
  type PlacementPreview,
} from './frame'
import { Dialog } from './ui'
import { EffectFields } from './EffectFields'
import './overlay.css'

type Change = (delta: Partial<Work>, field?: string) => void
interface Props {
  w: Work
  change: Change
  selected: string
  appearance?: Placement
  accent?: string
  pick: (id: string) => void
}
const activeLayer = (w: Work, selected: string) =>
  w.layers?.find((l) => l.id === selected) ?? w.layers?.at(-1)
const patchLayer = (w: Work, id: string, delta: Partial<Layer>) => ({
  layers: w.layers?.map((l) => (l.id === id ? { ...l, ...delta } : l)),
})
const Base = memo(function Base({ photo }: { photo?: Picture }) {
  return (
    <div className="overlay-base" inert dangerouslySetInnerHTML={{ __html: baseMarkup(photo) }} />
  )
})
const LayerView = memo(function LayerView({ layer, aspect }: { layer: Layer; aspect: number }) {
  return (
    <div
      inert
      className="layer-content"
      style={layerStyle(layer)}
      dangerouslySetInnerHTML={{ __html: layerMarkup(layer, aspect, true) }}
    />
  )
})
export function OverlayStage({ w, change, selected, pick, appearance }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const [draft, preview] = useState<PlacementPreview & { id: string }>()
  const current = activeLayer(w, selected)
  function start(e: PointerEvent, l: Layer, part: Handle) {
    if (e.button !== 0 || !e.isPrimary || !stage.current) return
    e.preventDefault()
    e.stopPropagation()
    const area = stage.current.getBoundingClientRect()
    if (!area.width || !area.height) return
    pick(l.id)
    e.currentTarget.closest<HTMLElement>('.canvas-layer')?.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    gesture.current = {
      pointer: e.pointerId,
      id: l.id,
      part,
      keepRatio: l.keepRatio,
      others: (w.layers ?? []).filter((o) => o.id !== l.id).map((o) => o.box),
      box: l.box,
      startX: e.clientX,
      startY: e.clientY,
      w: area.width,
      h: area.height,
    }
  }
  function stop() {
    gesture.current = null
    preview(undefined)
  }
  function handle(e: PointerEvent, done: boolean) {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId) return
    const result = dragged(g, e)
    const { box } = result
    if (!done) {
      preview({ id: g.id, ...result })
      return
    }
    stop()
    if (Object.keys(box).some((k) => box[k as keyof Frame] !== g.box[k as keyof Frame]))
      change(patchLayer(w, g.id, { box }))
  }
  function nudge(e: KeyboardEvent, l: Layer) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      pick(l.id)
      return
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const step = e.shiftKey ? 5 : 0.5
    const x = l.box.x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0)
    const y = l.box.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0)
    pick(l.id)
    change(patchLayer(w, l.id, { box: bound({ ...l.box, x, y }) }), l.id + 'nudge')
  }
  return (
    <div className="layer-stage-wrap" onClick={(e) => e.stopPropagation()}>
      <div
        ref={stage}
        className="layer-stage"
        style={appearance && blockStyle(appearance)}
        onPointerMove={(e) => handle(e, false)}
        onPointerUp={(e) => handle(e, true)}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
      >
        <Base photo={w.photos[0]} />
        {w.layers?.map((l, i) => {
          const b = draft?.id === l.id ? draft.box : l.box
          const active = l.id === current?.id
          return (
            <div
              key={l.id}
              className={'canvas-layer' + (active ? ' active-layer' : '')}
              style={{
                left: b.x + '%',
                top: b.y + '%',
                width: b.width + '%',
                height: b.height + '%',
              }}
              onPointerDown={(e) => start(e, l, 'move')}
              tabIndex={0}
              role="button"
              aria-label={'图层 ' + (i + 1) + ' ' + layerName(l)}
              aria-pressed={active}
              onKeyDown={(e) => nudge(e, l)}
            >
              <LayerView
                layer={b.width === l.box.width && b.height === l.box.height ? l : { ...l, box: b }}
                aspect={overlayAspect(w)}
              />
              {active &&
                corners.map((c) => (
                  <span
                    key={c}
                    className={'resize-corner ' + c}
                    onPointerDown={(e) => start(e, l, c)}
                  />
                ))}
            </div>
          )
        })}
        {draft?.lineX != null && (
          <i className="snap-line vertical" style={{ left: draft.lineX + '%' }} />
        )}
        {draft?.lineY != null && (
          <i className="snap-line horizontal" style={{ top: draft.lineY + '%' }} />
        )}
      </div>
      <div className="layer-guide">
        <span>{current ? layerName(current) : '底图'}</span>
        {draft
          ? `宽 ${draft.box.width}% · 高 ${draft.box.height}%`
          : current
            ? '拖动自动对齐 · 拉动四角缩放'
            : '点「添加图层」开始'}
      </div>
    </div>
  )
}

function Upload({ label, onLoad }: { label: string; onLoad: (photo: Picture) => void }) {
  const [busy, reading] = useState(false),
    [error, report] = useState('')
  async function load(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    reading(true)
    report('')
    try {
      onLoad(await readPhoto(file))
    } catch {
      report('图片无法打开。' + photoHint)
    } finally {
      reading(false)
    }
  }
  return (
    <>
      <label className="secondary overlay-upload">
        <ImagePlus size={16} />
        {busy ? '读取中…' : label}
        <input
          type="file"
          aria-label={label}
          accept={photoTypes.join(',')}
          disabled={busy}
          onChange={load}
        />
      </label>
      {error && <p role="alert">{error}</p>}
    </>
  )
}
const icons = {
  carousel: GalleryHorizontal,
  roll: GalleryHorizontalEnd,
  swipe: Hand,
  hotspot: MousePointerClick,
  reveal: CircleHelp,
  quiz: Vote,
  sticker: Image,
  caption: Type,
}
const notes = {
  carousel: '每次展示一张',
  roll: '多图循环横移',
  swipe: '读者手动翻图',
  hotspot: '按钮或透明热区',
  reveal: '轻触查看答案',
  quiz: '选择后看解析',
  sticker: '贴纸、相框或标志',
  caption: '标题或引导语',
}

function Percent({ name, value, set }: { name: string; value: number; set: (n: number) => void }) {
  const [typed, type] = useState<string>()
  return (
    <label>
      {name}
      <input
        aria-label={'图层' + name}
        type="number"
        min="0"
        max="100"
        step=".01"
        value={typed ?? value}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') type(undefined)
        }}
        onBlur={() => {
          if (typed !== undefined && typed.trim() && Number.isFinite(Number(typed)))
            set(Number(typed))
          type(undefined)
        }}
      />
    </label>
  )
}

export function OverlayFields(props: Props & { mobileOpen: boolean }) {
  const { w, change, pick, selected } = props
  const [adding, show] = useState(false)
  const [panel, switchPanel] = useState('内容')
  const layers = w.layers ?? []
  const current = activeLayer(w, selected)
  const index = current ? layers.indexOf(current) : -1
  const d = current?.data
  const key = current?.id ?? ''
  function add(k: LayerKind) {
    const l = createLayer(k, layers.length)
    if (props.accent && ('photos' in l.data || l.data.kind === 'hotspot'))
      l.data.color = props.accent
    change({ layers: [...layers, l] })
    switchPanel('内容')
    pick(l.id)
    show(false)
  }
  function set(delta: Partial<Layer>, field = '') {
    change(patchLayer(w, key, delta), field ? key + field : '')
  }
  function reorder(dir: number) {
    const arr = layers.slice()
    const [l] = arr.splice(index, 1)
    arr.splice(index + dir, 0, l)
    change({ layers: arr })
    pick(key)
  }
  function duplicate(l: Layer) {
    const copy = {
      ...l,
      id: crypto.randomUUID(),
      box: bound({ ...l.box, x: l.box.x + 4, y: l.box.y + 4 }),
    }
    change({ layers: [...layers, copy] })
    pick(copy.id)
  }
  function remove() {
    const next = layers.filter((l) => l.id !== key)
    change({ layers: next })
    pick(next[Math.max(0, index - 1)]?.id ?? '')
  }
  return (
    <div className="layer-fields">
      <div className="layer-toolbar">
        <Upload label="更换底图" onLoad={(photo) => change({ photos: [photo] })} />
        <button className="primary" onClick={() => show(true)}>
          <Plus size={16} />
          添加图层
        </button>
      </div>
      {w.photos[0] && (
        <div className="layer-background">
          <img alt="" src={asset(w.photos[0].src)} />
          <span>{originalLabel(w.photos[0]) || w.photos[0].name}</span>
          <button onClick={() => change({ photos: [] })}>用示例底图</button>
        </div>
      )}
      {props.mobileOpen && (
        <div className="compact-stage">
          <OverlayStage {...props} />
        </div>
      )}
      {current && d ? (
        <div key={key} className="layer-settings">
          <label className="layer-picker">
            <Layers3 size={17} />
            <select aria-label="当前图层" value={key} onChange={(e) => pick(e.target.value)}>
              {layers
                .map((l, i) => (
                  <option value={l.id} key={l.id}>
                    {i + 1}　{layerName(l)}
                    {i === layers.length - 1 ? ' · 顶层' : ''}
                  </option>
                ))
                .reverse()}
            </select>
          </label>
          <div className="layer-actions">
            <button
              aria-label="上移图层"
              disabled={index === layers.length - 1}
              onClick={() => reorder(1)}
            >
              <ArrowUp />
              上移
            </button>
            <button aria-label="下移图层" disabled={index === 0} onClick={() => reorder(-1)}>
              <ArrowDown />
              下移
            </button>
            <button aria-label="复制图层" onClick={() => duplicate(current)}>
              <Copy />
              复制
            </button>
            <button aria-label="删除图层" onClick={remove}>
              <Trash2 />
              删除
            </button>
          </div>
          <div className="choices layer-tabs" aria-label="图层编辑">
            {['内容', '样式', '位置'].map((t) => (
              <button key={t} aria-pressed={t === panel} onClick={() => switchPanel(t)}>
                {t}
              </button>
            ))}
          </div>
          <div hidden={panel !== '位置'}>
            <Position
              layer={current}
              set={set}
              reset={w.photos[0] ? { x: 15, y: 25, width: 70, height: 50 } : screenBox}
            />
          </div>
          {panel === '样式' && <LayerAppearance layer={current} set={set} />}
          <div hidden={panel !== '内容'}>
            {(d.kind === 'roll' || d.kind === 'swipe') && (
              <>
                <div className="layer-heading play-label">播放方式</div>
                <div className="choices layer-play">
                  {(['carousel', 'roll', 'swipe'] as const).map((k) => (
                    <button
                      key={k}
                      aria-pressed={k === (current.carousel ? 'carousel' : d.kind)}
                      onClick={() =>
                        set({
                          carousel: k === 'carousel',
                          data: { ...d, kind: k === 'swipe' ? 'swipe' : 'roll' },
                        })
                      }
                    >
                      {layerNames[k]}
                    </button>
                  ))}
                </div>
              </>
            )}
            {'photos' in d ? (
              <EffectFields
                w={d}
                layer={current.carousel ? 'carousel' : 'other'}
                change={(values, field) => set({ data: { ...d, ...values } }, field)}
              />
            ) : (
              <>
                {'photo' in d && (
                  <div className="layer-extra">
                    <img alt={d.photo.name} src={asset(d.photo.src)} />
                    <Upload
                      label={d.kind === 'hotspot' ? '更换揭晓图片' : '更换图层图片'}
                      onLoad={(photo) => set({ data: { ...d, photo } })}
                    />
                  </div>
                )}
                {d.kind === 'hotspot' && (
                  <>
                    <label className="layer-hidden">
                      <input
                        type="checkbox"
                        checked={d.invisible}
                        onChange={(e) => set({ data: { ...d, invisible: e.target.checked } })}
                      />
                      隐藏按钮，使用透明热区
                    </label>
                    <p className="sub">读者点击此区域显示图片，再点一次收起。</p>
                  </>
                )}
                {'text' in d && (
                  <div className="layer-text">
                    <label className="field">
                      {d.kind === 'hotspot' ? '按钮文字' : '图层文字'}
                      <input
                        value={d.text}
                        maxLength={d.kind === 'hotspot' ? 9 : 60}
                        onChange={(e) => set({ data: { ...d, text: e.target.value } }, 'text')}
                      />
                    </label>
                    <input
                      aria-label="图层颜色"
                      type="color"
                      value={d.color}
                      onChange={(e) => set({ data: { ...d, color: e.target.value } }, 'color')}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <p className="sub">可以添加相册、点击热区、文字或图片。</p>
      )}
      <label className="field">
        图片说明
        <input
          value={w.body}
          placeholder="选填"
          maxLength={160}
          onChange={(e) => change({ body: e.target.value }, 'caption')}
        />
      </label>
      {adding && (
        <Dialog title="在图片上添加图层" onClose={() => show(false)} size="layer-dialog">
          <div className="layer-options">
            {(Object.keys(layerNames) as LayerKind[]).map((k) => {
              const Icon = icons[k]
              return (
                <button key={k} aria-label={layerNames[k]} onClick={() => add(k)}>
                  <Icon />
                  <span>
                    {layerNames[k]}
                    <small>{notes[k]}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </Dialog>
      )}
    </div>
  )
}

interface LayerControls {
  layer: Layer
  set: (delta: Partial<Layer>, field?: string) => void
}

function Position({ layer, set, reset }: LayerControls & { reset: Frame }) {
  const box = layer.box
  const midX = (100 - box.width) / 2,
    midY = (100 - box.height) / 2
  const alignments = [
    ['靠左', AlignStartVertical, { x: 0 }],
    ['水平居中', AlignCenterVertical, { x: midX }],
    ['靠右', AlignEndVertical, { x: 2 * midX }],
    ['靠上', AlignStartHorizontal, { y: 0 }],
    ['垂直居中', AlignCenterHorizontal, { y: midY }],
    ['靠下', AlignEndHorizontal, { y: 2 * midY }],
  ] as const
  function resize(k: keyof Frame, v: number) {
    return layer.keepRatio && (k === 'width' || k === 'height')
      ? scaled(box, v / box[k])
      : bound({ ...box, [k]: v })
  }
  return (
    <>
      <div className="layer-heading">
        对齐到底图
        <button onClick={() => set({ box: bound({ ...box, x: midX, y: midY }) })}>
          <Target />
          正中间
        </button>
      </div>
      <div className="alignment-grid">
        {alignments.map(([name, Icon, delta]) => (
          <button
            key={name}
            onClick={() => set({ box: bound({ ...box, ...delta }) })}
            aria-pressed={Math.abs('x' in delta ? box.x - delta.x : box.y - delta.y) < 0.01}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      <label className="design-check">
        <input
          type="checkbox"
          checked={!!layer.keepRatio}
          onChange={(e) => set({ keepRatio: e.target.checked })}
        />
        锁定宽高比例
      </label>
      <Slider
        name="宽度"
        label="调整图层宽度"
        min={4}
        max={100}
        step={0.01}
        unit="%"
        value={box.width}
        set={(v) => set({ box: resize('width', v) }, 'width')}
      />
      <Slider
        name="高度"
        label="调整图层高度"
        min={4}
        max={100}
        step={0.01}
        unit="%"
        value={box.height}
        set={(v) => set({ box: resize('height', v) }, 'height')}
      />
      <More title="精确位置与尺寸（%）">
        <div className="layer-numbers">
          {(
            [
              ['x', '左距'],
              ['y', '顶距'],
              ['width', '宽度'],
              ['height', '高度'],
            ] as const
          ).map(([k, n]) => (
            <Percent key={k} name={n} value={box[k]} set={(v) => set({ box: resize(k, v) })} />
          ))}
        </div>
        <p className="sub">按方向键微调，拖动时按住 Alt 可暂时关闭吸附。</p>
      </More>
      <button className="restore-design" onClick={() => set({ box: reset })}>
        <RotateCcw size={14} />
        重置位置与尺寸
      </button>
    </>
  )
}
function LayerAppearance({ layer, set }: LayerControls) {
  const d = layer.data
  const photo = 'photos' in d ? d.photos[0] : 'photo' in d ? d.photo : undefined
  return (
    <>
      {d.kind === 'caption' && (
        <>
          <div className="layer-heading">文字样式</div>
          <FontPicker value={d.font ?? 'sans'} set={(font) => set({ data: { ...d, font } })} />
          <TextLayout
            bold={d.bold ?? true}
            align={d.align ?? 'center'}
            set={(delta) => set({ data: { ...d, ...delta } })}
          />
          <Slider
            name="字距"
            min={0}
            max={10}
            step={0.5}
            unit="px"
            value={d.tracking ?? 0}
            set={(tracking) => set({ data: { ...d, tracking } }, 'tracking')}
          />
          <p className="sub">文字自动适应图层大小，拉动四角可以改变字号。</p>
        </>
      )}
      {d.kind !== 'caption' && (
        <>
          <div className="layer-heading">图层形状</div>
          <div className="layer-masks">
            {(['rect', 'rounded', 'oval'] as const).map((m, i) => (
              <button key={m} aria-pressed={m === layer.mask} onClick={() => set({ mask: m })}>
                <img alt="" src={asset(photo?.src ?? '/album/lake.jpg')} />
                {['矩形', '圆角', '椭圆'][i]}
              </button>
            ))}
          </div>
        </>
      )}
      <Finish
        layer
        style={layer.appearance}
        rounded={layer.mask === 'rounded' && d.kind !== 'caption'}
        set={(appearance, field) => set({ appearance }, field)}
      />
      <button
        className="restore-design"
        onClick={() => set({ appearance: undefined, mask: 'rect' })}
      >
        <RotateCcw size={14} />
        清除外框样式
      </button>
    </>
  )
}
