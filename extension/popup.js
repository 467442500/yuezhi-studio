import { stage, queued, discard } from '../src/pluginQueue'
import { renderTransfer } from '../src/pluginTransfer'
import { target } from './targets'

const el = (id) => document.getElementById(id)
const button = el('primary')
const status = el('result')
const start = (hash) => chrome.tabs.create({ url: chrome.runtime.getURL('index.html' + hash) })
el('open').onclick = () => start('#works')
el('example').onclick = () => start('#paste-demo')
function explain(heading, hint) {
  el('heading').textContent = heading
  el('hint').textContent = hint
}
function notify(message, warning = false) {
  status.className = warning ? 'warning' : ''
  status.textContent = message
}
function action(label, fn) {
  button.textContent = label
  button.hidden = false
  button.onclick = async () => {
    button.disabled = el('clear').disabled = true
    try {
      await fn()
    } catch {
      notify('请确认当前标签页仍在打开。若使用离线 HTML，请在扩展详情中允许访问文件网址。', true)
    } finally {
      button.disabled = el('clear').disabled = false
    }
  }
}
function showArticle(job) {
  el('article').hidden = false
  el('title').textContent = job.title
  el('info').textContent =
    job.slots +
    ' 个配图位置 · 待处理 ' +
    job.photos.length +
    ' 张 · ' +
    Math.ceil((job.until - Date.now()) / 60000) +
    ' 分钟内有效'
  el('clear').onclick = async () => {
    await discard(job.id)
    location.reload()
  }
}
async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const site = target(tab?.url)
  const job = await queued()
  if (job) showArticle(job)
  if (site === 'local') {
    explain(
      '请在跃纸中选择目标页',
      '先打开公众号空白图文，再回到跃纸点「插件同步」，直接选择目标页。旧版编辑器可使用下方的手动接收。',
    )
    action('接收这篇文章', async () => {
      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'ISOLATED',
        func: () => document.querySelector('dialog[open] #yz-transfer-v1')?.textContent || '',
      })
      if (!result) return notify('请先在新版跃纸中点击「插件同步」，并保持窗口打开。', true)
      try {
        const next = await stage(renderTransfer(JSON.parse(result)))
        showArticle(next)
        button.hidden = true
        explain(
          '已接收整篇文章',
          '请切换到同一浏览器中的公众号空白图文，在目标标签页再次点击跃纸插件。',
        )
        notify('')
      } catch {
        notify('文章未通过结构或图片检查，请重新在跃纸中准备。', true)
      }
    })
    return
  }
  if (!job) {
    explain(
      '先选一篇文章',
      '先在同一浏览器打开公众号空白图文。回到跃纸，点「插件同步」，在列表中选择「同步到此页」。',
    )
    return
  }
  if (site !== 'article') {
    explain(
      '请切到公众号图文编辑页',
      '在同一浏览器里登录公众号，新建一篇空白图文。在要接收文章的标签页点击本插件。',
    )
    return
  }
  explain(
    '导入到这个标签页',
    '确认当前公众号无误。会将配图交给编辑器处理，填入空白标题、署名和互动正文。微信可能自动保存，插件不会发布。',
  )
  action('导入到当前图文', async () => {
    notify('正在导入，请留在当前编辑页。')
    const result = await chrome.runtime.sendMessage({ kind: 'insert', id: job.id, tab: tab.id })
    if (result.inserted) {
      button.hidden = true
      el('article').hidden = true
      explain(
        result.warning ? '请检查导入结果' : '已写入编辑区',
        '核对封面、标题和署名，保存后用手机预览。',
      )
    }
    notify(result.error || result.warning || result.message, !!(result.error || result.warning))
  })
}
init().catch(() => notify('请关闭后重新打开插件。', true))
