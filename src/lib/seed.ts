import { db, uuid } from './db'
import { upsert } from './repo'
import type { Account, Budget, Category, Goal, PaymentPlan, Project, ReminderRule, Statement, Transaction } from '../domain/types'
// Datos personales de arranque: solo existen en esta Mac (el archivo está fuera del repositorio).
const seedFiles = import.meta.glob('../data/seed.json', { eager: true, import: 'default' }) as Record<string, unknown>
const seedRows = (Object.values(seedFiles)[0] ?? []) as unknown[]
export const hasSeed = seedRows.length > 0

// Catálogos por defecto para un espacio nuevo. Mismo contenido que
// bootstrap_workspace() en SQL, para que local y nube arranquen igual.
export async function defaultCatalogs(wsId: string) {
  const cats: Array<[string, Category['kind'], string]> = [
    ['Vivienda', 'expense', 'home'], ['Deudas y cuotas', 'expense', 'receipt'], ['Súper', 'expense', 'cart'],
    ['Comida fuera', 'expense', 'burger'], ['Transporte', 'expense', 'gas'], ['Salud', 'expense', 'health'],
    ['Servicios', 'expense', 'wifi'], ['Casa', 'expense', 'tools'], ['Ocio', 'expense', 'toy'],
    ['Negocio', 'expense', 'briefcase'], ['Otros', 'expense', 'dots'],
    ['Salario', 'income', 'wallet'], ['Ventas', 'income', 'tag'], ['Otro ingreso', 'income', 'plus'],
    ['Fondo de emergencia', 'saving', 'shield'], ['Inversión', 'saving', 'chart'],
  ]
  let i = 0
  for (const [name, kind, icon] of cats) await upsert<Category>('categories', { workspace_id: wsId, name, kind, icon, sort: ++i, archived: false })
  await upsert<Account>('accounts', { workspace_id: wsId, name: 'Efectivo', type: 'cash', currency: 'GTQ', icon: 'cash', sort: 1, archived: false, opening_balance_cents: 0, meta: {} })
  await upsert<Account>('accounts', { workspace_id: wsId, name: 'Banco', type: 'bank', currency: 'GTQ', icon: 'bank', sort: 2, archived: false, opening_balance_cents: 0, meta: {} })
  const rules: Array<[ReminderRule['type'], Record<string, unknown>, ReminderRule['channels']]> = [
    ['statement_due', { days_before: 3 }, ['inapp', 'push']],
    ['plan_due', { days_before: 2 }, ['inapp', 'push']],
    ['budget_threshold', { threshold: 0.8 }, ['inapp']],
    ['weekly_report', { weekday: 0, hour: 19, minute: 30 }, ['push', 'email']],
  ]
  for (const [type, params, channels] of rules) await upsert<ReminderRule>('reminder_rules', { workspace_id: wsId, type, params, channels, active: true })
}

interface SeedRow { id: string; fecha: string; tipo: string; categoria: string; medio: string; monto: number; nota: string }

