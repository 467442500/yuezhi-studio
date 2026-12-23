import { defineConfig, loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'
import { bridge } from './server/bridge.mjs'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), [
    'YUEZHI_AI_',
    'YUEZHI_WECHAT_',
  ])
  function setup(server) {
    server.middlewares.use(bridge(env))
  }
  return {
    server: { host: '127.0.0.1', port: 5197 },
    preview: { host: '127.0.0.1', port: 5197 },
    plugins: [
      { name: 'yuezhi-local-assistant', configureServer: setup, configurePreviewServer: setup },
    ],
  }
})
