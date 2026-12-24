// Isolated content script for the editor only. The page can provide a structured
// article but cannot choose a destination or send a command to the worker.
;(() => {
  if (window !== window.top || !globalThis.chrome?.runtime?.id) return
  let intent = 0
  document.addEventListener(
    'click',
    (event) => {
      if (
        event.isTrusted &&
        event.target instanceof Element &&
        event.target.closest('button[data-yz-sync]')
      )
        intent = Date.now()
    },
    true,
  )
  document.addEventListener('yz:open-sync', (event) => {
    const host = event.target
    if (
      !intent ||
      Date.now() - intent > 120000 ||
      !(host instanceof HTMLElement) ||
      !host.matches('dialog[open] [data-yz-picker]') ||
      typeof event.detail !== 'string'
    )
      return
    intent = 0
    const packet = event.detail
    let port
    try {
      port = chrome.runtime.connect({ name: 'yuezhi:direct:2' })
    } catch {
      return
    }
    const root = host.attachShadow({ mode: 'closed' })
    host.dataset.connected = 'yes'
    const make = (tag, text = '', className = '') => {
      const node = document.createElement(tag)
      node.textContent = text
      node.className = className
      return node
    }
    // Labels stay inside the extension-owned view. No URL or draft text is
    // exposed to the webpage. Only genuine button activations can initiate a write.
    function button(text, fn, style = '') {
      const b = make('button', text, style)
      b.type = 'button'
      b.onclick = (e) => {
        if (e.isTrusted && !busy && host.isConnected) fn()
      }
      return b
    }
    const css = make(
      'style',
      `
      :host{display:block;line-height:1.5;color:#29263c;font-size:14px}
      *{box-sizing:border-box}
      header,.row,.actions{display:flex;gap:9px;align-items:center}
      header,.row{justify-content:space-between}
      header{margin:19px 0 9px}
      .row{border:1px solid #dedeea;border-radius:12px;padding:13px;flex-wrap:wrap;margin-bottom:9px}
      .label{min-width:130px;flex:1}
      strong{font-size:14px;overflow-wrap:anywhere}
      small{font-size:12px;color:#74748a;display:block;margin-top:4px}
      button{padding:6px 3px;border:0;color:#6048e8;cursor:pointer;font:inherit;font-size:13px;font-weight:600;background:none}
      button:hover{color:#3921bf}
      button:disabled{opacity:.55;cursor:default}
      .primary{background:#604af0;color:white;border-radius:8px;padding:8px 12px}
      .primary:hover{color:white;background:#5138d5}
      .occupied{color:#88510d;font-size:12px;background:#fff4e3;padding:5px 8px;border-radius:6px}
      .waiting,.error,.success{font-size:13px;padding:12px 14px;border-radius:9px;color:#565475;background:#f6f5fc;margin-top:10px}
      .error{background:#fff5e6;color:#91490e}
      .success{color:#0b6e4a;background:#ebf9f2}
    `,
    )
    const title = make('strong', '选择公众号图文页')
    const bar = make('header')
    const rows = make('div')
    const notice = make('div')
    notice.setAttribute('role', 'status')
    bar.append(
      title,
      button('刷新列表', () => list()),
    )
    root.append(css, bar, rows, notice)
    let busy = false,
      done = false,
      closed = false,
      sending = false
    function status(text, cls = 'waiting') {
      notice.className = text ? cls : ''
      notice.textContent = text
    }
    function lock(value) {
      busy = value
      root.querySelectorAll('button').forEach((el) => (el.disabled = value))
    }
    function disconnected() {
      if (closed || done) return
      stop()
      lock(true)
      status(
        sending
          ? '连接已中断。请先检查目标图文，避免重复同步。'
          : '插件连接已断开，请关闭窗口后重新点「插件同步」。',
        'error',
      )
    }
    function post(data) {
      try {
        port.postMessage(data)
      } catch {
        disconnected()
      }
    }
    function list() {
      lock(true)
      rows.replaceChildren()
      status('正在查找同一浏览器里的公众号图文页…')
      post({ kind: 'list' })
    }
    function open(page, send) {
      lock(true)
      sending = send
      status(send ? '正在同步整篇文章，请留在目标图文页。可在页面右下角停止。' : '正在切换标签页…')
      post({ kind: send ? 'sync' : 'view', key: page.key, ...(send ? { packet } : {}) })
    }
    function show(pages) {
      title.textContent = '选择公众号图文页' + (pages.length ? '（' + pages.length + '）' : '')
      rows.replaceChildren()
      for (const page of pages) {
        const row = make('div', '', 'row')
        const label = make('div', '', 'label')
        label.append(
          make('strong', page.label || '公众号图文编辑页'),
          make('small', page.window + ' · 第 ' + page.position + ' 个标签页'),
        )
        const actions = make('div', '', 'actions')
        actions.append(button('查看', () => open(page, false)))
        if (page.occupied) actions.append(make('span', '已有正文', 'occupied'))
        else actions.append(button('同步到此页', () => open(page, true), 'primary'))
        row.append(label, actions)
        rows.append(row)
      }
      if (!pages.length)
        status(
          '没有找到图文编辑页。请在同一浏览器登录公众号，新建一篇空白文章，再刷新列表。如已打开，请检查插件是否获准访问公众号站点。',
        )
      else if (pages.every((page) => page.occupied))
        status('这些页面已有正文。请新建空白图文，再刷新列表。')
      else status('请先核对公众号。点击「同步到此页」会立即写入所选空白图文，微信可能自动保存。')
    }
    const timer = setInterval(() => {
      if (!host.isConnected) stop()
      else post({ kind: 'ping' })
    }, 20000)
    function stop() {
      if (closed) return
      closed = true
      clearInterval(timer)
      port.disconnect()
    }
    host.addEventListener('yz:close-sync', stop, { once: true })
    port.onDisconnect.addListener(disconnected)
    port.onMessage.addListener((result) => {
      if (closed) return
      lock(false)
      sending = false
      if (result.kind === 'pages') return show(result.pages)
      if (result.viewed) return status('确认公众号后，返回这里选择「同步到此页」。')
      if (result.inserted) {
        done = true
        bar.remove()
        rows.replaceChildren()
        status(
          result.error || result.warning || result.message,
          result.error || result.warning ? 'error' : 'success',
        )
        stop()
      } else status(result.error || '请刷新列表后重试。', 'error')
    })
    list()
  })
})()
