import { addDays, addMonths, format, parseISO, startOfMonth, endOfMonth, differenceInCalendarDays } from 'date-fns'
import { es } from 'date-fns/locale'
import type { ISODate, Workspace } from '../domain/types'

export const todayISO = (): ISODate => format(new Date(), 'yyyy-MM-dd')
export const toISO = (d: Date): ISODate => format(d, 'yyyy-MM-dd')
export const fromISO = (s: ISODate): Date => parseISO(s)

export interface Period {
  start: ISODate // inclusive
  end: ISODate // inclusive
  label: string
  key: string // 'YYYY-MM' del mes que lo identifica
}

/** Período que contiene `date` según la configuración del espacio. */
export function periodFor(date: Date, ws: Pick<Workspace, 'period_mode' | 'period_start_day'>): Period {
  if (ws.period_mode === 'cycle' && ws.period_start_day > 1) {
    const d = ws.period_start_day
    let start = new Date(date.getFullYear(), date.getMonth(), d)
    if (date.getDate() < d) start = addMonths(start, -1)
    const end = addDays(addMonths(start, 1), -1)
    return {
      start: toISO(start),
      end: toISO(end),
      label: `${format(start, 'd MMM', { locale: es })} – ${format(end, 'd MMM yyyy', { locale: es })}`,
      key: format(end, 'yyyy-MM'),
    }
  }
  const s = startOfMonth(date)
  const e = endOfMonth(date)
  return { start: toISO(s), end: toISO(e), label: capitalize(format(s, 'MMMM yyyy', { locale: es })), key: format(s, 'yyyy-MM') }
}

export function shiftPeriod(p: Period, ws: Pick<Workspace, 'period_mode' | 'period_start_day'>, delta: number): Period {
  const anchor = addMonths(fromISO(p.start), delta)
  return periodFor(addDays(anchor, 1), ws)
}

export function inPeriod(date: ISODate, p: Period): boolean {
  return date >= p.start && date <= p.end
}

export function daysUntil(date: ISODate): number {
  return differenceInCalendarDays(fromISO(date), new Date())
}

export function fmtDay(date: ISODate, withYear = false): string {
  return format(fromISO(date), withYear ? "d 'de' MMM yyyy" : "EEE d 'de' MMM", { locale: es })
}

/** '29 nov' en dos líneas cortas para columnas de lista: devuelve 'd' y 'MMM'. */
export function fmtDayNum(date: ISODate): string {
  return format(fromISO(date), 'd MMM', { locale: es }).replace('.', '')
}

export function fmtShort(date: ISODate): string {
  return format(fromISO(date), 'd MMM', { locale: es })
}

export function addMonthsISO(date: ISODate, n: number): ISODate {
  return toISO(addMonths(fromISO(date), n))
}

export function monthsBetween(a: ISODate, b: ISODate): number {
  const da = fromISO(a)
  const db = fromISO(b)
  return (db.getFullYear() - da.getFullYear()) * 12 + (db.getMonth() - da.getMonth())
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
