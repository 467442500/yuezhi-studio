// This function is serialized by chrome.scripting. It is self-contained, runs
// in the isolated world, and interacts only with the visible article form.
export async function insertArticle(job, origin, path) {
  const validPage = () =>
    location.origin === origin && location.pathname === path && window === window.top
  if (!validPage() || (job && job.until <= Date.now()))
    return { error: '目标页面已变化或文章已过期。' }
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const visible = (e) =>
    e.isConnected && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden'
  const editable = '[contenteditable="true"]'
  const clean = (s) => s.replace(/[\s\u200b\ufeff]/g, '')
  const unique = (nodes) => (nodes.length === 1 ? nodes[0] : null)
  function field(names) {
    for (const name of names) {
      const fields = [...document.querySelectorAll(name)]
        .flatMap((el) =>
          el.matches('input,textarea,' + editable)
            ? [el]
            : Array.from(el.querySelectorAll('textarea,input,' + editable)),
        )
        .filter(
          (el) =>
            visible(el) &&
            !el.readOnly &&
            !el.disabled &&
            (el.localName !== 'input' || el.type === 'text'),
        )
      if (fields.length) return unique(fields)
    }
  }
  const title = field([
    '#title',
    '#js_title',
    '#js_title_editor',
    '.appmsg_title',
    '.appmsg-edit-title',
    'textarea[placeholder*="标题"]',
    'input[placeholder*="标题"]',
    '[contenteditable][data-placeholder*="标题"]',
  ])
  const author = field([
    '#author',
    '#js_author',
    'input[placeholder*="作者"]',
    'input[placeholder*="署名"]',
  ])
  function findEditor() {
    for (const query of [
      '#js_editor .ProseMirror',
      '#ueditor_0 .ProseMirror',
      '#js_editor[contenteditable="true"]',
      '#js_editor [contenteditable="true"]',
      '.ProseMirror[contenteditable="true"]',
    ]) {
      const nodes = [...document.querySelectorAll(query)].filter(
        (el) =>
          el.isContentEditable &&
          visible(el) &&
          el !== title &&
          el !== author &&
          !el.closest(
            '#title,#js_title,#js_title_editor,.appmsg_title,.appmsg-edit-title,#author,#js_author',
          ) &&
          !el.parentElement?.isContentEditable &&
          !/标题|作者|摘要/.test(
            [el.ariaLabel, el.dataset.placeholder, el.getAttribute('placeholder')].join(' '),
          ),
      )
      if (nodes.length) return unique(nodes)
    }
    const frame = unique([...document.querySelectorAll('iframe[id^="ueditor_"]')].filter(visible))
    const body = frame?.contentDocument?.body
    if (body?.isContentEditable) return body
  }
  const editor = findEditor()
  if (!editor) return { error: '未识别到唯一的图文正文区。请打开新建文章页面，等加载完成再试。' }
  if (document.getElementById('yz-transfer-status')?.dataset.busy === 'true')
    return { error: '已有文章正在导入。' }
  const doc = editor.ownerDocument
  const images = () => [...editor.querySelectorAll('img')]
  const empty = () =>
    !clean(editor.textContent) &&
    !editor.querySelector(
      ':not(p,section,span,br,div,img),[contenteditable="false"],[style*="background-image"],[data-mpvid],[style*="url("]',
    )
  // A null job is read-only discovery. Never return draft text, field values or account data.
  if (!job) return { state: empty() && !images().length ? 'empty' : 'occupied' }
  if (!empty() || images().length)
    return { error: '正文已有内容，未做修改。请在新建的空白图文中导入。' }
  const existingTitle = title && ('value' in title ? title.value : title.textContent).trim()
  if (existingTitle && existingTitle !== job.title)
    return { error: '当前图文已填写其他标题。请新建一篇空白图文。' }
  const template = doc.createElement('template')
  template.innerHTML = job.html
  const fragment = template.content
  const expectedText = clean(fragment.textContent)
  const links = [...fragment.querySelectorAll('img,image')].map((el) => {
    const attr = el.localName === 'img' ? 'src' : 'href'
    return { el, attr, source: el.getAttribute(attr) || '' }
  })
  const hosted = (s) => /^https?:\/\/mmbiz\.qpic\.cn\/[^\s<>"']+$/.test(s)
  const hostedImage = (el) =>
    ['data-src', 'src'].map((attr) => el.getAttribute(attr) || '').find(hosted)
  function stats(root) {
    const nodes = [...root.querySelectorAll('animate,animateTransform,set')]
    return [
      ['SVG 图形', root.querySelectorAll('svg').length],
      ['点击触发', nodes.filter((n) => n.getAttribute('begin')?.includes('click')).length],
      ['循环动画', nodes.filter((n) => n.getAttribute('repeatCount') === 'indefinite').length],
      [
        '滑动相册',
        [...root.querySelectorAll('section,div')].filter((n) =>
          ['scroll', 'auto'].includes(n.style.overflowX),
        ).length,
      ],
      [
        '图片',
        [...root.querySelectorAll('img,image')].filter((n) =>
          ['data-src', 'src', 'href', 'xlink:href'].some((key) => n.getAttribute(key)),
        ).length,
      ],
    ]
  }
  const before = stats(fragment)
  const panel = document.createElement('aside')
  document.querySelector('aside#yz-transfer-status[data-busy="false"]')?.remove()
  panel.id = 'yz-transfer-status'
  panel.dataset.busy = 'true'
  panel.style.cssText =
    'position:fixed;bottom:24px;right:24px;z-index:2147483600;background:#fff;color:#27243c;font:14px/1.65 sans-serif;width:315px;max-width:80vw;padding:17px;border:1px solid #e4e0fa;box-shadow:0 8px 32px #1e14342a;border-radius:14px'
  const label = document.createElement('strong')
  label.textContent = '跃纸 · 正在导入'
  const note = document.createElement('div')
  note.setAttribute('role', 'status')
  const control = document.createElement('button')
  control.type = 'button'
  control.textContent = '停止'
  control.style.cssText =
    'color:#6041d6;background:white;font-size:13px;border:0;cursor:pointer;padding:6px 0'
  const manual = document.createElement('button')
  manual.type = 'button'
  manual.hidden = true
  manual.style.cssText =
    'margin-right:12px;color:white;background:#614bf2;border:0;border-radius:6px;cursor:pointer;padding:6px 10px'
  panel.append(label, note, manual, control)
  document.body.append(panel)
  let interrupted = false
  let inserted = false
  let awaitingPaste = false
  let outcome
  const stop = () => {
    interrupted = true
  }
  const protect = (e) => {
    if (!e.isTrusted) return
    if (awaitingPaste) {
      if (
        e.type === 'keydown' &&
        (e.key === 'Meta' ||
          e.key === 'Control' ||
          ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v'))
      )
        return
      if (
        e.type === 'paste' &&
        e.clipboardData?.files.length === 1 &&
        e.clipboardData.files[0].type.startsWith('image/')
      )
        return
      if (e.type === 'beforeinput' && e.inputType === 'insertFromPaste') return
    }
    stop()
  }
  const changes = ['keydown', 'beforeinput', 'paste', 'drop', 'cut']
  for (const type of changes) editor.addEventListener(type, protect, true)
  control.onclick = stop
  function check() {
    if (
      interrupted ||
      !validPage() ||
      !editor.isConnected ||
      !visible(editor) ||
      findEditor() !== editor
    )
      throw Error('导入已停止。请检查当前图文，已送入编辑区的图片可能仍会保留。')
    if (!empty()) throw Error('正文在导入期间改变，已停止写入。')
  }
  function focusEnd() {
    editor.focus({ preventScroll: true })
    const range = doc.createRange()
    range.selectNodeContents(editor)
    range.collapse(false)
    const selection = doc.getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
  }
  function fill(el, value, name) {
    if (!value) return ''
    if (!el || !visible(el)) return '请另填' + name
    const read = () => ('value' in el ? el.value : el.textContent).trim()
    if (read()) return read() === value ? '' : '已保留原' + name
    if (el.maxLength > 0 && value.length > el.maxLength) return name + '过长，请另填'
    if (el.isContentEditable) el.textContent = value
    else {
      const native = el.localName === 'textarea' ? HTMLTextAreaElement : HTMLInputElement
      Object.getOwnPropertyDescriptor(native.prototype, 'value').set.call(el, value)
    }
    el.dispatchEvent(
      new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }),
    )
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return read() === value ? '' : '请检查' + name
  }
  const uploaded = []
  const inOrder = () => uploaded.every((url, i) => images()[i] && hostedImage(images()[i]) === url)
  async function png(file) {
    if (file.type === 'image/png') return file
    const bmp = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = bmp.width
    canvas.height = bmp.height
    canvas.getContext('2d').drawImage(bmp, 0, 0)
    bmp.close()
    return new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject()), 'image/png'),
    )
  }
  try {
    // Deliver one file at a time via the editor's image-paste handler. Wait
    // for a real hosted URL in the form before substituting anything in SVG.
    for (const [index, src] of job.photos.entries()) {
      check()
      if (images().length !== index || !inOrder())
        throw Error('图片顺序有变化，为避免配错图，已停止。')
      const number = index + 1
      note.textContent =
        '正在处理图片 ' + number + ' / ' + job.photos.length + '，请保持当前页面打开。'
      const [head, data] = src.split(',')
      const mime = head.includes('png') ? 'image/png' : 'image/jpeg'
      const file = new File(
        [Uint8Array.from(atob(data), (c) => c.charCodeAt(0))],
        'yuezhi-' + number + (mime === 'image/png' ? '.png' : '.jpg'),
        { type: mime },
      )
      const transfer = new DataTransfer()
      transfer.items.add(file)
      focusEnd()
      editor.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }),
      )
      const start = Date.now()
      let url
      while (Date.now() - start < (manual.hidden && !awaitingPaste ? 30000 : 90000)) {
        await wait(200)
        check()
        const current = images()
        if (current.length > number || !inOrder())
          throw Error('配图位置有变化，已停止。请重新准备空白图文。')
        url = current[index] && hostedImage(current[index])
        if (url) break
        if (!current[index] && Date.now() - start > 3000 && manual.hidden && !awaitingPaste) {
          note.textContent =
            '第 ' +
            number +
            ' 张还未被接收。若正文中还没有这张图，可复制本张后在正文区按 ⌘V 或 Ctrl+V，插件会继续。'
          manual.textContent = '复制第 ' + number + ' 张图片'
          manual.hidden = false
          manual.onclick = async () => {
            if (images()[index]) return
            manual.disabled = true
            try {
              await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(file) })])
              if (images()[index] || interrupted || panel.dataset.busy !== 'true') return
              awaitingPaste = true
              manual.hidden = true
              focusEnd()
              note.textContent =
                '第 ' + number + ' 张已复制，请在正文区按 ⌘V 或 Ctrl+V，等待图片上传。'
            } catch {
              note.textContent = '图片复制失败，可停止后在跃纸补齐微信图片地址再试。'
            } finally {
              manual.disabled = false
            }
          }
        }
      }
      awaitingPaste = false
      manual.hidden = true
      manual.onclick = null
      if (!url)
        throw Error(
          '第 ' +
            number +
            ' 张图片未得到微信地址，已停止。请在跃纸「导出整篇」中补齐微信图片地址，再到空白图文重试。',
        )
      uploaded.push(url)
    }
    check()
    if (images().length !== uploaded.length || !inOrder()) throw Error('正文发生变化，已停止写入。')
    for (const { el, attr, source } of links) {
      const match = /^yz-upload:(\d+)$/.exec(source)
      const url = match ? uploaded[Number(match[1])] : source
      if (!url || !hosted(url)) throw Error('缺少微信配图地址，未写入互动正文。')
      el.setAttribute(attr, url.replace(/^http:/, 'https:'))
    }
    note.textContent = '正在写入整篇互动正文…'
    // Avoid a second HTML clipboard conversion. Only our typed renderer created
    // this fragment, and the originally empty editor contains our own images.
    editor.replaceChildren(fragment)
    inserted = true
    editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }))
    await wait(400)
    if (!validPage() || findEditor() !== editor || interrupted)
      throw Error('编辑页已改变，请核对正文、标题和署名。')
    if (!editor.querySelector('img,svg,hr,[style*="border-top"]') && !clean(editor.textContent))
      throw Error('编辑器未保留正文，请检查页面并重新准备文章。')
    const problems = [fill(title, job.title, '标题'), fill(author, job.author, '署名')].filter(
      Boolean,
    )
    await wait(650)
    if (!validPage() || findEditor() !== editor) throw Error('编辑区发生变化，请先检查当前图文。')
    const after = stats(editor)
    for (const [i, [name, count]] of before.entries())
      if (after[i][1] < count) problems.push(name + ' ' + after[i][1] + '/' + count)
    if (!clean(editor.textContent).includes(expectedText)) problems.push('正文文字有变化')
    if (problems.length)
      outcome = { inserted: true, warning: problems.join('，') + '。请在微信预览中检查。' }
    else outcome = { inserted: true, message: '已写入当前图文。请核对内容、选择封面并用手机预览。' }
  } catch (e) {
    outcome = {
      inserted,
      error:
        e instanceof Error && e.constructor === Error
          ? e.message
          : '编辑器未能完成导入，请先检查当前图文。',
    }
  } finally {
    for (const type of changes) editor.removeEventListener(type, protect, true)
    control.onclick = () => panel.remove()
    control.textContent = '关闭'
    manual.remove()
    panel.dataset.busy = 'false'
    label.textContent = '跃纸 · 请核对当前图文'
    note.textContent = outcome?.error || outcome?.warning || outcome?.message || '请检查当前图文。'
  }
  return outcome
}
