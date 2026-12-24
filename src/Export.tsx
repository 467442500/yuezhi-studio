import { asset } from './asset'
import { useEffect, useRef, useState } from 'react'
import {
  Download,
  Copy,
  Check,
  Clipboard,
  ExternalLink,
  RotateCcw,
  Eye,
  TriangleAlert,
  CloudUpload,
} from 'lucide-react'
import { Dialog } from './ui'
import { PluginButton, inExtension } from './PluginSync'
import { WechatCheck } from './WechatCheck'
import { type Picture } from './model'
import { allPhotos, block, walk, container, replacePhotos, type Article } from './article'
import { wechatBody, standalone } from './effects'
import { prepareWechat, supported, type WechatExport, type WechatCopy } from './wechatImages'

import { localEditor, wxRequest, uploadWechatImages } from './wechatDraft'
import { matchWechatImages, inlineArticle, withLinks, validLink, writeArticle } from './wechatCopy'
import { compatibleArticle } from './wechatFallback'

function CompatibleFiles({ doc }: { doc: Article }) {
  const files = allPhotos(doc)
    .map((p, i) => ({ p, index: i + 1 }))
    .filter(({ p }) => p.src.startsWith('data:image/'))
  if (!files.length) return null
  return (
    <details className="compatible-files">
      <summary>下载兼容版配图（{files.length}）</summary>
      <p>若粘贴后没有图片，按正文顺序下载缺失的配图，在公众号编辑器中插入。</p>
      {files.map(({ p, index }) => {
        const ext = p.src.slice(11, p.src.indexOf(';')).replace('jpeg', 'jpg')
        const name = '正文配图-' + String(index).padStart(2, '0') + '.' + ext
        return (
          <div className="wx-file" key={index}>
            <img src={p.src} alt="" loading="lazy" />
            <span>{name}</span>
            <a href={p.src} download={name} aria-label={'下载' + name}>
              <Download size={15} />
              下载
            </a>
          </div>
        )
      })}
    </details>
  )
}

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
  plugin,
  onSave,
}: {
  work: Article
  close: () => void
  sync: () => void
  plugin: () => void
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
  const [preview, setPreview] = useState(false)
  const [reset, replay] = useState(0)
  const [notice, setNotice] = useState('')
  const [flatten, setFlatten] = useState(false)
  const [compatible, setCompatible] = useState<Article>()
  const [converting, report] = useState('')
  const operation = useRef<AbortController | null>(null)
  useEffect(() => () => operation.current?.abort(), [])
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
  const html = candidate && external ? wechatBody(candidate, mode) : ''
  const htmlSize = [...html].length
  const tooLarge = htmlSize >= 20000 || new Blob([html]).size >= 1000000
  const issues =
    prepared && !external
      ? allPhotos(prepared.doc).flatMap((p, i) =>
          supported(p) ? [] : ['第 ' + (i + 1) + ' 张 · ' + p.name],
        )
      : []
  async function copy(type: 'interactive' | 'static' | 'source' | 'compatible') {
    if (!candidate || converting) return
    setCopied('')
    error('')
    const controller = new AbortController()
    operation.current = controller
    const { signal } = controller
    try {
      if (type === 'compatible') {
        const localInput = replacePhotos(
          work,
          pictures.map((p, i) => ({ ...p, wx: links[i].trim() })),
        )
        const ready =
          compatible ??
          compatibleArticle(localInput, signal, report).then((doc) => {
            if (!signal.aborted) setCompatible(doc)
            return doc
          })
        await writeArticle(ready, 'static')
      } else if (type === 'source') await navigator.clipboard.writeText(wechatBody(candidate, mode))
      else await writeArticle(candidate, type === 'static' ? 'static' : mode)
      if (signal.aborted) return
      setCopied(type)
      if (external && links.length && links.some((url, i) => url !== pictures[i].wx)) {
        onSave(pictures.map((p, i) => (links[i] ? { ...p, wx: links[i].trim() } : p)))
      }
    } catch (e) {
      if (!signal.aborted)
        error(
          e instanceof Error && type === 'compatible'
            ? e.message
            : '复制没有成功。请允许访问剪贴板，或下载整篇网页。',
        )
    } finally {
      if (!signal.aborted) report('')
    }
  }
  function setLinks(next: string[], message = '') {
    update(next)
    setNotice(message)
    setCopied('')
    setCompatible(undefined)
    error('')
  }
  async function copyPhotos() {
    if (!local || converting) return
    const controller = new AbortController()
    operation.current = controller
    const { signal } = controller
    setNotice('')
    setCopied('')
    report('正在整理配图…')
    try {
      // Deduplicate before transcoding so two originals that happen to compress
      // to the same bytes still line up with the importer's source order.
      const unique = new Map(allPhotos(local).map((p) => [p.src, p]))
      const sheet = {
        ...local,
        blocks: [...unique.values()].map((photo) => block({ kind: 'image', photo, caption: '' })),
      }
      const prepared = prepareWechat(sheet, signal, () => {}, 'upload')
      await writeArticle(
        prepared.then((result) => result.doc),
        'static',
      )
      if (!signal.aborted)
        setNotice(
          '已复制 ' + unique.size + ' 张配图。请粘贴到空白正文，等微信处理完图片，再一起复制回来。',
        )
    } catch (e) {
      if (!signal.aborted) setNotice(e instanceof Error ? e.message : '复制配图失败，请重试。')
    } finally {
      if (!signal.aborted) report('')
    }
  }
  async function upload() {
    if (!local || converting) return
    const controller = new AbortController()
    operation.current = controller
    const { signal } = controller
    setNotice('')
    setCopied('')
    report('正在读取本机配置…')
    try {
      const { appid } = await wxRequest<{ appid: string }>('status', {}, signal)
      if (!appid)
        throw Error(
          '本机尚未配置公众号。可运行 npm run wechat:setup 配置，或直接粘贴微信图片地址。',
        )
      if (
        signal.aborted ||
        !window.confirm(
          '将正文配图上传到本机公众号（尾号 ' +
            appid.slice(-4) +
            '）并替换下方地址？只上传配图，不发送文章文字、不设封面、不创建草稿。',
        )
      )
        return
      const { doc } = await prepareWechat(
        local,
        signal,
        (i, n) => report('正在处理图片 ' + (i + 1) + ' / ' + n),
        'upload',
      )
      const next = await uploadWechatImages(doc, appid, signal, report)
      if (!signal.aborted) setLinks(next, '已上传配图。核对后点「复制互动正文」即可使用这些地址。')
    } catch (e) {
      if (!signal.aborted) setNotice(e instanceof Error ? e.message : '上传失败，请重试。')
    } finally {
      if (!signal.aborted) report('')
    }
  }
  // Preview only artwork from our own document. Never mount incoming clipboard
  // fragments or request external image URLs for a local preview.
  if (preview && local)
    return (
      <Dialog title="微信互动版试读" onClose={() => setPreview(false)} size="reader">
        <div className="reader-actions">
          <span>本地试读 · 点击可体验</span>
          <button onClick={() => replay(reset + 1)}>
            <RotateCcw size={15} />
            重新体验
          </button>
        </div>
        <div
          className="reader-body"
          key={reset}
          dangerouslySetInnerHTML={{ __html: wechatBody(prepared?.doc ?? local, mode) }}
        />
        <p className="sub">试读使用本机配图。请在微信手机预览中核对最终效果。</p>
        <button className="secondary wide" onClick={() => setPreview(false)}>
          返回导出
        </button>
      </Dialog>
    )
  return (
    <Dialog title="导出整篇文章" onClose={close} size="export-dialog">
      <div className="export-body">
        <h3>保留互动，导出整篇正文</h3>
        <p>
          用插件选择已打开的公众号图文页，直接写入标题、署名和互动正文，无需配置接口。普通复制仅包含正文，保存后请用手机预览。
        </p>
        <div className="export-options">
          <button
            className="primary"
            disabled={!candidate || !!converting}
            onClick={() => copy('interactive')}
          >
            {copied === 'interactive' ? <Check /> : <Clipboard />}
            {copied === 'interactive' ? '已复制' : '复制互动正文'}
          </button>
          <PluginButton open={plugin} invalid={converting} />
        </div>
        <div className="foot-actions">
          <button disabled={!local || !!converting} onClick={() => setPreview(true)}>
            <Eye size={15} />
            试读互动版
          </button>
          <button disabled={!candidate || !!converting} onClick={() => copy('source')}>
            <Copy size={15} />
            {copied === 'source' ? '已复制源码' : '复制 HTML 源码'}
          </button>
          <a rel="noreferrer" href="https://mp.weixin.qq.com/" target="_blank">
            打开公众号后台
            <ExternalLink size={15} />
          </a>
        </div>
        <div role="status">
          {converting || (copied && '已写入剪贴板，请到目标位置粘贴。')}
          {problem}
        </div>
        <WechatCheck key={String(flatten)} work={work} expanded={flatten} />
        {!inExtension && (
          <button className="text-btn" disabled={!!converting} onClick={sync}>
            <CloudUpload size={16} />
            同步到公众号草稿箱
          </button>
        )}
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
            直接展开信件、详情和换图热区
            <p>仅本次导出使用。相册、问答和揭晓仍可互动，原稿和下载的网页保持不变。</p>
          </label>
        )}
        {links.length > 0 && (
          <details>
            <summary>使用微信图片地址（选填）</summary>
            <p>
              没有接口权限也可以试试。先把配图粘贴到微信空白正文，等图片上传完成，按原顺序一起复制到下方。已有地址也可每行粘贴一个。核对后点「复制互动正文」保存地址。
            </p>
            <div className="wx-batch">
              <button className="secondary" disabled={!local || !!converting} onClick={copyPhotos}>
                复制去重配图
              </button>
              {localEditor && (
                <button className="secondary" disabled={!local || !!converting} onClick={upload}>
                  上传配图到微信
                </button>
              )}
              <textarea
                aria-label="批量粘贴微信图片"
                rows={2}
                placeholder="在这里粘贴微信图片或多行地址"
                disabled={!!converting}
                value=""
                onChange={() => {}}
                onPaste={(e) => {
                  e.preventDefault()
                  try {
                    const matched = matchWechatImages(
                      work,
                      e.clipboardData.getData('text/html'),
                      e.clipboardData.getData('text/plain'),
                    )
                    setLinks(matched, '已匹配 ' + matched.length + ' 个位置，请核对图片顺序。')
                  } catch (e) {
                    setNotice(e instanceof Error ? e.message : '无法识别图片。')
                  }
                }}
              />
            </div>
            {notice && <p role="status">{notice}</p>}
            {links.map((s, i) => (
              <label className="address" key={i}>
                <img src={asset(pictures[i].src)} alt={'照片 ' + (i + 1)} />
                <input
                  type="url"
                  aria-label={'图片地址 ' + (i + 1)}
                  disabled={!!converting}
                  value={s}
                  placeholder="https://mmbiz.qpic.cn/…"
                  onChange={(e) => {
                    const l = [...links]
                    l[i] = e.target.value
                    setLinks(l)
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
        <section className="compatible-copy">
          <div>
            <strong>备用图文 · 无点击互动</strong>
            <button
              className="secondary"
              disabled={!candidate || !!converting}
              onClick={() => copy('static')}
            >
              {copied === 'static' ? '已复制静态图文' : '复制静态图文'}
            </button>
            <button
              className="secondary"
              disabled={!candidate || !!converting}
              onClick={() => copy('compatible')}
            >
              {copied === 'compatible' ? '已复制兼容版' : '复制兼容版'}
            </button>
          </div>
          <p>
            静态版直接展示图文。兼容版将轮播转为
            GIF，图层合成一张图。滑动相册、信件、问答和点击内容直接展开，原作品不变。
          </p>
          {compatible && <CompatibleFiles doc={compatible} />}
        </section>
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
