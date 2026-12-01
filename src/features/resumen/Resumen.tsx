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
  const free = sum.income - sum.expense - sum.saving
  const visible = budgets.filter((b) => b.budget > 0 || b.spent > 0)
  const flow = cashFlow(15, todayISO(), s.accounts, s.transactions, s.recurring, s.statements, s.plans)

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

      <div className="tiles">
        <div className="tile"><div className="k"><Icon name="wallet" size={14} />Ingresos</div><div className="v">{s.fmt(sum.income, { compact: true })}</div></div>
        <div className="tile"><div className="k"><Icon name="cart" size={14} />Gastos</div><div className="v">{s.fmt(sum.expense, { compact: true })}</div></div>
        <div className={'tile wide ' + (free >= 0 ? 'pos' : 'neg')}>
          <div className="k">{free >= 0 ? 'Te queda disponible' : 'Gastaste más de lo que entró'}</div>
          <div className="v">{s.fmt(Math.abs(free))}</div>
          <div className="muted">Guardado {s.fmt(sum.saving)} · Pagado a tarjetas {s.fmt(sum.cardPayments)}</div>
        </div>
      </div>

      <Section title="Próximos 15 días" right={<Link to="/ajustes/fijos" className="icon-btn" aria-label="Pagos fijos"><Icon name="calendar" size={18} /></Link>}>
        <div className="card">
          {flow.balancesSet ? (
            <div className="tiles" style={{ marginBottom: 6 }}>
              <div className="tile" style={{ padding: '8px 10px' }}><div className="k">Tienes hoy</div><div className="v" style={{ fontSize: 18 }}>{s.fmt(flow.available, { compact: true })}</div></div>
              <div className={'tile ' + (flow.after >= 0 ? 'pos' : 'neg')} style={{ padding: '8px 10px' }}><div className="k">{flow.after >= 0 ? 'Te quedaría' : 'Te faltaría'}</div><div className="v" style={{ fontSize: 18 }}>{s.fmt(Math.abs(flow.after), { compact: true })}</div></div>
            </div>
          ) : (
            <div className="alert info" style={{ marginBottom: 8 }}><Icon name="bank" size={18} /><span className="grow">Pon el saldo de tus cuentas para ver si alcanza.</span><Link to="/cuentas">Cuentas</Link></div>
          )}
          <div className="row compact" style={{ borderBottom: '1px solid var(--border)' }}><div className="grow s">Sale en 15 días</div><div className="amt">−{s.fmt(flow.outgoing)}</div></div>
          {flow.incoming > 0 && <div className="row compact" style={{ borderBottom: '1px solid var(--border)' }}><div className="grow s">Entra en 15 días</div><div className="amt in">+{s.fmt(flow.incoming)}</div></div>}
          {flow.items.length === 0 && <p className="muted">Nada programado en estos días.</p>}
          {flow.items.slice(0, 8).map((i, idx) => (
            <div key={idx} className="row compact">
              <div className="date-col">{fmtShort(i.date)}</div>
              <div className="grow"><div className="t">{i.name}</div></div>
              <div className={'amt ' + (i.kind === 'in' ? 'in' : '')}>{i.kind === 'in' ? '+' : '−'}{s.fmt(i.amount)}</div>
            </div>
          ))}
          {flow.items.length > 8 && <p className="muted small" style={{ paddingTop: 6 }}>y {flow.items.length - 8} más</p>}
        </div>
      </Section>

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
