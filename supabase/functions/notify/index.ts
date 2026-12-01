// Edge Function: notify
// - GET  /notify            → { public_key } (clave VAPID pública para suscribirse)
// - POST /notify {action:"test"}  con Authorization: Bearer <jwt del usuario> → envía una notificación de prueba
// - POST /notify {source:"cron"}  con x-cron-key → revisa todos los espacios y envía lo que toque:
//     · tarjeta: faltan N días para la fecha límite y aún hay saldo por pagar
//     · cuota de plan: vence en N días
//     · presupuesto: una categoría superó su monto en el período actual
//     · reporte semanal: domingo a la hora configurada

import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY')!
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com', VAPID_PUBLIC, Deno.env.get('VAPID_PRIVATE_KEY')!)

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type, x-cron-key' } })
const fmtQ = (cents: number) => 'Q ' + (cents / 100).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

interface Sub { id: string; user_id: string; endpoint: string; keys: { p256dh: string; auth: string } }

async function sendTo(userId: string, title: string, body: string, data: Record<string, unknown> = {}) {
  const { data: subs } = await admin.from('push_subscriptions').select('id,user_id,endpoint,keys').eq('user_id', userId)
  let ok = 0
  for (const s of (subs ?? []) as Sub[]) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify({ title, body, data }), { TTL: 60 * 60 * 12 })
      ok++
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode
      if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id) // suscripción muerta
      else console.error('push error', code, (e as Error).message)
    }
  }
  return ok
}

/** Envía una vez por día por (usuario, tipo, referencia). */
async function once(workspaceId: string, userId: string, kind: string, ref: string, today: string, title: string, body: string, data: Record<string, unknown> = {}) {
  const { error } = await admin.from('notification_log').insert({ workspace_id: workspaceId, user_id: userId, kind, ref, sent_on: today, payload: { title, body } })
  if (error) return 0 // ya enviado hoy
  return sendTo(userId, title, body, data)
}

function localParts(tz: string) {
  const now = new Date()
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]))
  const today = `${p.year}-${p.month}-${p.day}`
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday)
  return { today, hour: Number(p.hour), weekday: wd }
}
const addDays = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const addMonths = (iso: string, n: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10) }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)

