import { useEffect, useRef, useState } from 'react'
import {
  Check,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  ImagePlus,
  Laptop,
  LoaderCircle,
} from 'lucide-react'
import { allPhotos, type Article } from './article'
import { asset } from './asset'
import { readPhoto, photoTypes, type Picture } from './model'
import { Dialog } from './ui'
import {
  draftIssue,
  lastDraft,
  localEditor,
  syncDraft,
  wxRequest,
  type DraftMode,
} from './wechatDraft'

function Setup() {
  return (
    <div className="wx-setup">
      <h3>用自己的公众号接收草稿</h3>
      <p>复制整篇无需配置。同步需要在电脑上运行跃纸本机服务，密钥仅保存在这台电脑。</p>
      {!localEditor && (
        <p>
          请准备含本机服务的跃纸项目文件，并安装 Node.js 22.12 或更新版本。单个 HTML
          文件可以离线复制，无法单独启动同步。
        </p>
      )}
      <ol>
        <li>
          用管理员微信登录
          <a href="https://developers.weixin.qq.com/platform/" target="_blank" rel="noreferrer">
            微信开发者平台 <ExternalLink size={13} />
          </a>
          ，在「我的业务」中找到公众号，确认有草稿、素材权限。
        </li>
        <li>
          将这台电脑的出口公网 IP 加入微信 API IP 白名单。已有其他系统使用密钥时，请勿随意重置。
        </li>
        <li>
          在跃纸源码目录打开终端，运行下面的命令，按提示输入 AppID 和 AppSecret。
          <code>npm run wechat:setup</code>
        </li>
        {!localEditor && (
          <li>
            首次使用时在项目目录运行以下命令，再打开
            <a href="http://127.0.0.1:5197/" target="_blank" rel="noreferrer">
              本机编辑器 <ExternalLink size={13} />
            </a>
            。
            <code>
              npm ci
              <br />
              npm run dev
            </code>
          </li>
        )}
      </ol>
      {!localEditor && (
        <p>
          离线页与本机服务的草稿独立。用「AI 创作 → JSON → 下载项目」备份，再到本机编辑器导入文件。
        </p>
      )}
    </div>
  )
}

