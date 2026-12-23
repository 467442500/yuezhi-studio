import { homedir } from 'node:os'
import { join } from 'node:path'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

const folder = join(homedir(), '.config', 'yuezhi')
const file = join(folder, 'wechat.json')

function credentials(appid, secret) {
  if (typeof appid !== 'string' || !/^wx[a-z0-9]{16}$/i.test(appid))
    throw Error('请检查公众号 AppID，应为 wx 开头的 18 位字符。')
  if (typeof secret !== 'string' || !/^[a-z0-9_-]{16,128}$/i.test(secret))
    throw Error('请检查公众号 AppSecret，确保填写完整。')
  return { appid, secret }
}

// Read for each operation so setup and disconnect take effect without restarting.
export async function readWechatConfig(env) {
  if (env.YUEZHI_WECHAT_APPID || env.YUEZHI_WECHAT_SECRET)
    return credentials(env.YUEZHI_WECHAT_APPID, env.YUEZHI_WECHAT_SECRET)
  let config
  try {
    config = JSON.parse(await readFile(file, 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw Error('无法读取本机公众号配置，请重新运行 npm run wechat:setup。')
  }
  return credentials(config?.appid, config?.secret)
}

export async function saveWechatConfig(appid, secret) {
  const config = credentials(appid, secret)
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const tmp = join(folder, randomUUID())
  await writeFile(tmp, JSON.stringify(config), { flag: 'wx', mode: 0o600 })
  await rename(tmp, file)
}
