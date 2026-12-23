import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { generate } from './model.mjs'
import { createWechat } from './wechat.mjs'
import { applyPlan, reason, structure } from '../src/ai/protocol.ts'
import { createArticle } from '../src/article.ts'

const mcpFile = fileURLToPath(new URL('./mcp.mjs', import.meta.url))
const error = (message) => ({ error: message })
async function body(req) {
  const chunks = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > 1500000) throw Error('请求过大，请分段修改。')
    chunks.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw Error('请求格式有误。')
  }
}

// The browser owns the document. Each explicit connection pairs a single tab
// with local clients. The server only relays requests while that tab is polling.
export function bridge(env) {
  const wechat = createWechat(env)
  const sessions = new Map()
  const drafts = new Map()
  let busy = false
  function drop(code) {
    const s = sessions.get(code)
    if (!s) return
    sessions.delete(code)
    clearTimeout(s.expiry)
    s.wake?.()
    s.job?.finish(error('画布连接已关闭，请重新连接。'))
  }
  function refresh(s) {
    clearTimeout(s.expiry)
    s.expiry = setTimeout(() => drop(s.code), 50000)
    s.expiry.unref()
  }
  async function relay(route, data, port, signal) {
    if (route === 'link') {
      const code = randomBytes(8).toString('hex').toUpperCase()
      const s = { code, secret: randomUUID() }
      sessions.set(code, s)
      refresh(s)
      return {
        code,
        secret: s.secret,
        config: { command: process.execPath, args: [mcpFile, String(port)] },
      }
    }
    if (route === 'call' && data.action === 'create') {
      const token = randomUUID()
      const { doc } = applyPlan(createArticle(), data.plan, [], 'replace')
      if (drafts.size >= 40) throw Error('等待打开的草稿过多，请稍后再试。')
      drafts.set(token, structure(doc))
      setTimeout(() => drafts.delete(token), 30 * 60 * 1000).unref()
      return {
        url: 'http://127.0.0.1:' + port + '/#receive/' + token,
        title: doc.title,
        expiresInMinutes: 30,
      }
    }
    if (route === 'receive') {
      const plan = drafts.get(data.token)
      if (!plan) throw Error('这份草稿已过期或已被打开，请到「我的作品」查看。')
      drafts.delete(data.token)
      return { plan }
    }
    const s = sessions.get(data.code)
    if (!s) throw Error('配对码已失效，请在跃纸的 AI 创作面板重新连接。')
    if (route === 'call') {
      if (!['read', 'apply'].includes(data.action)) throw Error('未知操作。')
      if (s.job) throw Error('画布正在响应另一个操作，请稍后重试。')
      const request = {
        requestId: randomUUID(),
        action: data.action,
        revision: data.revision,
        plan: data.plan,
        turnId: data.turnId,
      }
      return new Promise((resolve) => {
        const timer = setTimeout(() => finish(error('画布响应超时，请重新读取确认结果。')), 20000)
        function finish(value) {
          if (s.job?.request !== request) return
          clearTimeout(timer)
          s.job = undefined
          resolve(value)
        }
        s.job = { request, finish, delivered: false }
        s.wake?.()
      })
    }
    if (data.secret !== s.secret) throw Error('画布连接不匹配。')
    if (route === 'unlink') {
      drop(s.code)
      return {}
    }
    refresh(s)
    if (route === 'reply') {
      if (s.job?.request.requestId === data.requestId) s.job.finish(data.result)
      return {}
    }
    if (route !== 'poll') throw Error('未知操作。')
    if (!s.job || s.job.delivered)
      await new Promise((resolve) => {
        const timer = setTimeout(done, 12000)
        function done() {
          clearTimeout(timer)
          signal.removeEventListener('abort', done)
          if (s.wake === done) s.wake = undefined
          resolve()
        }
        s.wake?.()
        s.wake = done
        signal.addEventListener('abort', done, { once: true })
      })
    if (!s.job || s.job.delivered || signal.aborted) return {}
    s.job.delivered = true
    return s.job.request
  }
  return async function handler(req, res, next) {
    if (!req.url.startsWith('/__yuezhi/')) return next()
    const route = req.url.slice('/__yuezhi/'.length)
    const { host, origin } = req.headers
    const port = req.socket.localPort
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Type', 'application/json;charset=utf-8')
    const send = (obj) => {
      if (!res.destroyed) res.end(JSON.stringify(obj))
    }
    const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
    if (
      !local ||
      ![`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host) ||
      req.method !== 'POST' ||
      req.headers['x-yuezhi'] !== '1' ||
      (route === 'call' ? !!origin : origin !== 'http://' + host)
    ) {
      res.statusCode = 403
      return send(error('请从本机跃纸编辑器访问。'))
    }
    const controller = new AbortController()
    res.on('close', () => controller.abort())
    try {
      const data = await body(req)
      if (route.startsWith('wechat/')) {
        return send(await wechat(route.slice('wechat/'.length), data, controller.signal))
      }
      if (route === 'status') return send({ direct: !!env.YUEZHI_AI_URL })
      if (route !== 'write') return send(await relay(route, data, port, controller.signal))
      if (busy) throw Error('已有文章正在生成，请稍后再试。')
      busy = true
      const timeout = AbortSignal.timeout(150000)
      try {
        const content = await generate(data, env, AbortSignal.any([controller.signal, timeout]))
        send({ content })
      } catch (e) {
        if (timeout.aborted) throw Error('生成超时，建议缩短要求或分段修改。')
        throw e
      } finally {
        busy = false
      }
    } catch (e) {
      res.statusCode = 400
      send(error(reason(e)))
    }
  }
}
