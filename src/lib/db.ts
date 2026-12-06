import Dexie, { type EntityTable } from 'dexie'
import type {
  Account, Budget, Category, Goal, Habit, HabitLog, Meal, OutboxItem, PaymentPlan, RecurringRule, ReminderRule, Project, ShoppingItem, Statement, StudySession, StudyTopic, Transaction, Valuation, Workspace,
} from '../domain/types'

// Caché local. Misma forma que Postgres. La app lee siempre de aquí;
// la sincronización rellena estas tablas desde la nube y empuja el outbox.
export class CuadraDB extends Dexie {
  workspaces!: EntityTable<Workspace, 'id'>
  categories!: EntityTable<Category, 'id'>
  accounts!: EntityTable<Account, 'id'>
  transactions!: EntityTable<Transaction, 'id'>
  budgets!: EntityTable<Budget, 'id'>
  statements!: EntityTable<Statement, 'id'>
  payment_plans!: EntityTable<PaymentPlan, 'id'>
  goals!: EntityTable<Goal, 'id'>
  recurring_rules!: EntityTable<RecurringRule, 'id'>
  reminder_rules!: EntityTable<ReminderRule, 'id'>
  valuations!: EntityTable<Valuation, 'id'>
  projects!: EntityTable<Project, 'id'>
  study_topics!: EntityTable<StudyTopic, 'id'>
  study_sessions!: EntityTable<StudySession, 'id'>
  habits!: EntityTable<Habit, 'id'>
  habit_logs!: EntityTable<HabitLog, 'id'>
  meals!: EntityTable<Meal, 'id'>
  shopping_items!: EntityTable<ShoppingItem, 'id'>
  outbox!: EntityTable<OutboxItem, 'id'>
  kv!: EntityTable<{ key: string; value: unknown }, 'key'>

  constructor() {
    super('cuadra')
    this.version(1).stores({
      workspaces: 'id',
      categories: 'id, workspace_id, [workspace_id+kind], updated_at',
      accounts: 'id, workspace_id, updated_at',
      transactions: 'id, workspace_id, [workspace_id+date], category_id, account_id, to_account_id, plan_id, updated_at',
      budgets: 'id, workspace_id, category_id, updated_at',
      statements: 'id, workspace_id, account_id, updated_at',
      payment_plans: 'id, workspace_id, updated_at',
      goals: 'id, workspace_id, updated_at',
      recurring_rules: 'id, workspace_id, updated_at',
      reminder_rules: 'id, workspace_id, updated_at',
      outbox: '++id, ts',
      kv: 'key',
    })
    this.version(2).stores({ valuations: 'id, workspace_id, account_id, updated_at' })
    this.version(4).stores({
      study_topics: 'id, workspace_id, updated_at',
      study_sessions: 'id, workspace_id, topic_id, [workspace_id+date], updated_at',
      habits: 'id, workspace_id, updated_at',
      habit_logs: 'id, workspace_id, habit_id, [workspace_id+date], updated_at',
      meals: 'id, workspace_id, [workspace_id+date], updated_at',
      shopping_items: 'id, workspace_id, updated_at',
    })
    this.version(3).stores({ projects: 'id, workspace_id, updated_at', valuations: 'id, workspace_id, account_id, project_id, updated_at', transactions: 'id, workspace_id, [workspace_id+date], category_id, account_id, to_account_id, plan_id, project_id, updated_at' })
  }
}

export const db = new CuadraDB()

export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const r = await db.kv.get(key)
  return (r?.value as T) ?? fallback
}
export async function kvSet(key: string, value: unknown) {
  await db.kv.put({ key, value })
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16)
  })
}
