import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../app/store'
import { budgetStatuses, buildAlerts, cashFlow, planStatus, statementStatus, summarize, type Alert } from '../../domain/calc'
import { fmtShort, todayISO } from '../../lib/dates'
import { Badge, Empty, Icon, IconButton, Section } from '../../ui/components'
import { alertKey, dismiss, restoreAll } from '../../lib/dismiss'

const GROUPS: Array<{ key: Alert['group']; title: string; icon: string }> = [
  { key: 'tarjetas', title: 'Pagos de tarjeta', icon: 'card' },
  { key: 'cuotas', title: 'Cuotas que tocan', icon: 'receipt' },
  { key: 'presupuesto', title: 'Presupuesto', icon: 'tag' },
]

export function Avisos() {
  const s = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const sum = summarize(s.transactions, s.period, s.accounts, s.categories)
  const budgets = budgetStatuses(s.categories, s.budgets, sum, s.period)
  const cards = s.accounts.filter((a) => a.type === 'credit_card' || a.type === 'loan').map((a) => statementStatus(a, s.statements, s.transactions))
  const plans = s.plans.map((p) => planStatus(p, s.transactions))
  const all = buildAlerts(budgets, cards, plans, (c) => s.fmt(c))
  const alerts = all.filter((a) => !s.dismissed[alertKey(a)])
  const hiddenCount = all.length - alerts.length
  const hide = async (list: Alert[]) => { await dismiss(list, s.period.end); await s.refreshDismissed() }
  const flow = cashFlow(7, todayISO(), s.accounts, s.transactions, s.recurring, s.statements, s.plans)
  const tone = (l: Alert['level']) => (l === 'danger' ? 'over' : l === 'warn' ? 'warn' : 'accent')
  return (
    <>
      <div className="topbar">
        <Link to="/" className="icon-btn back" aria-label="Volver"><Icon name="chevL" /></Link>
        <h1>Avisos</h1>
        {alerts.length > 0 && <IconButton icon="check" label="Limpiar todo" text onClick={() => hide(alerts)} />}
      </div>
      <p className="muted small" style={{ margin: '-6px 0 10px' }}>Se muestran mientras aplican y desaparecen solos al pagar, registrar la cuota o cambiar de mes.</p>

      {flow.balancesSet && flow.outgoing > 0 && (
        <div className="card" style={flow.after < 0 ? { borderColor: 'var(--over)' } : undefined}>
          <div className="row" style={{ paddingTop: 0 }}>
            <Badge icon="bolt" tone={flow.after < 0 ? 'over' : 'ok'} />
            <div className="grow"><div className="t">{flow.after < 0 ? 'Esta semana te falta dinero' : 'Esta semana alcanza'}</div><div className="s">Del {fmtShort(todayISO())} al {fmtShort(flow.items.length ? flow.items[flow.items.length - 1].date : todayISO())}</div></div>
          </div>
          <div className="row"><div className="grow s">Tienes hoy en efectivo y bancos</div><div className="amt">{s.fmt(flow.available)}</div></div>
          {flow.items.filter((i) => i.kind === 'out').map((i, idx) => (
            <div key={idx} className="row compact"><div className="date-col">{fmtShort(i.date)}</div><div className="grow"><div className="t">{i.name}</div></div><div className="amt">−{s.fmt(i.amount)}</div></div>
          ))}
          {flow.items.filter((i) => i.kind === 'in').map((i, idx) => (
            <div key={'in' + idx} className="row compact"><div className="date-col">{fmtShort(i.date)}</div><div className="grow"><div className="t">{i.name}</div></div><div className="amt in">+{s.fmt(i.amount)}</div></div>
          ))}
          {flow.incoming === 0 && <div className="row compact"><div className="grow s">No hay ingresos programados en estos días</div></div>}
          <div className="row" style={{ borderBottom: 0 }}><div className="grow t">{flow.after < 0 ? 'Te faltan' : 'Te sobran'}</div><div className={'amt ' + (flow.after < 0 ? 'danger-text' : 'in')}>{s.fmt(Math.abs(flow.after))}</div></div>
          {flow.after < 0 && <p className="muted small">Opciones: registrar la quincena si ya la recibiste, mover un pago, o cubrirlo con otra cuenta.</p>}
        </div>
      )}
      {alerts.length === 0 && (!flow.balancesSet || flow.after >= 0) && <Empty title="Todo en orden" text={hiddenCount ? `${hiddenCount} avisos ocultos hasta que cambien.` : 'No hay pagos próximos ni presupuestos superados.'} />}
      {hiddenCount > 0 && <p className="muted small" style={{ textAlign: 'center' }}><button className="link-btn" style={{ width: 'auto', padding: 4 }} onClick={async () => { await restoreAll(); await s.refreshDismissed() }}>Mostrar {hiddenCount} ocultos</button></p>}

      {GROUPS.map((g) => {
        const items = alerts.filter((a) => a.group === g.key)
        if (!items.length) return null
        return (
          <Section key={g.key} title={g.key === 'presupuesto' ? `Presupuesto · ${s.period.label}` : g.title}>
            <div className="card">
              {items.map((a) => (
                <div key={a.id} className="row clickable" style={{ alignItems: 'flex-start' }} onClick={() => setOpen(open === a.id ? null : a.id)}>
                  <Badge icon={g.icon} tone={tone(a.level)} />
                  <div className="grow">
                    <div className="t">{a.text}</div>
                    <div className="s">{a.date ? fmtShort(a.date) : ''}{a.date && a.amount !== undefined ? ' · ' : ''}{a.amount !== undefined ? s.fmt(a.amount) : ''}</div>
                    {open === a.id && (
                      <div className="mt">
                        <p className="small">{a.detail}</p>
                        {a.action && <Link to={a.action.to} className="btn sm" style={{ display: 'inline-block', marginTop: 8 }}>{a.action.label}</Link>}
                      </div>
                    )}
                  </div>
                  <button className="icon-btn" aria-label="Ocultar aviso" onClick={(e) => { e.stopPropagation(); void hide([a]) }}><Icon name="x" size={16} /></button>
                </div>
              ))}
            </div>
          </Section>
        )
      })}
    </>
  )
}
