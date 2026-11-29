import { db, uuid, kvGet, kvSet } from './db'
import { refreshPending } from './sync'
import type { SyncTable, Workspace } from '../domain/types'

// Repositorio: toda escritura pasa por aquí.
// 1) guarda en la caché local (la UI reacciona al instante)
// 2) encola en el outbox para la nube (si hay nube)

type Row = { id: string; workspace_id: string; created_at?: string; updated_at?: string; deleted_at?: string | null }

const WS_KEY = 'currentWorkspace'

export async function getCurrentWorkspaceId(): Promise<string | null> {
  return kvGet<string | null>(WS_KEY, null)
}
export async function setCurrentWorkspaceId(id: string) {
  await kvSet(WS_KEY, id)
}

export async function upsert<T extends Row>(table: SyncTable, row: Omit<T, 'id' | 'created_at' | 'updated_at'> & Partial<Pick<T, 'id' | 'created_at'>>): Promise<T> {
  const now = new Date().toISOString()
  const full = { ...row, id: row.id ?? uuid(), created_at: row.created_at ?? now, updated_at: now } as unknown as T
  await (db[table] as unknown as { put: (r: T) => Promise<unknown> }).put(full)
  await db.outbox.add({ table, op: 'upsert', row_id: full.id, payload: full as unknown as Record<string, unknown>, ts: Date.now() })
  void refreshPending()
  return full
}

/** Borrado lógico: conserva historial y sincroniza bien entre dispositivos. */
export async function softDelete(table: SyncTable, id: string) {
  const t = db[table] as unknown as { get: (id: string) => Promise<Row | undefined>; put: (r: Row) => Promise<unknown> }
  const cur = await t.get(id)
  if (!cur) return
  const now = new Date().toISOString()
  const row = { ...cur, deleted_at: now, updated_at: now }
  await t.put(row)
  await db.outbox.add({ table, op: 'upsert', row_id: id, payload: row as unknown as Record<string, unknown>, ts: Date.now() })
  void refreshPending()
}

export async function updateWorkspace(ws: Workspace) {
  const row = { ...ws, updated_at: new Date().toISOString() }
  await db.workspaces.put(row)
  await db.outbox.add({ table: 'workspaces', op: 'upsert', row_id: ws.id, payload: row as unknown as Record<string, unknown>, ts: Date.now() })
  void refreshPending()
}

/** Crea un espacio local (sin cuenta) con catálogos por defecto. */
export async function createLocalWorkspace(name = 'Mi espacio'): Promise<Workspace> {
  const now = new Date().toISOString()
  const ws: Workspace = {
    id: uuid(), name, currency: 'GTQ', locale: 'es-GT', week_start: 1, period_mode: 'month', period_start_day: 1,
    settings: {}, created_at: now, updated_at: now,
  }
  await db.workspaces.put(ws)
  const { defaultCatalogs } = await import('./seed')
  await defaultCatalogs(ws.id)
  await setCurrentWorkspaceId(ws.id)
  return ws
}

export async function exportWorkspace(wsId: string): Promise<string> {
  const tables: SyncTable[] = ['categories', 'accounts', 'transactions', 'budgets', 'statements', 'payment_plans', 'goals', 'recurring_rules', 'reminder_rules', 'valuations', 'projects']
  const out: Record<string, unknown> = { version: 1, exported_at: new Date().toISOString(), workspace: await db.workspaces.get(wsId) }
  for (const t of tables) out[t] = await (db[t] as unknown as { where: (k: string) => { equals: (v: string) => { toArray: () => Promise<unknown[]> } } }).where('workspace_id').equals(wsId).toArray()
  return JSON.stringify(out, null, 1)
}

export async function importWorkspace(json: string, wsId: string) {
  const data = JSON.parse(json) as Record<string, Row[]>
  const tables: SyncTable[] = ['categories', 'accounts', 'transactions', 'budgets', 'statements', 'payment_plans', 'goals', 'recurring_rules', 'reminder_rules', 'valuations', 'projects']
  for (const t of tables) {
    for (const r of data[t] ?? []) await upsert(t, { ...r, workspace_id: wsId } as never)
  }
}

export async function wipeLocal() {
  await db.delete()
  location.reload()
}
