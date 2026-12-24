// Browser clipboard integration, limited to a local fixture. No WeChat account or network access.
// Run separately with "npm run test:paste" in a disposable, headless environment.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5238, hmr: false } })
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage({ permissions: ['clipboard-write', 'clipboard-read'] })
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  await page.route('**/*', (route) => {
    const req = new URL(route.request().url())
    if (req.origin === new URL(url).origin && !req.pathname.startsWith('/__yuezhi/'))
      return route.continue()
    issues.push(req.origin)
    return route.abort()
  })
  await page.goto(url + '#paste-demo')
  const click = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 8000 })
  await page.locator('.sheet').waitFor({ timeout: 8000 })
  await page.evaluate(() => {
    const field = document.createElement('div')
    field.contentEditable = 'true'
    field.id = 'article-paste'
    document.body.appendChild(field)
  })
  await click('复制整篇到公众号')
  const paste = async (compatible) => {
    await page
      .getByText(compatible ? '已复制兼容版' : '已复制整篇正文', { exact: true })
      .waitFor({ timeout: 12000 })
    if (compatible) await click('关闭')
    const field = page.locator('#article-paste')
    await field.focus()
    await page.keyboard.press('ControlOrMeta+v')
    const counts = await field.evaluate((el) => {
      const original = el.innerHTML.length
      const headings = el.textContent.match(/0[1-9]　/g)?.length
      const end = el.textContent.includes('检查结束')
      const before = el.querySelectorAll('svg').length
      const gifs = el.querySelectorAll('img[src^="data:image/gif"]').length
      const after = el.cloneNode(true)
      after.querySelectorAll('svg,details,summary').forEach((node) => node.remove())
      after.querySelectorAll('[style]').forEach((node) => node.removeAttribute('style'))
      const answers = ['答案 04', '05 A', '05 B', '正文 06', '06 · 这是', '正文 07'].filter(
        (part) => after.textContent.includes(part),
      )
      const images = after.querySelectorAll('img').length
      el.contentEditable = 'false'
      return { original, headings, end, before, gifs, answers: answers.length, images }
    })
    console.log(compatible ? 'Compatible' : 'Interactive', counts)
    assert(counts.end && counts.headings === 9)
    if (compatible) {
      assert.equal(counts.before, 0)
      assert.equal(counts.gifs, 2)
      assert.equal(counts.images, 9)
      assert.equal(counts.answers, 6)
    } else {
      assert(counts.before > 0)
      assert.equal(counts.answers, 2)
      assert.equal(await field.locator('details,summary,[style*="position: absolute"]').count(), 0)
      await field.evaluate((el) => {
        el.style.cssText = 'width:360px;margin:0 auto;background:white'
        document.body.replaceChildren(el)
      })
      await page.waitForTimeout(100)
      await checkInteractions(field)
    }
  }
  await paste(false)
  await page.goto(url + '?compat=1#paste-demo')
  const roundTrip = await page.evaluate(async () => {
    const { applyPlan } = await import('/src/ai/protocol.ts')
    const { createArticle, walk, allPhotos } = await import('/src/article.ts')
    const { inlineArticle, withLinks } = await import('/src/wechatCopy.ts')
    const { wechatBody } = await import('/src/effects.ts')
    const { importHTML } = await import('/src/html/import.ts')
    const plan = await import('/examples/粘贴检查.json')
    const doc = await inlineArticle(applyPlan(createArticle(), plan.default, [], 'replace').doc)
    const result = await importHTML(wechatBody(doc), '正文.html')
    const signature = (doc) =>
      walk(doc.blocks).map(({ block, depth }) => [
        depth,
        block.item.kind,
        block.item.layers?.map((l) => [l.data.kind, l.box, !!l.carousel]),
      ])
    const hosted = wechatBody(
      withLinks(
        doc,
        allPhotos(doc).map((_, i) => 'https://mmbiz.qpic.cn/demo/' + i),
      ),
    )
    const long = wechatBody(
      withLinks(
        doc,
        allPhotos(doc).map((_, i) => 'https://mmbiz.qpic.cn/demo/' + i + 'a'.repeat(120)),
      ),
    )
    if ([...long].length >= 20000) throw Error('sample too large for draft with hosted links')
    return {
      before: signature(doc),
      after: signature(result.doc),
      missing: result.missing,
      size: [...hosted].length,
    }
  })
  assert.deepEqual(roundTrip.after, roundTrip.before)
  assert.deepEqual(roundTrip.missing, [])
  console.log('OK imported interactive source, sample size with test links:', roundTrip.size)
  await page.evaluate(() => {
    const el = document.createElement('div')
    el.contentEditable = 'true'
    el.id = 'article-paste'
    document.body.append(el)
  })
  await click('导出整篇')
  await page.getByText('检查粘贴结果', { exact: true }).click()
  const check = page.getByLabel('粘贴公众号正文进行检查')
  await check.focus()
  await page.keyboard.press('ControlOrMeta+v')
  await page.locator('.wx-review table').waitFor({ timeout: 4000 })
  const rows = await page
    .locator('.wx-review tbody tr')
    .evaluateAll((nodes) => nodes.map((n) => Array.from(n.cells, (c) => c.textContent)))
  assert.equal(rows.length, 8)
  for (const [label, expected, received] of rows) {
    assert.equal(expected, received, label)
    assert(Number(received) > 0, label)
  }
  await check.evaluate((node) => {
    const data = new DataTransfer()
    data.setData('text/html', '<p>Text</p><img src="https://unloaded.invalid/missing">')
    node.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }),
    )
  })
  assert.equal(await page.locator('.wx-review .different').count(), 8)
  console.log('OK reviewed full and stripped markup locally')
  await page.getByText('使用微信图片地址（选填）').click()
  await click('复制去重配图')
  await page.getByText(/已复制 5 张配图/).waitFor({ timeout: 4000 })
  assert.deepEqual(
    await page.evaluate(async () => {
      const item = (await navigator.clipboard.read())[0]
      const html = await (await item.getType('text/html')).text()
      const temp = document.createElement('template')
      temp.innerHTML = html
      return [
        temp.content.querySelectorAll('img').length,
        temp.content.querySelectorAll('svg').length,
      ]
    }),
    [5, 0],
  )
  await click('复制兼容版')
  await paste(true)
  await page.goto(url + '?cases=1')
  await page.evaluate(async () => {
    const { makeBlock, createArticle } = await import('/src/article.ts')
    const { createLayer } = await import('/src/model.ts')
    const { forClipboard, writeArticle } = await import('/src/wechatCopy.ts')
    const { compatibleArticle } = await import('/src/wechatFallback.ts')
    const { articleBody } = await import('/src/effects.ts')
    const root = document.createElement('div')
    root.id = 'destination'
    root.contentEditable = 'true'
    root.style.width = '360px'
    document.body.replaceChildren(root)
    let pasted = ''
    root.addEventListener('paste', (e) => {
      pasted = e.clipboardData.getData('text/html')
    })
    window.copyFixture = async (name, compatible) => {
      const reversed = name.endsWith('-reverse')
      const kind = name.replace('-reverse', '')
      const b = makeBlock(kind.startsWith('layer-') ? 'overlay' : kind)
      if (kind.startsWith('layer-')) b.item.layers = [createLayer(kind.substring(6))]
      if (kind === 'text') b.item.content = '这里是正文'
      if (reversed) {
        if (kind === 'roll') b.item.reverse = true
        else b.item.layers[0].data.reverse = true
      }
      const input = { ...createArticle(), title: '剪贴板测试', blocks: [b] }
      const before = JSON.stringify(input)
      const signal = new AbortController().signal
      const source = await forClipboard(input, signal, () => {})
      const original = articleBody(source).length
      const output = compatible ? await compatibleArticle(input, signal, () => {}) : source
      root.replaceChildren()
      root.focus()
      pasted = ''
      await writeArticle(output, compatible ? 'static' : 'interactive')
      if (before !== JSON.stringify(input)) throw Error('changed source')
      return original
    }
    window.check = async (compatible) => {
      if (!pasted || !root.children.length) throw Error('empty paste')
      const count = (selector) => root.querySelectorAll(selector).length
      const text = root.textContent
      const stats = {
        length: pasted.length,
        images: count('image,img'),
        svg: count('svg'),
        motion: count('animateTransform'),
        fold: count('details'),
        buttons: count('g[role="button"]'),
        text,
      }
      if (compatible) {
        if (root.querySelector('svg,details,summary,[style*="absolute"]'))
          throw Error('still depends on interactive markup')
        // Conservative local filter, not a claim about the platform's implementation.
        for (const el of root.querySelectorAll('*')) el.removeAttribute('style')
        if (root.textContent !== text) throw Error('filtered text lost')
        for (const el of root.querySelectorAll('img')) {
          await el.decode()
          const bytes = Uint8Array.from(atob(el.src.split(',')[1]), (c) => c.charCodeAt(0))
          if (!el.naturalWidth || !bytes.length || bytes.length >= 1000000)
            throw Error('invalid image')
          if (el.src.startsWith('data:image/gif')) {
            const dec = new ImageDecoder({ data: bytes, type: 'image/gif' })
            await dec.tracks.ready
            stats.frames = dec.tracks.selectedTrack.frameCount
            const canvas = document.createElement('canvas')
            canvas.width = 80
            canvas.height = 60
            const ctx = canvas.getContext('2d')
            const frames = new Set()
            for (let i = 0; i < stats.frames; i++) {
              const { image } = await dec.decode({ frameIndex: i })
              ctx.drawImage(image, 0, 0, 80, 60)
              image.close()
              frames.add(canvas.toDataURL())
            }
            dec.close()
            if (frames.size !== stats.frames) throw Error('repeated GIF frames')
          }
        }
      } else {
        for (const fold of root.querySelectorAll('details')) fold.open = true
        for (const motion of root.querySelectorAll('animateTransform[repeatCount="indefinite"]')) {
          const svg = motion.ownerSVGElement
          svg.pauseAnimations()
          const duration = parseFloat(motion.getAttribute('dur'))
          for (let step = 0; step < 121; step++) {
            svg.setCurrentTime((duration * step) / 120)
            const bounds = svg.getBoundingClientRect()
            if (!bounds.width) throw Error('album is not visible')
            const frames = Array.from(svg.querySelectorAll('image'), (el) =>
              el.getBoundingClientRect(),
            )
            for (const pct of [0.025, 0.33, 0.66, 0.975]) {
              const x = bounds.left + pct * bounds.width
              if (
                !frames.some(
                  (f) => x >= f.left - bounds.width * 0.018 && x <= f.right + bounds.width * 0.018,
                )
              )
                throw Error('blank album at ' + step + ' / ' + pct)
            }
          }
        }
      }
      return stats
    }
  })
  const cases = [
    'text',
    'divider',
    'image',
    'roll',
    'roll-reverse',
    'swipe',
    'reveal',
    'quiz',
    'letter',
    'expand',
    'overlay',
    'overlay-reverse',
    'layer-sticker',
    'layer-caption',
    'layer-hotspot',
    'layer-swipe',
    'layer-roll',
    'layer-reveal',
    'layer-quiz',
  ]
  for (const name of cases) {
    for (const compatible of [false, true]) {
      const original = await page.evaluate(
        ([kind, flag]) => window.copyFixture(kind, flag),
        [name, compatible],
      )
      await page.keyboard.press('ControlOrMeta+v')
      const data = await page.evaluate((flag) => window.check(flag), compatible)
      if (name === 'text') assert.match(data.text, /这里是正文/)
      if (name.includes('reveal')) assert.match(data.text, /它洗净了别的东西/)
      if (name.includes('quiz')) assert.match(data.text, /哺乳动物/)
      if (name === 'letter') assert.match(data.text, /永远的老朋友/)
      if (name === 'expand') assert.match(data.text, /山脚下/)
      if (!compatible) {
        if (name.includes('quiz')) assert.equal(data.buttons, 2)
        if (name.includes('reveal')) assert.equal(data.buttons, 1)
        assert.equal(data.fold, 0)
        if (['letter', 'expand', 'layer-hotspot'].includes(name)) assert.equal(data.buttons, 1)
        if (name === 'swipe') assert.equal(data.svg, 0)
        if (/^(roll|overlay|letter)/.test(name)) {
          assert.equal(data.motion, 1)
          assert(data.length < original * 0.85)
        }
      } else {
        if (/^(roll|letter|layer-roll)/.test(name)) assert.equal(data.frames, 4)
        if (/^(overlay|layer-swipe)/.test(name)) assert.equal(data.frames, 3)
        if (name === 'swipe') assert.equal(data.images, 3)
        if (name === 'layer-hotspot') assert.equal(data.images, 2)
        if (['layer-sticker', 'layer-caption', 'image', 'expand'].includes(name))
          assert.equal(data.images, 1)
      }
    }
    console.log('OK interactive and compatible paste:', name)
  }
  assert.deepEqual(issues, [])
  console.log('OK', cases.length, 'local paste cases in each mode')
} finally {
  await browser?.close()
  await server.close()
}

