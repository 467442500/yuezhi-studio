import { asset } from './asset'
import { useRef, useEffect, useState, memo, type ReactNode } from 'react'
import { X, RotateCcw, ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react'
import { templates, meta, type Work, type Kind } from './model'
import { articleBody } from './effects'
import { createArticle } from './article'
import { Art } from './Art'

export function Logo() {
  return (
    <a className="logo" href="#library" aria-label="跃纸首页">
      <img src={asset('/logo.svg')} alt="" width="36" height="36" />
      跃纸
    </a>
  )
}
export function Dialog({
  title,
  onClose,
  children,
  size = '',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  size?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      className={size}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="dialog-inner">
        <div className="dialog-head">
          <h2>{title}</h2>
          <button aria-label="关闭" className="icon" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
export function Picker({
  close,
  select,
  current,
}: {
  close: () => void
  select: (id: Kind) => void
  current?: Kind
}) {
  return (
    <Dialog title={current ? '换个效果' : '选择一个效果开始创作'} onClose={close} size="picker">
      <div className="mini picker-grid">
        {templates
          .filter((t) => t.id !== 'overlay')
          .map((t) => (
            <button key={t.id} aria-pressed={current === t.id} onClick={() => select(t.id)}>
              <Art kind={t.id} />
              <b>{t.name}</b>
              <small>{t.needs}</small>
            </button>
          ))}
      </div>
      {current && <p className="muted">切换后保留你添加的照片和文字。不同效果只展示需要的内容。</p>}
    </Dialog>
  )
}
const Markup = memo(({ html }: { html: string }) => (
  <div className="effect" dangerouslySetInnerHTML={{ __html: html }} />
))
function Live({ w }: { w: Work }) {
  const [index, reset] = useState(0)
  const view = useRef<HTMLDivElement>(null)
  function slide(dir: number) {
    const el = view.current?.querySelector<HTMLElement>('.effect>section>section>section')
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.92, behavior: 'smooth' })
  }
  return (
    <div className="live" ref={view}>
      <div className="preview-bar">
        <span>
          <i />
          实时预览
        </span>
        <button onClick={() => reset((i) => i + 1)}>
          <RotateCcw size={15} />
          重新体验
        </button>
      </div>
      <div className="article">
        <h2>{w.title.trim() || '未命名作品'}</h2>
        <div className="author">
          跃纸 <span>今天</span>
        </div>
        <Markup key={index} html={articleBody(createArticle(w))} />
        {w.kind === 'swipe' && (
          <div className="swipe-actions">
            <button className="icon" aria-label="上一张" onClick={() => slide(-1)}>
              <ChevronLeft />
            </button>
            <button className="icon" aria-label="下一张" onClick={() => slide(1)}>
              <ChevronRight />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
export function Preview({ work, close, use }: { work: Work; close: () => void; use?: () => void }) {
  const t = meta(work.kind)
  return (
    <Dialog title={use ? t.name : '推文预览'} onClose={close} size="preview-dialog">
      <div className="stage">
        <Live w={work} />
      </div>
      <p className="muted">{use ? t.hint : '浏览器模拟效果，插入公众号后请用微信真机预览。'}</p>
      <button className="primary wide" onClick={use || close}>
        {use ? '使用同款' : '继续编辑'}
        <ArrowRight />
      </button>
    </Dialog>
  )
}
