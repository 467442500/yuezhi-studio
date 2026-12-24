import { build } from 'vite'
import { copyFile, readFile, writeFile } from 'node:fs/promises'

await build({
  configFile: false,
  base: '/',
  build: {
    outDir: 'dist/extension',
    rollupOptions: {
      input: { editor: 'index.html', popup: 'extension/popup.html', worker: 'extension/worker.js' },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'worker' ? 'worker.js' : 'assets/[name]-[hash].js',
      },
    },
  },
})
for (const file of ['extension/bridge.js', 'extension/icon.png', 'THIRD_PARTY_NOTICES.txt']) {
  await copyFile(file, 'dist/extension/' + file.split('/').at(-1))
}
const manifest = JSON.parse(await readFile('extension/manifest.json', 'utf8'))
// Sites self-hosting the editor can opt in exactly one HTTPS origin.
if (process.env.YUEZHI_EDITOR_ORIGIN) {
  const url = new URL(process.env.YUEZHI_EDITOR_ORIGIN)
  if (
    url.protocol !== 'https:' ||
    url.hostname.includes('*') ||
    url.hostname === 'mp.weixin.qq.com' ||
    url.port ||
    url.href !== url.origin + '/'
  )
    throw Error('请提供独立的 HTTPS 编辑器源站，例如 https://editor.example.com')
  manifest.content_scripts[0].matches.push(url.origin + '/*')
}
await writeFile('dist/extension/manifest.json', JSON.stringify(manifest, null, 2))
// Extension pages can't receive manifest content scripts. Use the same picker there.
const index = 'dist/extension/index.html'
await writeFile(
  index,
  (await readFile(index, 'utf8')).replace('</head>', '<script src="/bridge.js"></script></head>'),
)
