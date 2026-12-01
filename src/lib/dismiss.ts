import { kvGet, kvSet } from './db'
import type { Alert } from '../domain/calc'

type Dismissed = Record<string, string> // id -> fecha hasta la que queda oculto (YYYY-MM-DD)

/** Clave estable por aviso: cambia si cambia la fecha o el monto, para que un aviso nuevo sí aparezca. */
export const alertKey = (a: Alert) => `${a.id}|${a.date ?? ''}|${a.amount ?? ''}`

export async function getDismissed(): Promise<Dismissed> {
  const d = await kvGet<Dismissed>('dismissedAlerts', {})
  const today = new Date().toISOString().slice(0, 10)
  const clean: Dismissed = {}
  for (const [k, until] of Object.entries(d)) if (until >= today) clean[k] = until
  return clean
}

export async function dismiss(alerts: Alert[], periodEnd: string) {
  const d = await getDismissed()
  for (const a of alerts) d[alertKey(a)] = a.date ?? periodEnd
  await kvSet('dismissedAlerts', d)
}

export async function restoreAll() {
  await kvSet('dismissedAlerts', {})
}
