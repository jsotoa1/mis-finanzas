import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MovForm } from '../movimientos/MovForm'
import { accountBalance } from '../../domain/calc'
import { useStore } from '../../app/store'
import { budgetStatuses, buildAlerts, cashFlow, planStatus, statementStatus, summarize } from '../../domain/calc'
import { fmtShort, shiftPeriod, todayISO } from '../../lib/dates'
import { alertKey } from '../../lib/dismiss'
import { Badge, Icon, IconButton, Meter, Section, Sheet } from '../../ui/components'
import { fmtDayNum } from '../../lib/dates'

export function Resumen() {
  const s = useStore()
  const ws = s.ws!
  const [abono, setAbono] = useState<{ id: string; name: string } | null>(null)
  const [nextDetail, setNextDetail] = useState<string | null>(null)
  const nextCut = (a: typeof s.accounts[number]) => { const day = Number(a.meta?.cut_day ?? 0); if (!day) return null; const t = new Date(); let d = new Date(t.getFullYear(), t.getMonth(), day); if (d <= t) d = new Date(t.getFullYear(), t.getMonth() + 1, day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  const daysTo = (iso: string) => Math.round((new Date(iso + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()) / 86400000)
  const money = s.accounts.filter((a) => a.type === 'cash' || a.type === 'bank')
  const mask = (c: number) => (s.hideBalances ? '••••' : s.fmt(c, { compact: true }))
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
            {cards.map((c) => {
              const partial = c.statement && c.paid > 0 && c.remaining > 0
              const tone = c.level === 'late' ? 'over' : partial ? 'accent' : c.level === 'soon' ? 'warn' : c.remaining > 0 ? 'neutral' : 'ok'
              return (
                <div key={c.account.id} className="row">
                  <Badge icon="card" tone={tone} />
                  <div className="grow">
                    <div className="t">{c.account.name}</div>
                    <div className="s">
                      {!c.statement ? 'Sin corte registrado' : c.remaining <= 0 ? 'Corte pagado' : `${partial ? `Abonado ${s.fmt(c.paid, { compact: true })} · ` : ''}vence el ${fmtShort(c.statement.due_date)}${c.daysLeft !== null && c.daysLeft >= 0 ? ` (${c.daysLeft} d)` : ''}`}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className={'amt ' + (c.level === 'late' ? 'danger-text' : partial ? '' : c.remaining > 0 ? '' : 'in')}>{c.statement ? (c.remaining > 0 ? s.fmt(c.remaining) : 'Pagado') : '—'}</div>
                    {c.statement && c.remaining > 0 && <button className="link-btn" style={{ width: 'auto', padding: '2px 0', fontSize: 13 }} onClick={() => setAbono({ id: c.account.id, name: c.account.name })}>Abonar</button>}
                  </div>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      {cards.length > 0 && (
        <Section title="Hacia el próximo corte">
          <div className="card">
            {cards.map((c) => {
              const nc = nextCut(c.account)
              return (
                <div key={c.account.id} className="row clickable" onClick={() => setNextDetail(c.account.id)}>
                  <Badge icon="cart" tone="next" />
                  <div className="grow">
                    <div className="t">{c.account.name}</div>
                    <div className="s">{c.statement ? `Compras desde el corte del ${fmtShort(c.statement.cut_date)}` : 'Compras recientes'}{nc ? ` · cierra el ${fmtShort(nc)} (${daysTo(nc)} d)` : ''}</div>
                  </div>
                  <div className="amt next">{s.fmt(c.newCharges)}</div>
                  <Icon name="chevR" size={16} />
                </div>
              )
            })}
          </div>
        </Section>
      )}

      <Section title="Mi dinero" right={<IconButton icon={s.hideBalances ? 'eyeOff' : 'eye'} label={s.hideBalances ? 'Mostrar saldos' : 'Ocultar saldos'} onClick={() => void s.toggleHideBalances()} />}>
        <div className="card">
          {money.map((a) => (
            <div key={a.id} className="row compact">
              <Badge icon={a.icon ?? (a.type === 'cash' ? 'cash' : 'bank')} size={28} />
              <div className="grow"><div className="t">{a.name}</div>{!a.meta?.balance_from && <div className="s">Sin cuadrar</div>}</div>
              <div className="amt">{mask(accountBalance(a, s.transactions))}</div>
            </div>
          ))}
          <div className="row" style={{ borderBottom: 0 }}><div className="grow t">Total</div><div className="amt">{mask(money.reduce((t, a) => t + accountBalance(a, s.transactions), 0))}</div></div>
        </div>
      </Section>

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

      {nextDetail && (() => {
        const c = cards.find((x) => x.account.id === nextDetail)!
        const list = s.transactions.filter((t) => t.kind === 'expense' && t.account_id === c.account.id && (!c.statement || t.date > c.statement.cut_date))
        return (
          <Sheet title={`${c.account.name} · próximo corte`} onClose={() => setNextDetail(null)}>
            <div className="tiles"><div className="tile wide"><div className="k">Llevas comprado</div><div className="v" style={{ color: 'var(--next)' }}>{s.fmt(c.newCharges)}</div><div className="muted">{c.statement ? `Desde el corte del ${fmtShort(c.statement.cut_date)}` : ''}{nextCut(c.account) ? ` · cierra el ${fmtShort(nextCut(c.account)!)}` : ''}</div></div></div>
            {list.length === 0 && <p className="muted">Sin compras nuevas.</p>}
            {list.map((t) => (
              <div key={t.id} className="row compact">
                <div className="date-col">{fmtDayNum(t.date)}</div>
                <div className="grow"><div className="t">{t.note || s.categories.find((x) => x.id === t.category_id)?.name || 'Gasto'}</div></div>
                <div className="amt">{s.fmt(t.amount_cents)}</div>
              </div>
            ))}
          </Sheet>
        )
      })()}
      {abono && <MovForm onClose={() => setAbono(null)} preset={{ uiKind: 'card_payment', to_account_id: abono.id, date: todayISO(), note: `Abono ${abono.name}` }} />}
    </>
  )
}
