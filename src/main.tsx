import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  Search,
  Heart,
  Play,
  Images,
  Layers,
  MousePointerClick,
  PanelTopOpen,
  LayoutGrid,
  ArrowUpRight,
  CircleHelp,
  Trash2,
  Copy,
  FilePenLine,
  FileUp,
  X,
  ChevronRight,
} from 'lucide-react'
import { templates, createWork, type Work, type Kind } from './model'
import { Art } from './Art'
import { Dialog, Logo, Preview } from './ui'
import {
  allWorks,
  writeWork,
  removeWork,
  cover,
  example,
  walk,
  nameOf,
  createArticle,
  type Article,
} from './article'
import { Editor } from './Editor'
import { ImportDialog } from './html/ImportDialog'
import { post } from './ai/client'
import { applyPlan, reason } from './ai/protocol'
import aiExample from '../examples/夏日放映厅.json?raw'
import pasteExample from '../examples/粘贴检查.json?raw'
import './style.css'
import './composer.css'
import './folds.css'
import './wechat.css'
import './html/import.css'

const groups = [
  ['全部效果', LayoutGrid],
  ['照片展示', Images],
  ['点击互动', MousePointerClick],
  ['图文展开', PanelTopOpen],
  ['组合场景', Layers],
] as const
const pages = [
  ['library', '效果库'],
  ['saved', '我的收藏'],
  ['works', '我的作品'],
]
function remember(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* Browsing works without storage. */
  }
}
function recalled<T>(key: string, d: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? d
  } catch {
    return d
  }
}
function Library() {
  const [view, route] = useState({ page: location.hash.slice(1) || 'library' })
  const { page } = view
  const [active, setActive] = useState<Article>()
  const [importing, setImporting] = useState(false)
  const [works, list] = useState<Article[]>([])
  const [saved, save] = useState<Kind[]>(() => recalled('yz-fav', []))
  const [moving, play] = useState(() =>
    recalled('yz-motion', !matchMedia('(prefers-reduced-motion:reduce)').matches),
  )
  const [category, filter] = useState(0),
    [query, search] = useState('')
  const [preview, showPreview] = useState<Work>(),
    [help, setHelp] = useState(false),
    [trash, confirm] = useState<Article>()
  const [warn, setWarn] = useState(''),
    [loading, setLoading] = useState(true)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const go = () => {
      setWarn('')
      route({ page: location.hash.slice(1) || 'library' })
      setActive(undefined)
      search('')
      filter(0)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', go)
    return () => window.removeEventListener('hashchange', go)
  }, [])
  useEffect(() => {
    let cancelled = false
    if (page.startsWith('receive/')) {
      setWarn('')
      setLoading(true)
      post<{ plan: unknown }>('receive', { token: page.slice(8) })
        .then(async ({ plan }) => {
          if (cancelled) return
          const { doc } = applyPlan(createArticle(), plan, [], 'replace')
          await writeWork(doc)
          if (cancelled) return
          history.replaceState(null, '', '#edit/' + doc.id)
          setActive(doc)
        })
        .catch((e) => {
          if (!cancelled) setWarn(reason(e))
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
      return () => {
        cancelled = true
      }
    }
    if (page === 'ai-demo' || page === 'paste-demo') {
      const entry = page === 'paste-demo' ? pasteExample : aiExample
      setActive(applyPlan(createArticle(), JSON.parse(entry), [], 'replace').doc)
      setLoading(false)
      return
    }
    if (page === 'demo' || page === 'new' || page === 'overlay' || page === 'ai') {
      setActive(
        page === 'demo'
          ? example()
          : createArticle(page === 'overlay' ? createWork('overlay') : undefined),
      )
      setLoading(false)
      return
    }
    setLoading(true)
    allWorks()
      .then((arr) => {
        if (cancelled) return
        list(arr)
        if (page.startsWith('edit/')) {
          const w = arr.find((v) => v.id === page.slice(5))
          if (w) setActive(w)
          else location.replace('#works')
        }
      })
      .catch(() => setWarn('浏览器暂停了本地存储，请使用普通浏览窗口。'))
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [view])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !document.querySelector('dialog[open]') &&
        input.current &&
        document.activeElement !== input.current
      ) {
        e.preventDefault()
        input.current.focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  function star(id: Kind) {
    const next = saved.includes(id) ? saved.filter((x) => x !== id) : [...saved, id]
    save(next)
    remember('yz-fav', next)
  }
  async function start(w: Work | Article) {
    showPreview(undefined)
    try {
      await writeWork('blocks' in w ? w : createArticle(w))
      location.hash = 'edit/' + w.id
    } catch {
      setWarn('无法创建本地作品。请检查浏览器存储权限和可用空间。')
    }
  }
  if (active) return <Editor key={active.id} initial={active} />
  if (
    (page.startsWith('edit/') ||
      page.startsWith('receive/') ||
      page === 'new' ||
      page === 'paste-demo' ||
      page === 'demo' ||
      page === 'overlay' ||
      page === 'ai') &&
    !warn
  )
    return <div className="empty">正在打开作品…</div>
  const mine = page === 'works',
    shelf = page === 'saved'
  const title = mine ? '我的作品' : shelf ? '我的收藏' : '互动效果库'
  const match = (s: string) => s.toLowerCase().includes(query.trim().toLowerCase())
  const found = templates.filter(
    (t) =>
      (!shelf || saved.includes(t.id)) &&
      (!category || t.group === groups[category][0]) &&
      match(t.name + ' ' + t.keywords + ' ' + t.group + ' ' + t.hint),
  )
  const projects = works.filter((w) =>
    match(
      w.title +
        ' ' +
        walk(w.blocks)
          .map((r) => nameOf(r.block))
          .join(' '),
    ),
  )
  return (
    <>
      <header className="top">
        <div className="shell header-inner">
          <Logo />
          <nav>
            {pages.map(([url, name]) => (
              <a
                key={url}
                className={page === url ? 'current' : ''}
                href={'#' + url}
                onClick={() => {
                  filter(0)
                  search('')
                }}
              >
                {name}
              </a>
            ))}
          </nav>
          <div className="header-actions">
            <a className="read-demo" href="#demo">
              <FilePenLine size={17} />
              整篇示例
            </a>
            <button className="help" onClick={() => setHelp(true)} aria-label="使用指南">
              <CircleHelp />
              <span>使用指南</span>
            </button>
            <button className="secondary html-open" onClick={() => setImporting(true)}>
              <FileUp size={17} />
              导入 HTML
            </button>
            <button
              className="primary"
              onClick={() => {
                location.hash = 'new'
              }}
            >
              <Plus />
              新建文章
            </button>
          </div>
        </div>
      </header>
      <main className={'shell library ' + (moving ? '' : 'still')}>
        <div className="headline">
          <div>
            <h1>
              {title}
              {!mine && !shelf && (
                <svg width="36" height="34" viewBox="0 0 36 34" aria-hidden="true">
                  <path d="M11 1Q12 13 23 14Q12 16 11 28Q9 16 0 14Q9 13 11 1" fill="#7c62f8" />
                  <path d="M26 14Q27 22 34 23Q27 24 26 32Q25 24 18 23Q25 22 26 14" fill="#ffc331" />
                </svg>
              )}
            </h1>
            {!mine && (
              <p className="library-hint">
                <a href="#ai">用 AI 写整篇</a>，或
                <a href="#new">新建文章</a>自己排版，试试
                <a href="#overlay">在图片上叠加轮播</a>。
                <a className="compact-demo" href="#demo">
                  整篇示例
                </a>
              </p>
            )}
          </div>
          <label className="search">
            <Search size={19} />
            <input
              ref={input}
              type="search"
              value={query}
              placeholder={mine ? '搜索作品' : '搜索效果、场景'}
              onChange={(e) => search(e.target.value)}
            />
            {query ? (
              <button aria-label="清除搜索" onClick={() => search('')}>
                <X size={16} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </label>
        </div>
        {mine ? (
          <p className="local-note">作品自动保存在当前浏览器中，清理网站数据会移除本地作品。</p>
        ) : (
          <div className="toolbar">
            <div className="tabs">
              {groups.map(([name, Icon], i) => (
                <button key={i} aria-pressed={category === i} onClick={() => filter(i)}>
                  <Icon size={17} />
                  {name}
                </button>
              ))}
            </div>
            <label className="toggle">
              <input
                aria-label="自动演示"
                type="checkbox"
                checked={moving}
                onChange={() => {
                  play(!moving)
                  remember('yz-motion', !moving)
                }}
              />
              <span />
              自动演示
            </label>
          </div>
        )}
        {warn && <p role="alert">{warn}</p>}
        <div className="gallery">
          {!mine &&
            found.map((t) => (
              <article className="tile" key={t.id}>
                <button
                  className="thumb"
                  aria-label={'预览' + t.name}
                  onClick={() => showPreview(createWork(t.id))}
                >
                  <Art kind={t.id} />
                  <span className="try">
                    <Play fill="currentColor" size={16} />
                    体验效果
                  </span>
                </button>
                <button
                  className="star"
                  aria-label={(saved.includes(t.id) ? '取消收藏' : '收藏') + t.name}
                  aria-pressed={saved.includes(t.id)}
                  onClick={() => star(t.id)}
                >
                  <Heart size={18} fill={saved.includes(t.id) ? 'currentColor' : 'none'} />
                </button>
                <div className="tile-row">
                  <div>
                    <h2>{t.name}</h2>
                    <p>{t.needs}</p>
                  </div>
                  <button className="use" onClick={() => start(createWork(t.id))}>
                    使用同款
                    <ArrowUpRight size={16} />
                  </button>
                </div>
              </article>
            ))}
          {mine &&
            projects.map((w) => (
              <article className="tile" key={w.id}>
                <a className="thumb" href={'#edit/' + w.id}>
                  {cover(w) ? (
                    <Art kind={cover(w)!} />
                  ) : (
                    <div className="basic-art">{w.title || '未命名文章'}</div>
                  )}
                  <span className="try">
                    <FilePenLine size={17} />
                    继续编辑
                  </span>
                </a>
                <div className="tile-row">
                  <div>
                    <h2>
                      <a href={'#edit/' + w.id}>{w.title || '未命名作品'}</a>
                    </h2>
                    <p>
                      {walk(w.blocks).length} 个组件 ·{' '}
                      {new Date(w.updated).toLocaleDateString('zh-CN')}
                    </p>
                  </div>
                  <button
                    className="icon"
                    aria-label="复制作品"
                    title="复制作品"
                    onClick={() =>
                      start({
                        ...w,
                        title: w.title.slice(0, 61) + ' 副本',
                        id: crypto.randomUUID(),
                        updated: Date.now(),
                      })
                    }
                  >
                    <Copy />
                  </button>
                  <button
                    className="icon"
                    aria-label="删除作品"
                    title="删除作品"
                    onClick={() => confirm(w)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </article>
            ))}
        </div>
        {!(mine ? projects : found).length && (
          <div className="empty">
            {mine && loading ? (
              '读取中…'
            ) : (
              <>
                <h2>
                  {query || category
                    ? '没有找到匹配的内容'
                    : shelf
                      ? '还没有收藏效果'
                      : '还没有作品'}
                </h2>
                <a
                  href="#library"
                  onClick={() => {
                    filter(0)
                    search('')
                  }}
                >
                  浏览全部效果
                  <ChevronRight size={16} />
                </a>
              </>
            )}
          </div>
        )}
      </main>
      {preview && (
        <Preview work={preview} close={() => showPreview(undefined)} use={() => start(preview)} />
      )}

      {importing && <ImportDialog close={() => setImporting(false)} />}
      {help && (
        <Dialog title="使用指南" onClose={() => setHelp(false)}>
          <div className="guide">
            <h3>01　从文章开始</h3>
            <p>
              点「新建文章」开始写，或用「导入
              HTML」继续编辑已有网页。编辑器的「添加组件」也可以把网页正文插入当前文章。
            </p>
            <h3>02　换成你的内容</h3>
            <p>
              从左侧添加图文或互动效果。点画布中的内容修改，拖拽排序。在信封或展开详情中点「在内部添加」，读者展开后才能看到里面的内容。
            </p>
            <h3>03　在图片上放轮播</h3>
            <p>
              选「图片叠加」后点「更换底图」，拖动相册到指定位置，拉动四角调整大小。也可以在单图设置中点「在图上叠加效果」。用「添加图层」叠加更多互动。
            </p>
            <h3>04　带走作品</h3>
            <p>
              在 Chrome 或 Edge
              安装新版「跃纸公众号助手」，在同一浏览器中打开公众号空白图文。回到跃纸点「插件同步」，找到目标标签页，点「同步到此页」。请在微信选择封面并用手机预览，无需配置接口。
            </p>
            <p>
              点「复制整篇到公众号」，一次复制正文、图片和互动。粘贴到微信正文区，另填标题、署名和封面。「导出整篇」可试读互动版、检查粘贴结果，或批量匹配微信图片地址。
            </p>
            <p>
              配置本机公众号后，可单独上传正文配图，或选「保留互动」同步草稿。确认后才会上传，不会自动发布。微信可能过滤部分互动，保存后请在手机预览。
            </p>
          </div>
          <button className="primary wide" onClick={() => setHelp(false)}>
            知道了
          </button>
        </Dialog>
      )}
      {trash && (
        <Dialog title="删除本地作品？" onClose={() => confirm(undefined)}>
          <p>「{trash.title}」删除后无法恢复。</p>
          <div className="end">
            <button className="secondary" onClick={() => confirm(undefined)}>
              取消
            </button>
            <button
              className="primary danger"
              onClick={async () => {
                try {
                  await removeWork(trash.id)
                  list(works.filter((w) => w.id !== trash.id))
                } catch {
                  setWarn('移除失败，请重试')
                }
                confirm(undefined)
              }}
            >
              删除
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<Library />)
