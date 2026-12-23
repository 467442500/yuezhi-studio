import { asset } from './asset'
import { useEffect, useState } from 'react'
import { Download, Copy, Check, Clipboard, ExternalLink, TriangleAlert } from 'lucide-react'
import { Dialog } from './ui'
import { type Picture } from './model'
import { allPhotos, replacePhotos, walk, container, type Article } from './article'
import { esc, articleBody, standalone } from './effects'

async function inline(p: Picture): Promise<Picture> {
  if (asset(p.src).startsWith('data:')) return { ...p, src: asset(p.src) }
  const r = await fetch(p.src)
  if (!r.ok) throw new Error('无法读取照片')
  const blob = await r.blob()
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  return { ...p, src }
}
function download(w: Article) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([standalone(w)], { type: 'text/html;charset=utf-8' }))
  a.download = (w.title.replace(/[\\/:*?"<>|]/g, '-').trim() || '跃纸作品') + '.html'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
function validLink(s?: string) {
  return s && /^https:\/\/mmbiz\.qpic\.cn\/[^\s<>"']+$/.test(s)
}
export function Export({
  work,
  close,
  onSave,
}: {
  work: Article
  close: () => void
  onSave: (p: Picture[]) => void
}) {
  const [local, ready] = useState<Article>(),
    [copied, setCopied] = useState(''),
    [problem, error] = useState('')
  const pictures = allPhotos(work)
  const hasFold = walk(work.blocks).some((r) => container(r.block))
  const [flatten, setFlatten] = useState(false)
  const [links, update] = useState(pictures.map((p) => p.wx || ''))
  useEffect(() => {
    Promise.all(allPhotos(work).map(inline))
      .then((photos) => ready(replacePhotos(work, photos)))
      .catch(() => error('读取示例照片失败，请检查页面连接后重新打开导出。'))
  }, [work])
  const external = links.every((l) => validLink(l.trim()))
  const candidate =
    local && external
      ? replacePhotos(
          local,
          allPhotos(local).map((p, i) => ({ ...p, src: links[i].trim() })),
        )
      : local
  const html = candidate ? articleBody(candidate, flatten ? 'expanded' : 'interactive') : ''
  const tooLarge = html.length >= 20000 || new Blob([html]).size >= 1000000
  async function copy(type: 'interactive' | 'static' | 'source') {
    if (!candidate) return
    setCopied('')
    error('')
    try {
      if (type === 'source') await navigator.clipboard.writeText(html)
      else {
        const text = type === 'static' ? articleBody(candidate, 'static') : html
        const fallback =
          articleBody(candidate, 'static')
            .replace(/<[^>]*>/g, ' ')
            .trim() || esc(work.title)
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([text], { type: 'text/html' }),
            'text/plain': new Blob([fallback], { type: 'text/plain' }),
          }),
        ])
      }
      setCopied(type)
      if (external && links.length && links.some((url, i) => url !== pictures[i].wx)) {
        onSave(pictures.map((p, i) => (links[i] ? { ...p, wx: links[i].trim() } : p)))
      }
    } catch {
      error('复制没有成功。请允许访问剪贴板，或下载整篇网页。')
    }
  }
  return (
    <Dialog title="导出整篇文章" onClose={close} size="export-dialog">
      <div className="export-body">
        <h3>保存完整文章</h3>
        <p>包含标题、署名、正文和所有嵌套互动，下载后可离线阅读。</p>
        <button disabled={!local} className="primary wide" onClick={() => local && download(local)}>
          <Download />
          {local ? '下载整篇网页' : '正在整理照片…'}
        </button>
        <hr />
        <h3>
          复制整篇正文到公众号 <small>试验版</small>
        </h3>
        <p>微信的标题和署名需另填。粘贴正文后请保存草稿，用手机检查图片和交互。</p>
        {hasFold && (
          <label className="wx-flat">
            <input
              type="checkbox"
              checked={flatten}
              onChange={(e) => {
                setFlatten(e.target.checked)
                setCopied('')
              }}
            />
            复制时直接展开所有层级，保留内部互动
            <p>若微信过滤了折叠结构，可勾选后再复制。下载的网页仍可展开和收起。</p>
          </label>
        )}
        {links.length > 0 && (
          <details>
            <summary>使用微信图片地址（选填）</summary>
            <p>
              已有对应的微信正文图片地址时，可按顺序填入，全部有效后用于复制。下载始终使用内嵌照片。
            </p>
            {links.map((s, i) => (
              <label className="address" key={i}>
                <img src={asset(pictures[i].src)} alt={'照片 ' + (i + 1)} />
                <input
                  type="url"
                  aria-label={'图片地址 ' + (i + 1)}
                  value={s}
                  placeholder="https://mmbiz.qpic.cn/…"
                  onChange={(e) => {
                    const l = [...links]
                    l[i] = e.target.value
                    update(l)
                    setCopied('')
                  }}
                />
              </label>
            ))}
          </details>
        )}
        {local && !external && (
          <p className="sub">
            当前正文 {html.length.toLocaleString()} 字符{tooLarge ? '，已超出草稿接口上限。' : '。'}
          </p>
        )}
        {local && (
          <div className={'checkline ' + (tooLarge || !external ? 'caution' : '')}>
            {tooLarge || !external ? <TriangleAlert size={17} /> : <Check size={17} />}
            <span>
              {!external
                ? (links.some((l) => l) ? '地址不完整，仍使用内嵌照片。' : '正在使用内嵌照片。') +
                  '微信可能不保留内嵌图片，不能直接用于草稿接口。'
                : '互动正文 ' +
                  html.length.toLocaleString() +
                  ' 字符。' +
                  (tooLarge
                    ? '超过微信草稿接口限制，请精简。'
                    : '未超过正文长度限制，微信兼容性待实测。')}
            </span>
          </div>
        )}
        <div className="export-options">
          {(['interactive', 'static'] as const).map((type, i) => (
            <button key={type} className="secondary" disabled={!local} onClick={() => copy(type)}>
              {copied === type ? <Check /> : <Clipboard />}
              {copied === type ? '已复制' : i ? '复制静态图文' : '复制互动正文'}
            </button>
          ))}
        </div>
        <div className="foot-actions">
          <button disabled={!local} onClick={() => copy('source')}>
            <Copy size={15} />
            {copied === 'source' ? '已复制源码' : '复制 HTML 源码'}
          </button>
          <a rel="noreferrer" href="https://mp.weixin.qq.com/" target="_blank">
            打开公众号后台
            <ExternalLink size={15} />
          </a>
        </div>
        <div role="status">
          {copied && '已写入剪贴板，请到目标位置粘贴。'}
          {problem}
        </div>
      </div>
    </Dialog>
  )
}
