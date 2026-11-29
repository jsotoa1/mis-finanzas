import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { createLocalWorkspace, getCurrentWorkspaceId, setCurrentWorkspaceId } from '../lib/repo'
import { startAutoSync } from '../lib/sync'
import { supabase, cloudEnabled } from '../lib/supabase'
import { formatMoney } from '../lib/money'
import { periodFor, type Period } from '../lib/dates'
import type { Account, Budget, Category, Goal, PaymentPlan, Project, Statement, Transaction, Valuation, Workspace } from '../domain/types'
import { notDeleted } from '../domain/calc'

interface Store {
  ready: boolean
  ws: Workspace | null
  user: { id: string; email?: string } | null
  categories: Category[]
  accounts: Account[]
  transactions: Transaction[]
  budgets: Budget[]
  statements: Statement[]
  plans: PaymentPlan[]
  goals: Goal[]
  valuations: Valuation[]
  projects: Project[]
  period: Period
  setPeriod: (p: Period) => void
  fmt: (cents: number, opts?: { compact?: boolean; sign?: boolean }) => string
  switchWorkspace: (id: string) => Promise<void>
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [wsId, setWsId] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<Store['user']>(null)

  // arranque: espacio actual o crear uno local con los datos de ejemplo
  useEffect(() => {
    void (async () => {
      let id = await getCurrentWorkspaceId()
      if (!id) {
        const ws = await createLocalWorkspace('Mis finanzas')
        id = ws.id
      }
      setWsId(id)
      setReady(true)
    })()
  }, [])

  // sesión de nube (opcional)
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ? { id: data.session.user.id, email: data.session.user.email } : null))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ? { id: s.user.id, email: s.user.email } : null))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!cloudEnabled || !wsId || !user) return
    return startAutoSync(() => wsId)
  }, [wsId, user])

  const ws = useLiveQuery(() => (wsId ? db.workspaces.get(wsId) : undefined), [wsId]) ?? null
  const categories = useLiveQuery(() => (wsId ? db.categories.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const accounts = useLiveQuery(() => (wsId ? db.accounts.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const transactions = useLiveQuery(() => (wsId ? db.transactions.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const budgets = useLiveQuery(() => (wsId ? db.budgets.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const statements = useLiveQuery(() => (wsId ? db.statements.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const plans = useLiveQuery(() => (wsId ? db.payment_plans.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const goals = useLiveQuery(() => (wsId ? db.goals.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const valuations = useLiveQuery(() => (wsId ? db.valuations.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const projects = useLiveQuery(() => (wsId ? db.projects.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []

  const wsCfg = ws ?? { period_mode: 'month' as const, period_start_day: 1 }
  const [period, setPeriod] = useState<Period>(() => periodFor(new Date(), { period_mode: 'month', period_start_day: 1 }))
  useEffect(() => { setPeriod(periodFor(new Date(), wsCfg)) }, [ws?.period_mode, ws?.period_start_day]) // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Store>(() => ({
    ready, ws, user,
    categories: categories.filter(notDeleted).sort((a, b) => a.sort - b.sort),
    accounts: accounts.filter(notDeleted).sort((a, b) => a.sort - b.sort),
    transactions: transactions.filter(notDeleted).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.created_at < b.created_at ? 1 : -1)),
    budgets: budgets.filter(notDeleted),
    statements: statements.filter(notDeleted),
    plans: plans.filter(notDeleted).filter((p) => !p.archived),
    goals: goals.filter(notDeleted).filter((g) => !g.archived),
    valuations: valuations.filter(notDeleted),
    projects: projects.filter(notDeleted).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name)),
    period, setPeriod,
    fmt: (c, o) => formatMoney(c, ws?.currency ?? 'GTQ', ws?.locale ?? 'es-GT', o),
    switchWorkspace: async (id) => { await setCurrentWorkspaceId(id); setWsId(id) },
  }), [ready, ws, user, categories, accounts, transactions, budgets, statements, plans, goals, valuations, projects, period])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}
