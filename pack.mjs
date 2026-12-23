import { readFile, writeFile, readdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const files = {}
for (const path of [
  '/logo.svg',
  ...(await readdir('dist/album')).filter((n) => n.endsWith('.jpg')).map((n) => '/album/' + n),
]) {
  const bytes = await readFile('dist' + path)
  files[path] =
    'data:' +
    (path.endsWith('.jpg') ? 'image/jpeg' : 'image/svg+xml') +
    ';base64,' +
    bytes.toString('base64')
}
const index = await readFile('dist/index.html', 'utf8')
const js = index.match(/<script [^>]*src="([^"]+)"[^>]*><\/script>/)
const css = index.match(/<link rel="stylesheet" [^>]*href="([^"]+)"[^>]*>/)
assert(js && css, 'Build assets not found')
const source = await readFile('dist' + js[1], 'utf8')
const style = await readFile('dist' + css[1], 'utf8')
const notices = await readFile('THIRD_PARTY_NOTICES.txt', 'utf8')
await writeFile('dist/THIRD_PARTY_NOTICES.txt', notices)
const portable = index
  .replace('</head>', () => '<!--\n' + notices.replaceAll('--', '–') + '-->\n</head>')
  .replace(js[0], '')
  .replace('/logo.svg', () => files['/logo.svg'])
  .replace(css[0], () => '<style>' + style + '</style>')
  .replace(
    '</body>',
    () =>
      '<script>window.yuezhiFiles=' +
      JSON.stringify(files) +
      '</script><script type="module">' +
      source.replaceAll(/<\/script/gi, '<\\/script') +
      '</script></body>',
  )
await writeFile('dist/跃纸.html', portable)
