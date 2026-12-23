import { articleTest } from './article.mjs'
import { originalsTest } from './originals.mjs'
import { overlayTest } from './overlay.mjs'
import { designTest } from './design.mjs'
import { aiTest } from './ai.mjs'
import { htmlTest } from './html.mjs'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { preview } from 'vite'
import { chromium } from 'playwright'

const shots = await mkdtemp(join(tmpdir(), 'yuezhi-test-'))
console.log('Test files', shots)
const server = await preview({ preview: { host: '127.0.0.1', port: 5218 } })
const url = server.resolvedUrls.local[0]
let browser
const failures = []
try {
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1250, height: 860 } })
  page.setDefaultTimeout(4000)
  page.on('pageerror', (e) => failures.push(e.message))
  const button = (name, p = page) => p.getByRole('button', { name, exact: true })
  const click = async (name) => button(name).click()
  // Intercept clipboard requests inside the test context to leave the system clipboard untouched.
  await page.addInitScript(() => {
    window.copiedMarkup = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        write: async (items) => {
          window.copiedMarkup = await (await items[0].getType('text/html')).text()
        },
        writeText: async (text) => {
          window.copiedMarkup = text
        },
      },
    })
  })
  await page.goto(url)
  await page.locator('.gallery').waitFor()
  assert.equal(await page.locator('.tile').count(), 7)
  await click('收藏滚动相册')
  await page.getByText('我的收藏').click()
  await page.getByRole('heading', { name: '我的收藏' }).waitFor()
  assert.equal(await page.locator('.tile').count(), 1)
  await page.getByText('效果库', { exact: true }).click()
  await page.getByRole('heading', { name: '互动效果库' }).waitFor()
  await page.getByPlaceholder('搜索效果、场景').fill('毕业')
  assert.equal(await page.locator('.tile').count(), 1)
  await click('清除搜索')
  await click('预览点击揭晓答案')
  await page.locator('dialog .effect g[role="button"]').click()
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector('dialog .effect g[role="button"]')).visibility ===
      'hidden',
  )
  await click('重新体验')
  assert.equal(await page.locator('dialog .effect g[role="button"]').isVisible(), true)
  await click('关闭')
  await click('照片展示')
  assert.equal(await page.locator('.tile').count(), 2)
  await click('全部效果')
  console.log('OK filters, favorite, preview, replay')
  const testWork = async (i) => {
    await page.locator('.use').nth(i).click()
    await page.locator('aside').waitFor()
    await page.locator('.paper-meta button').click()
    const title = page.getByRole('textbox', { name: '文章标题' })
    await title.fill('相册 & <试用> ' + i)
    await page.locator('.chunk-name button').first().click()
    if (i === 0) {
      const selector = page.waitForEvent('filechooser')
      await click('全部替换')
      await (await selector).setFiles(['public/album/lake.jpg', 'public/album/beach.jpg'])
      await page.getByText('2 / 12', { exact: true }).waitFor()
      await click('下移照片 1')
      assert.equal(await page.locator('.pictitle span').first().textContent(), 'beach.jpg')
      await click('移除照片 1')
      assert(await button('导出整篇').isDisabled())
      await click('撤销')
      assert(await button('导出整篇').isEnabled())
      await click('重做')
      assert(await button('导出整篇').isDisabled())
      await click('撤销')
      await click('换效果')
      await page.locator('dialog button').filter({ hasText: '左右滑动相册' }).click()
      assert.equal(await page.locator('.pictitle span').first().textContent(), 'beach.jpg')
      await click('换效果')
      await page.locator('dialog button').filter({ hasText: '滚动相册' }).click()
      await click('向右')
      await click('快一点')
      await page.getByText('已存到本机').waitFor()
      await page.reload()
      await page.locator('aside').waitFor()
      assert.equal(await page.locator('.pictitle span').first().textContent(), 'beach.jpg')
      assert.equal(await button('快一点').getAttribute('aria-pressed'), 'true')
    }
    if (i === 1)
      await page.getByRole('textbox', { name: '答案' }).fill('水 & <script>alert(1)</script>')
    if (i === 2) {
      await page.getByRole('textbox', { name: '寄语' }).fill('去看更大的世界！')
      await page.locator('.sheet').getByText('去看更大的世界！', { exact: true }).waitFor()
    }
    if (i === 4) {
      await page.getByRole('textbox', { name: '解析 A' }).fill('选择了鱼类')
      await page.getByRole('textbox', { name: '解析 B' }).fill('选择了哺乳动物')
    }
    await click('整篇预览')
    if (i === 2 || i === 5) {
      await page.locator('.reader-body summary').click()
      await page.locator('.reader-body details[open]').waitFor()
      await click('重新体验')
      assert.equal(await page.locator('.reader-body details[open]').count(), 0)
    }
    await click('继续编辑')
    await click('导出整篇')
    if (i === 0) {
      await page.getByText('使用微信图片地址（选填）').click()
      await page.getByLabel('图片地址 1').fill('https://mmbiz.qpic.cn/example/a')
      await page.getByLabel('图片地址 2').fill('https://mmbiz.qpic.cn/example/b')
      await click('复制互动正文')
      await page.getByText('已写入剪贴板，请到目标位置粘贴。').waitFor()
      assert(
        await page.evaluate(
          () =>
            window.copiedMarkup.includes('https://mmbiz.qpic.cn/example/a') &&
            !window.copiedMarkup.includes('data:image'),
        ),
      )
      await click('复制静态图文')
      await page.waitForFunction(() => window.copiedMarkup.includes('<img'))
      await click('复制 HTML 源码')
      await page.waitForFunction(() => window.copiedMarkup.includes('<svg'))
    }
    const downloaded = page.waitForEvent('download')
    await click('下载整篇网页')
    const file = join(shots, i + '.html')
    await (await downloaded).saveAs(file)
    const html = await readFile(file, 'utf8')
    assert(!html.includes('<script') && !html.includes('/album/'))
    assert(html.includes('相册 &amp; &lt;试用&gt;'))
    await click('关闭')
    const standalone = await browser.newPage({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 860 },
    })
    standalone.setDefaultTimeout(3000)
    await standalone.context().setOffline(true)
    await standalone.goto(pathToFileURL(file).href)
    const svg = standalone.locator('svg').first()
    const h = async () => (await svg.boundingBox()).height
    const initial = await h()
    if (i === 0) {
      const frameRight = await svg.evaluate((el) => el.getBoundingClientRect().right)
      const sequence = standalone.locator('image')
      assert.equal(await sequence.count(), 5)
      assert(
        (await sequence.last().boundingBox()).x + (await sequence.last().boundingBox()).width >
          frameRight,
        '两张照片也应铺满相册',
      )
      const x = async () => (await standalone.locator('image').first().boundingBox()).x
      const prev = await x()
      await standalone.waitForTimeout(220)
      assert((await x()) > prev)
    }
    if (i === 1) {
      const cover = standalone.locator('g[role="button"]')
      await cover.click()
      await cover.waitFor({ state: 'hidden' })
    }
    if (i === 2 || i === 5) {
      const collapsed = await standalone.locator('details').boundingBox()
      await svg.click()
      await standalone.locator('details[open]').waitFor()
      assert((await standalone.locator('details').boundingBox()).height > collapsed.height + 30)
    }
    if (i === 3)
      assert(
        await standalone
          .locator('section')
          .evaluateAll((els) => els.some((el) => el.scrollWidth > el.clientWidth)),
      )
    if (i === 4) {
      for (const a of [0, 1]) {
        if (a) await standalone.reload()
        await standalone.locator('g[role="button"]').nth(a).click()
        await standalone.waitForTimeout(500)
        const text = standalone.getByText(a ? '选择了哺乳动物' : '选择了鱼类', { exact: true })
        const box = await text.boundingBox()
        assert(box.x >= 0 && box.x + box.width <= 390, '选中的解析必须在可见区域')
        await standalone.screenshot({ path: join(shots, 'choice' + a + '.png') })
      }
    }
    await standalone.screenshot({ path: join(shots, i + '.png'), fullPage: true })
    await standalone.close()
    console.log('OK edit, save, download & offline interaction', i)
    await page.locator('.back').click()
    await page.locator('.gallery').waitFor()
  }
  for (let i = 0; i < 6; i++) await testWork(i)
  await page.getByText('我的作品', { exact: true }).click()
  await page.locator('.tile .thumb[href]').first().waitFor()
  assert.equal(await page.locator('.tile').count(), 6)
  await button('复制作品').first().click()
  await page.locator('aside').waitFor()
  await page.locator('.saved').click()
  await page.locator('.tile .thumb[href]').first().waitFor()
  assert.equal(await page.locator('.tile').count(), 7)
  await button('删除作品').first().click()
  await click('删除')
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 6)
  await page.getByText('效果库', { exact: true }).click()
  await page.getByRole('heading', { name: '互动效果库' }).waitFor()
  await page.locator('.use').first().waitFor()
  await articleTest({ page, browser, shots, url })
  await overlayTest({ page, browser, shots, url })
  await designTest({ page, shots, url })
  await aiTest({ page, shots, url })
  await htmlTest({ browser, shots, url })
  await page.goto(url + '#library')
  await page.locator('.gallery').waitFor()
  for (const width of [320, 390, 720, 768, 980, 1366]) {
    await page.setViewportSize({ width, height: 840 })
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth), '溢出 ' + width)
    await click('新建文章')
    await page.locator('.paper-meta').waitFor()
    if (width <= 915) await page.locator('.mobile-tabs button').first().click()
    await page.locator('.toolbox .effects-grid button').first().click()
    await page.locator('aside').waitFor()
    assert(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      '编辑页溢出 ' + width,
    )
    await page.locator('.back').click()
    await page.locator('.gallery').waitFor()
  }
  console.log('OK project lifecycle and layout')
  await page.context().setOffline(true)
  await page.goto(pathToFileURL(join(process.cwd(), 'dist/跃纸.html')).href)
  await page.locator('.gallery').waitFor()
  assert(
    await page.locator('.gallery img').evaluateAll(async (images) => {
      await Promise.all(images.map((i) => i.decode()))
      return images.every((i) => i.naturalWidth > 0)
    }),
  )
  await page.waitForTimeout(550)
  await page.screenshot({ path: join(shots, 'desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 320, height: 760 })
  await page.screenshot({ path: join(shots, 'phone.png') })
  await page.locator('.use').first().click()
  await page.locator('.sheet').waitFor()
  assert(
    await page
      .locator('.block-view image')
      .first()
      .evaluate((im) => im.getAttribute('href').startsWith('data:image/')),
  )
  await click('导出整篇')
  const portableDownload = page.waitForEvent('download')
  await click('下载整篇网页')
  const saved = await portableDownload
  await saved.saveAs(join(shots, 'offline.html'))
  assert((await readFile(join(shots, 'offline.html'), 'utf8')).includes('data:image/jpeg'))
  console.log('OK portable app & embedded assets')
  await originalsTest({ page, shots })
  assert.deepEqual(failures, [])
} finally {
  await browser?.close()
  server.httpServer.close()
}
