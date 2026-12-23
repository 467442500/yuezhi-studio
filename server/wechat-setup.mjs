import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { readWechatConfig, saveWechatConfig } from './wechat-config.mjs'

async function configure() {
  const { stdin, stdout } = process
  if (!stdin.isTTY) throw Error('请在本机的交互式终端运行 npm run wechat:setup。')
  let silent = false
  const output = new Writable({
    write(chunk, _, done) {
      if (!silent) stdout.write(chunk)
      done()
    },
  })
  const rl = createInterface({ input: stdin, output, terminal: true, historySize: 0 })
  rl.on('SIGINT', () => rl.close())
  try {
    console.log(
      '跃纸 · 配置本机公众号\n密钥仅保存在本机用户目录 ~/.config/yuezhi/wechat.json，请勿分享该文件。',
    )
    const previous = await readWechatConfig({}).catch(() => null)
    if (previous) {
      const yes = await rl.question(
        '已有尾号 ' + previous.appid.slice(-4) + ' 的配置。替换它？输入 y 确认 ',
      )
      if (yes.trim().toLowerCase() !== 'y') return
    }
    const appid = (await rl.question('公众号 AppID  ')).trim()
    stdout.write('公众号 AppSecret（输入时隐藏）  ')
    silent = true
    const secret = (await rl.question('')).trim()
    silent = false
    console.log()
    await saveWechatConfig(appid, secret)
    console.log('配置已保存。将本机出口公网 IP 加入微信 API 白名单，再回到「同步草稿箱」检查连接。')
  } finally {
    rl.close()
  }
}
configure().catch((e) => {
  console.error(e.code ? '保存失败，请检查用户目录的写入权限。' : e.message)
  process.exitCode = 1
})
