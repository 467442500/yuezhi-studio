import { createStore, get, set, update } from 'idb-keyval'

// Separate from saved projects. Only extension pages and the worker share this origin.
export type Transfer = {
  title: string
  author: string
  html: string
  photos: string[]
  slots: number
}
export type Pending = Transfer & { id: string; until: number }
const db = createStore('yuezhi-transfer', 'pending')
const slot = 'article'
export async function stage(data: Transfer) {
  const item = { ...data, id: crypto.randomUUID(), until: Date.now() + 30 * 60_000 }
  await set(slot, item, db)
  return item
}
export async function queued() {
  const item = await get<Pending | null>(slot, db)
  if (item && item.until > Date.now()) return item
  if (item) await discard(item.id)
}
export function discard(id: string) {
  return update<Pending | null>(slot, (old) => (old?.id === id ? null : (old ?? null)), db)
}