function DraftForm({ appid, work, close }: { appid: string; work: Article; close: () => void }) {
  const photos = allPhotos(work)
  const [last] = useState(() => lastDraft(appid, work))
  const [update, setUpdate] = useState(!!last)
  const [title, setTitle] = useState(work.title)
  const [author, setAuthor] = useState(work.author)
  const [digest, setDigest] = useState('')
  const [mode, setMode] = useState<DraftMode>('interactive')
  const [choice, choose] = useState(last ? 'previous' : '0')
  const [custom, setCustom] = useState<Picture>()
  const coverInput = useRef<HTMLInputElement>(null)
  const [progress, report] = useState('')
  const [problem, error] = useState('')
  const [connected, setConnected] = useState(false)
  const [completed, finish] = useState<'saved' | 'temporary'>()
  const operation = useRef<AbortController | null>(null)
  useEffect(() => () => operation.current?.abort(), [])
  const busy = !!progress
  const selected = choice === 'file' ? custom : photos[Number(choice)]
  const cover =
    choice === 'previous'
      ? ('previous' as const)
      : choice === 'file' && custom
        ? custom
        : Number(choice)
  const options = { appid, work, title, author, digest, mode, cover, last, update }
  const issue = draftIssue(options)
  function dismiss() {
    if (!busy) close()
    else if (
      confirm(
        '正在处理同步，确定离开吗？已上传的素材会保留。如果微信已收到写入请求，请先检查草稿箱。',
      )
    )
      close()
  }
  async function run(action: 'check' | 'sync' | File) {
    if (busy) return
    const controller = new AbortController()
    operation.current = controller
    const { signal } = controller
    error('')
    try {
      if (action === 'check') {
        report('正在检查连接…')
        setConnected(false)
        await wxRequest('check', { appid }, signal)
        setConnected(true)
      } else if (action === 'sync') {
        const saved = await syncDraft(options, signal, report)
        finish(saved ? 'saved' : 'temporary')
      } else {
        report('正在读取封面…')
        setCustom(await readPhoto(action))
        choose('file')
      }
    } catch (e) {
      if (!signal.aborted) error(e instanceof Error ? e.message : '操作失败，请稍后重试。')
    } finally {
      report('')
    }
  }
  return (
    <Dialog title="同步到公众号草稿箱" onClose={dismiss} size="draft-dialog">
      {completed ? (
        <div className="wx-complete">
          <CheckCircle2 size={40} />
          <h3>{update ? '已更新微信草稿' : '已存入微信草稿箱'}</h3>
          <p>《{title}》尚未发布。请在公众号后台打开草稿，并用手机预览图片和互动。</p>
          {completed === 'temporary' && <p>浏览器未允许保存关联，下次同步会新建草稿。</p>}
          <a
            className="primary wide"
            href="https://mp.weixin.qq.com/"
            rel="noreferrer"
            target="_blank"
          >
            打开公众号后台 <ExternalLink size={16} />
          </a>
        </div>
      ) : (
        <>
          <div className="wx-account">
            <Laptop size={18} />
            <span>
              本机公众号 · {appid.slice(0, 2)}••••{appid.slice(-4)}
            </span>
            <button className="text-btn" disabled={busy} onClick={() => run('check')}>
              {connected && <Check size={14} />}
              {connected ? '凭据有效' : '检查连接'}
            </button>
          </div>
          <fieldset disabled={busy} className="wx-form" onChange={() => error('')}>
            <label>
              文章标题
              <input value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
            <div className="wx-pair">
              <label>
                署名
                <input
                  value={author}
                  placeholder="选填"
                  onChange={(e) => setAuthor(e.target.value)}
                />
              </label>
              <label>
                正文形式
                <select value={mode} onChange={(e) => setMode(e.target.value as DraftMode)}>
                  <option value="interactive">保留互动</option>
                  <option value="expanded">展开折叠，保留互动</option>
                  <option value="static">静态图文</option>
                </select>
              </label>
            </div>
            <label>
              摘要
              <textarea
                rows={2}
                value={digest}
                placeholder="选填，最多 120 字"
                onChange={(e) => setDigest(e.target.value)}
              />
            </label>
            <div className="wx-cover">
              {selected && <img alt="封面预览" src={asset(selected.src)} />}
              <label>
                封面图片
                <select value={choice} onChange={(e) => choose(e.target.value)}>
                  {last && <option value="previous">沿用上次封面</option>}
                  {!photos.length && !last && (
                    <option disabled value="0">
                      请单独选图
                    </option>
                  )}
                  {photos.map((p, i) => (
                    <option key={i} value={String(i)}>
                      正文图 {i + 1} · {p.name}
                    </option>
                  ))}
                  {custom && <option value="file">{custom.name}</option>}
                </select>
              </label>
              <button className="secondary" onClick={() => coverInput.current?.click()}>
                <ImagePlus size={16} />
                另选
              </button>
              <input
                hidden
                ref={coverInput}
                type="file"
                aria-label="上传封面"
                accept={photoTypes.join(',')}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void run(file)
                }}
              />
            </div>
            {last && (
              <label>
                同步方式
                <select
                  value={update ? 'update' : 'create'}
                  onChange={(e) => setUpdate(e.target.value === 'update')}
                >
                  <option value="update">更新上次草稿</option>
                  <option value="create">另存为新草稿</option>
                </select>
              </label>
            )}
          </fieldset>
          <div className="wx-explain">
            {update && (
              <p className="wx-warning">
                更新会覆盖上次草稿首篇图文在微信后台的修改。要保留它，请选「另存为新草稿」。
              </p>
            )}
            <p>
              确认后将正文、图片和封面发给微信，不会发布或群发。新封面存入永久素材库。图片在本机处理，动图可能转为静态。微信可能过滤部分互动。
            </p>
          </div>
          {(issue || problem) && <p role="alert">{problem || issue}</p>}
          <button className="primary wide" disabled={busy || !!issue} onClick={() => run('sync')}>
            {busy ? <LoaderCircle className="wx-spin" /> : <CloudUpload />}
            {progress || (update ? '确认更新上次草稿' : '确认同步到草稿箱')}
          </button>
          <details className="wx-help">
            <summary>如何更换公众号或设置白名单？</summary>
            <Setup />
          </details>
        </>
      )}
    </Dialog>
  )
}

export function DraftSync({ work, close }: { work: Article; close: () => void }) {
  const [appid, setAppid] = useState('')
  const [error, setError] = useState('')
  const [checking, setChecking] = useState(localEditor)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!localEditor) return
    const controller = new AbortController()
    setChecking(true)
    setError('')
    wxRequest<{ appid: string }>('status', {}, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setAppid(data.appid)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false)
      })
    return () => controller.abort()
  }, [attempt])
  if (appid) return <DraftForm appid={appid} work={work} close={close} />
  return (
    <Dialog title="同步到公众号草稿箱" onClose={close} size="draft-dialog">
      {checking ? (
        <p role="status">正在读取本机配置…</p>
      ) : (
        <>
          <div className="wx-account">
            <Laptop size={18} />
            {localEditor ? '本机尚未配置公众号' : '当前为离线或静态页面'}
          </div>
          <Setup />
          {error && <p role="alert">{error}</p>}
          {localEditor && (
            <button className="secondary wide" onClick={() => retry(attempt + 1)}>
              重新读取本机配置
            </button>
          )}
          <button className="primary wide" onClick={close}>
            返回编辑器
          </button>
        </>
      )}
    </Dialog>
  )
}
