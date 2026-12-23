import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

export async function aiTest({ page, url, shots }) {
  await page.setViewportSize({ width: 1270, height: 920 })
  page.setDefaultTimeout(6500)
  const role = (name, root = page) => root.getByRole('button', { name, exact: true })
  const click = (name, root) => role(name, root).click()
  const client = new Client({ name: 'yuezhi-demo', version: '1.0.0' })
  const endpoint = new URL(url)
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('server/mcp.mjs'), endpoint.port],
    }),
  )
  const call = async (name, args = {}, fail = false) => {
    const r = await client.callTool({ name: 'yuezhi_' + name, arguments: args })
    const msg = r.content[0].text
    assert.equal(!!r.isError, fail, msg.slice(0, 500))
    return fail || name === 'guide' ? msg : JSON.parse(msg)
  }
  try {
    assert((await call('guide')).includes('addLayer'))
    const example = JSON.parse(await readFile('examples/夏日放映厅.json', 'utf8'))
    const shared = await call('create', { plan: example })
    assert(shared.url.startsWith(url + '#receive/'), shared.url)
    await page.goto(shared.url)
    await page.waitForURL(/#edit\//)
    const sheet = page.locator('.sheet')
    const title = sheet.locator('.paper-meta button')
    assert.equal(await title.innerText(), example.title)
    await sheet.locator('animateTransform').first().waitFor({ state: 'attached' })
    await page.goto(shared.url)
    await page.getByRole('alert').waitFor()
    await page.goto(url + '#ai')
    await click('毕业季来信')
    await page.getByLabel('添加 AI 素材').setInputFiles('public/album/beach.jpg')
    await page.locator('.ai-photos img').waitFor()
    await click('连接我的 AI')
    await click('允许连接当前画布')
    const code = await page.locator('.pair-code code').innerText()
    const config = JSON.parse(await page.locator('.ai-dialog pre').innerText()).mcpServers.yuezhi
    assert.equal(config.args[0], resolve('server/mcp.mjs'))
    await click('返回创作')
    const read = (wait = false) => call('read', { code, wait })
    const apply = (snapshot, plan, fail = false) =>
      call(
        'apply',
        { code, revision: snapshot.revision, plan, turnId: snapshot.pending?.turnId },
        fail,
      )
    const inbox = read(true)
    await click('提交')
    const snapshot = await inbox
    assert.match(snapshot.pending.prompt, /毕业/)
    assert.equal(snapshot.attached.length, 1)
    assert(!JSON.stringify(snapshot).includes('data:image'))
    const bad = {
      version: 1,
      title: '失败',
      blocks: [{ kind: 'text', content: '你好', color: 'red;background:url(aaa)' }],
    }
    await apply(snapshot, bad, true)
    assert.equal((await read()).article.blocks.length, 0)
    example.blocks[2].layers[0].photos[0] = snapshot.attached[0]
    const res = await apply(snapshot, example)
    await page.getByText('已存到本机').waitFor()
    assert.equal(await title.innerText(), example.title)
    assert.equal(await sheet.locator('.chunk').count(), 6)
    const media = sheet.locator('image').first()
    const original = await media.getAttribute('href')
    assert(original.startsWith('data:image/jpeg'))
    const next = await read()
    assert.equal(next.revision, res.revision)
    assert(!next.pending)
    assert(!JSON.stringify(next).includes('data:image'))
    await page
      .locator('.sheet>.chunk')
      .first()
      .click({ position: { x: 30, y: 52 } })
    await page.getByLabel('在画布中编辑文字').fill('我在画布上手改的开头。')
    await page.getByLabel('在画布中编辑文字').press('Escape')
    await apply(next, { version: 1, title: '过期的修改' }, true)
    const saved = await read()
    assert.equal(saved.article.blocks[0].content, '我在画布上手改的开头。')
    assert.equal(saved.selectedId, 'opening')
    const edit = {
      version: 1,
      title: '手改后继续创作',
      ops: [
        { op: 'update', id: 'letter', changes: { sender: '窗边的同桌' } },
        {
          op: 'update',
          id: 'screen',
          layerId: 'slides',
          changes: { box: { width: 50 }, appearance: { opacity: 90 } },
        },
        {
          op: 'addLayer',
          id: 'screen',
          layer: { kind: 'caption', id: 'words', text: '我们毕业啦' },
        },
        {
          op: 'insert',
          parentId: 'letter',
          block: { id: 'after', kind: 'text', content: '信末寄语' },
        },
        { op: 'move', id: 'after', parentId: 'letter', index: 0 },
        { op: 'remove', id: 'final' },
      ],
    }
    await apply(
      saved,
      { version: 1, ops: [edit.ops[0], { op: 'move', id: 'letter', parentId: 'letter' }] },
      true,
    )
    assert.deepEqual((await read()).article, saved.article)
    await page.getByLabel('创作要求').fill('改署名，加个文字图层，保留开头')
    await click('提交')
    const pending = await read()
    await click('停止生成')
    await apply(pending, edit, true)
    await click('提交')
    const retry = await read()
    await apply(retry, example, true)
    await apply(retry, edit)
    const fresh = await read()
    assert.equal(fresh.article.blocks[3].children[0].content, '信末寄语')
    assert.equal(fresh.article.blocks[2].layers[0].box.width, 50)
    assert.equal(fresh.article.blocks[0].content, saved.article.blocks[0].content)
    assert.equal(fresh.article.blocks[3].sender, '窗边的同桌')
    await click('撤销这次修改')
    assert.deepEqual((await read()).article, saved.article)
    await click('重做')
    await page.screenshot({ path: join(shots, 'mcp-edit.png') })
    await click('整篇预览')
    await page.locator('.reader-body summary').click()
    await page.locator('.reader-body').getByText('信末寄语').waitFor()
    await click('继续编辑')
    await click('管理连接')
    await click('断开连接')
    await click('关闭')
    await call('read', { code }, true)
    await click('JSON')
    const downloading = page.waitForEvent('download')
    await click('下载项目')
    const path = join(shots, 'draft.json')
    await (await downloading).saveAs(path)
    await click('关闭')
    await page.goto(url + '#new')
    await click('AI 创作')
    await click('JSON')
    await page.getByLabel('导入项目').setInputFiles(path)
    await page.locator('.ai-dialog').waitFor({ state: 'detached' })
    assert.equal(await title.innerText(), edit.title)
    assert.equal(await media.getAttribute('href'), original)
    await page.getByText('已存到本机').waitFor()
    await page.reload()
    assert.equal(await title.innerText(), edit.title)
    await page.setViewportSize({ width: 375, height: 810 })
    await page.goto(url + '#ai-demo')
    assert.equal(await title.innerText(), example.title)
    await click('编辑', page.locator('.mobile-tabs'))
    await page.getByLabel('文章标题').fill('手机手改标题')
    await page.waitForURL(/#edit\//)
    await page.reload()
    assert.equal(await title.innerText(), '手机手改标题')
    await page.goto(url + '#ai')
    await page.locator('.ai-intro h3').waitFor()
    assert.equal(await page.locator('.conversation').evaluate((el) => el.scrollTop), 0)
    assert(await page.locator('.toolbox').evaluate((el) => el.scrollWidth <= el.clientWidth))
    console.log(
      'OK MCP creation, paired chat, live editing, validation, conflicts, undo, project round trip',
    )
  } finally {
    await client.close()
  }
}
