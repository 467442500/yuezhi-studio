import { useEffect, useState, useRef, type ChangeEvent } from 'react'
import {
  Sparkles,
  ArrowUp,
  ImagePlus,
  X,
  Check,
  Plug,
  Braces,
  LoaderCircle,
  Copy,
  Download,
  Upload,
  Undo2,
  Square,
  WandSparkles,
  ChevronRight,
  RefreshCw,
  MessageSquarePlus,
} from 'lucide-react'
import { type Article, nameOf, walk } from '../article'
import { originalLabel, photoTypes, readPhoto, type Picture } from '../model'
import { asset } from '../asset'
import { Dialog } from '../ui'
import { post, downloadProject, openProject, useConnection, type Apply } from './client'
import { contextOf, parseJSON, reason, structure } from './protocol'
import guide from '../../server/protocol.txt?raw'
import './assistant.css'

type Turn = { prompt: string; answer: string; revision?: number; failed?: boolean }
interface Props {
  doc: Article
  focus: string
  selectedLayer: string
  visible: boolean
  apply: Apply
  undo: () => void
}
const starters = [
  [
    '毕业季来信',
    '写一篇温暖的毕业季推文，开头放电视机轮播，信封里放一封毕业信和一道校园回忆二选一问答。',
  ],
  ['旅行手记', '写一篇山野旅行手记，开头用一句引语，穿插左右滑动相册和点击展开的行程。'],
  [
    '活动邀请',
    '写一篇周末读书会邀请，开头有滚动相册，点击展开活动安排，结尾设置互动问题。未提供的具体时间地点留待我补充。',
  ],
]
const followUps = [
  ['统一排版', '整篇换成蓝调杂志风格，正文内容和图片顺序不变。'],
  ['润色文字', '把选中段落写得更简短自然，未选中段落时请润色整篇正文。保留事实、图片和互动。'],
  ['添加互动', '在文章末尾加一道与文章主题相关的二选一互动题，两个答案都给出简短反馈。'],
]
const offline = '请在本机服务中使用对话和 MCP，离线页可导入 JSON。'
export function Assistant({ doc, focus, selectedLayer, visible, apply, undo }: Props) {
  const [prompt, write] = useState('')
  const [turns, log] = useState<Turn[]>([])
  const [photos, attach] = useState<Picture[]>([])
  const [reading, read] = useState(false)
  const [busy, wait] = useState(false)
  const [replace, rewrite] = useState(false)
  const [direct, setDirect] = useState(false)
  const [pending, queue] = useState<{
    turnId: string
    prompt: string
    mode: 'replace' | 'edit'
    selectedId?: string
    selectedLayerId?: string
  }>()
  const [starting, start] = useState(false)
  const [modal, show] = useState<'link' | 'json' | ''>('')
  const [error, report] = useState('')
  const [json, edit] = useState('')
  const [copied, mark] = useState('')
  const controller = useRef<AbortController | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const thread = useRef<HTMLDivElement>(null)
  const available =
    location.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  const creating = !doc.blocks.length || replace
  const active = walk(doc.blocks).find((r) => r.block.id === focus)
  const context = () => contextOf(doc, photos, focus, selectedLayer)
  const { pair, link, unlink } = useConnection((task) => {
    if (task.action === 'read') return { ...context(), revision: doc.updated, pending }
    if (task.turnId !== pending?.turnId)
      throw Error('这条要求已变更或取消。请重新读取，填写当前的 turnId。')
    if (controller.current) throw Error('画布正在处理其他要求。')
    const result = apply(task.plan, photos, task.revision, pending?.mode ?? 'auto')
    const reply = {
      prompt: pending?.prompt ?? '外部助手 · MCP',
      answer: result.message,
      revision: result.revision,
    }
    log((list) => [...(pending ? list.slice(0, -1) : list), reply])
    queue(undefined)
    wait(false)
    rewrite(false)
    report('')
    return result
  }, report)
  useEffect(() => {
    if (!visible || !available) return
    const c = new AbortController()
    post<{ direct: boolean }>('status', {}, c.signal)
      .then((v) => setDirect(v.direct))
      .catch((e) => {
        if (!c.signal.aborted) report(reason(e))
      })
    return () => c.abort()
  }, [visible, available])
  useEffect(() => {
    if (!pair && pending) cancel()
  }, [pair, pending])
  function cancel() {
    controller.current?.abort()
    if (pending) {
      write(pending.prompt)
      wait(false)
      log((v) => [
        ...v.slice(0, -1),
        { prompt: pending.prompt, answer: '已取消这次要求。', failed: true },
      ])
      queue(undefined)
    }
  }
  useEffect(() => () => controller.current?.abort(), [])
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = turns.length ? thread.current.scrollHeight : 0
  }, [turns, busy, visible])
  function dialog(value: typeof modal) {
    show(value)
    mark('')
    report('')
  }
  async function copy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value)
      mark(key)
    } catch {
      report('浏览器未允许复制，请手动选择文本。')
    }
  }
  async function loadPhotos(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    read(true)
    report('')
    try {
      if (photos.length + files.length > 24) throw Error('本次最多添加 24 张素材。')
      const batch: Picture[] = []
      for (const f of files) batch.push(await readPhoto(f))
      attach((p) => [...p, ...batch])
    } catch {
      report('最多添加 24 张，每张不超过 25 MB，请检查图片格式。')
    } finally {
      read(false)
    }
  }
  async function send(connecting = false) {
    if (!available || busy || reading || !prompt.trim()) return
    if (!direct && !pair && !connecting) {
      start(true)
      dialog('link')
      return
    }
    const instruction = prompt.trim()
    report('')
    wait(true)
    write('')
    mark('')
    log((v) => [...v, { prompt: instruction, answer: '' }])
    if (pair || connecting) {
      const { selectedId, selectedLayerId } = context()
      queue({
        turnId: crypto.randomUUID(),
        prompt: instruction,
        mode: creating ? 'replace' : 'edit',
        selectedId,
        selectedLayerId,
      })
      return
    }
    const c = new AbortController()
    controller.current = c
    try {
      const { content } = await post<{ content: string }>(
        'write',
        {
          mode: creating ? 'replace' : 'edit',
          prompt: instruction,
          context: context(),
          history: turns
            .filter((t) => !t.failed)
            .slice(-5)
            .map((t) => t.prompt),
        },
        c.signal,
      )
      if (c.signal.aborted) throw Error('已停止。')
      const result = apply(parseJSON(content), photos, doc.updated, creating ? 'replace' : 'edit')
      log((v) => [
        ...v.slice(0, -1),
        { prompt: instruction, answer: result.message, revision: result.revision },
      ])
      rewrite(false)
    } catch (e) {
      const answer = c.signal.aborted ? '已停止，画布未改变。' : reason(e)
      log((v) => [...v.slice(0, -1), { prompt: instruction, answer, failed: true }])
      write(instruction)
    } finally {
      controller.current = null
      wait(false)
    }
  }
  function accept(plan: unknown, media = photos) {
    const result = apply(plan, media, doc.updated, 'auto')
    log((v) => [...v, { prompt: '导入 JSON', answer: result.message, revision: result.revision }])
    dialog('')
    edit('')
    rewrite(false)
  }
  async function importFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    read(true)
    try {
      const result = await openProject(file)
      accept(result.plan, [...photos, ...result.photos])
    } catch (e) {
      report(reason(e))
    } finally {
      read(false)
    }
  }
  const pick = (value: string) => {
    write(value)
    input.current?.focus()
  }
  const failure = error && (
    <p className="ai-error" role="alert">
      {error}
    </p>
  )
  return (
    <div className="assistant" hidden={!visible}>
      <div className="assistant-head">
        <span>
          <Sparkles size={15} />
          {!available ? '离线模式' : pair ? '已配对' : direct ? 'AI 写作' : '外部助手'}
        </span>
        <button disabled={busy} title="导入或导出 JSON" onClick={() => dialog('json')}>
          <Braces size={15} />
          JSON
        </button>
        <button
          className={pair ? 'paired' : ''}
          disabled={!!controller.current}
          onClick={() => {
            start(false)
            dialog('link')
          }}
        >
          <Plug size={15} />
          {pair ? '管理连接' : 'MCP'}
        </button>
      </div>
      <div className="conversation" ref={thread}>
        {!turns.length ? (
          <div className="ai-intro">
            <div className="ai-mark">
              <WandSparkles size={23} />
            </div>
            <h3>{creating ? '今天想写点什么？' : '想改文章的哪一处？'}</h3>
            <p>
              {!direct && !pair && available
                ? '连接你常用的 AI 助手，在那边或这里提要求。助手写入后，你可以直接点画布修改。'
                : creating
                  ? '说说主题、读者和想要的互动。生成后，点画布上的内容就能继续改。'
                  : '可以选中一个组件再提要求，也可以调整整篇。每次修改都能撤销。'}
            </p>
            {!direct && !pair && available && (
              <button
                className="primary wide connect-ai"
                onClick={() => {
                  start(false)
                  dialog('link')
                }}
              >
                <Plug size={16} />
                连接我的 AI
              </button>
            )}
            {creating && doc.blocks.length === 0 && !doc.title && (
              <a className="see-sample" href="#ai-demo" target="_blank" rel="noreferrer">
                打开可编辑的毕业季示例 <ChevronRight size={14} />
              </a>
            )}
            <div className="ai-prompts">
              {(creating ? starters : followUps).map(([name, value], i) => (
                <button key={name} onClick={() => pick(value)}>
                  {creating && (
                    <img alt="" src={asset('/album/' + ['town', 'lake', 'alps'][i] + '.jpg')} />
                  )}
                  {name}
                  <ChevronRight size={14} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          turns.map((t, i) => (
            <div className="ai-turn" key={i}>
              <p className="request">{t.prompt}</p>
              <p className={'response' + (t.failed ? ' failed' : '')} aria-live="polite">
                {t.answer ? (
                  <Sparkles size={15} />
                ) : (
                  <LoaderCircle size={16} className="spinning" />
                )}
                {t.answer ||
                  (pending
                    ? '等待外部助手读取要求…'
                    : creating
                      ? '正在写作和排版…'
                      : '正在调整文章…')}
              </p>
              {!t.answer && pending && pair && (
                <div className="handoff">
                  <p>把下面的指令发给已启用跃纸 MCP 的助手。</p>
                  <button
                    className="ai-action"
                    onClick={() =>
                      copy(
                        'handoff',
                        '请使用跃纸 MCP，配对码 ' +
                          pair.code +
                          '。读取 yuezhi_guide 和 yuezhi_read，按 pending 的要求生成文章或修改当前稿件，再用 yuezhi_apply 回传 revision、turnId 和 plan。',
                      )
                    }
                  >
                    <Copy size={14} />
                    {copied === 'handoff' ? '已复制，请发给助手' : '复制给助手'}
                  </button>
                </div>
              )}
              {t.revision === doc.updated && (
                <button className="ai-action" onClick={undo}>
                  <Undo2 size={14} />
                  撤销这次修改
                </button>
              )}
              {t.failed && (
                <button className="ai-action" onClick={() => pick(t.prompt)}>
                  <RefreshCw size={13} />
                  重新填写
                </button>
              )}
            </div>
          ))
        )}
      </div>
      <div className="ask">
        {!available && (
          <p className="ai-hint">
            {offline}{' '}
            <a href="http://127.0.0.1:5197/#ai" target="_blank" rel="noreferrer">
              打开本机编辑器
            </a>
          </p>
        )}
        {turns.length > 0 && !busy && (
          <button className="ai-action clear-chat" onClick={() => log([])}>
            <MessageSquarePlus size={13} />
            清空对话
          </button>
        )}
        {doc.blocks.length > 0 && (
          <div className="ai-target">
            <select
              aria-label="创作模式"
              value={replace ? 'replace' : 'edit'}
              disabled={busy}
              onChange={(e) => rewrite(e.target.value === 'replace')}
            >
              <option value="edit">修改文章</option>
              <option value="replace">重写整篇</option>
            </select>
            <span>
              {replace
                ? '将替换全文'
                : active
                  ? active.path + ' · ' + nameOf(active.block)
                  : '当前全文'}
            </span>
          </div>
        )}
        {!modal && failure}
        <div className="ask-box">
          {photos.length > 0 && (
            <div className="ai-photos">
              {photos.map((p) => (
                <div key={p.id} title={p.name + ' ' + originalLabel(p)}>
                  <img src={p.src} alt={p.name} />
                  <button
                    aria-label={'移除素材 ' + p.name}
                    disabled={busy}
                    onClick={() => attach((v) => v.filter((item) => item !== p))}
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <textarea
            ref={input}
            rows={4}
            value={prompt}
            maxLength={6000}
            aria-label="创作要求"
            disabled={busy}
            placeholder={creating ? '例如，写一篇有拆信互动的毕业推文…' : '例如，把第二段改成引语…'}
            onChange={(e) => write(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <div className="ask-actions">
            <label>
              <ImagePlus size={16} />
              {reading ? '读取中…' : '添加图片'}
              <input
                type="file"
                accept={photoTypes.join(',')}
                multiple
                disabled={busy || reading}
                aria-label="添加 AI 素材"
                onChange={loadPhotos}
              />
            </label>
            {busy ? (
              <button aria-label="停止生成" className="send" onClick={cancel}>
                <Square size={15} />
              </button>
            ) : (
              <button
                className="send"
                disabled={!available || !prompt.trim() || reading}
                onClick={() => send()}
              >
                <ArrowUp size={15} />
                {pair || !direct ? '提交' : creating ? '生成' : '修改'}
              </button>
            )}
          </div>
        </div>
        <p className="ai-hint">助手可以读取要求、正文、图片名称和尺寸。原图仅留在本机。</p>
      </div>
      {modal === 'link' && (
        <Dialog title="连接外部 AI 助手" onClose={() => dialog('')} size="ai-dialog">
          <p>
            开启后，持有配对码的本机 MCP 客户端可以读写当前文章。关闭连接或离开文章后配对码失效。
          </p>
          {pair ? (
            <>
              <div className="pair-code">
                <code>{pair.code}</code>
                <button className="text-btn" onClick={() => copy('code', pair.code)}>
                  {copied === 'code' ? <Check /> : <Copy />}复制配对码
                </button>
              </div>
              <h3>首次连接</h3>
              <p>
                将下面的配置加入已有 AI
                助手并重新载入。在助手里告诉它配对码和修改要求，或回到画布提交要求，再点「复制给助手」。
              </p>
              <pre>{JSON.stringify({ mcpServers: { yuezhi: pair.config } }, null, 2)}</pre>
              <button
                className="text-btn"
                onClick={() =>
                  copy('config', JSON.stringify({ mcpServers: { yuezhi: pair.config } }, null, 2))
                }
              >
                {copied === 'config' ? '已复制配置' : '复制 MCP 配置'}
              </button>
              <button className="primary wide" onClick={() => dialog('')}>
                返回创作
              </button>
              <button className="secondary wide" onClick={unlink}>
                断开连接
              </button>
            </>
          ) : available ? (
            <button
              className="primary wide"
              onClick={async () => {
                if ((await link()) && starting) await send(true)
              }}
            >
              {starting ? '连接并提交要求' : '允许连接当前画布'}
            </button>
          ) : (
            <p>{offline}</p>
          )}
          {failure}
        </Dialog>
      )}
      {modal === 'json' && (
        <Dialog title="文章 JSON" onClose={() => dialog('')} size="ai-dialog">
          <p>复制结构只包含图片引用。跨设备继续编辑，请下载包含原图的项目文件。</p>
          <div className="project-tools">
            <button
              className="secondary"
              onClick={() => copy('json', JSON.stringify(structure(doc), null, 2))}
            >
              <Copy />
              {copied === 'json' ? '已复制' : '复制结构'}
            </button>
            <button className="secondary" onClick={() => downloadProject(doc)}>
              <Download />
              下载项目
            </button>
            <label className="secondary">
              <Upload />
              导入文件
              <input
                type="file"
                aria-label="导入项目"
                accept=".json"
                onChange={importFile}
                disabled={reading}
              />
            </label>
          </div>
          <details>
            <summary>查看创作协议与示例</summary>
            <pre>{guide}</pre>
          </details>
          <label className="field">
            粘贴文章或修改指令
            <textarea
              rows={6}
              value={json}
              placeholder={'{"version":1,"title":"新标题"}'}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <p>含 blocks 的指令会替换整篇内容，可以撤销。</p>
          {failure}
          <button
            className="primary wide"
            disabled={reading || !json.trim()}
            onClick={() => {
              try {
                accept(parseJSON(json))
              } catch (e) {
                report(reason(e))
              }
            }}
          >
            应用到画布
          </button>
        </Dialog>
      )}
    </div>
  )
}
