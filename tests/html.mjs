import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function htmlTest({ browser, shots, url }) {
  const p = await browser.newPage({ viewport: { width: 1270, height: 870 } })
  p.setDefaultTimeout(7500)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (r.url().includes('example.invalid')) errors.push('external resource requested')
  })
  const btn = (name, root = p) => root.getByRole('button', { name, exact: true })
  const click = (name, root) => btn(name, root).click()
  const dlg = p.locator('.html-dialog')
  const choose = async (file) => {
    await click('导入 HTML')
    await dlg.getByLabel('选择 HTML 文件').setInputFiles(file)
    await dlg.locator('.html-summary').waitFor()
  }
  const open = async () => {
    const hash = new URL(p.url()).hash
    await click('导入为新文章')
    await p.waitForURL((u) => u.hash.startsWith('#edit/') && u.hash !== hash)
    await p.locator('.sheet').waitFor()
  }
  const save = async () => {
    await click('导出整篇')
    const dl = p.waitForEvent('download')
    await click('下载整篇网页')
    const path = join(shots, 'reexport.html')
    await (await dl).saveAs(path)
    await click('关闭')
    return readFile(path, 'utf8')
  }
  const htmlFile = (name, html) => ({ name, mimeType: 'text/html', buffer: Buffer.from(html) })
  const legacy = (html) =>
    html
      .replace(/<meta name="yuezhi-article-v1" content="[^"]*">/, '')
      .replace(/ data-yz-photo="m\d+"/g, '')
  const title = p.locator('.sheet .paper-meta button')
  const count = (n) =>
    p.waitForFunction((size) => document.querySelectorAll('.sheet .chunk').length === size, n)
  try {
    await p.goto(url)
    const original = await readFile(join(shots, 'nested.html'), 'utf8')
    assert(original.includes('name="yuezhi-article-v1"'))
    assert(!original.includes('<script>'))
    await choose(join(shots, 'nested.html'))
    await dlg.getByText(/^跃纸文章 · 9 个组件/).waitFor()
    await open()
    await count(9)
    assert.equal(await title.innerText(), '小小测试 <script> & 📮')
    assert.equal(await p.locator('.sheet .nest .nest .chunk').count(), 1)
    const oldURL = p.url()
    await p.reload()
    await count(9)
    await click('整篇预览')
    await p.locator('.reader-body summary').first().click()
    await p.locator('.reader-body details details summary').click()
    assert(await p.locator('.reader-body details details g[role=button]').first().isVisible())
    await click('继续编辑')
    await click('导入 HTML', p.locator('.toolbox'))
    await click('粘贴源码')
    await dlg.getByLabel('HTML 源码').fill('<h1>其他标题</h1><p>插入新段落</p><hr>')
    await click('识别文章')
    await click('插入当前文章')
    await count(11)
    assert.equal(await title.innerText(), '小小测试 <script> & 📮')
    await click('撤销')
    await count(9)
    await click('重做')
    await count(11)
    await click('撤销')
    await count(9)
    await click('导入 HTML', p.locator('.toolbox'))
    await dlg
      .getByLabel('选择 HTML 文件')
      .setInputFiles(
        htmlFile('poster.html', legacy(await readFile(join(shots, 'poster.html'), 'utf8'))),
      )
    await dlg.getByText(/^旧版跃纸文章/).waitFor()
    await open()
    const poster = await save()
    assert(
      poster.includes('animateTransform') &&
        poster.includes('border-radius:50%') &&
        poster.includes('opacity:0.78') &&
        poster.includes('Songti SC'),
    )
    assert(!poster.includes('mmbiz.qpic.cn'))
    await p.goto(oldURL)
    await count(9)
    await p.goto(url + '#library')
    for (const [file, amount] of [
      ['sample', 8],
      ['nested', 9],
      ['television', 1],
      ['1', 1],
      ['5', 1],
    ]) {
      const raw = legacy(await readFile(join(shots, file + '.html'), 'utf8'))
      await choose(htmlFile('older.htm', raw))
      assert((await dlg.innerText()).includes('旧版跃纸文章 · ' + amount + ' 个组件'))
      await click('关闭', dlg)
    }
    await choose(
      htmlFile(
        '正文.html',
        legacy(await readFile(join(shots, '1.html'), 'utf8'))
          .split(/<article[^>]*>/)[1]
          .split('</article>')[0]
          .replace(/<h1.*?<\/h1>/, ''),
      ),
    )
    await dlg.getByText(/^旧版跃纸文章/).waitFor()
    await click('关闭', dlg)
    await choose(
      htmlFile(
        '图文.htm',
        '<!doctype html><title>网页</title><meta name="author" content="小纸"><article><h1>已经排好的推文</h1><h2>小标题</h2><p style="font-size:18px;color:#173548;text-align:right">第一段<br>下一行</p><script>window.ran=true</script><iframe src="https://example.invalid/embed"></iframe><figure><img src="https://example.invalid/lake.jpg" onerror="window.ran=true"><figcaption>夏日湖畔</figcaption></figure><hr><blockquote>摘录</blockquote></article>',
      ),
    )
    await dlg.getByText('补选图片').waitFor()
    await dlg.getByLabel('补选配套图片').setInputFiles('public/album/lake.jpg')
    await dlg.locator('.html-missing').waitFor({ state: 'detached' })
    await open()
    await count(5)
    assert.equal(await title.innerText(), '已经排好的推文')
    assert.equal(await p.locator('.sheet .paper-meta p').innerText(), '小纸')
    assert.equal(await p.locator('.sheet .block-view p').nth(1).innerText(), '第一段\n下一行')
    assert.equal(
      await p
        .locator('.sheet .block-view p')
        .nth(1)
        .evaluate((el) => el.style.textAlign),
      'right',
    )
    const output = await save()
    assert(!output.includes('window.ran') && !output.includes('example.invalid'))
    const bytes = (await readFile('public/album/lake.jpg')).toString('base64')
    assert.equal(output.split(bytes).length, 2)
    assert(output.includes('夏日湖畔'))
    assert.equal(await p.evaluate(() => window.ran), undefined)
    await p.goto(url + '#library')
    await choose(
      htmlFile(
        'wechat.html',
        '<article><h1 id="activity-name">存档推文</h1><span id="js_name">小纸</span><div id="js_content"><h1>第一节</h1><img data-src="https://example.invalid/missing.jpg" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="><p>正文</p></div><p>推荐阅读</p></article>',
      ),
    )
    await dlg.getByText('missing.jpg').waitFor()
    await open()
    await count(3)
    assert.equal(await title.innerText(), '存档推文')
    assert.equal(await p.locator('.sheet .paper-meta p').innerText(), '小纸')
    assert(!(await p.locator('.sheet').innerText()).includes('推荐阅读'))
    assert((await save()).includes('data:image/png;base64,'))
    await p.goto(url + '#library')
    await click('导入 HTML')
    await dlg
      .getByLabel('选择 HTML 文件')
      .setInputFiles(htmlFile('empty.html', '<html><script>window.ran=true</script></html>'))
    await dlg.getByRole('alert').waitFor()
    assert.equal(await dlg.getByText('导入为新文章').count(), 0)
    await click('关闭', dlg)
    await p.context().setOffline(true)
    await p.setViewportSize({ width: 320, height: 730 })
    await p.goto(pathToFileURL(resolve('dist/跃纸.html')).href)
    await choose(join(shots, 'design.html'))
    assert(
      await p.evaluate(
        () =>
          document.querySelector('dialog').scrollWidth <=
          document.querySelector('dialog').clientWidth + 1,
      ),
    )
    await open()
    assert((await p.locator('.sheet animateTransform').count()) > 0)
    await click('整篇预览')
    await p.locator('.reader-body details summary').first().click()
    assert(
      await p
        .locator('.reader-body')
        .getByText('在信里读到的故事', { exact: false })
        .first()
        .isVisible(),
    )
    assert.deepEqual(errors, [])
    console.log(
      'OK HTML import, legacy interactions, embedded and companion photos, insertion and undo, offline editing',
    )
  } finally {
    await p.close()
  }
}
