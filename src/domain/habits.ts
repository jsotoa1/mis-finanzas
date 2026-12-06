// Cálculos de Hábitos, Comida y Estudio. Puros, sin acceso a datos.
import type { Habit, HabitLog, ISODate, Meal, StudySession, StudyTopic } from './types'

export const DAY_LETTERS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'] // índice = getDay()
export const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date): ISODate => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parse = (s: ISODate) => new Date(s + 'T00:00:00')
export const addDays = (s: ISODate, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d) }
export const weekday = (s: ISODate) => parse(s).getDay()

/** Siete fechas de la semana que contiene `date`, empezando en `weekStart` (1 = lunes). */
export function weekOf(date: ISODate, weekStart = 1): ISODate[] {
  const wd = weekday(date)
  const back = (wd - weekStart + 7) % 7
  const start = addDays(date, -back)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export const isDue = (h: Habit, date: ISODate) => h.days.includes(weekday(date))

/** Valor logrado ese día: registro del hábito o, si está ligado a un tema de estudio, minutos de sesiones. */
export function valueFor(h: Habit, logs: HabitLog[], sessions: StudySession[], date: ISODate): number {
  if (h.study_topic_id) return sessions.filter((s) => s.topic_id === h.study_topic_id && s.date === date).reduce((t, s) => t + s.minutes, 0)
  return logs.filter((l) => l.habit_id === h.id && l.date === date).reduce((t, l) => t + l.value, 0)
}
export const isDone = (h: Habit, logs: HabitLog[], sessions: StudySession[], date: ISODate) => valueFor(h, logs, sessions, date) >= Math.max(1, h.target)

export interface HabitDay { date: ISODate; due: boolean; done: boolean; value: number }
export function habitWeek(h: Habit, logs: HabitLog[], sessions: StudySession[], week: ISODate[]): HabitDay[] {
  return week.map((date) => ({ date, due: isDue(h, date), done: isDone(h, logs, sessions, date), value: valueFor(h, logs, sessions, date) }))
}

/** Días seguidos (solo los que tocaban) cumplidos hasta hoy o ayer. */
export function streak(h: Habit, logs: HabitLog[], sessions: StudySession[], today: ISODate): number {
  let n = 0
  let d = today
  // si hoy toca y aún no está hecho, no rompe la racha
  if (isDue(h, d) && !isDone(h, logs, sessions, d)) d = addDays(d, -1)
  for (let i = 0; i < 400; i++) {
    if (isDue(h, d)) { if (isDone(h, logs, sessions, d)) n++; else break }
    d = addDays(d, -1)
  }
  return n
}

export interface TodayHabit { habit: Habit; done: boolean; value: number }
export function todayHabits(habits: Habit[], logs: HabitLog[], sessions: StudySession[], today: ISODate): TodayHabit[] {
  return habits.filter((h) => isDue(h, today)).map((habit) => ({ habit, done: isDone(habit, logs, sessions, today), value: valueFor(habit, logs, sessions, today) }))
}

export function weekProgress(habits: Habit[], logs: HabitLog[], sessions: StudySession[], week: ISODate[], upTo: ISODate) {
  let due = 0, done = 0, total = 0
  for (const h of habits) for (const d of week) {
    if (!isDue(h, d)) continue
    total++
    if (d <= upTo) { due++; if (isDone(h, logs, sessions, d)) done++ }
  }
  return { due, done, total }
}

export const MEAL_SLOTS: Record<string, string> = { breakfast: 'Desayuno', lunch: 'Almuerzo', dinner: 'Cena', snack: 'Refacción' }
export function mealsFor(meals: Meal[], date: ISODate) {
  const order = ['breakfast', 'lunch', 'snack', 'dinner']
  return meals.filter((m) => m.date === date).sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot))
}
export function nextMeal(meals: Meal[], now: Date): Meal | undefined {
  const today = iso(now)
  const h = now.getHours()
  const list = mealsFor(meals, today)
  const pick = h < 10 ? ['breakfast', 'lunch', 'dinner'] : h < 15 ? ['lunch', 'dinner'] : ['dinner']
  for (const slot of pick) { const m = list.find((x) => x.slot === slot); if (m) return m }
  return list[0]
}

export function minutesInWeek(sessions: StudySession[], week: ISODate[], topicId?: string) {
  const set = new Set(week)
  return sessions.filter((s) => set.has(s.date) && (!topicId || s.topic_id === topicId)).reduce((t, s) => t + s.minutes, 0)
}
export function topicStats(t: StudyTopic, sessions: StudySession[], week: ISODate[]) {
  const minutes = minutesInWeek(sessions, week, t.id)
  return { topic: t, minutes, goal: t.goal_minutes_week, ratio: t.goal_minutes_week ? minutes / t.goal_minutes_week : 0 }
}
export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ''}` : `${m} min`)
