import { readWechatConfig } from './wechat-config.mjs'

const suggestions = {
  40001: '请检查开发密钥或重新检查连接。',
  40007: '素材或草稿已失效，请检查微信草稿箱，或选择新建草稿。',
  40013: '请核对公众号 AppID。',
  40014: '连接已失效，请重新检查连接。',
  40035: '请检查标题、封面和正文，必要时改用静态图文。',
  40097: '请检查图文中是否包含不支持的内容。',
  40125: '请核对 AppSecret 与所选公众号是否匹配。',
  40164: '请将本机出口公网 IP 加入微信 API IP 白名单。',
  40243: '公众号开发密钥已冻结，请联系管理员。',
  42001: '连接已过期，请重新检查连接。',
  45009: '接口调用次数已达上限，请稍后再试。',
  45003: '标题过长，请缩短后重试。',
  45004: '正文过长，请减少互动组件或改用静态图文。',
  48001: '公众号缺少此接口权限，请管理员检查素材和草稿权限。',
  61004: '请检查公众号的 API IP 白名单。',
}

function validId(value) {
  return typeof value === 'string' && /^[\w=-]{1,256}$/.test(value)
}
function imageForm(src) {
  if (
    typeof src !== 'string' ||
    src.length > 1_333_360 ||
    !/^data:image\/(jpeg|png);base64,/.test(src)
  )
    throw Error('请使用小于 1 MB 的 JPG 或 PNG 图片。')
  const bytes = Buffer.from(src.slice(src.indexOf(',') + 1), 'base64')
  const png = src.startsWith('data:image/png')
  if (
    bytes.length >= 1_000_000 ||
    !(png
      ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
  )
    throw Error('图片格式或大小不符合要求，请重新选择。')
  const form = new FormData()
  form.set(
    'media',
    new Blob([bytes], { type: png ? 'image/png' : 'image/jpeg' }),
    png ? 'photo.png' : 'photo.jpg',
  )
  return form
}
function draftBody(data) {
  const { title, author, digest, content, cover, previous } = data
  if (typeof title !== 'string' || !title.trim() || [...title].length > 32)
    throw Error('请填写 32 字以内的标题。')
  if (
    typeof author !== 'string' ||
    [...author].length > 16 ||
    typeof digest !== 'string' ||
    [...digest].length > 120
  )
    throw Error('署名最多 16 字，摘要最多 120 字。')
  if (!validId(cover) || (previous !== undefined && !validId(previous)))
    throw Error('草稿或封面信息不完整。')
  if (
    typeof content !== 'string' ||
    !content.trim() ||
    [...content].length >= 20000 ||
    Buffer.byteLength(content) >= 1_000_000
  )
    throw Error('正文须少于 2 万字符且小于 1 MB，请精简内容或改用静态图文。')
  if (
    /<(?:script|iframe|object|embed)\b|<[^>]+\son\w+\s*=|<[^>]+\s(?:src|href)=["'](?!https?:\/\/mmbiz\.qpic\.cn\/)/i.test(
      content,
    )
  )
    throw Error('正文中有未上传的图片或不支持的标签，请检查后重试。')
  const article = {
    article_type: 'news',
    title,
    content,
    thumb_media_id: cover,
    ...(author && { author }),
    ...(digest && { digest }),
  }
  return previous ? { media_id: previous, index: 0, articles: article } : { articles: [article] }
}

// Only explicit, same-origin actions from the local editor reach this adapter.
// Do not relay raw WeChat errors, request URLs, credentials or tokens to the browser.
export function createWechat(env, request = fetch) {
  let session
  let saving = false
  async function call(path, payload, signal, token, label, savingDraft = false) {
    const url = new URL('https://api.weixin.qq.com/cgi-bin/' + path)
    if (token) url.searchParams.set('access_token', token)
    const form = payload instanceof FormData
    let result
    try {
      const response = await request(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
        headers: form ? undefined : { 'Content-Type': 'application/json; charset=utf-8' },
        body: form ? payload : JSON.stringify(payload),
      })
      result = await response.json()
      if (!result || typeof result !== 'object' || (!response.ok && !result.errcode)) throw Error()
    } catch {
      throw Error(
        savingDraft
          ? '微信未返回写入结果，请先检查草稿箱，避免重复创建。'
          : label + '失败，请检查网络后重试。',
      )
    }
    const code = Number(result.errcode ?? 0)
    if (code !== 0) {
      if ([40001, 40014, 42001].includes(code)) session = undefined
      const ip = code === 40164 && String(result.errmsg).match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/)?.[0]
      throw Error(
        label +
          '失败（' +
          code +
          '）。' +
          (suggestions[code] || '请检查公众号权限和文章内容。') +
          (ip ? '当前出口 IP 为 ' + ip : ''),
      )
    }
    return result
  }

  return async function wechat(route, data, signal) {
    const config = await readWechatConfig(env)
    if (route === 'status') return { appid: config?.appid ?? '' }
    if (!config) throw Error('请先配置本机公众号。')
    const { appid, secret } = config
    if (data?.appid !== appid) throw Error('本机账号已变更，请重新打开同步窗口。')
    const upload = route === 'image' || route === 'cover'
    const save = route === 'draft'
    if (!upload && !save && route !== 'check') throw Error('不支持此公众号操作。')
    const payload = upload ? imageForm(data.src) : save ? draftBody(data) : null
    if (save && saving) throw Error('正在写入另一份草稿，请稍后再试。')
    if (save) saving = true
    try {
      if (
        route === 'check' ||
        !session ||
        session.appid !== appid ||
        session.secret !== secret ||
        session.until <= Date.now()
      ) {
        const result = await call(
          'stable_token',
          {
            grant_type: 'client_credential',
            appid,
            secret,
            force_refresh: false,
          },
          signal,
          null,
          '连接公众号',
        )
        if (typeof result.access_token !== 'string' || !result.access_token)
          throw Error('微信未返回凭据，请检查账号配置。')
        session = {
          appid,
          secret,
          token: result.access_token,
          until: Date.now() + (Number(result.expires_in || 7200) - 180) * 1000,
        }
      }
      const token = session.token
      if (route === 'check') return { connected: true }
      if (route === 'image') {
        const { url } = await call('media/uploadimg', payload, signal, token, '上传正文图片')
        if (typeof url !== 'string' || !/^https?:\/\/mmbiz\.qpic\.cn\/[^\s<>"']+$/.test(url))
          throw Error('微信未返回有效的正文图片地址。')
        return { url }
      }
      if (route === 'cover') {
        const { media_id } = await call(
          'material/add_material?type=image',
          payload,
          signal,
          token,
          '上传封面',
        )
        if (!validId(media_id)) throw Error('微信未返回有效的封面素材编号。')
        return { cover: media_id }
      }
      const result = await call(
        data.previous ? 'draft/update' : 'draft/add',
        payload,
        signal,
        token,
        '保存草稿',
        true,
      )
      if (data.previous ? result.errcode !== 0 : !validId(result.media_id))
        throw Error('未能确认写入结果，请先检查微信草稿箱。')
      return { id: data.previous || result.media_id }
    } finally {
      if (save) saving = false
    }
  }
}
