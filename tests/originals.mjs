import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Exercise the packaged editor offline, including save/reload and all image placements.
export async function originalsTest({ page, shots }) {
  page.setDefaultTimeout(15000)
  const click = (name, root = page) => root.getByRole('button', { name, exact: true }).click()
  const tools = page.locator('.toolbox')
  const upload = async (label, files) => {
    const chooser = page.waitForEvent('filechooser')
    await click(label)
    await (await chooser).setFiles(files)
    await page.locator('.pictitle span').first().getByText(files[0].name, { exact: true }).waitFor()
  }
  const sources = async (container) =>
    container
      .locator('img,image')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('src') || n.getAttribute('href')))
  const verify = (data, expected) => {
    assert.equal(data.length, expected.length)
    for (const [i, file] of expected.entries()) {
      const prefix = 'data:' + file.mimeType + ';base64,'
      assert(data[i].startsWith(prefix), file.name + ' lost its format')
      assert(
        Buffer.from(data[i].slice(prefix.length), 'base64').equals(file.buffer),
        file.name + ' bytes changed',
      )
    }
  }
  await click('关闭')
  await page.setViewportSize({ width: 1270, height: 900 })
  await page.goto(page.url().split('#')[0] + '#new')
  await page.getByLabel('文章标题').fill('原图测试')
  const raw = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1080
    c.height = 6000
    const ctx = c.getContext('2d')
    // Create a transparent, tall PNG larger than the body-image API threshold.
    const pixels = ctx.createImageData(1080, 450)
    let seed = 7
    for (let i = 0; i < pixels.data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      pixels.data[i] = seed >>> 24
    }
    ctx.putImageData(pixels, 0, 0)
    ctx.font = '32px sans-serif'
    ctx.fillText('透明长图', 20, 5850)
    const png = c.toDataURL('image/png')
    c.height = 144
    ctx.putImageData(pixels, 0, 0)
    const webp = c.toDataURL('image/webp')
    c.height = 900
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 1080, 900)
    for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = 255
    ctx.putImageData(pixels, 0, 0)
    ctx.putImageData(pixels, 0, 450)
    return { png, webp, large: c.toDataURL('image/jpeg', 1) }
  })
  const png = {
    name: '长图.png',
    mimeType: 'image/png',
    buffer: Buffer.from(raw.png.split(',')[1], 'base64'),
  }
  const webp = {
    name: '透明.webp',
    mimeType: 'image/webp',
    buffer: Buffer.from(raw.webp.split(',')[1], 'base64'),
  }
  const gif = {
    name: '两帧.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from(
      '47494638396101000100800000000000ffffff' +
        '21f904000a0000002c0000000001000100000202440100' +
        '21f904000a0000002c00000000010001000002024c01003b',
      'hex',
    ),
  }
  const jpeg = {
    name: '照片.jpg',
    mimeType: 'image/jpeg',
    buffer: await readFile('public/album/lake.jpg'),
  }
  const large = {
    name: '大图.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(raw.large.split(',')[1], 'base64'),
  }
  // A valid JPEG with trailing padding exercises the strict byte boundary.
  const boundary = { ...jpeg, name: '临界.jpg', buffer: Buffer.concat([jpeg.buffer], 1_000_000) }
  assert(png.buffer.length > 1000000 && large.buffer.length > 1000000)
  await click('图片', tools)
  const single = page.locator('.single-photo input[type=file]')
  await single.setInputFiles(png)
  await page.getByText('原图 · 1080 × 6000').waitFor()
  await single.setInputFiles({ ...png, buffer: Buffer.from('invalid image') })
  await page.locator('.single-photo [role=alert]').waitFor()
  verify(await sources(page.locator('.sheet')), [png])
  await click('点击展开详情', tools)
  await upload('更换封面', [gif])
  await click('左右滑动相册', tools)
  await upload('全部替换', [webp, jpeg, boundary])
  await click('滚动相册', tools)
  await upload('全部替换', [large, gif])
  await page.getByText('已存到本机').waitFor()
  await page.reload()
  await page.locator('.sheet .chunk').first().waitFor()
  const expected = [png, gif, webp, jpeg, boundary, large, gif, large, gif, large]
  verify(await sources(page.locator('.sheet')), expected)
  await click('整篇预览')
  const preview = page.locator('.reader-body')
  verify(await sources(preview), expected)
  const dims = async (img) =>
    img.evaluate(async (el) => {
      await el.decode()
      return [el.naturalWidth, el.naturalHeight]
    })
  assert.deepEqual(await dims(preview.locator('img')), [1080, 6000])
  await click('继续编辑')
  await click('导出整篇')
  await page.locator('.wx-copies summary').click()
  const report = page.locator('.wx-copies')
  assert.equal(await report.locator('.wx-file').count(), 3)
  await page.locator('.image-issues summary').click()
  const warnings = await page.locator('.image-issues').innerText()
  assert(
    !warnings.includes('长图.png') &&
      warnings.includes('两帧.gif') &&
      warnings.includes('透明.webp') &&
      !warnings.includes('照片.jpg'),
  )
  const optimized = await report.locator('a[download]').evaluateAll((els) => els.map((a) => a.href))
  const copies = optimized.map((src, i) => ({
    name: ['长图.png', '临界.jpg', '大图.jpg'][i],
    mimeType: i === 0 ? 'image/png' : 'image/jpeg',
    buffer: Buffer.from(src.split(',')[1], 'base64'),
  }))
  for (const f of copies) assert(f.buffer.length > 0 && f.buffer.length < 1_000_000)
  const sizes = await report.locator('a[download]').evaluateAll(async (els) =>
    Promise.all(
      els.map(async (a) => {
        const im = new Image()
        im.src = a.href
        await im.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 1
        const ctx = canvas.getContext('2d')
        ctx.drawImage(im, 0, 0, 1, 1)
        return [im.naturalWidth, im.naturalHeight, ctx.getImageData(0, 0, 1, 1).data[3]]
      }),
    ),
  )
  assert.equal(sizes[2][0], 1080)
  assert.equal(sizes[2][1], 900)
  assert(sizes[0][2] < 255)
  assert(Math.abs(sizes[0][0] - (sizes[0][1] * 1080) / 6000) < 1)
  const [poster, limit, compressed] = copies
  const wechat = [poster, gif, webp, jpeg, limit, compressed, gif, compressed, gif, compressed]
  for (const label of ['复制互动正文', '复制静态图文', '复制 HTML 源码']) {
    await page.evaluate(() => {
      window.copiedMarkup = ''
    })
    await click(label)
    await page.waitForFunction(() => !!window.copiedMarkup)
    const refs = await page.evaluate(() => {
      const t = document.createElement('template')
      t.innerHTML = window.copiedMarkup
      return Array.from(
        t.content.querySelectorAll('img,image'),
        (n) => n.getAttribute('src') || n.getAttribute('href'),
      )
    })
    verify(refs, label === '复制静态图文' ? wechat.slice(0, 7) : wechat)
  }
  console.log(
    'OK WeChat copies and 1 MB cutoff',
    copies.map((c, i) => [c.name, c.buffer.length, sizes[i].slice(0, 2)]),
  )
  const imageDownload = page.waitForEvent('download')
  await report.locator('a').first().click()
  const imagePath = join(shots, 'wechat.png')
  await (await imageDownload).saveAs(imagePath)
  assert((await readFile(imagePath)).equals(poster.buffer))
  verify(await sources(page.locator('.sheet')), expected)
  const downloaded = page.waitForEvent('download')
  await click('下载整篇网页')
  const saved = join(shots, 'originals.html')
  await (await downloaded).saveAs(saved)
  await click('关闭')
  await page.reload()
  await page.locator('.sheet .chunk').first().waitFor()
  verify(await sources(page.locator('.sheet')), expected)
  await page.goto(pathToFileURL(saved).href)
  verify(await sources(page.locator('article')), expected)
  assert.deepEqual(await dims(page.locator('article img')), [1080, 6000])
  console.log(
    'OK originals preserved byte for byte across drafts, preview & offline HTML',
    png.buffer.length,
    'bytes PNG',
  )
}
