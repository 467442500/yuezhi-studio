import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  LoaderCircle,
  X,
  TriangleAlert,
} from 'lucide-react'
import type { Article } from './article'
import { forClipboard, writeArticle } from './wechatCopy'

export function QuickCopy({
  work,
  invalid,
  sync,
  settings,
}: {
  work: Article
  invalid: string
  sync: () => void
  settings: () => void
}) {
  const [status, setStatus] = useState<'idle' | 'pending' | 'copied' | 'failed'>('idle')
  const [message, setMessage] = useState('')
  const operation = useRef<AbortController | null>(null)
  const busy = status === 'pending'
  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => {
    if (status !== 'copied') return
    const timer = setTimeout(() => setStatus('idle'), 9000)
    return () => clearTimeout(timer)
  }, [status])
  async function copy() {
    const controller = new AbortController()
    operation.current = controller
    const { signal } = controller
    setStatus('pending')
    setMessage('正在整理整篇图文…')
    try {
      const ready = forClipboard(work, signal, (i, n) =>
        setMessage('正在处理公众号图片 ' + (i + 1) + ' / ' + n),
      )
      await writeArticle(ready, 'interactive')
      if (!signal.aborted) setStatus('copied')
    } catch (e) {
      if (signal.aborted) return
      setMessage(e instanceof Error ? e.message : '复制失败，请重试。')
      setStatus('failed')
    }
  }
  return (
    <>
      <button
        className="primary quick-copy"
        disabled={!!invalid || busy}
        onClick={() => copy()}
        aria-label="复制整篇到公众号"
        title={invalid || '一次复制全部正文、图片和互动，标题与署名在公众号另填'}
      >
        {busy ? <LoaderCircle className="wx-spin" /> : <ClipboardCopy />}
        <span>
          {busy ? (
            '处理中…'
          ) : (
            <>
              复制整篇<span className="copy-target">到公众号</span>
            </>
          )}
        </span>
      </button>
      {status !== 'idle' && (
        <div className={'copy-notice ' + status} role={status === 'failed' ? 'alert' : 'status'}>
          {status === 'copied' ? (
            <CheckCircle2 />
          ) : busy ? (
            <LoaderCircle className="wx-spin" />
          ) : (
            <TriangleAlert />
          )}
          <div>
            {status === 'copied' ? (
              <>
                <strong>已复制整篇正文</strong>
                <p>请粘贴到公众号正文区，另填标题、署名和封面。若互动丢失，可试用插件同步。</p>
                <button
                  className="text-btn"
                  onClick={() => {
                    setStatus('idle')
                    settings()
                  }}
                >
                  互动导出设置
                </button>
                <button
                  data-yz-sync=""
                  className="text-btn"
                  onClick={() => {
                    setStatus('idle')
                    sync()
                  }}
                >
                  插件同步整篇
                </button>
                <a href="https://mp.weixin.qq.com/" target="_blank" rel="noreferrer">
                  打开公众号后台 <ExternalLink size={13} />
                </a>
              </>
            ) : (
              message
            )}
          </div>
          {!busy && (
            <button className="icon" aria-label="关闭复制提示" onClick={() => setStatus('idle')}>
              <X size={16} />
            </button>
          )}
        </div>
      )}
    </>
  )
}
