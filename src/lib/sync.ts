import { db, kvGet, kvSet } from './db'
import { supabase, cloudEnabled } from './supabase'
import { SYNC_TABLES, type SyncTable } from '../domain/types'

// Sincronización local ⇄ nube.
// - push: vacía el outbox (upserts/deletes) hacia Postgres.
// - pull: trae filas con updated_at > última sincronización por tabla.
// Resolución de conflictos: gana la última escritura (updated_at).

let running = false
const listeners = new Set<(s: SyncState) => void>()
export interface SyncState { status: 'idle' | 'syncing' | 'error' | 'offline' | 'disabled'; lastSync?: string; pending: number; error?: string }
let state: SyncState = { status: cloudEnabled ? 'idle' : 'disabled', pending: 0 }

export function onSync(fn: (s: SyncState) => void) {
  listeners.add(fn)
  fn(state)
  return () => listeners.delete(fn)
}
function set(p: Partial<SyncState>) {
  state = { ...state, ...p }
  listeners.forEach((l) => l(state))
}

export async function refreshPending() {
  set({ pending: await db.outbox.count() })
}

export async function syncNow(workspaceId: string | null): Promise<void> {
  if (!supabase || !workspaceId || running) return
  const { data: sess } = await supabase.auth.getSession()
  if (!sess.session) return
  if (!navigator.onLine) { set({ status: 'offline' }); return }
  running = true
  set({ status: 'syncing' })
  try {
    await push()
    await pull(workspaceId)
    await kvSet('lastSync', new Date().toISOString())
    set({ status: 'idle', lastSync: new Date().toISOString(), error: undefined })
  } catch (e) {
    set({ status: 'error', error: (e as Error).message })
  } finally {
    running = false
    await refreshPending()
  }
}

async function push() {
  if (!supabase) return
  const items = await db.outbox.orderBy('ts').toArray()
  for (const it of items) {
    if (it.op === 'upsert') {
      const { error } = await supabase.from(it.table).upsert(it.payload, { onConflict: 'id' })
      if (error) throw new Error(`${it.table}: ${error.message}`)
    } else {
      const { error } = await supabase.from(it.table).delete().eq('id', it.row_id)
      if (error) throw new Error(`${it.table}: ${error.message}`)
    }
    await db.outbox.delete(it.id!)
  }
}

async function pull(workspaceId: string) {
  if (!supabase) return
  const cursors = await kvGet<Record<string, string>>('cursors', {})
  for (const table of SYNC_TABLES) {
    const since = cursors[table] ?? '1970-01-01T00:00:00Z'
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('workspace_id', workspaceId)
      .gt('updated_at', since)
      .order('updated_at', { ascending: true })
      .limit(2000)
    if (error) throw new Error(`${table}: ${error.message}`)
    if (data && data.length) {
      await (db[table as SyncTable] as unknown as { bulkPut: (rows: unknown[]) => Promise<unknown> }).bulkPut(data)
      cursors[table] = data[data.length - 1].updated_at as string
    }
  }
  const { data: ws } = await supabase.from('workspaces').select('*').eq('id', workspaceId).maybeSingle()
  if (ws) await db.workspaces.put(ws)
  await kvSet('cursors', cursors)
}

/** Sube todo lo local (modo sin cuenta) a un espacio recién creado en la nube. */
export async function migrateLocalToCloud(localWs: string, cloudWs: string) {
  for (const table of SYNC_TABLES) {
    const rows = await (db[table as SyncTable] as unknown as { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<Record<string, unknown>[]> } } })
      .where('workspace_id').equals(localWs).toArray()
    for (const r of rows) {
      const payload = { ...r, workspace_id: cloudWs }
      await db.outbox.add({ table, op: 'upsert', row_id: r.id as string, payload, ts: Date.now() })
      await (db[table as SyncTable] as unknown as { put: (row: unknown) => Promise<unknown> }).put(payload)
    }
  }
  await refreshPending()
}

export function startAutoSync(getWorkspace: () => string | null) {
  if (!cloudEnabled) return () => {}
  const tick = () => void syncNow(getWorkspace())
  const onlineH = () => tick()
  window.addEventListener('online', onlineH)
  const iv = window.setInterval(tick, 60_000)
  const visH = () => { if (document.visibilityState === 'visible') tick() }
  document.addEventListener('visibilitychange', visH)
  tick()
  return () => {
    window.removeEventListener('online', onlineH)
    document.removeEventListener('visibilitychange', visH)
    window.clearInterval(iv)
  }
}
