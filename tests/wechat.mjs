import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright'

// Use the real Vite middleware with a synthetic account. Replace the transport,
// so neither credentials nor article content can go out to WeChat during tests.
const appid = 'wx1234567890abcdef'
const secret = 'test-only-local-credentials'
const token = 'mock-access-token'
process.env.YUEZHI_WECHAT_APPID = appid
process.env.YUEZHI_WECHAT_SECRET = secret
const calls = []
const drafts = []
const issues = []
let failCode = 0
let pictures = 0
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  try {
    assert.equal(url.origin, 'https://api.weixin.qq.com')
    assert.equal(init.method, 'POST')
    assert.equal(init.redirect, 'error')
    const route = url.pathname.slice('/cgi-bin/'.length)
    calls.push(route)
    if (route === 'stable_token') {
      assert.deepEqual(JSON.parse(init.body), {
        grant_type: 'client_credential',
        appid,
        secret,
        force_refresh: false,
      })
      if (failCode)
        return Response.json({ errcode: failCode, errmsg: 'invalid ip 192.0.2.1 ' + secret })
      return Response.json({ access_token: token, expires_in: 7200 })
    }
    assert.equal(url.searchParams.get('access_token'), token)
    if (route === 'media/uploadimg' || route === 'material/add_material') {
      const blob = init.body.get('media')
      assert(blob instanceof Blob && blob.size > 0 && blob.size < 1_000_000)
      assert(['image/jpeg', 'image/png'].includes(blob.type))
      if (route === 'media/uploadimg')
        return Response.json({ url: 'https://mmbiz.qpic.cn/example/' + ++pictures + '?x=1&y=2' })
      assert.equal(url.searchParams.get('type'), 'image')
      return Response.json({ media_id: 'cover123' })
    }
    assert(['draft/add', 'draft/update'].includes(route))
    if (failCode) return Response.json({ errcode: failCode, errmsg: 'test ' + token })
    const data = JSON.parse(init.body)
    drafts.push(data)
    return Response.json(
      route === 'draft/add' ? { media_id: 'draft' + drafts.length } : { errcode: 0, errmsg: 'ok' },
    )
  } catch (e) {
    issues.push(e.message)
    throw e
  }
}

