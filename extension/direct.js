import { articleOrigin, target } from './targets'
import { insertArticle } from './receiver'
import { renderTransfer } from '../src/pluginTransfer'

// Only our own top-level editor or its manifest-declared isolated script can
// open this channel. Never take browser IDs, URLs or HTML from the webpage.
function allowed(sender) {
  if (!sender?.tab || sender.id !== chrome.runtime.id || sender.frameId !== 0 || !sender.url)
    return false
  const url = new URL(sender.url)
  if (url.protocol === 'chrome-extension:')
    return url.host === chrome.runtime.id && url.pathname === '/index.html'
  if (url.origin === articleOrigin && target(url.href) === 'article') return false
  return chrome.runtime.getManifest().content_scripts[0].matches.some((pattern) => {
    if (url.protocol === 'file:')
      return (
        pattern.startsWith('file:///*/') && url.pathname.endsWith(pattern.slice('file:///*'.length))
      )
    if (pattern.startsWith('file:')) return false
    const host = new URL(pattern)
    return (
      url.protocol === host.protocol &&
      url.hostname === host.hostname &&
      (!url.port || url.protocol === 'http:')
    )
  })
}

async function inspect(tab) {
  if (!tab.id || tab.discarded || target(tab.url) !== 'article' || tab.status !== 'complete') return
  try {
    const path = new URL(tab.url).pathname
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: insertArticle,
      args: [null, articleOrigin, path],
    })
    if (!frame?.documentId || !['empty', 'occupied'].includes(frame.result?.state)) return
    return {
      tabId: tab.id,
      windowId: tab.windowId,
      position: tab.index + 1,
      documentId: frame.documentId,
      path,
      occupied: frame.result.state === 'occupied',
      label:
        tab.title && !/https?:|token=|[?&#]/i.test(tab.title)
          ? tab.title.slice(0, 48)
          : '公众号图文编辑页',
    }
  } catch {
    // A tab can close or navigate while the list is being collected.
  }
}
async function discover(sender) {
  const host = new URL(articleOrigin)
  const tabs = await chrome.tabs.query({
    url: host.protocol + '//' + host.hostname + '/cgi-bin/appmsg*',
  })
  const results = await Promise.all(
    tabs.filter((t) => t.incognito === sender.tab.incognito).map(inspect),
  )
  return results.filter(Boolean)
}
const stale = '目标标签页已关闭、刷新或跳转。请刷新列表后重新选择。'

async function useTarget(entry, job) {
  // Pin to the exact document, even when another tab has the same title.
  const tab = await chrome.tabs.get(entry.tabId)
  if (
    target(tab.url) !== 'article' ||
    tab.status !== 'complete' ||
    tab.windowId !== entry.windowId ||
    new URL(tab.url).pathname !== entry.path
  )
    return { error: stale }
  const destination = { tabId: entry.tabId, documentIds: [entry.documentId] }
  const apply = async (data) => {
    const [frame] = await chrome.scripting.executeScript({
      target: destination,
      world: 'ISOLATED',
      func: insertArticle,
      args: [data, articleOrigin, entry.path],
    })
    return frame?.result
  }
  const check = await apply(null)
  if (!check?.state) return { error: stale }
  if (job && check.state !== 'empty')
    return { error: '正文已有内容，未做修改。请刷新后选择空白图文。' }
  await chrome.windows.update(tab.windowId, { focused: true })
  await chrome.tabs.update(tab.id, { active: true })
  if (!job) return { viewed: true }
  const result = await apply(job)
  return result || { error: '没有收到写入结果，请先核对目标图文。' }
}

export function connectEditor(port, exclusive) {
  if (port.name !== 'yuezhi:direct:2' || !allowed(port.sender)) {
    port.disconnect()
    return
  }
  // Keep choices private to the requesting editor tab and this particular list.
  let options = new Map()
  let busy = false,
    closed = false
  const emit = (message) => {
    if (!closed) port.postMessage(message)
  }
  port.onDisconnect.addListener(() => {
    closed = true
    options.clear()
  })
  port.onMessage.addListener(async (message) => {
    if (busy || message?.kind === 'ping') return
    busy = true
    try {
      if (message?.kind === 'list') {
        const pages = await discover(port.sender)
        const windows = [...new Set(pages.map((p) => p.windowId))]
        options = new Map(pages.map((p) => [crypto.randomUUID(), p]))
        emit({
          kind: 'pages',
          pages: [...options].map(([key, p]) => ({
            key,
            label: p.label,
            occupied: p.occupied,
            window:
              p.windowId === port.sender.tab.windowId
                ? '当前窗口'
                : '窗口 ' + (windows.indexOf(p.windowId) + 1),
            position: p.position,
          })),
        })
        return
      }
      const entry = options.get(message?.key)
      if (!entry) return emit({ error: stale })
      if (message.kind === 'view') return emit(await useTarget(entry, null))
      if (message.kind !== 'sync' || entry.occupied) return emit({ error: '请选择空白图文。' })
      let data
      try {
        data = renderTransfer(JSON.parse(message.packet))
      } catch {
        return emit({ error: '文章未通过结构或配图检查，请回到画布检查原稿。' })
      }
      if (closed) return
      const result = await exclusive(() =>
        useTarget(entry, { ...data, until: Date.now() + 60_000 }),
      )
      if (result.inserted) options.clear()
      emit(result)
    } catch {
      emit({
        error:
          message?.kind === 'list'
            ? '无法获取编辑页，请检查插件对公众号站点的访问权限。'
            : stale + ' 如曾开始导入，请先核对图文。',
      })
    } finally {
      busy = false
    }
  })
}
