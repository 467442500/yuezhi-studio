import { useEffect, useRef, useState } from 'react'
import { readPhoto, type Picture } from '../model'
import { allPhotos, type Article } from '../article'
import { parseJSON, reason, structure } from './protocol'
import { z } from 'zod'

export async function post<T>(route: string, data: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/__yuezhi/' + route, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', 'X-Yuezhi': '1' },
    signal,
  }).catch(() => {
    throw Error('请打开本机跃纸服务，再使用 AI 创作。')
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('当前页面没有连接 AI 服务。')
  const result = await response.json()
  if (!response.ok || result.error) throw Error(result.error || '本机服务暂时不可用。')
  return result
}
interface Pair {
  code: string
  secret: string
  config: { command: string; args: string[] }
}
interface Task {
  turnId?: string
  requestId?: string
  revision: number
  action: 'apply' | 'read'
  plan: unknown
}

export type Apply = (
  raw: unknown,
  photos: Picture[],
  revision: number,
  mode: 'replace' | 'edit' | 'auto',
) => { message: string; revision: number }
export function useConnection(run: (task: Task) => unknown, report: (text: string) => void) {
  const [pair, connect] = useState<Pair>()
  const handle = useRef(run)
  handle.current = run
  async function link() {
    try {
      const session = await post<Pair>('link', {})
      connect(session)
      return session
    } catch (e) {
      report(reason(e))
    }
  }
  useEffect(() => {
    if (!pair) return
    const controller = new AbortController()
    const { signal } = controller
    const { code, secret } = pair
    const session = { code, secret }
    async function poll() {
      try {
        while (!signal.aborted) {
          const task = await post<Task>('poll', session, signal)
          if (signal.aborted || !task.requestId) continue
          let result
          try {
            result = handle.current(task)
          } catch (e) {
            result = { error: reason(e) }
          }
          await post('reply', { ...session, requestId: task.requestId, result }, signal)
        }
      } catch (e) {
        if (!signal.aborted) {
          connect(undefined)
          report(reason(e))
        }
      }
    }
    function disconnect() {
      if (signal.aborted) return
      controller.abort()
      void fetch('/__yuezhi/unlink', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Yuezhi': '1' },
        body: JSON.stringify(session),
        keepalive: true,
      }).catch(() => {})
    }
    window.addEventListener('pagehide', disconnect)
    void poll()
    return () => {
      window.removeEventListener('pagehide', disconnect)
      disconnect()
    }
  }, [pair])
  return { pair, link, unlink: () => connect(undefined) }
}

const fileSpec = z.strictObject({
  format: z.literal('yuezhi-project/1'),
  article: z.unknown(),
  media: z
    .array(
      z.strictObject({
        ref: z.string().regex(/^[\w-]{1,80}$/),
        name: z.string().max(512),
        src: z
          .string()
          .max(36000000)
          .regex(/^data:image\/(jpeg|png|gif|webp|avif);base64,/),
      }),
    )
    .max(500),
})
export function downloadProject(doc: Article) {
  const media = new Map<string, Picture>()
  for (const p of allPhotos(doc)) if (p.src.startsWith('data:')) media.set(p.id, p)
  const json = JSON.stringify({
    format: 'yuezhi-project/1',
    article: structure(doc),
    media: Array.from(media.values(), (p) => ({ ref: p.id, name: p.name, src: p.src })),
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
  a.download = (doc.title || '跃纸') + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 15000)
}
export async function openProject(file: File) {
  const raw = parseJSON(await file.text())
  if (!raw || typeof raw !== 'object' || !('format' in raw)) return { plan: raw, photos: [] }
  const { article, media } = fileSpec.parse(raw)
  const photos: Picture[] = []
  for (const m of media) {
    const blob = await (await fetch(m.src)).blob()
    const photo = await readPhoto(new File([blob], m.name, { type: blob.type }))
    photos.push({ ...photo, id: m.ref })
  }
  return { plan: article, photos }
}