const shots = await mkdtemp(join(tmpdir(), 'yuezhi-wechat-'))
console.log('WeChat test files', shots)
let server, browser
try {
  server = await preview({ preview: { host: '127.0.0.1', port: 5221 } })
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch()
  const p = await browser.newPage({ viewport: { width: 1360, height: 890 } })
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => issues.push(e.message))
  const responses = []
  p.on('response', (r) => {
    if (r.url().includes('/__yuezhi/wechat/')) responses.push(r.text())
  })
  await p.addInitScript(() => {
    window.copied = []
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        write: async (items) => {
          const data = await items[0].getType('text/html')
          window.copied.push(await data.text())
        },
      },
    })
  })
  const button = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const snap = (name) => p.screenshot({ path: join(shots, name + '.png'), animations: 'disabled' })
  const dialog = p.locator('.draft-dialog')
  const screenOk = async () => {
    assert(
      await p.evaluate(() =>
        [
          document.documentElement,
          document.querySelector('.edit-bar'),
          document.querySelector('dialog'),
        ].every((n) => !n || n.scrollWidth <= n.clientWidth + 1),
      ),
      'width overflow ' + p.viewportSize().width,
    )
  }
  await p.goto(url + '#ai-demo')
  await p.locator('.sheet').waitFor()
  for (const width of [
    320, 375, 381, 390, 420, 480, 536, 580, 730, 761, 820, 921, 980, 1051, 1360,
  ]) {
    await p.setViewportSize({ width, height: 890 })
    await screenOk()
  }
  await click('复制整篇到公众号')
  await p.getByText('已复制整篇正文', { exact: true }).waitFor()
  assert.equal(await p.locator('dialog').count(), 0)
  assert(
    await p.evaluate(() => {
      const [s] = window.copied
      return (
        window.copied.length === 1 &&
        s.includes('整理教室时') &&
        s.includes('animateTransform') &&
        !s.includes('<details>') &&
        s.includes('attributeName="height"') &&
        s.includes('再上一节课') &&
        s.includes('散场的时候') &&
        s.includes('data:image/jpeg') &&
        !s.includes('/album/')
      )
    }),
  )
  assert.equal(calls.length, 0)
  assert.equal(responses.length, 0)
  await snap('copy')
  assert.equal(await button('复制兼容版').count(), 0)
  assert.deepEqual(calls, [])
  await click('关闭复制提示')
  await p.route('**/__yuezhi/wechat/status', (route) => route.fulfill({ json: { appid: '' } }), {
    times: 1,
  })
  await click('同步草稿箱')
  await p.getByText('本机尚未配置公众号').waitFor()
  await snap('setup')
  assert.equal(await dialog.locator('input').count(), 0)
  await click('重新读取本机配置')
  await button('检查连接').waitFor()
  assert.equal(calls.length, 0)
  await snap('draft')
  failCode = 40164
  await click('检查连接')
  await dialog.getByText(/IP 白名单.*192.0.2.1/).waitFor()
  assert(!(await dialog.innerText()).includes(secret))
  failCode = 0
  await click('检查连接')
  await button('凭据有效').waitFor()
  await dialog.getByLabel('摘要').fill('我们的夏天')
  await dialog.getByLabel('文章标题').fill('太'.repeat(33))
  assert(await button('确认同步到草稿箱').isDisabled())
  await dialog.getByLabel('文章标题').fill('新标题')
  await click('确认同步到草稿箱')
  await p.getByText('已存入微信草稿箱', { exact: true }).waitFor()
  assert.equal(drafts.length, 1)
  const a = drafts[0].articles[0]
  assert.equal(a.title, '新标题')
  assert.equal(a.author, '毕业季 · 校园放映社')
  assert.equal(a.digest, '我们的夏天')
  assert.equal(a.thumb_media_id, 'cover123')
  assert(!/<details|<summary|position:absolute/.test(a.content))
  assert(a.content.includes('attributeName="height"') && a.content.includes('begin="click"'))
  assert(
    a.content.includes('animateTransform') &&
      a.content.includes('再上一节课') &&
      a.content.includes('散场的时候'),
  )
  assert(
    !a.content.includes('data:image') &&
      !a.content.includes('/album/') &&
      a.content.includes('https://mmbiz.qpic.cn/example/1?x=1&amp;y=2'),
  )
  assert.equal(pictures, 3)
  assert.deepEqual(calls, [
    'stable_token',
    'stable_token',
    'media/uploadimg',
    'media/uploadimg',
    'media/uploadimg',
    'material/add_material',
    'draft/add',
  ])
  await click('关闭')
  await click('导出整篇')
  await snap('export')
  await click('同步到公众号草稿箱')
  await button('确认更新上次草稿').waitFor()
  await dialog.getByLabel('正文形式').selectOption('static')
  await click('确认更新上次草稿')
  await p.getByText('已更新微信草稿').waitFor()
  assert.equal(drafts[1].media_id, 'draft1')
  assert.equal(drafts[1].index, 0)
  assert(
    !drafts[1].articles.content.includes('<svg') &&
      drafts[1].articles.content.includes('再上一节课'),
  )
  assert.equal(calls.filter((r) => r === 'material/add_material').length, 1)
  await click('关闭')
  await click('同步草稿箱')
  await dialog.getByLabel('同步方式').selectOption('create')
  failCode = 48001
  await click('确认同步到草稿箱')
  await dialog.getByText(/48001/).waitFor()
  assert(!(await dialog.innerText()).includes(token))
  assert.equal(drafts.length, 2)
  await click('关闭')
  failCode = 0
  await p.goto(url + '#new')
  await p.getByLabel('文章标题').fill('没有配图的文章')
  await click('文字')
  await p.getByLabel('段落文字').fill('这是一篇纯文字文章。')
  await click('同步草稿箱')
  await dialog.getByText('请选择或上传一张封面。').waitFor()
  assert(await button('确认同步到草稿箱').isDisabled())
  const webp = await p.evaluate(() => document.createElement('canvas').toDataURL('image/webp'))
  await p.getByLabel('上传封面').setInputFiles({
    name: 'cover.webp',
    mimeType: 'image/webp',
    buffer: Buffer.from(webp.split(',')[1], 'base64'),
  })
  await p.locator('.wx-cover img').waitFor()
  await p.setViewportSize({ width: 375, height: 790 })
  await screenOk()
  await snap('mobile')
  await click('确认同步到草稿箱')
  await p.getByText('已存入微信草稿箱', { exact: true }).waitFor()
  assert.equal(drafts[2].articles[0].title, '没有配图的文章')
  await click('关闭')
  const visibleData =
    (await Promise.all(responses)).join('') + (await p.evaluate(() => JSON.stringify(localStorage)))
  assert(!visibleData.includes(token) && !visibleData.includes(secret))
  await p.setViewportSize({ width: 1280, height: 850 })
  await p.goto(url + '#new')
  await p.getByLabel('文章标题').fill('重复照片')
  await click('图片')
  const largePhoto = Buffer.concat([await readFile('public/album/lake.jpg')], 1_000_000)
  await p
    .locator('.single-photo input[type=file]')
    .setInputFiles({ name: 'large.jpg', mimeType: 'image/jpeg', buffer: largePhoto })
  await p
    .getByText(/原图 ·/)
    .first()
    .waitFor()
  await click('复制组件')
  const countBefore = pictures
  await click('复制整篇到公众号')
  await p.getByText('已复制整篇正文', { exact: true }).waitFor()
  const sizes = await p.evaluate(() =>
    Array.from(
      window.copied.at(-1).matchAll(/src="data:image\/jpeg;base64,([^"]+)"/g),
      (m) => atob(m[1]).length,
    ),
  )
  assert.equal(sizes.length, 2)
  assert(sizes.every((size) => size > 0 && size < 1_000_000))
  await click('关闭复制提示')
  await click('同步草稿箱')
  await click('确认同步到草稿箱')
  await p.getByText('已存入微信草稿箱', { exact: true }).waitFor()
  assert.equal(pictures - countBefore, 1)
  assert.equal(drafts[3].articles[0].content.match(/<img /g)?.length, 2)
  await click('关闭')
  assert(
    await p
      .locator('.sheet img')
      .first()
      .evaluate((img) => atob(img.src.split(',')[1]).length === 1_000_000),
  )
  assert(!calls.some((name) => /publish|mass/.test(name)))
  await click('导出整篇')
  await click('试读互动版')
  assert.equal(await p.locator('.reader-body img').count(), 2)
  await click('返回导出')
  await p.getByText('使用微信图片地址（选填）').click()
  const batch = async (html, text = '') =>
    p.getByLabel('批量粘贴微信图片').evaluate(
      (node, [html, text]) => {
        const data = new DataTransfer()
        data.setData('text/html', html)
        data.setData('text/plain', text)
        node.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
        )
      },
      [html, text],
    )
  await batch('<img data-src="http://mmbiz.qpic.cn/test/x?a=1&amp;b=2" src="about:blank">')
  const addresses = () =>
    p.locator('.address input').evaluateAll((nodes) => nodes.map((n) => n.value))
  const pair = Array(2).fill('https://mmbiz.qpic.cn/test/x?a=1&b=2')
  assert.deepEqual(await addresses(), pair)
  await batch('<img src="https://other.invalid/test"><img src="https://mmbiz.qpic.cn/test/p">')
  await p.getByText(/请只粘贴微信正文图片/).waitFor()
  assert.deepEqual(await addresses(), pair)
  await batch('', pair.concat(pair).join('\n'))
  await p.getByText(/识别到 4 张/).waitFor()
  assert.deepEqual(await addresses(), pair)
  const start = calls.length
  const approval = p.waitForEvent('dialog')
  await click('上传配图到微信')
  await (await approval).dismiss()
  assert.deepEqual(await addresses(), pair)
  p.once('dialog', (d) => d.accept())
  await click('上传配图到微信')
  await p.getByText(/已上传配图/).waitFor()
  assert.deepEqual(calls.slice(start), ['media/uploadimg'])
  assert.equal(drafts.length, 4)
  assert.deepEqual(
    await addresses(),
    Array(2).fill('https://mmbiz.qpic.cn/example/' + pictures + '?x=1&y=2'),
  )
  await click('复制互动正文')
  await p.getByText('已写入剪贴板，请到目标位置粘贴。').waitFor()
  await click('关闭')
  await click('复制整篇到公众号')
  await p.getByText('已复制整篇正文', { exact: true }).waitFor()
  assert(
    await p.evaluate(() =>
      window.copied
        .slice(-2)
        .every((h) => h.includes('mmbiz.qpic.cn/example/') && !h.includes('data:image')),
    ),
  )
  assert.deepEqual(calls.slice(start), ['media/uploadimg'])
  console.log('OK batch URL matching, image-only confirmation, saved links, no extra draft')
  await p.goto(url + '?nine=1#paste-demo')
  const previousPictures = pictures
  await click('同步草稿箱')
  assert.equal(await dialog.getByLabel('正文形式').inputValue(), 'interactive')
  await click('确认同步到草稿箱')
  await p.getByText('已存入微信草稿箱', { exact: true }).waitFor()
  assert.equal(pictures - previousPictures, 5)
  const article = drafts.at(-1).articles[0].content
  assert(!/data:image|yz-photo:|<details|position:absolute/.test(article))
  assert(
    article.includes('检查结束') &&
      article.includes('begin="click"') &&
      article.includes('湖边的风景'),
  )
  await click('关闭')
  await click('导出整篇')
  await p.getByText('使用微信图片地址（选填）').click()
  const urls = Array.from(
    { length: 5 },
    (_, i) => 'https://mmbiz.qpic.cn/example/' + (previousPictures + i + 1) + '?x=1&y=2',
  )
  await batch('', urls.join('\n'))
  await p.getByText(/已匹配 15 个位置/).waitFor()
  await click('复制互动正文')
  await p.getByText('已写入剪贴板，请到目标位置粘贴。').waitFor()
  const copied = await p.evaluate(() => window.copied.at(-1))
  assert.equal(copied, article)
  assert(!calls.some((name) => /publish|mass/.test(name)))
  console.log(
    'OK all nine examples: clipboard and mocked draft have identical hosted interactive markup',
  )
  console.log(
    'OK full article copy, local account, IP and permissions errors, image hosting, cover, add/update and static draft',
  )
  await p.context().setOffline(true)
  await p.setViewportSize({ width: 375, height: 790 })
  await p.goto(pathToFileURL(resolve('dist/跃纸.html')).href + '#ai-demo')
  await click('复制整篇到公众号')
  await p.getByText('已复制整篇正文', { exact: true }).waitFor()
  assert(
    await p.evaluate(
      () => window.copied.length === 1 && window.copied[0].includes('data:image/jpeg'),
    ),
  )
  await click('关闭复制提示')
  await click('导出整篇')
  await click('复制兼容版')
  await button('已复制兼容版').waitFor()
  await p.locator('.compatible-files summary').click()
  const gifLink = p.locator('.compatible-files a[download$=".gif"]').first()
  await gifLink.waitFor()
  const download = p.waitForEvent('download')
  await gifLink.click()
  const gif = await readFile(await (await download).path())
  assert.equal(gif.subarray(0, 6).toString(), 'GIF89a')
  assert(gif.length < 1_000_000)
  assert.equal(
    await p.evaluate((base64) => window.copied.at(-1).includes(base64), gif.toString('base64')),
    true,
  )
  await screenOk()
  await snap('compatible-offline')
  await click('同步到公众号草稿箱')
  await p.getByText('当前为离线或静态页面').waitFor()
  await screenOk()
  assert(!(await readFile('dist/跃纸.html', 'utf8')).includes(secret))
  assert.deepEqual(issues, [])
  console.log('OK offline copy, setup instructions and responsive layout')
} finally {
  await browser?.close()
  await server?.close()
  globalThis.fetch = realFetch
}
