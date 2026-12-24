// Only look at the origin and path. Do not pass URL parameters into the transfer.
export const articleOrigin = 'https://mp.weixin.qq.com'
export function target(url) {
  if (!url) return ''
  const { origin, pathname, protocol, hostname } = new URL(url)
  if (origin === articleOrigin && /^\/cgi-bin\/appmsg\/?$/.test(pathname)) return 'article'
  if (
    protocol === 'file:' ||
    (protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname))
  )
    return 'local'
  return ''
}
