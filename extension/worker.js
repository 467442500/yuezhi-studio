import { discard, queued } from '../src/pluginQueue'
import { target } from './targets'
import { insertArticle } from './receiver'
import { connectEditor } from './direct'

// Keep long image transfers alive when the user dismisses the popup.
let running = false
const timer = 'clear-expired'
async function maintain() {
  if (!(await chrome.alarms.get(timer))) await chrome.alarms.create(timer, { periodInMinutes: 5 })
  await queued()
}
chrome.runtime.onInstalled.addListener(maintain)
chrome.runtime.onStartup.addListener(maintain)
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === timer) return queued()
})

async function exclusive(task) {
  if (running) return { error: '正在导入另一篇文章。' }
  running = true
  try {
    return await task()
  } finally {
    running = false
  }
}
chrome.runtime.onConnect.addListener((port) => connectEditor(port, exclusive))

async function send(message) {
  try {
    const job = await queued()
    if (!job || job.id !== message.id) return { error: '待导入文章已变化或过期，请重新打开插件。' }
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true })
    if (!tab || tab.id !== message.tab || target(tab.url) !== 'article')
      return { error: '请回到选择的图文编辑页，再次点击插件。' }
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'ISOLATED',
      func: insertArticle,
      args: [job, new URL(tab.url).origin, new URL(tab.url).pathname],
    })
    if (!result) return { error: '没有收到写入结果，请先检查当前图文。' }
    if (result.inserted) await discard(job.id)
    return result
  } catch {
    return { error: '无法确认写入结果，请先检查当前图文，勿重复导入。' }
  }
}
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.url !== chrome.runtime.getURL('extension/popup.html') || message?.kind !== 'insert')
    return
  exclusive(() => send(message)).then(reply)
  return true
})
