import { useRef, useState } from 'react'
import { ArrowRight, Code2, FileCode2, FilePlus2, ImagePlus, Upload, X } from 'lucide-react'
import { type Article, writeWork } from '../article'
import { photoTypes } from '../model'
import { Dialog } from '../ui'
import { importHTML, type Imported } from './import'

export function ImportDialog({
  close,
  insert,
}: {
  close: () => void
  insert?: (article: Article) => void
}) {
  const [code, showCode] = useState(false)
  const [pasted, paste] = useState('')
  const [entry, setEntry] = useState<Imported>()
  const [busy, setBusy] = useState('')
  const [message, error] = useState('')
  const [over, drag] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const extras = useRef<HTMLInputElement>(null)
  const input = useRef({ raw: '', name: '', images: [] as File[] })
  async function load(files?: File[], supplement = false) {
    if (busy) return
    setBusy('正在读取文章…')
    error('')
    try {
      if (supplement) input.current.images.push(...(files || []))
      else if (files) {
        const pages = files.filter((f) => /\.html?$/i.test(f.name) || f.type === 'text/html')
        if (pages.length !== 1) throw Error('请一次选择一篇 HTML 文章，可以同时选中配套图片。')
        input.current = {
          name: pages[0].name,
          raw: await pages[0].text(),
          images: files.filter((f) => f !== pages[0]),
        }
      } else input.current = { name: '', raw: pasted, images: [] }
      const { raw, name, images } = input.current
      setEntry(await importHTML(raw, name, images))
    } catch (e) {
      error(e instanceof Error ? e.message : '无法读取文件，请检查文件内容。')
    } finally {
      setBusy('')
    }
  }
  async function open() {
    if (!entry || busy) return
    setBusy('正在保存新文章…')
    try {
      await writeWork(entry.doc)
      location.hash = 'edit/' + entry.doc.id
      close()
    } catch {
      error('无法保存新文章，请检查浏览器的存储权限和剩余空间。')
      setBusy('')
    }
  }
  function fileChange(el: HTMLInputElement, supplement = false) {
    const files = Array.from(el.files || [])
    el.value = ''
    if (files.length) void load(files, supplement)
  }
  return (
    <Dialog title="导入 HTML" onClose={close} size="html-dialog">
      {!entry ? (
        <>
          <div className="html-tabs">
            <button
              aria-pressed={!code}
              disabled={!!busy}
              onClick={() => {
                showCode(false)
                error('')
              }}
            >
              <FileCode2 size={16} />
              本地文件
            </button>
            <button
              aria-pressed={code}
              disabled={!!busy}
              onClick={() => {
                showCode(true)
                error('')
              }}
            >
              <Code2 size={16} />
              粘贴源码
            </button>
          </div>
          {code ? (
            <>
              <textarea
                className="html-code"
                spellCheck={false}
                value={pasted}
                aria-label="HTML 源码"
                placeholder="在这里粘贴整篇 HTML 或正文片段"
                onChange={(e) => paste(e.target.value)}
              />
              <button
                disabled={!pasted.trim() || !!busy}
                className="primary wide"
                onClick={() => load()}
              >
                识别文章 <ArrowRight size={16} />
              </button>
            </>
          ) : (
            <>
              <input
                type="file"
                ref={picker}
                hidden
                multiple
                aria-label="选择 HTML 文件"
                accept=".html,.htm,text/html,image/*"
                onChange={(e) => fileChange(e.target)}
              />
              <button
                className={'html-drop' + (over ? ' over' : '')}
                disabled={!!busy}
                onClick={() => picker.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  drag(true)
                }}
                onDragLeave={() => drag(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  drag(false)
                  void load(Array.from(e.dataTransfer.files))
                }}
              >
                <Upload size={23} />
                <strong>选择 HTML 文件</strong>
                <span>也可以把 .html 或 .htm 文件拖到这里</span>
              </button>
            </>
          )}
          <p className="html-hint">
            支持跃纸导出的文章和普通网页。配套图片可一起选中。文件只在本机读取，不执行脚本或自动加载外链。
          </p>
        </>
      ) : (
        <>
          <div className="html-summary">
            <FileCode2 size={27} />
            <div>
              <strong>{entry.doc.title}</strong>
              <p>
                {entry.format} · {entry.count} 个组件 · {entry.photos} 张图片
              </p>
            </div>
            <button
              className="icon"
              disabled={!!busy}
              aria-label="重新选择"
              title="重新选择"
              onClick={() => {
                setEntry(undefined)
                error('')
              }}
            >
              <X size={16} />
            </button>
          </div>
          {entry.format === '普通 HTML' && (
            <p className="html-hint">已提取可编辑图文。复杂排版、脚本和第三方互动可能无法保留。</p>
          )}
          {entry.format === '旧版跃纸文章' && (
            <p className="html-hint">已从阅读页面还原组件。请在「整篇预览」中核对排版和互动。</p>
          )}
          {!!entry.missing.length && (
            <div className="html-missing">
              <strong>{entry.missing.length} 个图片来源需要补充</strong>
              <p>
                {entry.missing.slice(0, 3).join('、')}
                {entry.missing.length > 3 ? '…' : ''}
              </p>
              <p>可补选同名图片，或导入后在画布上更换占位图。</p>
              <input
                type="file"
                hidden
                multiple
                accept={photoTypes.join(',')}
                ref={extras}
                aria-label="补选配套图片"
                onChange={(e) => fileChange(e.target, true)}
              />
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => extras.current?.click()}
              >
                <ImagePlus size={16} />
                补选图片
              </button>
            </div>
          )}
          <p className="html-hint">
            {insert
              ? '插入只添加正文，保留当前标题和署名，可一次撤销。'
              : '将另存为新作品，已有文章和公众号配置保持不变。'}
          </p>
          <div className="html-actions">
            <button
              disabled={!!busy}
              className={insert ? 'secondary' : 'primary wide'}
              onClick={open}
            >
              <FilePlus2 size={16} />
              导入为新文章
            </button>
            {insert && (
              <button disabled={!!busy} className="primary" onClick={() => insert(entry.doc)}>
                插入当前文章
              </button>
            )}
          </div>
        </>
      )}
      {busy && <p role="status">{busy}</p>}
      {message && <p role="alert">{message}</p>}
    </Dialog>
  )
}
