import { memo, useState, useRef, useEffect, useMemo, type DragEvent, type ChangeEvent } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Undo2,
  Redo2,
  Trash2,
  Eye,
  ImagePlus,
  Check,
  Download,
  CheckCheck,
  Plus,
  Copy,
  GripVertical,
  Type,
  Minus,
  ChevronDown,
  Layers3,
  FolderOpen,
  RotateCcw,
  CornerDownRight,
  PanelLeft,
  Settings2,
  FileText,
} from 'lucide-react'
import { templates, changeKind, colors, readPhoto, type Work } from './model'
import {
  block as blockForSwitch,
  nameOf,
  container,
  cloneBlock,
  makeBlock,
  allWorks,
  getList,
  walk,
  move,
  changeList,
  insert,
  remove,
  problem,
  replacePhotos,
  writeWork,
  type Row,
  type Article,
  type Item,
  type Block,
  type Component,
} from './article'
import { face, inside, fullArticle } from './effects'
import { Dialog, Picker } from './ui'
import { Art } from './Art'
import { EffectFields } from './EffectFields'
import { Export } from './Export'
import { asset } from './asset'

const basics = [
  ['text', '文字', Type],
  ['image', '图片', ImagePlus],
  ['divider', '分隔线', Minus],
] as const
function Palette({ add }: { add: (k: Component) => void }) {
  return (
    <>
      <div className="basics">
        {basics.map(([k, name, Icon]) => (
          <button key={k} onClick={() => add(k)}>
            <Icon />
            {name}
          </button>
        ))}
      </div>
      <h3>互动效果</h3>
      <div className="effects-grid mini">
        {templates.map((t) => (
          <button key={t.id} onClick={() => add(t.id)}>
            <Art kind={t.id} />
            <span>{t.name}</span>
          </button>
        ))}
      </div>
    </>
  )
}
function BasicsFields({
  v,
  set,
}: {
  v: Exclude<Item, Work>
  set: (value: Item, field?: string) => void
}) {
  const [error, report] = useState('')
  if (v.kind === 'divider') return <p className="sub">用细线分隔上下两个章节。</p>
  if (v.kind === 'image') {
    const image = v
    async function load(e: ChangeEvent<HTMLInputElement>) {
      const file = e.target.files?.[0]
      if (!file) return
      e.target.value = ''
      try {
        const photo = await readPhoto(file)
        set({ ...image, photo })
        report('')
      } catch {
        report('图片无法打开，请选择不超过 25 MB 的 JPG 或 PNG 图片。')
      }
    }
    return (
      <div className="single-photo">
        <img src={asset(v.photo.src)} alt={v.photo.name} />
        <label className="secondary">
          <ImagePlus />
          更换图片
          <input
            type="file"
            aria-label="更换图片"
            accept="image/jpeg,image/png,image/webp,image/avif"
            onChange={load}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <label className="field">
          图片说明
          <input
            value={v.caption}
            placeholder="可选"
            maxLength={160}
            onChange={(e) => set({ ...v, caption: e.target.value }, 'caption')}
          />
        </label>
      </div>
    )
  }
  return (
    <>
      <label className="field">
        段落文字
        <textarea
          aria-label="段落文字"
          rows={7}
          value={v.content}
          placeholder="写下正文，可以分段…"
          onChange={(e) => set({ ...v, content: e.target.value }, 'content')}
        />
      </label>
      <h3>字号</h3>
      <div className="choices">
        {[14, 16, 18, 20, 24].map((size) => (
          <button key={size} aria-pressed={v.size === size} onClick={() => set({ ...v, size })}>
            {size}
          </button>
        ))}
      </div>
      <h3>段落样式</h3>
      <div className="choices">
        {(['left', 'center', 'right'] as const).map((align, i) => (
          <button key={align} aria-pressed={v.align === align} onClick={() => set({ ...v, align })}>
            {['左对齐', '居中', '右对齐'][i]}
          </button>
        ))}
        <button aria-pressed={v.bold} onClick={() => set({ ...v, bold: !v.bold })}>
          <strong>加粗</strong>
        </button>
      </div>
      <h3>文字颜色</h3>
      <div className="palette">
        {['#252632', ...colors.slice(0, 5)].map((c, i) => (
          <button
            key={c}
            aria-label={['墨色', '紫色', '绿色', '橙色', '蓝色', '粉色'][i]}
            aria-pressed={v.color === c}
            style={{ background: c }}
            onClick={() => set({ ...v, color: c })}
          >
            {v.color === c && <Check />}
          </button>
        ))}
      </div>
    </>
  )
}

