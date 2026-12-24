import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, LoaderCircle, Puzzle } from 'lucide-react'
import type { Article } from './article'
import { Dialog } from './ui'
import { prepareTransfer, renderTransfer } from './pluginTransfer'
import { discard, stage } from './pluginQueue'
export const inExtension = location.protocol === 'chrome-extension:'

export function PluginSync({ work, close }: { work: Article; close: () => void }) {
  const [progress, report] = useState('正在整理整篇互动正文…')
  const [error, fail] = useState('')
  const [payload, offer] = useState('')
  const [id, remember] = useState('')
  const [count, photos] = useState(0)
  const [manual, setManual] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const c = new AbortController()
    const { signal } = c
    async function run() {
      const packet = await prepareTransfer(work, signal, report)
      signal.throwIfAborted()
      photos(packet.media.filter((s) => s.startsWith('data:')).length)
      offer(JSON.stringify(packet))
      report('')
    }
    run().catch((e) => {
      if (!signal.aborted)
        fail(
          e instanceof Error && e.name !== 'ZodError'
            ? e.message
            : '文章结构无法同步，请检查当前组件。',
        )
    })
    return () => c.abort()
  }, [work])
  useEffect(() => {
    const node = host.current
    if (!node || !payload) return
    node.dispatchEvent(new CustomEvent('yz:open-sync', { bubbles: true, detail: payload }))
    if (!node.dataset.connected) setManual(true)
    return () => {
      node.dispatchEvent(new Event('yz:close-sync'))
    }
  }, [payload])
  async function stageManually() {
    try {
      const item = await stage(renderTransfer(JSON.parse(payload)))
      remember(item.id)
    } catch {
      fail('文章未通过检查，请返回画布核对内容。')
    }
  }
  return (
    <Dialog title="插件同步到公众号" size="draft-dialog plugin-dialog" onClose={close}>
      {error ? (
        <p role="alert">{error}</p>
      ) : progress ? (
        <p role="status">
          <LoaderCircle className="wx-spin" size={16} /> {progress}
        </p>
      ) : (
        <>
          <div className="wx-account">
            <CheckCircle2 size={18} />
            <div>
              <strong>《{work.title}》已准备好</strong>
              <small>
                {count ? '待上传 ' + count + ' 张去重配图' : '无需上传新配图'} · 保留互动
              </small>
            </div>
          </div>
          <div ref={host} data-yz-picker="" />
          {manual && (
            <>
              <h3>尚未连接新版插件</h3>
              <p>
                请安装或重新加载「跃纸公众号助手」1.3
                及以上版本，允许访问跃纸与公众号站点，然后刷新编辑器。本地 HTML
                文件还需在扩展详情中打开「允许访问文件网址」。
              </p>
              <details className="wx-help">
                <summary>使用工具栏手动导入</summary>
                {inExtension ? (
                  id ? (
                    <button
                      className="text-btn"
                      onClick={async () => {
                        await discard(id)
                        close()
                      }}
                    >
                      撤回待导入文章
                    </button>
                  ) : (
                    <button className="text-btn" onClick={stageManually}>
                      暂存到插件
                    </button>
                  )
                ) : (
                  <>
                    <div id="yz-transfer-v1" hidden>
                      {payload}
                    </div>
                    <p>在本页点击浏览器工具栏的跃纸插件，选「接收这篇文章」。</p>
                  </>
                )}
                <p>暂存后 30 分钟内，在公众号空白图文页点击插件，选「导入到当前图文」。</p>
              </details>
            </>
          )}
          <p className="wx-explain">
            仅导入标题、署名和互动正文，不会自动发布。请在微信选择封面，保存后用手机预览。
          </p>
        </>
      )}
    </Dialog>
  )
}

export function PluginButton({ open, invalid = '' }: { open: () => void; invalid?: string }) {
  return (
    <button
      data-yz-sync=""
      className="secondary plugin-action"
      title={invalid || '选择已打开的公众号图文页，同步整篇文章'}
      disabled={!!invalid}
      onClick={open}
    >
      <Puzzle />
      插件同步
    </button>
  )
}
