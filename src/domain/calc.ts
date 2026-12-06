import type { Account, Budget, Category, PaymentPlan, Statement, Transaction, Goal, Valuation, Project, RecurringRule } from './types'
import { addMonthsISO, daysUntil, fmtShort, inPeriod, type Period } from '../lib/dates'

export const notDeleted = <T extends { deleted_at?: string | null }>(r: T) => !r.deleted_at

// ---------- resumen del período ----------
export interface PeriodSummary {
  income: number
  expense: number
  saving: number // transferencias hacia cuentas de inversión / metas
  cardPayments: number // transferencias hacia tarjetas
  net: number // income - expense
  byCategory: Map<string, number> // gasto por categoría
}

export function summarize(txs: Transaction[], p: Period, accounts: Account[], categories: Category[] = []): PeriodSummary {
  const acc = new Map(accounts.map((a) => [a.id, a]))
  const savingCats = new Set(categories.filter((c) => c.kind === 'saving').map((c) => c.id))
  const s: PeriodSummary = { income: 0, expense: 0, saving: 0, cardPayments: 0, net: 0, byCategory: new Map() }
  for (const t of txs) {
    if (t.deleted_at || !inPeriod(t.date, p) || t.project_id) continue
    if (t.kind === 'income') s.income += t.amount_cents
    else if (t.kind === 'expense' && t.category_id && savingCats.has(t.category_id)) s.saving += t.amount_cents
    else if (t.kind === 'expense') {
      s.expense += t.amount_cents
      const k = t.category_id ?? '_none'
      s.byCategory.set(k, (s.byCategory.get(k) ?? 0) + t.amount_cents)
    } else if (t.kind === 'transfer') {
      const to = t.to_account_id ? acc.get(t.to_account_id) : undefined
      if (to?.type === 'credit_card' || to?.type === 'loan') s.cardPayments += t.amount_cents
      if (to?.type === 'investment') s.saving += t.amount_cents
    }
  }
  s.net = s.income - s.expense
  return s
}

// ---------- presupuestos ----------
export interface BudgetStatus {
  category: Category
  budget: number
  spent: number
  remaining: number
  ratio: number
  level: 'ok' | 'warn' | 'over' | 'none'
}

/** Presupuesto vigente de una categoría en la fecha dada (el más reciente cuyo effective_from <= fecha). */
export function budgetFor(budgets: Budget[], categoryId: string, date: string): Budget | undefined {
  let best: Budget | undefined
  for (const b of budgets) {
    if (b.deleted_at || b.category_id !== categoryId) continue
    if (b.effective_from > date) continue
    if (b.effective_to && b.effective_to < date) continue
    if (!best || b.effective_from > best.effective_from) best = b
  }
  return best
}

export function budgetStatuses(categories: Category[], budgets: Budget[], summary: PeriodSummary, p: Period, threshold = 0.8): BudgetStatus[] {
  const out: BudgetStatus[] = []
  for (const c of categories) {
    if (c.deleted_at || c.archived || c.kind !== 'expense') continue
    const b = budgetFor(budgets, c.id, p.end)
    const budget = b?.amount_cents ?? 0
    const spent = summary.byCategory.get(c.id) ?? 0
    const ratio = budget ? spent / budget : spent > 0 ? 1 : 0
    let level: BudgetStatus['level'] = 'none'
    if (budget || spent) level = ratio > 1 ? 'over' : ratio >= threshold ? 'warn' : 'ok'
    out.push({ category: c, budget, spent, remaining: budget - spent, ratio, level })
  }
  return out.sort((a, b) => a.category.sort - b.category.sort)
}

// ---------- cuentas y saldos ----------
/** ¿Este movimiento cuenta para el saldo? Solo los registrados después del instante en que se fijó el saldo. */
export function countsForBalance(a: Account, t: Transaction): boolean {
  const from = a.meta?.balance_from as string | undefined
  if (!from) return true
  if (t.date > from) return true
  if (t.date < from) return false
  const fixedAt = (a.meta?.balance_fixed_at as string | undefined) ?? a.updated_at
  return t.created_at > fixedAt
}

