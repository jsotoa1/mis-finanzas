import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, kvGet, kvSet } from '../lib/db'
import { createLocalWorkspace, getCurrentWorkspaceId, setCurrentWorkspaceId } from '../lib/repo'
import { startAutoSync, syncNow } from '../lib/sync'
import { supabase, cloudEnabled } from '../lib/supabase'
import { formatMoney } from '../lib/money'
import { periodFor, type Period } from '../lib/dates'
import type { Account, Budget, Category, Goal, Habit, HabitLog, Meal, PaymentPlan, Project, RecurringRule, ShoppingItem, Statement, StudySession, StudyTopic, Transaction, Valuation, Workspace } from '../domain/types'
import { notDeleted } from '../domain/calc'

export type AuthState = 'loading' | 'anonymous' | 'signed_in'

interface Store {
  ready: boolean
  auth: AuthState
  localMode: boolean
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
  recurring: RecurringRule[]
  habits: Habit[]
  habitLogs: HabitLog[]
  meals: Meal[]
  shopping: ShoppingItem[]
  topics: StudyTopic[]
  sessions: StudySession[]
  dismissed: Record<string, string>
  refreshDismissed: () => Promise<void>
  hideBalances: boolean
  toggleHideBalances: () => Promise<void>
  period: Period
  setPeriod: (p: Period) => void
  fmt: (cents: number, opts?: { compact?: boolean; sign?: boolean }) => string
  switchWorkspace: (id: string) => Promise<void>
  useLocal: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [wsId, setWsId] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [auth, setAuth] = useState<AuthState>(cloudEnabled ? 'loading' : 'anonymous')
  const [localMode, setLocalMode] = useState(false)
  const [user, setUser] = useState<Store['user']>(null)
  const [dismissed, setDismissed] = useState<Record<string, string>>({})
  const [hideBalances, setHideBalances] = useState(false)
  useEffect(() => { void kvGet<boolean>('hideBalances', false).then(setHideBalances) }, [])
  const toggleHideBalances = useCallback(async () => { const v = !hideBalances; setHideBalances(v); await kvSet('hideBalances', v) }, [hideBalances])
  const refreshDismissed = useCallback(async () => setDismissed(await (await import('../lib/dismiss')).getDismissed()), [])
  useEffect(() => { void refreshDismissed() }, [refreshDismissed])

  // Modo local: sin cuenta, todo vive en este dispositivo
  const useLocal = useCallback(async () => {
    await kvSet('localMode', true)
    setLocalMode(true)
    let id = await kvGet<string | null>('localWorkspace', null)
    if (!id || !(await db.workspaces.get(id))) {
      const ws = await createLocalWorkspace('Mis finanzas')
      id = ws.id
      await kvSet('localWorkspace', id)
    }
    await setCurrentWorkspaceId(id)
    setWsId(id)
    setReady(true)
  }, [])

  // Con cuenta: elegir el espacio en la nube (el guardado, el del perfil o el primero) y sincronizar
  const enterCloud = useCallback(async (userId: string) => {
    if (!supabase) return
    const { data: wss } = await supabase.from('workspaces').select('*')
    let list = (wss ?? []) as Workspace[]
    if (list.length === 0) {
      const { data: newId } = await supabase.rpc('bootstrap_workspace', { p_name: 'Mis finanzas' })
      const { data: again } = await supabase.from('workspaces').select('*')
      list = (again ?? []) as Workspace[]
      if (!list.length && newId) list = [{ id: newId as string, name: 'Mis finanzas', currency: 'GTQ', locale: 'es-GT', week_start: 1, period_mode: 'month', period_start_day: 1, settings: {}, created_by: userId, created_at: new Date().toISOString(), updated_at: new Date().toISOString() }]
    }
    await db.workspaces.bulkPut(list)
    const saved = await getCurrentWorkspaceId()
    const { data: prof } = await supabase.from('profiles').select('default_workspace_id').eq('id', userId).maybeSingle()
    const pick = list.find((w) => w.id === saved) ?? list.find((w) => w.id === prof?.default_workspace_id) ?? list[0]
    await setCurrentWorkspaceId(pick.id)
    await kvSet('localMode', false)
    setLocalMode(false)
    setWsId(pick.id)
    setReady(true)
    void syncNow(pick.id)
  }, [])