async function runForWorkspace(ws: { id: string; name: string; timezone: string; period_mode: string; period_start_day: number }) {
  const tz = ws.timezone || 'America/Guatemala'
  const { today, hour, weekday } = localParts(tz)
  // Solo se notifica entre 7:00 y 21:00 hora local
  if (hour < 7 || hour > 21) return 0
  const [{ data: members }, { data: rules }, { data: accounts }, { data: statements }, { data: plans }, { data: cats }, { data: budgets }] = await Promise.all([
    admin.from('workspace_members').select('user_id').eq('workspace_id', ws.id),
    admin.from('reminder_rules').select('type,params,channels,active').eq('workspace_id', ws.id).is('deleted_at', null),
    admin.from('accounts').select('id,name,type,opening_balance_cents,meta,updated_at').eq('workspace_id', ws.id).is('deleted_at', null),
    admin.from('statements').select('id,account_id,cut_date,due_date,total_due_cents').eq('workspace_id', ws.id).is('deleted_at', null),
    admin.from('payment_plans').select('id,name,installment_cents,total_installments,paid_before,first_due').eq('workspace_id', ws.id).is('deleted_at', null).eq('archived', false),
    admin.from('categories').select('id,name,kind').eq('workspace_id', ws.id).is('deleted_at', null),
    admin.from('budgets').select('category_id,amount_cents,effective_from,effective_to').eq('workspace_id', ws.id).is('deleted_at', null),
  ])
  const users = (members ?? []).map((m) => m.user_id as string)
  if (!users.length) return 0
  const rule = (t: string) => (rules ?? []).find((r) => r.type === t && r.active && (r.channels as string[]).includes('push'))
  let sent = 0
  const notifyAll = async (kind: string, ref: string, title: string, body: string, data: Record<string, unknown> = {}) => {
    for (const u of users) sent += await once(ws.id, u, kind, ref, today, title, body, data)
  }
  const dm = (iso: string) => `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}`

  // período actual
  let start: string, end: string
  if (ws.period_mode === 'cycle' && ws.period_start_day > 1) {
    const d = Number(today.slice(8, 10)); const base = today.slice(0, 8) + String(ws.period_start_day).padStart(2, '0')
    start = d >= ws.period_start_day ? base : addMonths(base, -1); end = addDays(addMonths(start, 1), -1)
  } else { start = today.slice(0, 8) + '01'; end = addDays(addMonths(start, 1), -1) }
  const { data: txs } = await admin.from('transactions').select('kind,date,amount_cents,category_id,account_id,to_account_id,project_id').eq('workspace_id', ws.id).is('deleted_at', null).gte('date', addMonths(start, -1))

  // ---- pagos fijos: los automáticos se registran a cualquier hora del día; los manuales entran al resumen de la mañana
  const dueToday: string[] = []
  const dueTomorrow: string[] = []
  const { data: recs } = await admin.from('recurring_rules').select('*').eq('workspace_id', ws.id).is('deleted_at', null).eq('active', true).lte('next_date', addDays(today, 1))
  for (const r of recs ?? []) {
    const advance = (d: string) => r.frequency === 'weekly' ? addDays(d, 7) : r.frequency === 'biweekly' ? addDays(d, 14) : r.frequency === 'yearly' ? addMonths(d, 12) : addMonths(d, 1)
    let next = r.next_date as string
    if (next === addDays(today, 1)) { if (!r.auto_create) dueTomorrow.push(`${r.name} ${fmtQ(r.amount_cents)}`); continue }
    let guard = 0
    while (next <= today && guard++ < 36) {
      if (r.auto_create) {
        const { data: dup } = await admin.from('transactions').select('id').eq('recurring_id', r.id).eq('date', next).is('deleted_at', null).maybeSingle()
        if (!dup) {
          const acc = (accounts ?? []).find((x) => x.id === r.account_id)
          const { error: ie } = await admin.from('transactions').insert({ workspace_id: ws.id, kind: r.kind, date: next, amount_cents: r.amount_cents, currency: 'GTQ', category_id: r.category_id, account_id: r.account_id, to_account_id: r.to_account_id, note: r.name, recurring_id: r.id, plan_id: r.plan_id, project_id: r.project_id, source: 'app', status: 'confirmed', created_by: users[0] })
          if (!ie) await notifyAll('recurring_created', `${r.id}:${next}`, `Se registró ${r.name}`, `${fmtQ(r.amount_cents)}${acc ? ` en ${acc.name}` : ''}, fecha ${dm(next)}. Si no aplica, bórralo en Movimientos.`, { to: '/movimientos' })
        }
      } else if (next === today) dueToday.push(`${r.name} ${fmtQ(r.amount_cents)}`)
      next = advance(next)
    }
    if (next !== r.next_date) await admin.from('recurring_rules').update({ next_date: next, last_run: today }).eq('id', r.id)
  }

  // ---- cuotas de planes que no están como pago fijo
  const rp = rule('plan_due')
  const planLines: string[] = []
  if (rp) {
    const days = Number((rp.params as { days_before?: number }).days_before ?? 2)
    const { data: linked } = await admin.from('recurring_rules').select('plan_id').eq('workspace_id', ws.id).is('deleted_at', null).eq('active', true).not('plan_id', 'is', null)
    const covered = new Set((linked ?? []).map((x) => x.plan_id as string))
    for (const p of plans ?? []) {
      if (covered.has(p.id)) continue
      const { count } = await admin.from('transactions').select('id', { count: 'exact', head: true }).eq('plan_id', p.id).is('deleted_at', null)
      const paid = Math.min(p.total_installments, p.paid_before + (count ?? 0))
      if (paid >= p.total_installments) continue
      const next = addMonths(p.first_due, paid)
      const left = daysBetween(today, next)
      if (left >= 0 && left <= days) planLines.push(`${p.name} cuota ${paid + 1}/${p.total_installments} ${fmtQ(p.installment_cents)} ${left === 0 ? 'hoy' : left === 1 ? 'mañana' : `el ${dm(next)}`}`)
    }
  }

  // ---- tarjetas
  const rs = rule('statement_due')
  const cardLines: string[] = []
  if (rs) {
    const days = Number((rs.params as { days_before?: number }).days_before ?? 3)
    for (const a of (accounts ?? []).filter((x) => x.type === 'credit_card' || x.type === 'loan')) {
      const st = (statements ?? []).filter((x) => x.account_id === a.id).sort((x, y) => (x.cut_date < y.cut_date ? 1 : -1))[0]
      if (!st) continue
      const paid = (txs ?? []).filter((t) => t.kind === 'transfer' && t.to_account_id === a.id && t.date > st.cut_date).reduce((s2, t) => s2 + t.amount_cents, 0)
      const remaining = st.total_due_cents - paid
      const left = daysBetween(today, st.due_date)
      if (remaining <= 0) continue
      if (left < 0) cardLines.push(`${a.name}: VENCIDO, paga ${fmtQ(remaining)} hoy`)
      else if (left === 0) cardLines.push(`${a.name}: paga ${fmtQ(remaining)} HOY`)
      else if (left <= days) cardLines.push(`${a.name}: paga ${fmtQ(remaining)} antes del ${dm(st.due_date)}`)
    }
  }

  // ---- resumen de la mañana (7:00): una sola notificación con lo del día
  if (hour === 7) {
    const lines: string[] = []
    if (cardLines.length) lines.push(...cardLines)
    if (dueToday.length) lines.push(`Hoy: ${dueToday.join(', ')}`)
    if (planLines.length) lines.push(...planLines)
    if (dueTomorrow.length) lines.push(`Mañana: ${dueTomorrow.join(', ')}`)
    if (lines.length) {
      const title = cardLines.some((l) => l.includes('VENCIDO')) ? 'Tienes un pago vencido' : dueToday.length || cardLines.some((l) => l.includes('HOY')) ? `Hoy tienes ${dueToday.length + cardLines.filter((l) => l.includes('HOY')).length} pago${dueToday.length + cardLines.filter((l) => l.includes('HOY')).length === 1 ? '' : 's'}` : 'Pagos de los próximos días'
      await notifyAll('morning', today, title, lines.join(' · '), { to: '/avisos' })
    }
    // dinero corto, solo con saldos reales
    const liquid = (accounts ?? []).filter((a) => a.type === 'cash' || a.type === 'bank')
    const balancesSet = liquid.some((a) => (a.opening_balance_cents ?? 0) !== 0 || (a.meta as { balance_from?: string } | null)?.balance_from)
    if (balancesSet) {
      const horizon = addDays(today, 7)
      const { data: allTx } = await admin.from('transactions').select('kind,date,created_at,amount_cents,account_id,to_account_id').eq('workspace_id', ws.id).is('deleted_at', null)
      let available = 0
      for (const a of liquid) {
        let bal = a.opening_balance_cents ?? 0
        const meta = (a.meta as { balance_from?: string; balance_fixed_at?: string } | null)
        const from = meta?.balance_from ?? '0000-00-00'
        const fixedAt = meta?.balance_fixed_at ?? (a as { updated_at?: string }).updated_at ?? ''
        for (const t of allTx ?? []) {
          if (t.date < from) continue
          if (t.date === from && from !== '0000-00-00' && t.created_at <= fixedAt) continue
          if (t.kind === 'expense' && t.account_id === a.id) bal -= t.amount_cents
          else if (t.kind === 'income' && t.account_id === a.id) bal += t.amount_cents
          else if (t.kind === 'transfer') { if (t.account_id === a.id) bal -= t.amount_cents; if (t.to_account_id === a.id) bal += t.amount_cents }
        }
        available += bal
      }
      const { data: recAll } = await admin.from('recurring_rules').select('kind,amount_cents,next_date').eq('workspace_id', ws.id).is('deleted_at', null).eq('active', true).gte('next_date', today).lte('next_date', horizon)
      let incoming = 0, outgoing = 0
      for (const r of recAll ?? []) { if (r.kind === 'income') incoming += r.amount_cents; else if (r.kind === 'expense') outgoing += r.amount_cents }
      for (const a of (accounts ?? []).filter((x) => x.type === 'credit_card' || x.type === 'loan')) {
        const st = (statements ?? []).filter((x) => x.account_id === a.id).sort((x, y) => (x.cut_date < y.cut_date ? 1 : -1))[0]
        if (!st || st.due_date < today || st.due_date > horizon) continue
        const paid = (txs ?? []).filter((t) => t.kind === 'transfer' && t.to_account_id === a.id && t.date > st.cut_date).reduce((s2, t) => s2 + t.amount_cents, 0)
        if (st.total_due_cents - paid > 0) outgoing += st.total_due_cents - paid
      }
      const after = available + incoming - outgoing
      if (outgoing > 0 && after < 0) await notifyAll('cash_short', today, 'Esta semana no alcanza', `Salen ${fmtQ(outgoing)} y tienes ${fmtQ(available)}${incoming ? ` más ${fmtQ(incoming)} que entran` : ''}. Faltan ${fmtQ(-after)}.`, { to: '/avisos' })
    }
  }

  // ---- presupuesto superado: una vez, a las 19:00 del día que pasa
  const rb = rule('budget_threshold')
  if (rb && hour === 19) {
    const byCat = new Map<string, number>()
    for (const t of txs ?? []) if (t.kind === 'expense' && !t.project_id && t.date >= start && t.date <= end && t.category_id) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.amount_cents)
    for (const c of (cats ?? []).filter((x) => x.kind === 'expense')) {
      const b = (budgets ?? []).filter((x) => x.category_id === c.id && x.effective_from <= end && (!x.effective_to || x.effective_to >= end)).sort((x, y) => (x.effective_from < y.effective_from ? 1 : -1))[0]
      if (!b || b.amount_cents <= 0) continue
      const spent = byCat.get(c.id) ?? 0
      if (spent > b.amount_cents) await notifyAll('budget_over', `${c.id}:${start}`, `${c.name} pasó su presupuesto`, `Llevas ${fmtQ(spent)} y el límite del mes es ${fmtQ(b.amount_cents)}.`, { to: '/avisos' })
    }
  }

  // ---- reporte semanal
  const rw = rule('weekly_report')
  if (rw) {
    const prm = rw.params as { weekday?: number; hour?: number }
    if (weekday === Number(prm.weekday ?? 0) && hour === Number(prm.hour ?? 19)) {
      const weekStart = addDays(today, -6)
      let exp = 0, inc = 0
      const byCatWeek = new Map<string, number>()
      for (const t of txs ?? []) { if (t.date < weekStart || t.date > today || t.project_id) continue; if (t.kind === 'expense') { exp += t.amount_cents; if (t.category_id) byCatWeek.set(t.category_id, (byCatWeek.get(t.category_id) ?? 0) + t.amount_cents) } if (t.kind === 'income') inc += t.amount_cents }
      const top = [...byCatWeek.entries()].sort((x, y) => y[1] - x[1])[0]
      const topName = top ? (cats ?? []).find((c) => c.id === top[0])?.name : null
      const over = byCategoryOver(cats ?? [], budgets ?? [], txs ?? [], start, end)
      await notifyAll('weekly_report', today, `Semana: gastaste ${fmtQ(exp)}`, `${topName ? `Lo más fuerte: ${topName} ${fmtQ(top![1])}. ` : ''}${over.length ? `Pasado el presupuesto: ${over.join(', ')}.` : 'Dentro del presupuesto.'}`, { to: '/' })
    }
  }
  return sent
}

