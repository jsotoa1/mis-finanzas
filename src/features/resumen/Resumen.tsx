import { Link } from 'react-router-dom'
import { useStore } from '../../app/store'
import { budgetStatuses, buildAlerts, cashFlow, planStatus, statementStatus, summarize } from '../../domain/calc'
import { fmtShort, shiftPeriod, todayISO } from '../../lib/dates'
import { alertKey } from '../../lib/dismiss'
import { Badge, Icon, Meter, Section } from '../../ui/components'

export function Resumen() {
  const s = useStore()
  const ws = s.ws!
  const sum = summarize(s.transactions, s.period, s.accounts, s.categories)
  const budgets = budgetStatuses(s.categories, s.budgets, sum, s.period)
  const cards = s.accounts.filter((a) => a.type === 'credit_card').map((a) => statementStatus(a, s.statements, s.transactions))
  const plans = s.plans.map((p) => planStatus(p, s.transactions))
  const alerts = buildAlerts(budgets, cards, plans, (c) => s.fmt(c)).filter((a) => !s.dismissed[alertKey(a)])
  const totalBudget = budgets.reduce((a, b) => a + b.budget, 0)
  const visible = budgets.filter((b) => b.budget > 0 || b.spent > 0)
  const porPagar = cashFlow(15, todayISO(), s.accounts, s.transactions, s.recurring, s.statements, s.plans).items.filter((i) => i.kind === 'out')
  const totalPorPagar = porPagar.reduce((t, i) => t + i.amount, 0)
  const byCat = [...sum.byCategory.entries()].map(([id, spent]) => { const c = s.categories.find((x) => x.id === id); return { id, name: c?.name ?? 'Sin categoría', icon: c?.icon, spent, share: sum.expense ? spent / sum.expense : 0 } }).sort((a, b) => b.spent - a.spent)

  return (
    <>
      <div className="topbar">
        <h1>{ws.name}</h1>
        <Link to="/avisos" className="icon-btn bell" aria-label={`${alerts.length} avisos`}>
          <Icon name="bell" size={22} />
          {alerts.length > 0 && <span className={'bell-badge ' + (alerts.some((a) => a.level === 'danger') ? 'danger' : alerts.some((a) => a.level === 'warn') ? 'warn' : 'info')}>{alerts.length}</span>}
        </Link>
        <div className="period-nav">
          <button className="icon-btn" aria-label="Período anterior" onClick={() => s.setPeriod(shiftPeriod(s.period, ws, -1))}><Icon name="chevL" /></button>
          <span className="label">{s.period.label}</span>
          <button className="icon-btn" aria-label="Período siguiente" onClick={() => s.setPeriod(shiftPeriod(s.period, ws, 1))}><Icon name="chevR" /></button>
        </div>
      </div>

      {cards.length > 0 && (
        <Section title="Tarjetas de crédito" right={<Link to="/cuentas" className="icon-btn" aria-label="Ver cuentas"><Icon name="chevR" size={18} /></Link>}>
          <div className="card">
            {cards.map((c) => (
              <div key={c.account.id} className="row">
                <Badge icon="card" tone={c.level === 'late' ? 'over' : c.level === 'soon' ? 'warn' : c.remaining > 0 ? 'accent' : 'ok'} />
                <div className="grow">
                  <div className="t">{c.account.name}</div>
                  <div className="s">{c.statement ? (c.remaining > 0 ? `Vence el ${fmtShort(c.statement.due_date)}${c.daysLeft !== null && c.daysLeft >= 0 ? ` · en ${c.daysLeft} días` : ''}` : 'Corte pagado') : 'Sin corte registrado'}{c.newCharges > 0 ? ` · nuevas compras ${s.fmt(c.newCharges, { compact: true })}` : ''}</div>
                </div>
                <div className={'amt ' + (c.level === 'late' ? 'danger-text' : c.remaining > 0 ? '' : 'in')}>{c.statement ? (c.remaining > 0 ? s.fmt(c.remaining) : 'Pagado') : '—'}</div>
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title="Por pagar · próximos 15 días" right={<Link to="/ajustes/fijos" className="icon-btn" aria-label="Pagos fijos"><Icon name="calendar" size={18} /></Link>}>
        <div className="card">
          {porPagar.length === 0 && <p className="muted">Nada pendiente en estos días.</p>}
          {porPagar.map((i, idx) => (
            <div key={idx} className="row compact">
              <div className="date-col">{fmtShort(i.date)}</div>
              <Badge icon={i.source === 'statement' ? 'card' : i.source === 'plan' ? 'receipt' : 'calendar'} size={28} tone={i.date === todayISO() ? 'warn' : 'neutral'} />
              <div className="grow"><div className="t">{i.name}</div></div>
              <div className="amt">{s.fmt(i.amount)}</div>
            </div>
          ))}
          {porPagar.length > 0 && <div className="row" style={{ borderBottom: 0 }}><div className="grow t">Total</div><div className="amt">{s.fmt(totalPorPagar)}</div></div>}
        </div>
      </Section>

      <Section title={`Gastos de ${s.period.label.toLowerCase()}`} right={<Link to="/movimientos" className="icon-btn" aria-label="Ver movimientos"><Icon name="chevR" size={18} /></Link>}>
        <div className="tiles">
          <div className="tile"><div className="k"><Icon name="cart" size={14} />Gastado</div><div className="v">{s.fmt(sum.expense, { compact: true })}</div></div>
          <div className="tile"><div className="k"><Icon name="wallet" size={14} />Ingresos</div><div className="v">{s.fmt(sum.income, { compact: true })}</div></div>
        </div>
        <div className="card">
          {byCat.length === 0 && <p className="muted">Sin gastos registrados en este período.</p>}
          {byCat.map((c) => (
            <div key={c.id} className="budget-row">
              <div className="line">
                <span className="n" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Badge icon={c.icon} size={24} />{c.name}</span>
                <span className="m">{s.fmt(c.spent, { compact: true })} · {Math.round(c.share * 100)} %</span>
              </div>
              <Meter ratio={c.share / (byCat[0]?.share || 1)} level="info" />
            </div>
          ))}
        </div>
      </Section>

      <Section title="Presupuesto" right={<Link to="/ajustes/presupuestos" className="icon-btn" aria-label="Editar presupuesto"><Icon name="edit" size={18} /></Link>}>
        <div className="card">
          {visible.length === 0 && <p className="muted">Aún no has definido cuánto quieres gastar por categoría. Hazlo en Ajustes.</p>}
          {visible.map((b) => (
            <div key={b.category.id} className="budget-row">
              <div className="line">
                <span className="n" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Badge icon={b.category.icon} size={24} tone={b.level === 'over' ? 'over' : b.level === 'warn' ? 'warn' : 'neutral'} />{b.category.name}</span>
                <span className="m">{s.fmt(b.spent, { compact: true })}{b.budget ? ` / ${s.fmt(b.budget, { compact: true })}` : ''}</span>
              </div>
              <Meter ratio={b.budget ? b.ratio : b.spent ? 1 : 0} level={b.level} />
            </div>
          ))}
          {totalBudget > 0 && (
            <div className="budget-row">
              <div className="line"><span className="n">Total</span><span className="m">{s.fmt(sum.expense, { compact: true })} / {s.fmt(totalBudget, { compact: true })}</span></div>
            </div>
          )}
        </div>
      </Section>

    </>
  )
}
