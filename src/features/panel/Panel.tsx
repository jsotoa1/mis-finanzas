import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStore } from '../../app/store'
import { budgetStatuses, buildAlerts, cashFlow, planStatus, statementStatus, summarize } from '../../domain/calc'
import { DAY_NAMES, addDays, fmtMin, habitWeek, iso, minutesInWeek, nextMeal, streak, todayHabits, weekOf, MEAL_SLOTS } from '../../domain/habits'
import { alertKey } from '../../lib/dismiss'
import { fmtShort } from '../../lib/dates'
import { Icon } from '../../ui/components'
import { Ring } from '../../ui/Ring'

interface Tile {
  id: string
  to: string
  icon: string
  title: string
  color: string
  ratio: number
  center: string | { icon: string }
  lines: string[]
  urgency: 0 | 1 | 2 // 2 = rojo, 1 = pronto
}

function useClock(ms = 30_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const iv = setInterval(() => setNow(new Date()), ms); return () => clearInterval(iv) }, [ms])
  return now
}
function useWide(px = 700) {
  const [wide, setWide] = useState(() => window.matchMedia(`(min-width: ${px}px)`).matches)
  useEffect(() => { const mq = window.matchMedia(`(min-width: ${px}px)`); const h = () => setWide(mq.matches); mq.addEventListener('change', h); return () => mq.removeEventListener('change', h) }, [px])
  return wide
}

const COLORS = { hoy: 'var(--accent)', gym: 'var(--next)', gasto: 'var(--accent)', tarjetas: 'var(--warn)', comida: 'var(--food)', estudio: 'var(--study)' }