/** Saldo = saldo fijado + movimientos registrados después del cuadre. */
export function accountBalance(a: Account, txs: Transaction[]): number {
  let bal = a.opening_balance_cents
  for (const t of txs) {
    if (t.deleted_at || !countsForBalance(a, t)) continue
    if (t.kind === 'expense' && t.account_id === a.id) bal -= t.amount_cents
    else if (t.kind === 'income' && t.account_id === a.id) bal += t.amount_cents
    else if (t.kind === 'transfer') {
      if (t.account_id === a.id) bal -= t.amount_cents
      if (t.to_account_id === a.id) bal += t.amount_cents
    }
  }
  return bal
}

// ---------- tarjetas: estado del último corte ----------
export interface StatementStatus {
  account: Account
  statement?: Statement
  paid: number
  remaining: number
  newCharges: number
  daysLeft: number | null
  level: 'ok' | 'soon' | 'late' | 'none'
}

export function statementStatus(account: Account, statements: Statement[], txs: Transaction[], soonDays = 7): StatementStatus {
  const st = statements
    .filter((s) => !s.deleted_at && s.account_id === account.id)
    .sort((a, b) => (a.cut_date < b.cut_date ? 1 : -1))[0]
  if (!st) return { account, paid: 0, remaining: 0, newCharges: 0, daysLeft: null, level: 'none' }
  let paid = 0
  let newCharges = 0
  for (const t of txs) {
    if (t.deleted_at || t.date <= st.cut_date) continue
    if (t.kind === 'transfer' && t.to_account_id === account.id) paid += t.amount_cents
    if (t.kind === 'expense' && t.account_id === account.id) newCharges += t.amount_cents
  }
  const remaining = Math.max(0, st.total_due_cents - paid)
  const daysLeft = daysUntil(st.due_date)
  let level: StatementStatus['level'] = 'ok'
  if (remaining > 0) level = daysLeft < 0 ? 'late' : daysLeft <= soonDays ? 'soon' : 'ok'
  return { account, statement: st, paid, remaining, newCharges, daysLeft, level }
}

// ---------- planes de pago ----------
export interface PlanStatus {
  plan: PaymentPlan
  paid: number
  remaining: number
  remainingCents: number
  nextDue: string | null
  lastDue: string
  progress: number
}

export function planStatus(plan: PaymentPlan, txs: Transaction[]): PlanStatus {
  const inApp = txs.filter((t) => !t.deleted_at && t.plan_id === plan.id).length
  const paid = Math.min(plan.total_installments, plan.paid_before + inApp)
  const remaining = plan.total_installments - paid
  return {
    plan,
    paid,
    remaining,
    remainingCents: remaining * plan.installment_cents,
    nextDue: remaining > 0 ? addMonthsISO(plan.first_due, paid) : null,
    lastDue: addMonthsISO(plan.first_due, plan.total_installments - 1),
    progress: plan.total_installments ? paid / plan.total_installments : 1,
  }
}

// ---------- metas ----------
export function goalProgress(goal: Goal, txs: Transaction[]): { saved: number; ratio: number } {
  let saved = 0
  for (const t of txs) {
    if (t.deleted_at) continue
    if (goal.account_id && t.to_account_id === goal.account_id) saved += t.amount_cents
    if (goal.account_id && t.account_id === goal.account_id && t.kind !== 'income') saved -= t.amount_cents
    if (!goal.account_id && goal.category_id && t.category_id === goal.category_id) saved += t.amount_cents
  }
  return { saved, ratio: goal.target_cents ? saved / goal.target_cents : 0 }
}

// ---------- alertas ----------
export interface Alert {
  id: string
  level: 'info' | 'warn' | 'danger'
  group: 'tarjetas' | 'cuotas' | 'presupuesto'
  text: string
  detail: string
  amount?: number
  date?: string
  action?: { label: string; to: string }
}

