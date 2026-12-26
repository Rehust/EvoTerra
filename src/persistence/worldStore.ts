import { openDB } from 'idb'

/** A single manual checkpoint. Each put commits atomically. */
export async function worldStore(data?: string): Promise<string | undefined> {
  const db = await openDB('evoterra', 1, {
    upgrade(database) { database.createObjectStore('worlds') },
  })
  try {
    if (data !== undefined) {
      await db.put('worlds', data, 'checkpoint')
      return
    }
    const value: unknown = await db.get('worlds', 'checkpoint')
    if (value === undefined) return
    if (typeof value !== 'string') throw Error('Unreadable checkpoint')
    return value
  } finally {
    db.close()
  }
}
