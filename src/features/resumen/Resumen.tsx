import { Link } from 'react-router-dom'
import { useStore } from '../../app/store'
import { budgetStatuses, buildAlerts, planStatus, statementStatus, summarize } from '../../domain/calc'
import { shiftPeriod } from '../../lib/dates'
import { Badge, Icon, Meter, Section } from '../../ui/components'

export function Resumen() {
  const s = useStore()
  const ws = s.ws!
  const sum = summarize(s.transactions, s.period, s.accounts, s.categories)
  const budgets = budgetStatuses(s.categories, s.budgets, sum, s.period)
  const cards = s.accounts.filter((a) => a.type === 'credit_card').map((a) => statementStatus(a, s.statements, s.transactions))
  const plans = s.plans.map((p) => planStatus(p, s.transactions))
  const alerts = buildAlerts(budgets, cards, plans, (c) => s.fmt(c))
  const totalBudget = budgets.reduce((a, b) => a + b.budget, 0)
  const free = sum.income - sum.expense - sum.saving
  const visible = budgets.filter((b) => b.budget > 0 || b.spent > 0)

  return (
    <>
      <div className="topbar">
        <h1>{ws.name}</h1>
        <div className="period-nav">
          <button className="icon-btn" aria-label="Período anterior" onClick={() => s.setPeriod(shiftPeriod(s.period, ws, -1))}><Icon name="chevL" /></button>
          <span className="label">{s.period.label}</span>
          <button className="icon-btn" aria-label="Período siguiente" onClick={() => s.setPeriod(shiftPeriod(s.period, ws, 1))}><Icon name="chevR" /></button>
        </div>
      </div>

      <div className="tiles">
        <div className="tile"><div className="k"><Icon name="wallet" size={14} />Ingresos</div><div className="v">{s.fmt(sum.income, { compact: true })}</div></div>
        <div className="tile"><div className="k"><Icon name="cart" size={14} />Gastos</div><div className="v">{s.fmt(sum.expense, { compact: true })}</div></div>
        <div className={'tile wide ' + (free >= 0 ? 'pos' : 'neg')}>
          <div className="k">{free >= 0 ? 'Te queda disponible' : 'Gastaste más de lo que entró'}</div>
          <div className="v">{s.fmt(Math.abs(free))}</div>
          <div className="muted">Guardado {s.fmt(sum.saving)} · Pagado a tarjetas {s.fmt(sum.cardPayments)}</div>
        </div>
      </div>

      {alerts.length > 0 && (
        <div>
          {alerts.map((a) => (
            <div key={a.id} className={'alert ' + a.level}>
              <Icon name="bell" size={18} />
              <span className="grow">{a.text}</span>
              {a.action && <Link to={a.action.to}>{a.action.label}</Link>}
            </div>
          ))}
        </div>
      )}

      <Section title="Presupuesto del período" right={<Link to="/ajustes/presupuestos" className="icon-btn" aria-label="Editar presupuesto"><Icon name="edit" size={18} /></Link>}>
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

      {cards.length > 0 && (
        <Section title="Tarjetas" right={<Link to="/cuentas" className="icon-btn" aria-label="Ver cuentas"><Icon name="chevR" size={18} /></Link>}>
          <div className="card">
            {cards.map((c) => (
              <div key={c.account.id} className="row">
                <Badge icon="card" tone={c.level === 'late' ? 'over' : c.level === 'soon' ? 'warn' : 'ok'} />
                <div className="grow">
                  <div className="t">{c.account.name}</div>
                  <div className="s">{c.statement ? (c.remaining > 0 ? `Falta pagar ${s.fmt(c.remaining)} · vence en ${c.daysLeft} días` : 'Corte pagado') : 'Sin estado de cuenta'}</div>
                </div>
                <span className={'pill ' + (c.level === 'late' ? 'over' : c.level === 'soon' ? 'warn' : 'ok')}>{c.level === 'late' ? 'Vencido' : c.level === 'soon' ? 'Pronto' : 'Al día'}</span>
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  )
}