export function buildAlerts(budgets: BudgetStatus[], cards: StatementStatus[], plans: PlanStatus[], fmt: (c: number) => string): Alert[] {
  const out: Alert[] = []
  for (const c of cards) {
    if (!c.statement) continue
    const st = c.statement
    const due = fmtShort(st.due_date)
    const detail = `Corte del ${fmtShort(st.cut_date)}. Pago de contado ${fmt(st.total_due_cents)}, pagado ${fmt(c.paid)}, pendiente ${fmt(c.remaining)}. Fecha límite ${due}.`
    if (c.level === 'late') out.push({ id: `card-${c.account.id}`, level: 'danger', group: 'tarjetas', text: `${c.account.name}: pago vencido`, detail, amount: c.remaining, date: st.due_date, action: { label: 'Registrar pago', to: '/finanzas/cuentas' } })
    else if (c.level === 'soon') out.push({ id: `card-${c.account.id}`, level: 'warn', group: 'tarjetas', text: `${c.account.name}: vence el ${due}`, detail, amount: c.remaining, date: st.due_date, action: { label: 'Registrar pago', to: '/finanzas/cuentas' } })
  }
  for (const p of plans) {
    if (!p.nextDue) continue
    const d = daysUntil(p.nextDue)
    if (d >= 0 && d <= 3) out.push({ id: `plan-${p.plan.id}`, level: 'info', group: 'cuotas', text: `${p.plan.name}: cuota ${p.paid + 1} de ${p.plan.total_installments}`, detail: `${d === 0 ? 'Vence hoy' : d === 1 ? 'Vence mañana' : `Vence el ${fmtShort(p.nextDue)}`}. Llevas ${p.paid} pagadas, faltan ${p.remaining}. Termina el ${fmtShort(p.lastDue)}.`, amount: p.plan.installment_cents, date: p.nextDue, action: { label: 'Registrar cuota', to: '/finanzas/patrimonio' } })
  }
  const over = budgets.filter((b) => b.level === 'over' && b.budget > 0).sort((a, b) => a.remaining - b.remaining)
  for (const b of over) out.push({ id: `b-${b.category.id}`, level: 'danger', group: 'presupuesto', text: `${b.category.name}: se pasó por ${fmt(-b.remaining)}`, detail: `Gastado ${fmt(b.spent)} de un presupuesto de ${fmt(b.budget)}.`, action: { label: 'Ver movimientos', to: '/finanzas/movimientos' } })
  const warn = budgets.filter((b) => b.level === 'warn' && b.budget > 0).sort((a, b) => b.ratio - a.ratio)
  for (const b of warn) out.push({ id: `b-${b.category.id}`, level: 'warn', group: 'presupuesto', text: `${b.category.name}: quedan ${fmt(b.remaining)}`, detail: `Gastado ${fmt(b.spent)} de ${fmt(b.budget)} (${Math.round(b.ratio * 100)} %).`, action: { label: 'Ver movimientos', to: '/finanzas/movimientos' } })
  const rank = { danger: 0, warn: 1, info: 2 }
  return out.sort((a, b) => rank[a.level] - rank[b.level])
}

// ---------- inversiones ----------
export interface InvestmentStatus {
  account: Account
  contributed: number   // aportes netos (entradas - retiros)
  value: number         // último valor registrado, o lo aportado si no hay
  lastValuation?: Valuation
  gain: number
  gainPct: number
}

export function investmentStatus(account: Account, txs: Transaction[], vals: Valuation[]): InvestmentStatus {
  let contributed = account.opening_balance_cents
  for (const t of txs) {
    if (t.deleted_at) continue
    if (t.to_account_id === account.id && t.kind === 'transfer') contributed += t.amount_cents
    if (t.account_id === account.id && t.kind === 'income') contributed += t.amount_cents
    if (t.account_id === account.id && t.kind !== 'income') contributed -= t.amount_cents
  }
  const last = vals.filter((v) => !v.deleted_at && v.account_id === account.id).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  const value = last ? last.value_cents : contributed
  const gain = value - contributed
  return { account, contributed, value, lastValuation: last, gain, gainPct: contributed ? gain / contributed : 0 }
}

