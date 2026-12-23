import { asset } from './asset'
import { useEffect, useState } from 'react'
import {
  Download,
  Copy,
  Check,
  Clipboard,
  ExternalLink,
  TriangleAlert,
  CloudUpload,
} from 'lucide-react'
import { Dialog } from './ui'
import { type Picture } from './model'
import { allPhotos, walk, container, type Article } from './article'
import { articleBody, standalone } from './effects'
import { prepareWechat, supported, type WechatExport, type WechatCopy } from './wechatImages'

import { inlineArticle, withLinks, validLink, writeArticle } from './wechatCopy'

function CopyReport({ copies }: { copies: WechatCopy[] }) {
  return (
    <details className="wx-copies">
      <summary>{copies.length} 张大图已生成小于 1 MB 的副本</summary>
      <p>可单独下载后上传到公众号。超限动图会转为静态图。</p>
      {copies.map((c) => {
        const extension = c.src.startsWith('data:image/png;') ? 'png' : 'jpg'
        const name = c.name.replace(/\.[^.]+$/, '') + '-公众号.' + extension
        return (
          <div key={c.index} className="wx-file">
            <div>
              <strong>
                第 {c.index + 1} 张 · {c.name}
              </strong>
              <br />
              {(c.before / 1_000_000).toFixed(2)} MB → {Math.floor(c.bytes / 1000)} KB · {c.width} ×{' '}
              {c.height}
            </div>
            <a
              href={c.src}
              download={name}
              aria-label={'下载第 ' + (c.index + 1) + ' 张公众号副本'}
            >
              <Download size={15} />
              下载
            </a>
          </div>
        )
      })}
    </details>
  )
}
function download(w: Article) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([standalone(w)], { type: 'text/html;charset=utf-8' }))
  a.download = (w.title.replace(/[\\/:*?"<>|]/g, '-').trim() || '跃纸作品') + '.html'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
export function Export({
  work,
  close,
  sync,
  onSave,
}: {
  work: Article
  close: () => void
  sync: () => void
  onSave: (p: Picture[]) => void
}) {
  const [local, ready] = useState<Article>(),
    [copied, setCopied] = useState(''),
    [problem, error] = useState('')
  const pictures = allPhotos(work)
  const hasFold = walk(work.blocks).some(
    ({ block }) =>
      container(block) ||
      (block.item.kind === 'overlay' && block.item.layers?.some((l) => l.data.kind === 'hotspot')),
  )
  const [flatten, setFlatten] = useState(false)
  const [links, update] = useState(pictures.map((p) => p.wx || ''))
  useEffect(() => {
    const controller = new AbortController()
    inlineArticle(work, controller.signal)
      .then((doc) => {
        if (!controller.signal.aborted) ready(doc)
      })
      .catch(() => {
        if (!controller.signal.aborted) error('读取示例照片失败，请检查页面连接后重新打开导出。')
      })
    return () => controller.abort()
  }, [work])
  const external = links.every((l) => validLink(l.trim()))
  const [prepared, setPrepared] = useState<WechatExport>()
  const [progress, setProgress] = useState('')
  const [failure, setFailure] = useState('')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    setFailure('')
    setProgress('')
    setPrepared(undefined)
    if (!local || external) return
    const controller = new AbortController()
    const { signal } = controller
    prepareWechat(local, signal, (done, total) =>
      setProgress('正在处理公众号图片 ' + (done + 1) + ' / ' + total + '…'),
    )
      .then((result) => {
        if (!signal.aborted) setPrepared(result)
      })
      .catch((e) => {
        if (!signal.aborted) setFailure(e.message)
      })
    return () => controller.abort()
  }, [local, external, attempt])
  const candidate = local && external ? withLinks(local, links) : prepared?.doc
  const mode = flatten ? 'expanded' : 'interactive'
  // An offline HTML file embeds images. The draft API counts HTML with hosted URLs.
  const html = candidate && external ? articleBody(candidate, mode) : ''
  const htmlSize = [...html].length
  const tooLarge = htmlSize >= 20000 || new Blob([html]).size >= 1000000
  const issues =
    prepared && !external
      ? allPhotos(prepared.doc).flatMap((p, i) =>
          supported(p) ? [] : ['第 ' + (i + 1) + ' 张 · ' + p.name],
        )
      : []
  async function copy(type: 'interactive' | 'static' | 'source') {
    if (!candidate) return
    setCopied('')
    error('')
    try {
      if (type === 'source') await navigator.clipboard.writeText(articleBody(candidate, mode))
      else await writeArticle(candidate, type === 'static' ? 'static' : mode)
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
        <h3>复制整篇正文到公众号</h3>
        <p>
          两种方式都包含全部图文。互动版保留嵌套效果，静态版展开内容。标题、署名和封面需在微信另填。
        </p>
        <div className="export-options">
          {(['interactive', 'static'] as const).map((type, i) => (
            <button
              key={type}
              className={i ? 'secondary' : 'primary'}
              disabled={!candidate}
              onClick={() => copy(type)}
            >
              {copied === type ? <Check /> : <Clipboard />}
              {copied === type ? '已复制' : i ? '复制静态图文' : '复制互动正文'}
            </button>
          ))}
        </div>
        <div className="foot-actions">
          <button disabled={!candidate} onClick={() => copy('source')}>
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
        {!external && (
          <p className="sub">达到 1 MB 的图片会自动生成公众号副本。原图和下载的网页保持不变。</p>
        )}
        {!external && !prepared && !failure && <div role="status">{progress}</div>}
        {!external && failure && (
          <div className="checkline caution" role="alert">
            <span>{failure}</span>
            <button className="text-btn" onClick={() => retry((n) => n + 1)}>
              重试
            </button>
          </div>
        )}
        {!external && prepared && prepared.copies.length > 0 && (
          <CopyReport copies={prepared.copies} />
        )}
        {issues.length > 0 && (
          <details className="image-issues">
            <summary>{issues.length} 张图片不符合微信正文图片接口要求</summary>
            <p>复制时保留小图原格式。选择本机草稿同步时，会自动生成 JPG 或 PNG 副本。</p>
            <ul>
              {issues.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        )}
        {candidate && (
          <div className={'checkline ' + (tooLarge || !external ? 'caution' : '')}>
            {tooLarge || !external ? <TriangleAlert size={17} /> : <Check size={17} />}
            <span>
              {!external
                ? (links.some((l) => l) ? '地址不完整，仍使用内嵌照片。' : '正在使用内嵌照片。') +
                  '微信可能过滤内嵌图片。填齐微信图片地址后可检查草稿正文长度。'
                : '互动正文 ' +
                  htmlSize.toLocaleString() +
                  ' 字符。' +
                  (tooLarge
                    ? '微信草稿接口要求正文少于 2 万字符且小于 1 MB。'
                    : '未超过正文长度限制，微信兼容性待实测。')}
            </span>
          </div>
        )}
        <hr />
        <div className="wx-more">
          <button className="secondary wide" onClick={sync}>
            <CloudUpload />
            同步到公众号草稿箱
          </button>
          <p>可选。首次使用需在本机配置公众号，支持同步标题、署名和封面。</p>
        </div>
        <hr />
        <h3>保存完整文章</h3>
        <p>包含标题、署名、正文和所有嵌套互动，下载后可离线阅读。</p>
        {pictures.some((p) => p.original) && (
          <p className="sub">原图会完整嵌入网页，文件可能较大。分享前请留意照片中的位置等信息。</p>
        )}
        <button
          disabled={!local}
          className="secondary wide"
          onClick={() => local && download(local)}
        >
          <Download />
          {local ? '下载整篇网页' : '正在整理照片…'}
        </button>
      </div>
    </Dialog>
  )
}