  // Arranque
  useEffect(() => {
    void (async () => {
      if (!cloudEnabled) { await useLocal(); return }
      const { data } = await supabase!.auth.getSession()
      if (data.session?.user) {
        setUser({ id: data.session.user.id, email: data.session.user.email })
        setAuth('signed_in')
        await enterCloud(data.session.user.id)
      } else {
        setAuth('anonymous')
      }
    })()
  }, [enterCloud, useLocal])

  // Cambios de sesión (login, logout, confirmación por correo)
  useEffect(() => {
    if (!supabase) return
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (s?.user) {
        setUser({ id: s.user.id, email: s.user.email })
        setAuth('signed_in')
        if (event === 'SIGNED_IN') void enterCloud(s.user.id)
      } else {
        setUser(null)
        setAuth('anonymous')
        if (event === 'SIGNED_OUT') { setReady(false); setWsId(null) }
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [enterCloud])

  useEffect(() => {
    if (!cloudEnabled || !wsId || !user || localMode) return
    return startAutoSync(() => wsId)
  }, [wsId, user, localMode])

  // Cerrar sesión: sale de la cuenta y borra la copia local para no dejar datos en el dispositivo
  const signOut = useCallback(async () => {
    await supabase?.auth.signOut()
    await db.delete()
    location.replace(import.meta.env.BASE_URL)
  }, [])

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
  const recurring = useLiveQuery(() => (wsId ? db.recurring_rules.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const habits = useLiveQuery(() => (wsId ? db.habits.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const habitLogs = useLiveQuery(() => (wsId ? db.habit_logs.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const meals = useLiveQuery(() => (wsId ? db.meals.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const shopping = useLiveQuery(() => (wsId ? db.shopping_items.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const topics = useLiveQuery(() => (wsId ? db.study_topics.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []
  const sessions = useLiveQuery(() => (wsId ? db.study_sessions.where('workspace_id').equals(wsId).toArray() : []), [wsId]) ?? []

  const wsCfg = ws ?? { period_mode: 'month' as const, period_start_day: 1 }
  const [period, setPeriod] = useState<Period>(() => periodFor(new Date(), { period_mode: 'month', period_start_day: 1 }))
  useEffect(() => { setPeriod(periodFor(new Date(), wsCfg)) }, [ws?.period_mode, ws?.period_start_day]) // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Store>(() => ({
    ready, auth, localMode, ws, user,
    categories: categories.filter(notDeleted).sort((a, b) => a.sort - b.sort),
    accounts: accounts.filter(notDeleted).sort((a, b) => a.sort - b.sort),
    transactions: transactions.filter(notDeleted).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.created_at < b.created_at ? 1 : -1)),
    budgets: budgets.filter(notDeleted),
    statements: statements.filter(notDeleted),
    plans: plans.filter(notDeleted).filter((p) => !p.archived),
    goals: goals.filter(notDeleted).filter((g) => !g.archived),
    valuations: valuations.filter(notDeleted),
    projects: projects.filter(notDeleted).filter((p) => !p.archived).sort((a, b) => a.name.localeCompare(b.name)),
    recurring: recurring.filter(notDeleted),
    habits: habits.filter(notDeleted).filter((h) => !h.archived).sort((a, b) => a.sort - b.sort || (a.time ?? '99').localeCompare(b.time ?? '99')),
    habitLogs: habitLogs.filter(notDeleted),
    meals: meals.filter(notDeleted),
    shopping: shopping.filter(notDeleted).sort((a, b) => a.sort - b.sort || a.created_at.localeCompare(b.created_at)),
    topics: topics.filter(notDeleted).filter((t) => !t.archived).sort((a, b) => a.sort - b.sort),
    sessions: sessions.filter(notDeleted),
    dismissed, refreshDismissed, hideBalances, toggleHideBalances,
    period, setPeriod,
    fmt: (c, o) => formatMoney(c, ws?.currency ?? 'GTQ', ws?.locale ?? 'es-GT', o),
    switchWorkspace: async (id) => { await setCurrentWorkspaceId(id); setWsId(id) },
    useLocal, signOut,
  }), [ready, auth, localMode, ws, user, categories, accounts, transactions, budgets, statements, plans, goals, valuations, projects, recurring, habits, habitLogs, meals, shopping, topics, sessions, dismissed, refreshDismissed, hideBalances, toggleHideBalances, period, useLocal, signOut])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider missing')
  return s
}