/** Carga los movimientos de noviembre 2026 de Eduardo (estados de cuenta) sobre los catálogos del espacio. */
export async function seedNoviembre2026(wsId: string) {
  const cats = await db.categories.where('workspace_id').equals(wsId).toArray()
  const byName = new Map(cats.map((c) => [c.name, c]))
  const ensureCat = async (name: string, kind: Category['kind'], icon: string) => {
    let c = byName.get(name)
    if (!c) {
      c = await upsert<Category>('categories', { workspace_id: wsId, name, kind, icon, sort: 50 + byName.size, archived: false })
      byName.set(name, c)
    }
    return c
  }
  await ensureCat('Tienda gasolinera', 'expense', 'store')
  await ensureCat('Gym', 'expense', 'barbell')
  await ensureCat('Juguetes y colección', 'expense', 'toy')

  const accs = await db.accounts.where('workspace_id').equals(wsId).toArray()
  const accByName = new Map(accs.map((a) => [a.name, a]))
  const ensureAcc = async (name: string, type: Account['type'], meta: Account['meta'] = {}, sort = 10) => {
    let a = accByName.get(name)
    if (!a) {
      a = await upsert<Account>('accounts', { workspace_id: wsId, name, type, currency: 'GTQ', sort, archived: false, opening_balance_cents: 0, meta })
      accByName.set(name, a)
    }
    return a
  }
  const efectivo = await ensureAcc('Efectivo', 'cash')
  let bi = accByName.get('Cuenta BI') ?? accByName.get('Banco')
  if (bi && bi.name === 'Banco') { bi = await upsert<Account>('accounts', { ...bi, name: 'Cuenta BI' }); accByName.set('Cuenta BI', bi) }
  if (!bi) bi = await ensureAcc('Cuenta BI', 'bank')
  const cus = await ensureAcc('Cuscatlán', 'credit_card', { cut_day: 19, due_day: 14, credit_limit_cents: 3_536_000 }, 3)
  const pro = await ensureAcc('Promerica', 'credit_card', { cut_day: 27, due_day: 20, credit_limit_cents: 2_800_000 }, 4)
  const accFor = (medio: string) => (medio === 'Cuscatlán' ? cus : medio === 'Promerica' ? pro : medio === 'Cuenta BI' ? bi! : efectivo)

  const catMap: Record<string, string> = {
    Alquiler: 'Vivienda', 'Lote 1': 'Deudas y cuotas', 'Lote 2': 'Deudas y cuotas', Cuotas: 'Deudas y cuotas',
    Súper: 'Súper', 'Comida fuera': 'Comida fuera', 'Tienda gasolinera': 'Tienda gasolinera', Gasolina: 'Transporte',
    Gym: 'Gym', 'Internet y teléfono': 'Servicios', 'Farmacia y cara': 'Salud', Casa: 'Casa',
    'Juguetes y colección': 'Juguetes y colección', Negocio: 'Negocio', Otros: 'Otros', Salario: 'Salario',
  }

  // Planes de pago
  const deudas = byName.get('Deudas y cuotas')!
  const plans: Array<Omit<PaymentPlan, 'id' | 'created_at' | 'updated_at' | 'workspace_id'> & { match: (r: SeedRow) => boolean }> = [
    { name: 'Lote 1', account_id: null, category_id: deudas.id, installment_cents: 200000, total_installments: 20, paid_before: 12, first_due: '2025-11-01', principal_cents: 4_000_000, rate_monthly: 0, note: 'Precio Q60,000, enganche Q20,000, sin interés', archived: false, match: (r) => r.categoria === 'Lote 1' },
    { name: 'Lote 2', account_id: null, category_id: deudas.id, installment_cents: 327566, total_installments: 48, paid_before: 15, first_due: '2025-08-15', principal_cents: 12_000_000, rate_monthly: 0.0117, note: 'Precio Q120,000 a 48 cuotas. Confirmar tasa con el contrato', archived: false, match: (r) => r.categoria === 'Lote 2' },
    { name: 'Guateprenda (celular)', account_id: pro.id, category_id: deudas.id, installment_cents: 56667, total_installments: 6, paid_before: 1, first_due: '2026-09-30', principal_cents: 340000, rate_monthly: 0, note: 'Visacuotas en Promerica', archived: false, match: (r) => r.nota.startsWith('Guateprenda') },
    { name: 'Óptica Express', account_id: cus.id, category_id: deudas.id, installment_cents: 25250, total_installments: 6, paid_before: 2, first_due: '2026-09-19', principal_cents: 151500, rate_monthly: 0, note: 'Visacuotas en Cuscatlán', archived: false, match: (r) => r.nota.startsWith('Óptica') },
  ]
  const planIds: Array<{ id: string; match: (r: SeedRow) => boolean }> = []
  for (const p of plans) {
    const { match, ...row } = p
    const saved = await upsert<PaymentPlan>('payment_plans', { ...row, workspace_id: wsId, id: `plan-${row.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-') as string })
    planIds.push({ id: saved.id, match })
  }

  // Proyecto del negocio
  const negocio = await upsert<Project>('projects', { id: 'proj-negocio', workspace_id: wsId, name: 'Venta de iPods', kind: 'business', icon: 'briefcase', color: null, note: 'Envíos por Cargo Expreso y repuestos', archived: false })

  // Movimientos
  for (const r of seedRows as SeedRow[]) {
    const plan = planIds.find((p) => p.match(r))
    const base = { workspace_id: wsId, id: r.id, date: r.fecha, amount_cents: Math.round(r.monto * 100), currency: 'GTQ', note: r.nota || null, tags: [] as string[], plan_id: plan?.id ?? null, project_id: r.categoria === 'Negocio' ? negocio.id : null }
    if (r.tipo === 'Gasto') {
      await upsert<Transaction>('transactions', { ...base, kind: 'expense', category_id: byName.get(catMap[r.categoria] ?? 'Otros')?.id ?? null, account_id: accFor(r.medio).id, to_account_id: null })
    } else if (r.tipo === 'Ingreso') {
      await upsert<Transaction>('transactions', { ...base, kind: 'income', category_id: byName.get('Salario')?.id ?? null, account_id: bi!.id, to_account_id: null })
    } else if (r.tipo === 'Pago tarjeta') {
      await upsert<Transaction>('transactions', { ...base, kind: 'transfer', category_id: null, account_id: bi!.id, to_account_id: accFor(r.medio).id })
    }
  }

  // Estados de cuenta vigentes
  await upsert<Statement>('statements', { id: 'st-cus-2026-11', workspace_id: wsId, account_id: cus.id, cut_date: '2026-11-19', due_date: '2026-12-14', total_due_cents: 83115, min_due_cents: 45250, note: null })
  await upsert<Statement>('statements', { id: 'st-pro-2026-11', workspace_id: wsId, account_id: pro.id, cut_date: '2026-11-27', due_date: '2026-12-20', total_due_cents: 444323, min_due_cents: 20000, note: null })

  // Presupuestos (vigentes desde noviembre para poder comparar)
  const topes: Array<[string, number]> = [
    ['Vivienda', 140000], ['Deudas y cuotas', 609483], ['Súper', 90000], ['Comida fuera', 40000], ['Tienda gasolinera', 0],
    ['Transporte', 70000], ['Gym', 21500], ['Servicios', 21000], ['Salud', 15000], ['Casa', 10000], ['Juguetes y colección', 0],
    ['Negocio', 35000], ['Otros', 30000], ['Ocio', 0],
  ]
  for (const [name, cents] of topes) {
    const c = byName.get(name)
    if (c) await upsert<Budget>('budgets', { id: `bud-${c.id}`, workspace_id: wsId, category_id: c.id, amount_cents: cents, effective_from: '2026-11-01', effective_to: null })
  }

  // Meta
  const fe = byName.get('Fondo de emergencia')
  if (fe) await upsert<Goal>('goals', { id: 'goal-fe', workspace_id: wsId, name: 'Fondo de emergencia', target_cents: 1_000_000, category_id: fe.id, account_id: null, due_date: '2027-02-28', note: 'Un mes de gastos', archived: false })
}

export { uuid }