// ---------- proyectos ----------
export interface ProjectStatus {
  project: Project
  invested: number    // gastos y aportes del proyecto
  returned: number    // ingresos y retiros del proyecto
  value: number       // última valoración; si no hay: negocio = 0, bien/fondo = invertido - retirado
  lastValuation?: Valuation
  result: number      // value + returned - invested
  resultPct: number
  count: number
}

export function projectStatus(project: Project, txs: Transaction[], vals: Valuation[]): ProjectStatus {
  let invested = 0, returned = 0, count = 0
  for (const t of txs) {
    if (t.deleted_at || t.project_id !== project.id) continue
    count++
    if (t.kind === 'expense') invested += t.amount_cents
    else if (t.kind === 'income') returned += t.amount_cents
  }
  const last = vals.filter((v) => !v.deleted_at && v.project_id === project.id).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  const value = last ? last.value_cents : project.kind === 'business' ? 0 : Math.max(0, invested - returned)
  const result = value + returned - invested
  return { project, invested, returned, value, lastValuation: last, result, resultPct: invested ? result / invested : 0, count }
}

// ---------- flujo de los próximos días ----------
export interface UpcomingItem { date: string; name: string; amount: number; kind: 'in' | 'out'; source: 'recurring' | 'statement' | 'plan' }
export interface CashFlow { available: number; incoming: number; outgoing: number; after: number; items: UpcomingItem[]; balancesSet: boolean }

export function cashFlow(days: number, today: string, accounts: Account[], txs: Transaction[], rules: RecurringRule[], statements: Statement[], plans: PaymentPlan[]): CashFlow {
  const end = addDaysISO(today, days)
  const liquid = accounts.filter((a) => a.type === 'cash' || a.type === 'bank')
  const available = liquid.reduce((t, a) => t + accountBalance(a, txs), 0)
  const balancesSet = liquid.some((a) => a.opening_balance_cents !== 0 || a.meta?.balance_from)
  const items: UpcomingItem[] = []
  const planCovered = new Set<string>()
  for (const r of rules) {
    if (r.deleted_at || !r.active) continue
    let d = r.next_date; let guard = 0
    while (d <= end && guard++ < 10) {
      if (d >= today && r.kind !== 'transfer') items.push({ date: d, name: r.name, amount: r.amount_cents, kind: r.kind === 'income' ? 'in' : 'out', source: 'recurring' })
      if (r.plan_id) planCovered.add(r.plan_id)
      d = r.frequency === 'weekly' ? addDaysISO(d, 7) : r.frequency === 'biweekly' ? addDaysISO(d, 14) : r.frequency === 'yearly' ? addMonthsISO(d, 12) : addMonthsISO(d, 1)
    }
  }
  for (const a of accounts.filter((x) => x.type === 'credit_card' || x.type === 'loan')) {
    const st = statementStatus(a, statements, txs)
    if (st.statement && st.remaining > 0 && st.statement.due_date >= today && st.statement.due_date <= end) items.push({ date: st.statement.due_date, name: `Pago ${a.name}`, amount: st.remaining, kind: 'out', source: 'statement' })
  }
  for (const p of plans) {
    if (planCovered.has(p.id)) continue
    const ps = planStatus(p, txs)
    if (ps.nextDue && ps.nextDue >= today && ps.nextDue <= end) items.push({ date: ps.nextDue, name: `${p.name} · cuota ${ps.paid + 1}`, amount: p.installment_cents, kind: 'out', source: 'plan' })
  }
  items.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.kind === 'in' ? -1 : 1))
  const incoming = items.filter((i) => i.kind === 'in').reduce((t, i) => t + i.amount, 0)
  const outgoing = items.filter((i) => i.kind === 'out').reduce((t, i) => t + i.amount, 0)
  return { available, incoming, outgoing, after: available + incoming - outgoing, items, balancesSet }
}

function addDaysISO(iso: string, n: number) { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