const BlockFace = memo(function BlockFace({ x }: { x: Block }) {
  return (
    <div className="block-view" inert>
      {x.item.kind === 'text' && !x.item.content ? (
        <span className="muted">点击填写段落文字…</span>
      ) : (
        <div dangerouslySetInnerHTML={{ __html: face(x) }} />
      )}
    </div>
  )
})

function Reader({ doc, close }: { doc: Article; close: () => void }) {
  const [reset, replay] = useState(0)
  const output = useMemo(() => fullArticle(doc), [doc])
  return (
    <Dialog title="整篇预览" onClose={close} size="reader">
      <div className="reader-actions">
        <span>读者视角</span>
        <button onClick={() => replay(reset + 1)}>
          <RotateCcw size={15} />
          重新体验
        </button>
      </div>
      <div className="reader-body" key={reset} dangerouslySetInnerHTML={{ __html: output }} />
      <p className="sub">浏览器模拟效果，发布前请在微信手机端确认。</p>
      <button className="secondary wide" onClick={close}>
        继续编辑
      </button>
    </Dialog>
  )
}

type Snapshot = { doc: Article; focus: string }
export function Editor({ initial }: { initial: Article }) {
  const [doc, render] = useState(initial)
  const [focus, select] = useState(initial.blocks.length === 1 ? initial.blocks[0].id : '')
  const [modal, show] = useState(''),
    [panel, setPanel] = useState('paper'),
    [insertion, destination] = useState({ parent: '', at: 0 })
  const [tab, switchTab] = useState<'add' | 'outline'>('add')
  const [others, library] = useState<Article[]>([])
  const [status, setStatus] = useState(
    location.hash.startsWith('#edit/') ? '已存到本机' : '编辑后自动保存',
  )
  const past = useRef<Snapshot[]>([]),
    future = useRef<Snapshot[]>([]),
    last = useRef({ field: '', time: 0 })
  const latest = useRef(doc),
    mounted = useRef(true)
  const [drag, dragging] = useState(''),
    [over, hover] = useState('')
  const inspector = useRef<HTMLElement>(null)
  const rows = useMemo(() => walk(doc.blocks), [doc.blocks])
  const byId = useMemo(() => new Map(rows.map((row) => [row.block.id, row])), [rows])
  const active = byId.get(focus)
  const b = active?.block
  const v = b?.item
  const issue = rows.find((r) => problem(r.block))
  const invalid = !doc.title.trim()
    ? '请填写文章标题'
    : !doc.blocks.length
      ? '请先添加组件'
      : issue
        ? `第 ${issue.path} 项 · ${problem(issue.block)}`
        : ''
  useEffect(
    () => () => {
      mounted.current = false
    },
    [],
  )
  function commit(next: Article, selected: string) {
    const obj = { ...next, updated: Date.now() }
    latest.current = obj
    render(obj)
    select(selected)
    setStatus('保存中…')
    writeWork(obj)
      .then(() => {
        if (!mounted.current || latest.current !== obj) return
        if (location.hash === '#demo' || location.hash === '#new')
          history.replaceState(null, '', '#edit/' + obj.id)
        setStatus('已存到本机')
      })
      .catch(() => {
        if (latest.current === obj) setStatus('保存失败，请下载备份')
      })
  }
  function update(patch: Partial<Article>, selected = focus, field = '') {
    if (!field || last.current.field !== field || Date.now() - last.current.time > 800)
      past.current = [...past.current.slice(-39), { doc: latest.current, focus }]
    last.current = { field, time: Date.now() }
    future.current = []
    commit({ ...latest.current, ...patch }, selected)
  }
  function travel(back: boolean) {
    const from = back ? past : future,
      to = back ? future : past,
      entry = from.current.pop()
    if (entry) {
      to.current.push({ doc, focus })
      last.current.field = ''
      commit(entry.doc, entry.focus)
      locate(entry.focus)
    }
  }
  function locate(id: string) {
    requestAnimationFrame(() => {
      document
        .getElementById('block-' + id)
        ?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      if (inspector.current) inspector.current.scrollTop = 0
    })
  }
  function choose(id: string, settings = true) {
    select(id)
    locate(id)
    setPanel(settings ? 'inspect' : 'paper')
  }
  function modify(delta: Partial<Block>, key = '') {
    if (!active || !mounted.current) return
    const r = walk(latest.current.blocks).find((row) => row.block.id === active.block.id)
    if (!r) return
    update(
      {
        blocks: changeList(latest.current.blocks, r.parent, (bs) =>
          bs.map((x) => (x.id === r.block.id ? { ...x, ...delta } : x)),
        ),
      },
      focus,
      key ? focus + key : '',
    )
  }
  function addMany(items: Block[], parent: string, at: number) {
    const id = items[0].id
    update({ blocks: insert(doc.blocks, parent, at, items) }, id)
    show('')
    choose(id)
  }
  const afterSelection = {
    parent: active?.parent || '',
    at: active ? active.index + 1 : doc.blocks.length,
  }
  function add(k: Component) {
    addMany([makeBlock(k)], afterSelection.parent, afterSelection.at)
  }
  function pick(parent: string, at: number) {
    destination({ parent, at })
    show('add')
  }
  function relocation(id: string, parent: string, at: number) {
    const next = move(doc.blocks, id, parent, at)
    if (next !== doc.blocks) {
      update({ blocks: next }, id)
      locate(id)
    }
  }
  function dropProps(parent: string, at: number, key: string) {
    return {
      onDragOver: (e: DragEvent) => {
        if (drag) {
          e.stopPropagation()
          e.preventDefault()
          hover(key)
        }
      },
      onDrop: (e: DragEvent) => {
        if (drag) {
          e.preventDefault()
          e.stopPropagation()
          relocation(drag, parent, at)
          dragging('')
          hover('')
        }
      },
      'data-over': over === key,
    }
  }
  function handle(block: Block) {
    return (
      <span
        draggable={true}
        className="drag"
        title="拖动排序"
        onDragStart={(e) => {
          e.stopPropagation()
          e.dataTransfer.setData('text/plain', block.id)
          e.dataTransfer.effectAllowed = 'move'
          dragging(block.id)
        }}
        onDragEnd={() => {
          dragging('')
          hover('')
        }}
      >
        <GripVertical size={16} />
      </span>
    )
  }
  function one(row: Row) {
    const x = row.block,
      id = x.id,
      selected = id === focus
    const children = container(x),
      hint = x.item.kind === 'letter' ? '信封' : '展开区'
    return (
      <div
        key={id}
        id={'block-' + id}
        className={'chunk ' + (selected ? 'selected ' : '') + (children ? 'container-block' : '')}
        style={{ marginBottom: x.space }}
        onClick={(e) => {
          e.stopPropagation()
          choose(id)
        }}
        {...dropProps(row.parent, row.index, id)}
      >
        <div className="chunk-name">
          {handle(x)}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              choose(id)
            }}
          >
            {row.path}　{nameOf(x)}
          </button>
          {problem(x) && <span>待完善</span>}
          <button
            aria-label={'在 ' + row.path + ' 后添加'}
            onClick={(e) => {
              e.stopPropagation()
              pick(row.parent, row.index + 1)
            }}
          >
            <Plus size={15} />
          </button>
        </div>
        <BlockFace x={x} />
        {children && (
          <div className="nest">
            <div className="nest-heading">
              <CornerDownRight size={15} />
              {hint}内 · 读者点击后可见
            </div>
            <div className="block-view" dangerouslySetInnerHTML={{ __html: inside(x) }} />
            {x.children.map((c) => one(byId.get(c.id)!))}
            <button
              className="inside-add"
              {...dropProps(id, x.children.length, 'in' + id)}
              onClick={(e) => {
                e.stopPropagation()
                pick(id, x.children.length)
              }}
            >
              <Plus size={16} />在{hint}内添加
            </button>
          </div>
        )}
      </div>
    )
  }
  async function openWorks() {
    if (modal !== 'add') destination(afterSelection)
    try {
      library((await allWorks()).filter((a) => a.id !== doc.id && a.blocks.length))
      show('works')
    } catch {
      setStatus('本地作品读取失败')
    }
  }
  const descendants = new Set(b ? walk(b.children).map((r) => r.block.id) : [])
  const neighbour = active && getList(doc.blocks, active.parent)
  const parentName = (id: string) => {
    const r = byId.get(id)
    return r ? r.path + ' ' + nameOf(r.block) : '文章正文'
  }
  return (
    <div className="studio composer">
      <header className="top">
        <div className="shell edit-bar">
          <a href="#library" className="back" aria-label="返回效果库">
            <ArrowLeft />
            <span>效果库</span>
          </a>
          <div className="history">
            <button
              className="icon"
              aria-label="撤销"
              disabled={!past.current.length}
              onClick={() => travel(true)}
            >
              <Undo2 />
            </button>
            <button
              className="icon"
              aria-label="重做"
              disabled={!future.current.length}
              onClick={() => travel(false)}
            >
              <Redo2 />
            </button>
          </div>
          <a className="saved" href="#works">
            <CheckCheck size={16} />
            {status}
          </a>
          <div className="header-actions">
            <a className="my-work" href="#works">
              我的作品
            </a>
            <button className="secondary" onClick={() => show('preview')}>
              <Eye />
              整篇预览
            </button>
            <button
              className="primary"
              onClick={() => show('export')}
              disabled={!!invalid}
              title={invalid}
            >
              <Download />
              导出整篇
            </button>
          </div>
        </div>
      </header>
      <div className="mobile-tabs">
        <button aria-pressed={panel === 'tools'} onClick={() => setPanel('tools')}>
          <PanelLeft />
          添加组件
        </button>
        <button
          aria-pressed={panel === 'paper'}
          onClick={() => {
            setPanel('paper')
            locate(focus)
          }}
        >
          <FileText />
          文章画布
        </button>
        <button aria-pressed={panel === 'inspect'} onClick={() => setPanel('inspect')}>
          <Settings2 />
          编辑
        </button>
      </div>
      <main className="layout" data-panel={panel}>
        <section className="toolbox">
          <div className="tool-tabs">
            <button aria-pressed={tab === 'add'} onClick={() => switchTab('add')}>
              添加组件
            </button>
            <button aria-pressed={tab === 'outline'} onClick={() => switchTab('outline')}>
              文章结构
            </button>
          </div>
          {tab === 'add' ? (
            <>
              <Palette add={add} />
              <button className="secondary wide existing" onClick={openWorks}>
                <FolderOpen />
                从我的作品插入
              </button>
              <p className="sub">
                {active ? '将插到第 ' + active.path + ' 项之后。' : '点击组件，添加到文章末尾。'}
                要放进信封或展开区，请点它内部的「＋」。
              </p>
            </>
          ) : (
            <>
              <button className="outline-row" onClick={() => choose('')}>
                <FileText size={16} />
                标题与署名
              </button>
              {rows.map((r) => (
                <div
                  key={r.block.id}
                  style={{ paddingLeft: Math.min(60, r.depth * 16) }}
                  className={'outline-row ' + (r === active ? 'picked' : '')}
                  {...dropProps(r.parent, r.index, 'ol' + r.block.id)}
                >
                  {handle(r.block)}
                  <button onClick={() => choose(r.block.id, false)}>
                    {r.path}　{nameOf(r.block)}
                  </button>
                </div>
              ))}
              <button
                className="inside-add"
                {...dropProps('', doc.blocks.length, 'olend')}
                onClick={() => pick('', doc.blocks.length)}
              >
                ＋ 添加到末尾
              </button>
              <p className="sub">拖动左侧把手排序，或在组件设置中更改所在位置。</p>
            </>
          )}
        </section>
        <section className="desk">
          <div className="paper-frame">
            <div className="paper-top">
              <span>
                <Layers3 size={16} />
                文章画布
              </span>
              <span>{rows.length} 个组件</span>
            </div>
            <div className="sheet">
              <div
                className={'paper-meta ' + (!active ? 'picked' : '')}
                id="block-"
                onClick={() => choose('')}
              >
                <button>{doc.title || '点击填写文章标题'}</button>
                <p>{doc.author || '添加署名（选填）'}</p>
              </div>
              {doc.blocks.map((x) => one(byId.get(x.id)!))}
              <button
                className="inside-add"
                {...dropProps('', doc.blocks.length, 'end')}
                onClick={() => pick('', doc.blocks.length)}
              >
                <Plus size={16} />
                在文章末尾添加
              </button>
            </div>
          </div>
        </section>
        <aside ref={inspector} className="properties">
          <div className="line">
            <h2>{b ? nameOf(b) : '文章设置'}</h2>
            {v && 'photos' in v && !container(b!) && (
              <button className="secondary" onClick={() => show('picker')}>
                换效果
                <ChevronDown />
              </button>
            )}
          </div>
          {invalid && (
            <button
              className="error-line"
              onClick={() => choose(doc.title.trim() ? issue?.block.id || '' : '')}
            >
              {invalid}
            </button>
          )}
          {!b && (
            <>
              <label className="field">
                文章标题
                <input
                  aria-label="文章标题"
                  maxLength={64}
                  placeholder="给文章起一个标题"
                  value={doc.title}
                  onChange={(e) => update({ title: e.target.value }, '', 'title')}
                />
              </label>
              <label className="field">
                署名
                <input
                  placeholder="选填"
                  maxLength={32}
                  value={doc.author}
                  onChange={(e) => update({ author: e.target.value }, '', 'author')}
                />
              </label>
              <div className="steps">
                <h3>如何排一篇文章</h3>
                <p>1　添加文字、图片和互动效果。</p>
                <p>2　点击画布中的组件修改内容。信封和展开区内可以继续添加。</p>
                <p>3　用「整篇预览」试读，再导出全文。</p>
              </div>
              <button className="secondary wide" onClick={() => pick('', doc.blocks.length)}>
                <Plus />
                添加组件
              </button>
            </>
          )}
          {active && b && v && (
            <>
              <div className="row-tools">
                <button
                  className="icon"
                  aria-label="上移组件"
                  title="上移"
                  disabled={active.index === 0}
                  onClick={() => relocation(b.id, active.parent, active.index - 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  className="icon"
                  aria-label="下移组件"
                  title="下移"
                  disabled={active.index === neighbour!.length - 1}
                  onClick={() => relocation(b.id, active.parent, active.index + 2)}
                >
                  <ArrowDown />
                </button>
                <button
                  aria-label="复制组件"
                  onClick={() => addMany([cloneBlock(b)], active.parent, active.index + 1)}
                >
                  <Copy />
                  复制
                </button>
                <button
                  aria-label="删除组件"
                  onClick={() => {
                    const next = remove(doc.blocks, active)
                    update({ blocks: next }, active.parent)
                    choose(active.parent, false)
                  }}
                >
                  <Trash2 />
                  删除
                </button>
              </div>
              <label className="field position">
                所在位置
                <select
                  aria-label="所在位置"
                  value={active.parent}
                  onChange={(e) =>
                    relocation(b.id, e.target.value, getList(doc.blocks, e.target.value).length)
                  }
                >
                  <option value="">文章正文</option>
                  {rows
                    .filter(
                      (r) =>
                        container(r.block) && r.block.id !== b.id && !descendants.has(r.block.id),
                    )
                    .map((r) => (
                      <option key={r.block.id} value={r.block.id}>
                        {parentName(r.block.id)}内
                      </option>
                    ))}
                </select>
              </label>
              {container(b) && (
                <button
                  className="text-btn child-btn"
                  onClick={() => pick(b.id, b.children.length)}
                >
                  <Plus size={16} />
                  在内部添加组件
                </button>
              )}
              {'photos' in v ? (
                <EffectFields
                  key={b.id + v.kind}
                  w={v}
                  change={(values, field) => modify({ item: { ...v, ...values } }, field)}
                />
              ) : (
                <BasicsFields key={b.id} v={v} set={(item, field) => modify({ item }, field)} />
              )}
              <label className="field">
                <span>
                  下方间距 <small>{b.space} px</small>
                </span>
                <input
                  aria-label="组件间距"
                  type="range"
                  min={0}
                  max={56}
                  step={2}
                  value={b.space}
                  onChange={(e) => modify({ space: Number(e.target.value) }, 'space')}
                />
              </label>
              <button className="secondary wide" onClick={() => choose('')}>
                编辑文章标题和署名
              </button>
            </>
          )}
          <button
            className="primary wide mobile-done"
            onClick={() => {
              setPanel('paper')
              locate(focus)
            }}
          >
            返回文章画布
          </button>
        </aside>
      </main>
      {modal === 'add' && (
        <Dialog
          title={
            insertion.parent ? '添加到 ' + parentName(insertion.parent) + '内' : '添加到文章正文'
          }
          onClose={() => show('')}
          size="component-picker"
        >
          <Palette add={(k) => addMany([makeBlock(k)], insertion.parent, insertion.at)} />
          <button className="secondary wide existing" onClick={openWorks}>
            <FolderOpen />
            从我的作品插入
          </button>
        </Dialog>
      )}
      {modal === 'works' && (
        <Dialog title="插入已有作品的正文" onClose={() => show('')}>
          {!others.length && <p>暂无其他作品。</p>}
          {others.map((a) => (
            <button
              className="import-item"
              key={a.id}
              onClick={() => addMany(a.blocks.map(cloneBlock), insertion.parent, insertion.at)}
            >
              <FileText />
              {a.title || '未命名文章'}
              <small>{walk(a.blocks).length} 个组件</small>
            </button>
          ))}
        </Dialog>
      )}
      {modal === 'picker' && v && 'photos' in v && (
        <Picker
          current={v.kind}
          close={() => show('')}
          select={(id) => {
            if (id !== v.kind) {
              const next = changeKind(v, id)
              const replacement = blockForSwitch(next)
              modify({ item: replacement.item, children: replacement.children })
            }
            show('')
          }}
        />
      )}
      {modal === 'preview' && <Reader doc={doc} close={() => show('')} />}
      {modal === 'export' && (
        <Export
          work={doc}
          close={() => show('')}
          onSave={(photos) => update(replacePhotos(doc, photos))}
        />
      )}
    </div>
  )
}
