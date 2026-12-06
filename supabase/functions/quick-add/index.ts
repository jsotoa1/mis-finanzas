// Edge Function: POST /functions/v1/quick-add
// Registra un movimiento desde Atajos (iPhone / Apple Watch / Siri) o desde la
// automatización de Wallet. Autentica con una llave personal (header x-api-key).
//
// Cuerpo JSON (todo opcional salvo amount):
// { "amount": 45.5, "kind": "expense"|"income", "category": "Comida fuera", "account": "Cuscatlán",
//   "merchant": "POLLO CAMPERO 165", "note": "almuerzo", "date": "2026-12-01", "external_id": "wallet-abc",
//   "source": "shortcut"|"wallet"|"watch" }
//
// Si no viene categoría, se intenta por reglas de comercio; si no hay regla queda "pending"
// y la app la muestra para confirmar con un toque.

import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

async function sha256(s: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

async function markHabit(workspace_id: string, user_id: string, body: Record<string, unknown>) {
  const name = norm(String(body.habit))
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10)
  const { data: habits } = await admin.from('habits').select('id,name,aliases,kind,target,study_topic_id').eq('workspace_id', workspace_id).is('deleted_at', null).eq('archived', false)
  const h = habits?.find((x) => norm(x.name) === name)
    ?? habits?.find((x) => ((x.aliases as string[]) ?? []).some((a) => norm(a) === name))
    ?? habits?.find((x) => name.includes(norm(x.name)) || ((x.aliases as string[]) ?? []).some((a) => name.includes(norm(a))))
  if (!h) return json(404, { ok: false, message: `No encontré el hábito "${body.habit}". Tienes: ${(habits ?? []).map((x) => x.name).join(', ')}` })
  const value = Math.max(1, Number(body.value) || Number(h.target) || 1)
  if (h.study_topic_id) {
    const { error } = await admin.from('study_sessions').insert({ workspace_id, topic_id: h.study_topic_id, date, minutes: value, source: 'shortcut', created_by: user_id })
    if (error) return json(500, { error: error.message })
    return json(200, { ok: true, message: `${h.name}: ${value} min anotados.` })
  }
  const { data: existing } = await admin.from('habit_logs').select('id').eq('habit_id', h.id).eq('date', date).is('deleted_at', null).limit(1)
  if (existing && existing.length) return json(200, { ok: true, status: 'duplicate', message: `${h.name} ya estaba marcado hoy.` })
  const { error } = await admin.from('habit_logs').insert({ workspace_id, habit_id: h.id, date, value, source: 'shortcut', created_by: user_id })
  if (error) return json(500, { error: error.message })
  return json(200, { ok: true, message: `${h.name}: hecho.` })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Usa POST' })
  const key = req.headers.get('x-api-key') ?? ''
  if (!key) return json(401, { error: 'Falta x-api-key' })

  const { data: who, error: kerr } = await admin.rpc('resolve_api_key', { p_hash: await sha256(key) })
  if (kerr || !who?.length) return json(401, { error: 'Llave inválida' })
  const { workspace_id, user_id } = who[0]

  let body: Record<string, unknown>
  try { body = await req.json() } catch { return json(400, { error: 'JSON inválido' }) }

  // Hábito hecho: { "habit": "gym", "date"?: "2026-12-05", "value"?: 30 }
  if (typeof body.habit === 'string' && body.habit.trim()) return markHabit(workspace_id, user_id, body)

  const amount = Number(String(body.amount ?? '').replace(/[^\d.,-]/g, '').replace(',', '.'))
  if (!Number.isFinite(amount) || amount <= 0) return json(400, { error: 'amount debe ser mayor que 0' })
  const amount_cents = Math.round(amount * 100)
  const kind = body.kind === 'income' ? 'income' : 'expense'
  const merchant = typeof body.merchant === 'string' ? body.merchant.trim() : null
  const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : merchant
  const date = typeof body.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : new Date().toISOString().slice(0, 10)
  const source = ['shortcut', 'wallet', 'watch'].includes(String(body.source)) ? String(body.source) : 'shortcut'
  const external_id = typeof body.external_id === 'string' ? body.external_id : null

  // Catálogos del espacio
  const [{ data: cats }, { data: accs }, { data: rules }] = await Promise.all([
    admin.from('categories').select('id,name,kind').eq('workspace_id', workspace_id).is('deleted_at', null),
    admin.from('accounts').select('id,name,type,meta').eq('workspace_id', workspace_id).is('deleted_at', null),
    admin.from('merchant_rules').select('pattern,category_id,account_id').eq('workspace_id', workspace_id).is('deleted_at', null),
  ])
  const findCat = (name?: unknown) => typeof name === 'string' ? cats?.find((c) => norm(c.name) === norm(name) && c.kind === kind) : undefined
  // Cuenta por nombre o por alias (p. ej. el nombre con que Wallet reporta la tarjeta)
  const findAcc = (name?: unknown) => {
    if (typeof name !== 'string' || !name.trim()) return undefined
    const n = norm(name)
    return accs?.find((a) => norm(a.name) === n || n.includes(norm(a.name)))
      ?? accs?.find((a) => ((a.meta?.aliases as string[] | undefined) ?? []).some((al) => n.includes(norm(al))))
  }

  let category_id = findCat(body.category)?.id ?? null
  let account_id = findAcc(body.account)?.id ?? null
  if ((!category_id || !account_id) && merchant && rules?.length) {
    const m = norm(merchant)
    const rule = rules.find((r) => m.includes(r.pattern))
    if (rule) { category_id ??= rule.category_id; account_id ??= rule.account_id }
  }
  // Tarjeta desconocida reportada por Wallet: se crea la cuenta con ese nombre para que el usuario la ajuste
  if (!account_id && typeof body.account === 'string' && body.account.trim()) {
    const { data: created } = await admin.from('accounts').insert({ workspace_id, name: body.account.trim(), type: 'bank', currency: 'GTQ', icon: 'card', sort: 50, meta: { from_wallet: true, aliases: [norm(body.account)] } }).select('id,name,type,meta').single()
    if (created) { account_id = created.id; accs?.push(created) }
  }
  if (!account_id) account_id = accs?.find((a) => a.type === 'cash')?.id ?? accs?.[0]?.id ?? null

  const status = category_id ? 'confirmed' : 'pending'
  const row = { workspace_id, kind, date, amount_cents, currency: 'GTQ', category_id, account_id, note, merchant, source, status, external_id, created_by: user_id, tags: [] as string[] }

  // Duplicado reciente (Wallet a veces dispara dos veces): mismo monto, comercio y cuenta en los últimos 45 segundos
  if (!external_id) {
    const since = new Date(Date.now() - 45 * 1000).toISOString()
    let dq = admin.from('transactions').select('id').eq('workspace_id', workspace_id).eq('amount_cents', amount_cents).eq('kind', kind).gte('created_at', since).is('deleted_at', null)
    if (merchant) dq = dq.eq('merchant', merchant)
    if (account_id) dq = dq.eq('account_id', account_id)
    const { data: recent } = await dq.limit(1)
    if (recent && recent.length) return json(200, { ok: true, id: recent[0].id, status: 'duplicate', message: 'Ya estaba registrado.' })
  }
  const q = external_id
    ? admin.from('transactions').upsert(row, { onConflict: 'workspace_id,external_id', ignoreDuplicates: true }).select('id').maybeSingle()
    : admin.from('transactions').insert(row).select('id').single()
  const { data, error } = await q
  if (error) return json(500, { error: error.message })

  const catName = cats?.find((c) => c.id === category_id)?.name
  const accName = accs?.find((a) => a.id === account_id)?.name
  return json(200, {
    ok: true, id: data?.id ?? null, status,
    message: status === 'confirmed'
      ? `Anotado: Q${amount.toFixed(2)} en ${catName} (${accName})`
      : `Anotado Q${amount.toFixed(2)} (${accName}). Falta la categoría, confírmala en Cuadra.`,
  })
})
