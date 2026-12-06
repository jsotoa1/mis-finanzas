// Tipos del dominio. Reflejan 1:1 las tablas de supabase/migrations/0001_init.sql
// para que la caché local (Dexie) y la nube compartan el mismo modelo.

export type UUID = string
export type ISODate = string // 'YYYY-MM-DD'

export type TxKind = 'expense' | 'income' | 'transfer'
export type CategoryKind = 'expense' | 'income' | 'saving'
export type AccountType = 'cash' | 'bank' | 'credit_card' | 'loan' | 'investment'
export type Role = 'owner' | 'editor' | 'viewer'

interface Base {
  id: UUID
  workspace_id: UUID
  created_at: string
  updated_at: string
  deleted_at?: string | null
}

export interface Workspace {
  id: UUID
  name: string
  currency: string
  locale: string
  week_start: number
  period_mode: 'month' | 'cycle'
  period_start_day: number
  settings: Record<string, unknown>
  created_by?: string
  created_at: string
  updated_at: string
}

export interface Category extends Base {
  parent_id?: UUID | null
  name: string
  kind: CategoryKind
  icon?: string | null
  color?: string | null
  sort: number
  archived: boolean
}

export interface CreditCardMeta {
  cut_day?: number
  due_day?: number
  credit_limit_cents?: number
}
export interface LoanMeta {
  principal_cents?: number
  rate_monthly?: number
  installments?: number
}

export interface Account extends Base {
  name: string
  type: AccountType
  currency: string
  icon?: string | null
  color?: string | null
  sort: number
  archived: boolean
  opening_balance_cents: number
  meta: CreditCardMeta & LoanMeta & Record<string, unknown>
}

export interface Transaction extends Base {
  kind: TxKind
  date: ISODate
  amount_cents: number
  currency: string
  category_id?: UUID | null
  account_id?: UUID | null
  to_account_id?: UUID | null
  note?: string | null
  tags: string[]
  recurring_id?: UUID | null
  plan_id?: UUID | null
  project_id?: UUID | null
  attachment_path?: string | null
  created_by?: string | null
  source?: 'app' | 'shortcut' | 'wallet' | 'watch' | 'import'
  status?: 'pending' | 'confirmed'
  merchant?: string | null
  external_id?: string | null
}

export interface Budget extends Base {
  category_id: UUID
  amount_cents: number
  effective_from: ISODate
  effective_to?: ISODate | null
}

export interface Statement extends Base {
  account_id: UUID
  cut_date: ISODate
  due_date: ISODate
  total_due_cents: number
  min_due_cents: number
  note?: string | null
}

export interface PaymentPlan extends Base {
  name: string
  account_id?: UUID | null
  category_id?: UUID | null
  installment_cents: number
  total_installments: number
  paid_before: number
  first_due: ISODate
  principal_cents?: number | null
  rate_monthly?: number | null
  note?: string | null
  archived: boolean
}

export interface Goal extends Base {
  name: string
  target_cents: number
  account_id?: UUID | null
  category_id?: UUID | null
  due_date?: ISODate | null
  note?: string | null
  archived: boolean
}

export interface RecurringRule extends Base {
  name: string
  kind: TxKind
  amount_cents: number
  category_id?: UUID | null
  account_id?: UUID | null
  to_account_id?: UUID | null
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'yearly'
  day_of_month?: number | null
  weekday?: number | null
  next_date: ISODate
  auto_create: boolean
  active: boolean
  plan_id?: UUID | null
  project_id?: UUID | null
  last_run?: ISODate | null
  note?: string | null
}

export type ProjectKind = 'business' | 'asset' | 'fund' | 'other'
export interface Project extends Base {
  name: string
  kind: ProjectKind
  icon?: string | null
  color?: string | null
  note?: string | null
  archived: boolean
}

export interface Valuation extends Base {
  account_id?: UUID | null
  project_id?: UUID | null
  date: ISODate
  value_cents: number
  note?: string | null
}

export type ReminderType =
  | 'statement_due'
  | 'plan_due'
  | 'budget_threshold'
  | 'recurring_due'
  | 'weekly_report'
  | 'custom'

export interface ReminderRule extends Base {
  type: ReminderType
  params: Record<string, unknown>
  channels: Array<'inapp' | 'push' | 'email'>
  active: boolean
}

// ---- Módulos: Hábitos, Comida, Estudio ----
export type HabitKind = 'check' | 'count' | 'minutes'
export interface Habit extends Base {
  name: string
  icon?: string | null
  color?: string | null
  kind: HabitKind
  target: number
  days: number[] // 0 = domingo … 6 = sábado
  time?: string | null // 'HH:MM'
  remind: boolean
  featured: boolean
  study_topic_id?: UUID | null
  aliases: string[]
  note?: string | null
  sort: number
  archived: boolean
}
export interface HabitLog extends Base {
  habit_id: UUID
  date: ISODate
  value: number
  note?: string | null
  source: string
  created_by?: string | null
}
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export interface Meal extends Base {
  date: ISODate
  slot: MealSlot
  name: string
  note?: string | null
  ready: boolean
}
export interface ShoppingItem extends Base {
  name: string
  qty?: string | null
  checked: boolean
  sort: number
}
export interface StudyTopic extends Base {
  name: string
  icon?: string | null
  color?: string | null
  goal_minutes_week: number
  note?: string | null
  sort: number
  archived: boolean
}
export interface StudySession extends Base {
  topic_id: UUID
  date: ISODate
  minutes: number
  note?: string | null
  source: string
  created_by?: string | null
}

// Nombres de tabla sincronizables (mismo nombre en Dexie y en Postgres)
export const SYNC_TABLES = [
  'categories',
  'accounts',
  'transactions',
  'budgets',
  'statements',
  'payment_plans',
  'goals',
  'recurring_rules',
  'reminder_rules',
  'valuations',
  'projects',
  'study_topics',
  'study_sessions',
  'habits',
  'habit_logs',
  'meals',
  'shopping_items',
] as const
export type SyncTable = (typeof SYNC_TABLES)[number]

export interface OutboxItem {
  id?: number
  table: SyncTable | 'workspaces'
  op: 'upsert' | 'delete'
  row_id: UUID
  payload: Record<string, unknown>
  ts: number
}
