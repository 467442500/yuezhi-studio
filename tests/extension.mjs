// A real MV3 extension in a disposable profile. Redirect the packaged path
// matcher ONLY in a throwaway test copy, and grant access only to our fixture.
// The account website is never opened, queried or used in this test.
import { cp, mkdtemp, writeFile, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { target } from '../extension/targets.js'

const dir = await mkdtemp(join(tmpdir(), 'yz-plugin-'))
const ext = join(dir, 'extension')
await cp('dist/extension', ext, { recursive: true })
const manifest = JSON.parse(await readFile(join(ext, 'manifest.json'), 'utf8'))
assert.equal(manifest.version, JSON.parse(await readFile('package.json', 'utf8')).version)
assert(manifest.content_scripts[0].matches.includes('file:///*/yuezhi-studio-v1.3.html'))
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'alarms'])
assert.deepEqual(manifest.host_permissions, ['https://mp.weixin.qq.com/*'])
assert(!manifest.externally_connectable)
assert(
  manifest.content_scripts.every((rule) =>
    rule.matches.every((url) => !url.includes('mp.weixin.qq.com') && !url.includes('://*')),
  ),
)
assert.equal(target('https://example.com/cgi-bin/appmsg'), '')
assert.equal(target('https://mp.weixin.qq.com/cgi-bin/appmsg'), 'article')
assert.equal(target('https://mp.weixin.qq.com/cgi-bin/home'), '')
const origin = 'http://127.0.0.1:5291'
const assets = join(ext, 'assets')
const path = join(
  assets,
  (await readdir(assets)).find((n) => n.startsWith('targets-')),
)
const script = (await readFile(path, 'utf8')).replace('https://mp.weixin.qq.com', origin)
assert(script.includes(origin))
await writeFile(path, script)
// Permit Playwright locators to observe the picker's controls only in this test copy.
const bridge = join(ext, 'bridge.js')
await writeFile(bridge, (await readFile(bridge, 'utf8')).replace(/mode:\s*'closed'/, "mode:'open'"))
await writeFile(
  join(ext, 'manifest.json'),
  JSON.stringify({ ...manifest, host_permissions: ['http://127.0.0.1/*'] }),
)
console.log('Extension test files', dir)
const ctx = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  headless: true,
  args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext],
  viewport: { width: 1360, height: 890 },
})
ctx.setDefaultTimeout(14000)
const errors = []
const fixture = String.raw`<!doctype html><meta charset=utf-8>
<style>#js_editor .ProseMirror{width:380px;min-height:250px}input{width:350px}</style>
<div id="js_title"><div class="ProseMirror" contenteditable="true"><br></div></div>
<input id="author">
<div id="js_editor"><div class="ProseMirror" contenteditable="true"><p><br></p></div></div>
<script>
const box=document.querySelector('#js_editor .ProseMirror')
window.received=[]
window.finalWrites=0
box.addEventListener('paste',e=>{
  if(location.hash==='#manual'&&!e.isTrusted&&received.length===0) return
  const file=e.clipboardData.files[0]
  if(!file)return
  e.preventDefault()
  window.received.push(file.size)
  const img=document.createElement('img')
  box.appendChild(img)
  if(location.hash!=='#reject') setTimeout(()=>{img.dataset.src='https://mmbiz.qpic.cn/example/'+received.length+'?a=1&b=2'},80)
})
box.addEventListener('input',()=>{
  window.finalWrites++
  if(location.hash==='#strip') box.querySelectorAll('animate,animateTransform,set').forEach(el=>el.remove())
})
</script>`
try {
  ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.protocol === 'chrome-extension:') return route.continue()
    if (url.origin === origin && url.pathname === '/cgi-bin/appmsg')
      return route.fulfill({ contentType: 'text/html', body: fixture })
    if (url.origin === origin && url.pathname === '/source')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><dialog open><div id="yz-transfer-v1" hidden></div></dialog>',
      })
    if (url.origin === origin && url.pathname === '/local')
      return route.fulfill({
        body: (await readFile(join(ext, 'index.html'), 'utf8')).replace(
          '<script src="/bridge.js"></script>',
          '',
        ),
        contentType: 'text/html; charset=utf-8',
      })
    if (
      url.origin === origin &&
      /^\/(?:assets\/[\w.-]+|album\/[\w-]+\.jpg|logo\.svg)$/.test(url.pathname)
    )
      return route.fulfill({ path: join(ext, url.pathname) })
    if (url.hostname === 'mmbiz.qpic.cn')
      return route.fulfill({ path: 'public/album/beach.jpg', contentType: 'image/jpeg' })
    if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 })
    errors.push(url.origin)
    return route.abort()
  })
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
  const root =
    new URL(worker.url()).origin === 'null'
      ? worker.url().split('/worker.js')[0]
      : new URL(worker.url()).origin
  const page = await ctx.newPage()
  const click = (page, name) => page.getByRole('button', { name, exact: true }).click()
  const stage = async (hash = 'paste-demo') => {
    await page.goto(root + '/index.html?case=' + Date.now() + '#' + hash)
    // An untrusted open must never discover tabs or send an article. Exercise
    // the older explicit toolbar fallback in that state.
    await page
      .locator('button[data-yz-sync]')
      .first()
      .evaluate((el) => el.click())
    const dialog = page.locator('dialog')
    await dialog.locator('.wx-account,[role="alert"]').waitFor()
    assert.match(await dialog.innerText(), /已准备好/)
    await dialog.locator('summary').click()
    await click(page, '暂存到插件')
    await dialog.getByText('撤回待导入文章').waitFor()
    await click(page, '关闭')
  }
  // Check the automatic path with no toolbar interaction. All three candidate
  // pages are fixtures, and we also keep unrelated tabs open.
  const entry = origin + '/cgi-bin/appmsg'
  const openSource = async (url) => {
    await page.goto(url)
    await page.bringToFront()
    await click(page, '插件同步')
    await page.locator('.wx-account').waitFor()
    const picker = page.locator('[data-yz-picker]')
    await picker.locator('[role=status]').waitFor({ timeout: 3000 })
    await page.waitForFunction(
      () =>
        !document.querySelector('[data-yz-picker]').shadowRoot?.querySelector('button')?.disabled,
    )
    return picker
  }
  const chooser = await openSource(origin + '/local#paste-demo')
  assert.match(await chooser.getByRole('status').innerText(), /没有找到/)
  const first = await ctx.newPage(),
    second = await ctx.newPage(),
    taken = await ctx.newPage()
  const visit = async (tab, name) => {
    await tab.goto(entry + '?example=' + encodeURIComponent(name))
    await tab.evaluate((value) => (document.title = value), name)
  }
  await visit(first, '编辑页 A')
  await visit(second, '编辑页 B')
  await visit(taken, '已有稿件')
  await taken.locator('#js_editor .ProseMirror').fill('保持这份原稿')
  await page.bringToFront()
  await click(page, '刷新列表')
  await chooser.getByText('已有正文').waitFor()
  assert.equal(await chooser.getByRole('button', { name: '同步到此页' }).count(), 2)
  await page.locator('dialog').screenshot({ path: join(dir, 'chooser.png') })
  const row = (name) => chooser.locator('.row').filter({ hasText: name })
  await row('编辑页 B')
    .getByRole('button', { name: '同步到此页' })
    .evaluate((el) => el.click())
  assert.equal(await second.evaluate(() => received.length), 0)
  await click(row('编辑页 A'), '查看')
  await chooser.getByText(/确认公众号后/).waitFor()
  assert.equal(await first.evaluate(() => received.length), 0)
  assert.equal(
    await worker.evaluate(
      async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0].title,
    ),
    '编辑页 A',
  )
  await page.bringToFront()
  await click(row('编辑页 B'), '同步到此页')
  await chooser.getByText(/已写入当前图文/).waitFor()
  assert.equal(await first.evaluate(() => finalWrites), 0)
  assert.equal(await taken.locator('#js_editor .ProseMirror').innerText(), '保持这份原稿')
  assert.equal(await second.evaluate(() => finalWrites), 1)
  assert.equal(await second.locator('#js_editor svg').count(), 11)
  assert.equal(await second.evaluate(() => received.length), 5)
  assert.equal(await second.locator('#js_title').innerText(), '跃纸 · 公众号粘贴检查')
  console.log(
    'OK web editor direct sync: no toolbar, empty state, 3 pages, only selected page receives all nine examples',
  )
  await second.close()
  await taken.close()
  const other = await openSource(root + '/index.html#ai-demo')
  await other.getByRole('button', { name: '同步到此页' }).waitFor()
  await visit(first, '编辑页 C')
  await page.bringToFront()
  await click(page, '同步到此页')
  await other.getByText(/刷新列表后重新选择/).waitFor()
  assert.equal(await first.evaluate(() => finalWrites), 0)
  await click(page, '刷新列表')
  await other.getByText('编辑页 C').waitFor()
  await first.locator('#js_editor .ProseMirror').fill('临时编辑')
  await page.bringToFront()
  await click(page, '同步到此页')
  await other.getByText(/正文已有内容/).waitFor()
  assert.equal(await first.locator('#js_editor .ProseMirror').innerText(), '临时编辑')
  await visit(first, '编辑页 D')
  await page.bringToFront()
  await click(page, '刷新列表')
  await other.getByText('编辑页 D').waitFor()
  await click(page, '同步到此页')
  await other.getByText(/已写入当前图文/).waitFor()
  assert.equal(await first.evaluate(() => finalWrites), 1)
  assert.match(await first.locator('#author').inputValue(), /毕业季/)
  await first.close()
  console.log(
    'OK bundled editor: tab navigation invalidation, late edit protection, refresh and direct sync',
  )
  await stage()
  const targetPage = await ctx.newPage()
  const dest = origin + '/cgi-bin/appmsg'
  const area = targetPage.locator('#js_editor .ProseMirror')
  const popup = async () => {
    await targetPage.bringToFront()
    const created = ctx.waitForEvent('page')
    await worker.evaluate(() =>
      chrome.tabs.create({ url: chrome.runtime.getURL('extension/popup.html'), active: false }),
    )
    const view = await created
    await view.waitForFunction(
      () =>
        document.getElementById('heading')?.textContent !== '准备同步' &&
        document.getElementById('heading'),
    )
    return view
  }
  await targetPage.goto(dest)
  await area.fill('这里有原稿')
  let view = await popup()
  console.log('Popup', await view.locator('main').innerText())
  await view.locator('body').screenshot({ path: join(dir, 'popup.png') })
  const send = async () => {
    // An inactive tab stands in for the toolbar popup during this headless test.
    await view.locator('#primary').evaluate((el) => el.click())
    await view.waitForFunction(() => !document.getElementById('primary').disabled)
    return view.locator('#result').innerText()
  }
  assert.match(await send(), /已有内容/)
  assert.equal(await area.innerText(), '这里有原稿')
  await view.close()
  await targetPage.goto(dest + '?new=1')
  view = await popup()
  const report = await send()
  console.log(report)
  assert.match(report, /已写入当前图文/)
  assert.equal(await targetPage.locator('#js_title').innerText(), '跃纸 · 公众号粘贴检查')
  assert.equal(await area.locator('svg').count(), 11)
  assert.equal(await area.locator('img,image').count(), 15)
  const html = await area.innerHTML()
  assert(!/yz-upload:|data:image|<details|<script/.test(html))
  assert(html.includes('begin="click"') && html.includes('检查结束'))
  assert.equal(await targetPage.evaluate(() => received.length), 5)
  assert(
    await targetPage.evaluate(
      () => received.every((size) => size > 0 && size < 1000000) && finalWrites === 1,
    ),
  )
  await area.locator('g[aria-label="拆开来信"] text').first().click()
  await area.locator('g[aria-label="点击揭晓答案"]').last().click()
  await targetPage.waitForTimeout(420)
  assert.equal(
    await area
      .locator('g[aria-label="点击揭晓答案"]')
      .last()
      .evaluate((g) => getComputedStyle(g).opacity),
    '0',
  )
  await view.close()
  view = await popup()
  assert(await view.locator('#article').isHidden())
  await view.close()
  console.log(
    'OK blank-page guard, five uploaded files, title, all nine interactive components, nested reveal, single-use queue',
  )
  await stage('ai-demo')
  await targetPage.goto(dest + '?strip=1#strip')
  view = await popup()
  assert.match(await send(), /点击触发/)
  assert.match(await targetPage.locator('#author').inputValue(), /毕业季/)
  await view.close()
  console.log('OK reported filtered animations; author set')
  await stage()
  await targetPage.goto(dest + '?reject=1#reject')
  view = await popup()
  const pending = send()
  await targetPage.getByRole('button', { name: '停止' }).click()
  assert.match(await pending, /停止/)
  assert.equal(await targetPage.evaluate(() => finalWrites), 0)
  await view.close()
  await targetPage.goto(origin + '/source')
  await targetPage
    .locator('#yz-transfer-v1')
    .evaluate(
      (el) =>
        (el.textContent = JSON.stringify({ format: 'yuezhi-sync-1', html: '<p>unexpected</p>' })),
    )
  view = await popup()
  assert.match(await send(), /未通过/)
  await view.locator('#clear').evaluate((el) => el.click())
  console.log('OK cancellation and invalid source rejection')
  await view.close()
  await targetPage.goto(origin + '/local#paste-demo')
  await targetPage
    .locator('button[data-yz-sync]')
    .first()
    .evaluate((el) => el.click())
  await targetPage.locator('#yz-transfer-v1').waitFor({ state: 'attached' })
  view = await popup()
  await send()
  assert.equal(await view.locator('#title').innerText(), '跃纸 · 公众号粘贴检查')
  assert.match(await view.locator('#info').innerText(), /5 张/)
  await view.close()
  await targetPage.goto(dest + '?manual=1#manual')
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  view = await popup()
  const manual = send()
  await targetPage.getByRole('button', { name: '复制第 1 张图片' }).click()
  await targetPage.getByText(/第 1 张已复制/).waitFor()
  await targetPage.keyboard.press('ControlOrMeta+v')
  assert.match(await manual, /已写入当前图文/)
  assert.equal(await area.locator('img,image').count(), 15)
  await view.close()
  console.log('OK local editor handoff, native file paste fallback, resumed import')
  assert.deepEqual(errors, [])
} finally {
  await ctx.close()
}
