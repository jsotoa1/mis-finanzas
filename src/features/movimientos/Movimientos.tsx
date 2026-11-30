import { useMemo, useState } from 'react'
import { useStore } from '../../app/store'
import { fmtDayNum, inPeriod, shiftPeriod } from '../../lib/dates'
import { Badge, Empty, Icon } from '../../ui/components'
import { MovForm } from './MovForm'
import type { Transaction } from '../../domain/types'

export function Movimientos() {
  const s = useStore()
  const ws = s.ws!
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [limit, setLimit] = useState(60)
  const cat = useMemo(() => new Map(s.categories.map((c) => [c.id, c])), [s.categories])
  const acc = useMemo(() => new Map(s.accounts.map((a) => [a.id, a])), [s.accounts])
  const proj = useMemo(() => new Map(s.projects.map((p) => [p.id, p])), [s.projects])

  const list = s.transactions.filter((t) => inPeriod(t.date, s.period)).filter((t) => {
    if (!q) return true
    const h = `${t.note ?? ''} ${cat.get(t.category_id ?? '')?.name ?? ''} ${acc.get(t.account_id ?? '')?.name ?? ''}`.toLowerCase()
    return h.includes(q.toLowerCase())
  })
  const label = (t: Transaction) => {
    if (t.kind === 'transfer') return `${acc.get(t.account_id ?? '')?.name ?? '?'} → ${acc.get(t.to_account_id ?? '')?.name ?? '?'}`
    return cat.get(t.category_id ?? '')?.name ?? 'Sin categoría'
  }

  return (
    <>
      <div className="topbar">
        <h1>Movimientos</h1>
        <div className="period-nav">
          <button className="icon-btn" aria-label="Período anterior" onClick={() => s.setPeriod(shiftPeriod(s.period, ws, -1))}><Icon name="chevL" /></button>
          <span className="label">{s.period.label}</span>
          <button className="icon-btn" aria-label="Período siguiente" onClick={() => s.setPeriod(shiftPeriod(s.period, ws, 1))}><Icon name="chevR" /></button>
        </div>
      </div>
      <input className="input" placeholder="Buscar por nota, categoría o cuenta" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.length === 0 && <Empty title="Nada por aquí" text="Toca + para registrar tu primer movimiento del período." />}
      {list.length > 0 && (
        <div className="card list">
          {list.slice(0, limit).map((t) => (
            <div key={t.id} className="row compact clickable" onClick={() => setEditing(t)}>
              <Badge icon={t.project_id ? proj.get(t.project_id)?.icon ?? 'briefcase' : t.kind === 'transfer' ? 'pay' : t.kind === 'income' ? 'wallet' : cat.get(t.category_id ?? '')?.icon} tone={t.project_id ? 'warn' : t.kind === 'income' ? 'ok' : t.kind === 'transfer' ? 'accent' : 'neutral'} size={34} />
              <div className="grow">
                <div className="t">{t.note || label(t)}{t.status === 'pending' && <span className="pill warn" style={{ marginLeft: 6 }}>Confirmar</span>}</div>
                <div className="s">{fmtDayNum(t.date)} · {t.note ? label(t) + ' · ' : ''}{t.kind === 'transfer' ? 'Transferencia' : acc.get(t.account_id ?? '')?.name ?? ''}{t.project_id ? ` · ${proj.get(t.project_id)?.name ?? 'Proyecto'}` : ''}{t.source === 'wallet' ? ' · Wallet' : t.source === 'shortcut' || t.source === 'watch' ? ' · Atajo' : ''}</div>
              </div>
              <div className={'amt ' + (t.kind === 'income' ? 'in' : t.kind === 'transfer' ? 'tr' : '')}>
                {t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : ''}{s.fmt(t.amount_cents)}
              </div>
            </div>
          ))}
          {list.length > limit && <button className="btn block" style={{ margin: '8px 0 10px' }} onClick={() => setLimit((l) => l + 60)}>Mostrar más ({list.length - limit} restantes)</button>}
        </div>
      )}
      {editing && <MovForm tx={editing} onClose={() => setEditing(null)} />}
    </>
  )
}