function byCategoryOver(cats: { id: string; name: string; kind: string }[], budgets: { category_id: string; amount_cents: number; effective_from: string; effective_to: string | null }[], txs: { kind: string; date: string; amount_cents: number; category_id: string | null; project_id: string | null }[], start: string, end: string) {
  const byCat = new Map<string, number>()
  for (const t of txs) if (t.kind === 'expense' && !t.project_id && t.date >= start && t.date <= end && t.category_id) byCat.set(t.category_id, (byCat.get(t.category_id) ?? 0) + t.amount_cents)
  const out: string[] = []
  for (const c of cats.filter((x) => x.kind === 'expense')) {
    const b = budgets.filter((x) => x.category_id === c.id && x.effective_from <= end && (!x.effective_to || x.effective_to >= end)).sort((x, y) => (x.effective_from < y.effective_from ? 1 : -1))[0]
    if (b && b.amount_cents > 0 && (byCat.get(c.id) ?? 0) > b.amount_cents) out.push(c.name)
  }
  return out
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return json(204, {})
  if (req.method === 'GET') return json(200, { public_key: VAPID_PUBLIC })
  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { /* vacío */ }

  // Cron: revisar todos los espacios
  if (req.headers.get('x-cron-key') && req.headers.get('x-cron-key') === Deno.env.get('CRON_KEY')) {
    const { data: wss } = await admin.from('workspaces').select('id,name,timezone,period_mode,period_start_day')
    let total = 0
    for (const ws of wss ?? []) { try { total += await runForWorkspace(ws) } catch (e) { console.error('ws', ws.id, (e as Error).message) } }
    return json(200, { ok: true, sent: total, workspaces: wss?.length ?? 0 })
  }

  // Usuario autenticado: prueba o revisión de su propio espacio
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return json(401, { error: 'Sin sesión' })
  const { data: u, error } = await admin.auth.getUser(jwt)
  if (error || !u.user) return json(401, { error: 'Sesión inválida' })
  if (body.action === 'test') {
    const n = await sendTo(u.user.id, 'Mis Finanzas', 'Las notificaciones funcionan en este dispositivo.', { to: '/' })
    return json(200, { ok: true, sent: n })
  }
  if (body.action === 'check' && typeof body.workspace_id === 'string') {
    const { data: ws } = await admin.from('workspaces').select('id,name,timezone,period_mode,period_start_day').eq('id', body.workspace_id).maybeSingle()
    const { data: mem } = await admin.from('workspace_members').select('user_id').eq('workspace_id', body.workspace_id).eq('user_id', u.user.id).maybeSingle()
    if (!ws || !mem) return json(403, { error: 'Sin acceso' })
    return json(200, { ok: true, sent: await runForWorkspace(ws) })
  }
  return json(400, { error: 'Acción desconocida' })
})