export function Panel() {
  const s = useStore()
  const ws = s.ws!
  const now = useClock()
  const today = iso(now)
  const week = weekOf(today, ws.week_start)
  const wide = useWide()
  const nav = useNavigate()
  const money = (c: number) => s.fmt(c, { compact: true })

  const tiles = useMemo<Tile[]>(() => {
    const out: Tile[] = []
    // Hoy
    const th = todayHabits(s.habits.filter((h) => !h.featured), s.habitLogs, s.sessions, today)
    const done = th.filter((t) => t.done).length
    const pend = th.filter((t) => !t.done).sort((a, b) => (a.habit.time ?? '99').localeCompare(b.habit.time ?? '99'))
    out.push({ id: 'hoy', to: '/habitos', icon: 'checkbox', title: 'Hoy', color: COLORS.hoy, ratio: th.length ? done / th.length : 1, center: th.length ? `${done}/${th.length}` : '—',
      lines: th.length === 0 ? ['Nada programado para hoy'] : pend.length === 0 ? ['Todo hecho'] : pend.slice(0, 3).map((p) => `${p.habit.name}${p.habit.time ? ` · ${p.habit.time}` : ''}`),
      urgency: pend.some((p) => p.habit.time && p.habit.time < `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`) ? 1 : 0 })
    // Hábitos destacados (gym): semana
    for (const h of s.habits.filter((x) => x.featured)) {
      const w = habitWeek(h, s.habitLogs, s.sessions, week)
      const due = w.filter((d) => d.due)
      const ok = due.filter((d) => d.done).length
      const next = due.find((d) => d.date >= today && !d.done)
      let after = addDays(today, 1)
      for (let i = 0; i < 7 && !h.days.includes(new Date(after + 'T00:00:00').getDay()); i++) after = addDays(after, 1)
      const st = streak(h, s.habitLogs, s.sessions, today)
      const when = (d: string) => `${d === addDays(today, 1) ? 'mañana' : DAY_NAMES[new Date(d + 'T00:00:00').getDay()]}${h.time ? ` · ${h.time}` : ''}`
      out.push({ id: `h-${h.id}`, to: '/habitos', icon: h.icon ?? 'barbell', title: h.name, color: COLORS.gym, ratio: due.length ? ok / due.length : 0, center: `${ok}/${due.length}`,
        lines: [next ? (next.date === today ? `Hoy${h.time ? ` a las ${h.time}` : ''}` : `Toca ${when(next.date)}`) : `Semana cerrada · próximo ${when(after)}`, st ? `Racha: ${st} ${st === 1 ? 'vez' : 'veces'} seguidas` : 'Sin racha aún'],
        urgency: next?.date === today ? 1 : 0 })
    }
    // Gasto del período
    const sum = summarize(s.transactions, s.period, s.accounts, s.categories)
    const budgets = budgetStatuses(s.categories, s.budgets, sum, s.period)
    const totalBudget = budgets.reduce((a, b) => a + b.budget, 0)
    const ratio = totalBudget ? sum.expense / totalBudget : 0
    const worst = [...budgets].filter((b) => b.budget > 0).sort((a, b) => b.ratio - a.ratio).slice(0, 2)
    out.push({ id: 'gasto', to: '/finanzas', icon: 'chart', title: `Gasto de ${s.period.label.toLowerCase()}`, color: ratio > 1 ? 'var(--over)' : ratio > 0.8 ? 'var(--warn)' : COLORS.gasto, ratio, center: totalBudget ? `${Math.round(ratio * 100)}%` : money(sum.expense),
      lines: [totalBudget ? `${money(sum.expense)} de ${money(totalBudget)}` : `${money(sum.expense)} gastados`, ...worst.map((b) => `${b.category.name}: ${money(b.spent)} de ${money(b.budget)}`)], urgency: ratio > 1 ? 2 : ratio > 0.9 ? 1 : 0 })
    // Tarjetas
    const cards = s.accounts.filter((a) => a.type === 'credit_card').map((a) => statementStatus(a, s.statements, s.transactions))
    if (cards.length) {
      const withDue = cards.filter((c) => c.statement && c.remaining > 0)
      const minDays = Math.min(...withDue.map((c) => c.daysLeft ?? 99))
      const paidRatio = cards.reduce((t, c) => t + (c.statement?.total_due_cents ?? 0), 0) ? cards.reduce((t, c) => t + c.paid, 0) / cards.reduce((t, c) => t + (c.statement?.total_due_cents ?? 0), 0) : 1
      out.push({ id: 'tarjetas', to: '/finanzas/cuentas', icon: 'card', title: 'Tarjetas', color: minDays < 0 ? 'var(--over)' : minDays <= 5 ? 'var(--warn)' : COLORS.hoy, ratio: paidRatio, center: { icon: 'card' },
        lines: cards.map((c) => !c.statement ? `${c.account.name}: sin corte` : c.remaining <= 0 ? `${c.account.name}: pagada` : `${c.account.name}: ${money(c.remaining)} · ${c.daysLeft !== null && c.daysLeft < 0 ? 'vencida' : `${c.daysLeft} d`}`),
        urgency: minDays < 0 ? 2 : minDays <= 5 ? 1 : 0 })
    }
    // Por pagar 7 días
    const pp = cashFlow(7, today, s.accounts, s.transactions, s.recurring, s.statements, s.plans).items.filter((i) => i.kind === 'out')
    if (pp.length) out.push({ id: 'pagar', to: '/finanzas', icon: 'calendar', title: 'Por pagar · 7 días', color: COLORS.hoy, ratio: 0, center: money(pp.reduce((t, i) => t + i.amount, 0)), lines: pp.slice(0, 3).map((i) => `${fmtShort(i.date)} · ${i.name} · ${money(i.amount)}`), urgency: pp.some((i) => i.date === today) ? 1 : 0 })
    // Comida
    const nm = nextMeal(s.meals, now)
    const pendShop = s.shopping.filter((x) => !x.checked).length
    out.push({ id: 'comida', to: '/comida', icon: 'kitchen', title: 'Comida', color: COLORS.comida, ratio: nm ? (nm.ready ? 1 : 0.5) : 0, center: { icon: nm ? 'kitchen' : 'salad' },
      lines: [nm ? `${MEAL_SLOTS[nm.slot]}: ${nm.name}${nm.ready ? ' · lista' : ''}` : 'Sin menú para hoy', pendShop ? `Compras: ${pendShop} pendientes` : 'Compras al día'], urgency: nm ? 0 : 1 })
    // Estudio
    const goal = s.topics.reduce((t, x) => t + x.goal_minutes_week, 0)
    const mins = minutesInWeek(s.sessions, week)
    out.push({ id: 'estudio', to: '/estudio', icon: 'book', title: 'Estudio · semana', color: COLORS.estudio, ratio: goal ? mins / goal : 0, center: mins ? fmtMin(mins).replace(' min', 'm') : '0',
      lines: s.topics.length ? s.topics.map((t) => `${t.name}: ${fmtMin(minutesInWeek(s.sessions, week, t.id))}${t.goal_minutes_week ? ` de ${fmtMin(t.goal_minutes_week)}` : ''}`) : ['Sin temas aún'], urgency: 0 })
    return out
  }, [s, today, week, now])

  // Foco que recorre los bloques. Los urgentes se quedan el doble.
  const [active, setActive] = useState(0)
  const paused = useRef(0)
  const rotateS = Number((ws.settings as Record<string, unknown>).panel_rotate_s ?? 5)
  useEffect(() => {
    if (!rotateS) return
    const dwell = (tiles[active]?.urgency ? 2 : 1) * rotateS * 1000
    const t = setTimeout(() => { if (Date.now() < paused.current) { setActive((a) => a); return } setActive((a) => (a + 1) % Math.max(1, tiles.length)) }, dwell)
    return () => clearTimeout(t)
  }, [active, rotateS, tiles])
  useEffect(() => { if (active >= tiles.length) setActive(0) }, [tiles.length, active])
  const focus = (i: number) => { setActive(i); paused.current = Date.now() + 20_000 }

  const budgets = budgetStatuses(s.categories, s.budgets, summarize(s.transactions, s.period, s.accounts, s.categories), s.period)
  const alerts = buildAlerts(budgets, s.accounts.filter((a) => a.type === 'credit_card').map((a) => statementStatus(a, s.statements, s.transactions)), s.plans.map((p) => planStatus(p, s.transactions)), (c) => s.fmt(c)).filter((a) => !s.dismissed[alertKey(a)])
  const dateLabel = now.toLocaleDateString('es-GT', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '')
  const timeLabel = now.toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false })

  const Center = ({ t, size }: { t: Tile; size: number }) => typeof t.center === 'string' ? <span style={{ fontSize: size * 0.26 }}>{t.center}</span> : <Icon name={t.center.icon} size={size * 0.4} />

  return (
    <>
      <div className="topbar panel-top">
        <h1 className="panel-date">{dateLabel} <span className="panel-time">{timeLabel}</span></h1>
        <Link to="/avisos" className="icon-btn bell" aria-label={`${alerts.length} avisos`}>
          <Icon name="bell" size={22} />
          {alerts.length > 0 && <span className={'bell-badge pulse ' + (alerts.some((a) => a.level === 'danger') ? 'danger' : alerts.some((a) => a.level === 'warn') ? 'warn' : 'info')}>{alerts.length}</span>}
        </Link>
        <Link to="/ajustes" className="icon-btn" aria-label="Ajustes"><Icon name="user" size={22} /></Link>
      </div>

      {wide ? (
        <div className="panel-grid">
          {tiles.map((t, i) => (
            <button key={t.id} className={'ptile' + (i === active ? ' spot' : '') + (t.urgency === 2 ? ' urgent' : t.urgency === 1 ? ' soon' : '')} style={{ ['--c' as string]: t.color }} onClick={() => nav(t.to)} onPointerEnter={() => focus(i)}>
              <Ring ratio={t.ratio} size={i === active ? 96 : 64} stroke={i === active ? 8 : 6} color={t.color}><Center t={t} size={i === active ? 96 : 64} /></Ring>
              <div className="ptile-body">
                <div className="ptile-title"><Icon name={t.icon} size={16} />{t.title}</div>
                <div className="ptile-lines">{(i === active ? t.lines : t.lines.slice(0, 1)).map((l, k) => <div key={k}>{l}</div>)}</div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="panel-stage" onClick={() => nav(tiles[active]?.to ?? '/')}>
            {tiles.map((t, i) => (
              <div key={t.id} className={'pslide' + (i === active ? ' on' : '')} style={{ ['--c' as string]: t.color }}>
                <Ring ratio={t.ratio} size={104} stroke={9} color={t.color}><Center t={t} size={104} /></Ring>
                <div className="ptile-body">
                  <div className="ptile-title"><Icon name={t.icon} size={18} />{t.title}</div>
                  <div className="ptile-lines">{t.lines.map((l, k) => <div key={k}>{l}</div>)}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="panel-dots">{tiles.map((t, i) => <i key={t.id} className={i === active ? 'on' : ''} />)}</div>
          <div className="panel-minis">
            {tiles.map((t, i) => (
              <button key={t.id} className={'pmini' + (i === active ? ' on' : '')} onClick={() => focus(i)} aria-label={t.title}>
                <Ring ratio={t.ratio} size={42} stroke={4} color={t.color}><Icon name={t.icon} size={16} /></Ring>
                <span>{t.title.split(' ')[0]}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
