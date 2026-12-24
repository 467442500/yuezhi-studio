import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function overlayTest({ page, browser, shots, url }) {
  page.setDefaultTimeout(8500)
  await page.setViewportSize({ width: 1300, height: 940 })
  const role = (name, root = page) => root.getByRole('button', { name, exact: true })
  const click = async (name, root) => role(name, root).click()
  const add = async (name) => {
    await click('添加图层')
    await click(name, page.locator('.layer-dialog'))
  }
  const move = async (el, dx, dy) => {
    await el.scrollIntoViewIfNeeded()
    const { x, y, width, height } = await el.boundingBox()
    await page.mouse.move(x + width / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width / 2 + dx, y + height / 2 + dy, { steps: 10 })
    await page.mouse.up()
  }
  const save = async (name) => {
    const dl = page.waitForEvent('download')
    await click('下载整篇网页')
    const path = join(shots, name + '.html')
    await (await dl).saveAs(path)
    return path
  }
  const stage = page.locator('.sheet .layer-stage')
  const layer = stage.locator('.active-layer')
  const value = (key) =>
    page.locator('.active-layer:visible').evaluate((e, k) => parseFloat(e.style[k]), key)
  const x = () => value('left')
  const w = () => value('width')
  const h = () => value('height')
  await page.goto(url + '#library')
  await click('预览图片叠加')
  await page.locator('.effect animateTransform').waitFor({ state: 'attached' })
  await click('关闭')
  await page.goto(url + '#overlay')
  await stage.waitFor()
  await page.screenshot({ path: join(shots, 'overlay.png') })
  const first = layer.locator('image').first()
  const initial = (await first.boundingBox()).x
  await page.waitForFunction(
    (prev) =>
      Math.abs(
        document.querySelector('.sheet .active-layer image').getBoundingClientRect().x - prev,
      ) > 30,
    initial,
  )
  await click('导出整篇')
  await save('television')
  await click('关闭')
  const start = await x(),
    width = await w()
  await move(layer, 42, 20)
  assert(Math.abs((await x()) - start - 10) < 1)
  await move(layer.locator('.se'), 34, 18)
  assert((await w()) > width + 5)
  await click('撤销')
  assert.equal(await w(), width)
  await click('重做')
  await click('位置')
  await click('水平居中')
  assert(Math.abs((await x()) + (await w()) / 2 - 50) < 0.01)
  await click('靠左')
  assert.equal(await x(), 0)
  const ratio = (await w()) / (await h())
  await page.getByLabel('锁定宽高比例').check()
  await move(layer.locator('.se'), -50, -8)
  assert(Math.abs((await w()) / (await h()) - ratio) < 0.001)
  const rect = await stage.boundingBox()
  const current = await layer.boundingBox()
  await page.mouse.move(current.x + current.width / 2, current.y + current.height / 2)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width / 2 + 3, rect.y + rect.height / 2 + 2)
  await stage.locator('.snap-line.vertical').waitFor()
  await stage.locator('.snap-line.horizontal').waitFor()
  await page.mouse.up()
  assert(Math.abs((await x()) + (await w()) / 2 - 50) < 0.01)
  assert.equal(await stage.locator('.snap-line').count(), 0)
  const center = await x()
  await page.keyboard.press('ArrowRight')
  assert(Math.abs((await x()) - center - 0.5) < 0.01)
  await click('精确位置与尺寸（%）')
  const left = page.getByLabel('图层左距')
  await left.fill('14.25')
  await left.press('Enter')
  assert.equal(await x(), 14.25)
  await click('样式')
  await page.getByLabel('图层不透明度').fill('78')
  await page.getByLabel('图层圆角').fill('16')
  const content = layer.locator('.layer-content')
  assert.equal(await content.evaluate((el) => el.style.borderRadius), '16px')
  assert.equal(await content.evaluate((el) => el.style.opacity), '0.78')
  await click('椭圆')
  await click('内容')
  await page.getByLabel('更换底图').setInputFiles('public/album/beach.jpg')
  await page.locator('.layer-background').getByText('原图 · 1152 × 766').waitFor()
  const baseURL = await stage.locator('.overlay-base img').getAttribute('src')
  const f = page.waitForEvent('filechooser')
  await click('全部替换')
  await (await f).setFiles(['public/album/lake.jpg', 'public/album/mountain.jpg'])
  await page.getByText('2 / 12', { exact: true }).waitFor()
  await click('左右滑动')
  assert.equal(await layer.locator('img').count(), 2)
  await click('连续滚动')
  assert.equal(await layer.locator('image').count(), 5)
  await click('自动轮播')
  assert.equal(await layer.locator('image').count(), 3)
  await add('点击换图')
  await page.getByLabel('按钮文字').fill('点我看海')
  await click('下移图层')
  assert.equal(await stage.locator('.canvas-layer').first().getAttribute('aria-pressed'), 'true')
  await click('上移图层')
  await click('复制图层')
  assert.equal(await stage.locator('.canvas-layer').count(), 3)
  await click('删除图层')
  await add('文字')
  await page.getByLabel('图层文字').fill('假期 & <想念>')
  await click('样式')
  await click('宋体')
  await click('加粗')
  await page.getByLabel('字距', { exact: true }).fill('3')
  await add('左右滑动')
  await click('删除图层')
  await page.getByText('已存到本机').waitFor()
  await page.reload()
  await stage.waitFor()
  assert.equal(await stage.locator('.canvas-layer').count(), 3)
  assert.equal(await stage.locator('.overlay-base img').getAttribute('src'), baseURL)
  const frame = await stage
    .locator('.canvas-layer')
    .first()
    .evaluate((el) => [el.style.left, el.style.top, el.style.width, el.style.height])
  await click('整篇预览')
  await page.locator('.reader-body summary').click()
  assert(await page.locator('.reader-body details img').isVisible())
  await page.locator('.reader-body summary').click()
  assert(!(await page.locator('.reader-body details img').isVisible()))
  await click('继续编辑')
  await click('导出整篇')
  await click('复制互动正文')
  await page.waitForFunction(() => window.copiedMarkup.includes('animateTransform'))
  assert(
    await page.evaluate(
      () =>
        !window.copiedMarkup.includes('position:absolute') &&
        window.copiedMarkup.includes('aspect-ratio:') &&
        window.copiedMarkup.includes('begin="click"') &&
        window.copiedMarkup.includes('border-radius:50%') &&
        window.copiedMarkup.includes('opacity:0.78') &&
        window.copiedMarkup.includes('Songti SC') &&
        window.copiedMarkup.includes('letter-spacing:3px'),
    ),
  )
  await click('复制静态图文')
  await page.waitForFunction(() => !window.copiedMarkup.includes('<svg'))
  assert.equal(await page.evaluate(() => window.copiedMarkup.match(/<img /g)?.length), 4)
  await page.getByText('使用微信图片地址（选填）').click()
  assert.equal(await page.locator('.address input').count(), 4)
  for (let i = 1; i <= 4; i++)
    await page.getByLabel('图片地址 ' + i).fill('https://mmbiz.qpic.cn/test/' + i)
  await click('复制 HTML 源码')
  await page.waitForFunction(() => window.copiedMarkup.includes('mmbiz.qpic.cn/test/4'))
  assert(await page.evaluate(() => !window.copiedMarkup.includes('data:image')))
  const file = await save('poster')
  const data = await readFile(file, 'utf8')
  assert(
    data.includes(baseURL) &&
      !data.includes('/album/') &&
      !data.includes('mmbiz.qpic.cn') &&
      data.includes('&lt;想念&gt;'),
  )
  const offline = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 820 },
  })
  await offline.context().setOffline(true)
  await offline.goto(pathToFileURL(file).href)
  const wrap = offline.locator('article section[style*="position:relative"]').first()
  const slot = wrap.locator('> section').first()
  assert.deepEqual(
    await slot.evaluate((el) => [el.style.left, el.style.top, el.style.width, el.style.height]),
    frame,
  )
  assert((await slot.boundingBox()).width < 375)
  assert.equal(await slot.evaluate((el) => el.style.opacity), '0.78')
  await offline.locator('summary').click()
  assert(await offline.locator('details img').isVisible())
  await offline.close()
  await click('关闭')
  await page.goto(url + '#new')
  await page.getByLabel('文章标题').fill('嵌套测试')
  await click('拆开毕业来信', page.locator('.toolbox'))
  await click('在信封内添加')
  await click('图片', page.locator('.component-picker'))
  await page.getByPlaceholder('可选').fill('底图说明')
  await click('在图上叠加效果')
  await page.locator('.sheet .nest .layer-stage').waitFor()
  await click('整篇预览')
  await page.locator('.reader-body summary').click()
  assert(await page.locator('.reader-body').getByText('底图说明').isVisible())
  const img = page.locator('.reader-body details image').last()
  await page.locator('.reader-body img').first().scrollIntoViewIfNeeded()
  const pos = (await img.boundingBox()).x
  await page.waitForFunction(
    (prev) =>
      Math.abs(
        Array.from(document.querySelectorAll('.reader-body details image'))
          .at(-1)
          .getBoundingClientRect().x - prev,
      ) > 12,
    pos,
  )
  await click('继续编辑')
  await page.setViewportSize({ width: 375, height: 830 })
  await click('编辑', page.locator('.mobile-tabs'))
  await add('连续滚动')
  const mobile = page.locator('.compact-stage .active-layer')
  await move(mobile, 19, 0)
  assert((await x()) > 16)
  await click('位置')
  await click('正中间')
  assert(Math.abs((await x()) + (await w()) / 2 - 50) < 0.01)
  await click('样式')
  await click('圆角')
  await page.getByLabel('图层圆角').fill('10')
  assert.equal(
    await mobile.locator('.layer-content').evaluate((el) => el.style.borderRadius),
    '10px',
  )
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  console.log(
    'OK overlay editing, masks, hot spots, multi-layer, history, image conversion, nested animation, WeChat copies, offline file & mobile',
  )
}