// Read the actual pasted fragment after editing is disabled. Test mouse hits,
// not just the presence of animation tags in the source.
async function checkInteractions(field) {
  const p = field.page()
  const control = (name) => field.locator('g[aria-label="' + name + '"]')
  const height = () => field.evaluate((el) => el.offsetHeight)
  const open = async (name) => {
    const button = control(name)
    const before = await height()
    await button.locator('text').first().click({ timeout: 3000 })
    await p.waitForTimeout(230)
    assert((await height()) > before + 30, name + ' did not reveal content')
  }
  await open('拆开来信')
  await open('展开详情')
  await control('点击揭晓答案').nth(1).click({ timeout: 3000 })
  await p.waitForTimeout(420)
  assert.equal(
    await control('点击揭晓答案')
      .nth(1)
      .evaluate((e) => getComputedStyle(e).opacity),
    '0',
  )
  await control('海边').click({ timeout: 3000 })
  await p.waitForTimeout(350)
  assert(
    await field
      .getByText(/05 B · 去听海浪/)
      .first()
      .evaluate((el) => {
        const x = el.getBoundingClientRect().x,
          parent = el.ownerSVGElement.getBoundingClientRect()
        return x >= parent.x && x < parent.right
      }),
  )
  const screen = field.locator('svg[aria-label="复古电视机"]')
  const slide = field
    .locator('svg[height="100%"]')
    .filter({ has: p.locator('animateTransform[repeatCount="indefinite"]') })
    .first()
  for (const width of [300, 360, 600]) {
    await field.evaluate((el, w) => (el.style.width = w + 'px'), width)
    const base = await screen.boundingBox(),
      album = await slide.boundingBox()
    assert(
      Math.abs((album.x - base.x) / base.width - 0.125) < 0.01 &&
        Math.abs((album.y - base.y) / base.height - 0.2614) < 0.01 &&
        Math.abs(album.height / base.height - 0.55) < 0.01,
      JSON.stringify({ base, album }),
    )
  }
  const hotspot = control('湖边的风景')
  await hotspot.locator('rect').last().click({ timeout: 3000 })
  await p.waitForTimeout(280)
  assert(await hotspot.evaluate((el) => el.getCTM().e < el.ownerSVGElement.getCTM().e - 30))
  console.log('OK pasted article: live fold, nested reveal, quiz B, aligned TV and clickable image')
}
