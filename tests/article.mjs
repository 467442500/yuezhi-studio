import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function articleTest({ page, browser, shots, url }) {
  const button = (s, root = page) => root.getByRole('button', { name: s, exact: true })
  const click = async (s, root) => button(s, root).click()
  const at = async (n) =>
    page.waitForFunction((count) => document.querySelectorAll('.sheet .chunk').length === count, n)
  const shelf = page.locator('.toolbox')
  const top = page.locator('.sheet > .chunk')
  const nested = page.locator('.sheet .nest > .chunk')
  const picker = page.locator('.component-picker')
  const save = async (name) => {
    const dl = page.waitForEvent('download')
    await click('下载整篇网页')
    const path = join(shots, name + '.html')
    await (await dl).saveAs(path)
    return path
  }
  await page.goto(url + '#demo')
  await at(8)
  await page.screenshot({ path: join(shots, 'composer.png') })
  await click('整篇预览')
  assert.equal(await page.locator('.reader-body details').count(), 1)
  assert.equal(await page.locator('.reader-body details g[role=button]').first().isVisible(), false)
  await page.locator('summary').first().click()
  assert(await page.locator('.reader-body details image').first().isVisible())
  await page.locator('details g[role=button]').last().click()
  await page.waitForTimeout(350)
  assert(
    await page
      .getByText('你选择了 B')
      .last()
      .evaluate((e) => e.getBoundingClientRect().x < innerWidth / 2 + 100),
  )
  await click('继续编辑')
  await click('导出整篇')
  await save('sample')
  await click('关闭')
  await page.goto(url + '#new')
  await at(0)
  await page.getByLabel('文章标题').fill('小小测试 <script> & 📮')
  await page.getByLabel('署名', { exact: true }).fill('测试作者')
  await click('文字', shelf)
  await page.getByLabel('段落文字').fill('开头一段 & <img src=x>')
  await click('加粗')
  await click('拆开毕业来信', shelf)
  await at(3)
  await click('在信封内添加')
  await click('点击展开详情', picker)
  await click('在展开区内添加')
  await click('二选一问答', picker)
  await at(5)
  await click('复制组件')
  await at(6)
  await click('删除组件')
  await at(5)
  await click('撤销')
  await at(6)
  await click('重做')
  await at(5)
  await click('在文章末尾添加')
  await click('图片', picker)
  await page.locator('.single-photo input[type=file]').setInputFiles('public/album/lake.jpg')
  await page.waitForFunction(() => document.querySelector('.single-photo img').alt === 'lake.jpg')
  await page.getByPlaceholder('可选').fill('来自画布的图注')
  await click('上移组件')
  assert.equal(await top.nth(1).locator('img').count(), 1)
  await click('下移组件')
  const parent = await page.getByLabel('所在位置').locator('option').nth(1).getAttribute('value')
  await page.getByLabel('所在位置').selectOption(parent)
  assert.equal(await nested.locator('img').count(), 1)
  await page.getByLabel('所在位置').selectOption('')
  await click('左右滑动相册', shelf)
  await click('点击揭晓答案', shelf)
  await click('分隔线', shelf)
  await at(9)
  // Start dragging before scrolling the long article to the drop target.
  const dragAndScroll = async (from, to) => {
    await from.scrollIntoViewIfNeeded()
    const start = await from.boundingBox()
    const mouse = from.page().mouse
    await mouse.move(start.x + start.width / 2, start.y + start.height / 2)
    await mouse.down()
    await mouse.move(start.x + start.width / 2 + 15, start.y + start.height / 2, { steps: 6 })
    await to.scrollIntoViewIfNeeded()
    const end = await to.boundingBox()
    await mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 8 })
    await mouse.up()
  }
  await dragAndScroll(top.last().locator('.drag'), top.first().locator('.chunk-name'))
  await page.waitForFunction(() =>
    document.querySelector('.sheet > .chunk .chunk-name').textContent.includes('分隔线'),
  )
  await click('从我的作品插入')
  await page.locator('.import-item').first().click()
  await page.waitForFunction(() => document.querySelectorAll('.sheet .chunk').length > 9)
  await click('撤销')
  await at(9)
  await click('文章结构', shelf)
  const outline = page.locator('.outline-row:has(.drag)')
  await outline.last().locator('.drag').dragTo(outline.first())
  assert((await top.first().locator('.chunk-name').textContent()).includes('点击揭晓答案'))
  await click('撤销')
  await click('在展开区内添加')
  await click('从我的作品插入', picker)
  await page.locator('.import-item').first().click()
  await page.waitForFunction(
    () => document.querySelectorAll('.sheet .nest .nest .chunk').length > 1,
  )
  await click('撤销')
  await at(9)
  await page.getByText('已存到本机').waitFor()
  await page.reload()
  await at(9)
  assert.equal(await page.locator('.sheet .nest .nest .chunk').count(), 1)
  assert.equal(await top.count(), 6)
  await click('整篇预览')
  const preview = page.locator('.reader-body')
  assert.equal(await preview.locator('details details').count(), 1)
  await preview.locator('details summary').first().click()
  await preview.locator('details details summary').click()
  assert(await preview.locator('details details g[role=button]').first().isVisible())
  await click('继续编辑')
  await click('导出整篇')
  await click('复制互动正文')
  await page.waitForFunction(() => window.copiedMarkup.includes('attributeName="height"'))
  assert.equal(
    await page.evaluate(
      () => window.copiedMarkup.match(/attributeName="height"[^>]+begin="click"/g)?.length,
    ),
    2,
  )
  await page.getByRole('checkbox').check()
  await click('复制互动正文')
  await page.waitForFunction(
    () =>
      !window.copiedMarkup.includes('attributeName="height"') &&
      window.copiedMarkup.includes('<svg'),
  )
  await click('复制静态图文')
  await page.waitForFunction(
    () => !window.copiedMarkup.includes('<svg') && window.copiedMarkup.includes('你最喜欢的小零食'),
  )
  const path = await save('nested')
  const data = await readFile(path, 'utf-8')
  assert(!data.includes('<script>') && !data.includes('src=x>') && !data.includes('/album/'))
  assert(data.includes('测试作者') && data.includes('来自画布的图注'))
  const p = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 760 },
  })
  p.setDefaultTimeout(3000)
  await p.context().setOffline(true)
  await p.goto(pathToFileURL(path).href)
  await p.locator('details summary').first().click()
  await p.locator('details details summary').click()
  await p.locator('details details g[role=button]').first().click()
  await p.waitForTimeout(370)
  const pos = await p.getByText('你选择了 A').boundingBox()
  assert(pos.x > 0 && pos.x + pos.width < 375)
  await p.locator('[aria-label="点击揭晓答案"]').click()
  await p.locator('[aria-label="点击揭晓答案"]').waitFor({ state: 'hidden' })
  await p.locator('details summary').first().click()
  assert(await p.getByText('来自画布的图注').isVisible())
  assert.equal(await p.locator('details[open]').count(), 1)
  await p.close()
  await click('关闭')
  console.log(
    'OK multi-block, deep nesting, move, duplicate, undo, drag, reload, import, fallback & offline export',
  )

  // Recreate the old flat format in this isolated browser with the same store and keys.
  await page.evaluate(async () => {
    const request = (req) =>
      new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
    const db = await request(indexedDB.open('yuezhi-studio'))
    const store = db.transaction('works', 'readwrite').objectStore('works')
    const all = await request(store.getAll())
    const original = all.find((a) => a.blocks[0]?.item.kind === 'letter').blocks[0]
    const old = {
      ...original.item,
      id: 'legacy',
      title: '旧版来信',
      text: '保留旧版寄语',
      photos: original.children[0].item.photos.slice(0, 2),
      reverse: true,
    }
    await request(store.put(old, old.id))
    db.close()
  })
  await page.goto(url + '#edit/legacy')
  await at(2)
  await page.locator('.sheet').getByText('保留旧版寄语', { exact: true }).waitFor()
  assert.equal(await nested.count(), 1)
  assert.equal(await nested.locator('animateTransform').getAttribute('from'), '-316 0')
  await click('文字', shelf)
  await page.getByLabel('段落文字').fill('版本更新后增加的结尾')
  await page.getByText('已存到本机').waitFor()
  await page.reload()
  await at(3)
  assert.equal(await top.count(), 2)
  assert.equal(await page.locator('.paper-meta button').textContent(), '旧版来信')
  assert(await page.getByText('版本更新后增加的结尾', { exact: true }).isVisible())
  console.log('OK migrated letter, nested photos, settings & re-edit')

  await page.setViewportSize({ width: 390, height: 820 })
  await page.goto(url + '#new')
  await at(0)
  await page.locator('.paper-meta button').click()
  await page.getByLabel('文章标题').fill('手机端编辑')
  await click('返回文章画布')
  await click('在文章末尾添加')
  await click('拆开毕业来信', picker)
  await click('在内部添加组件')
  await click('文字', picker)
  await page.getByLabel('段落文字').fill('手机端写在信里的文字')
  await click('返回文章画布')
  await click('整篇预览')
  const message = preview.getByText('手机端写在信里的文字', { exact: true })
  assert(!(await message.isVisible()))
  await preview.locator('summary').click()
  assert(await message.isVisible())
  await click('继续编辑')
  await page.waitForURL(/#edit\//)
  await page.goto(url + '#new')
  await at(0)
  assert.equal(await page.locator('.paper-meta button').textContent(), '点击填写文章标题')
  console.log('OK mobile composition, nested reader and new article after autosave')
}
