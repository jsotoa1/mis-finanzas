import { useState } from 'react'
import { useStore } from '../../app/store'
import { accountBalance, countsForBalance, statementStatus } from '../../domain/calc'
import { upsert, softDelete } from '../../lib/repo'
import { toCents } from '../../lib/money'
import { fmtDayNum, fmtShort, todayISO } from '../../lib/dates'
import type { Transaction } from '../../domain/types'
import { ACCOUNT_ICON, Badge, Empty, Field, Icon, IconButton, Picker, Section, Sheet } from '../../ui/components'
import { MovForm } from '../movimientos/MovForm'
import type { Account, AccountType, Statement } from '../../domain/types'

const TYPE_LABEL: Record<AccountType, string> = { cash: 'Efectivo', bank: 'Banco', credit_card: 'Tarjeta de crédito', loan: 'Préstamo', investment: 'Inversión / ahorro' }

export function Cuentas() {
  const s = useStore()
  const [editAcc, setEditAcc] = useState<Account | 'new' | null>(null)
  const [editSt, setEditSt] = useState<{ account: Account; st?: Statement } | null>(null)
  const [pay, setPay] = useState<{ account: Account; amount: number } | null>(null)
  const [detail, setDetail] = useState<Account | null>(null)
  const [start, setStart] = useState(false)
  const cards = s.accounts.filter((a) => a.type === 'credit_card' || a.type === 'loan')
  const others = s.accounts.filter((a) => a.type !== 'credit_card' && a.type !== 'loan')

  return (
    <>
      <div className="topbar"><h1>Cuentas</h1><IconButton icon="plus" label="Nueva cuenta" onClick={() => setEditAcc('new')} /></div>

      <Section title="Tarjetas y préstamos">
        {cards.length === 0 && <Empty title="Sin tarjetas" text="Agrega una cuenta de tipo tarjeta para seguir sus cortes y pagos." />}
        {cards.map((a) => {
          const st = statementStatus(a, s.statements, s.transactions)
          return (
            <div key={a.id} className="card">
              <div className="row" style={{ paddingTop: 0 }}>
                <Badge icon={a.icon ?? ACCOUNT_ICON[a.type]} tone="accent" size={40} />
                <div className="grow"><div className="t" style={{ fontSize: 17 }}>{a.name}</div><div className="s">{TYPE_LABEL[a.type]}{a.meta.cut_day ? ` · corte día ${a.meta.cut_day}, límite día ${a.meta.due_day}` : ''}</div></div>
                <span className={'pill ' + (st.level === 'late' ? 'over' : st.level === 'soon' ? 'warn' : st.level === 'ok' ? 'ok' : '')}>
                  {st.statement ? (st.level === 'late' ? 'Vencido' : st.remaining > 0 ? `Vence ${fmtShort(st.statement.due_date)}` : 'Pagado') : 'Sin corte'}
                </span>
              </div>
              {st.statement && (
                <>
                  <div className="row"><div className="grow s">Pago de contado del corte {fmtShort(st.statement.cut_date)}</div><div className="amt">{s.fmt(st.statement.total_due_cents)}</div></div>
                  <div className="row"><div className="grow s">Pagado desde el corte</div><div className="amt in">{s.fmt(st.paid)}</div></div>
                  <div className="row"><div className="grow s">Falta pagar</div><div className={'amt ' + (st.remaining ? '' : 'in')}>{s.fmt(st.remaining)}</div></div>
                  <div className="row"><div className="grow s">Compras nuevas para el próximo corte</div><div className="amt tr">{s.fmt(st.newCharges)}</div></div>
                </>
              )}
              <div className="actions mt">
                <IconButton icon="calendar" label="Nuevo corte" onClick={() => setEditSt({ account: a, st: undefined })} />
                {st.statement && <IconButton icon="edit" label="Editar corte" onClick={() => setEditSt({ account: a, st: st.statement })} />}
                <IconButton icon="settings" label="Editar cuenta" onClick={() => setEditAcc(a)} />
                <span className="spacer" />
                <IconButton icon="pay" label="Pagar" text primary onClick={() => setPay({ account: a, amount: st.remaining })} />
              </div>
            </div>
          )
        })}
      </Section>

      <Section title="Mi dinero" right={<span className="actions"><IconButton icon={s.hideBalances ? 'eyeOff' : 'eye'} label={s.hideBalances ? 'Mostrar saldos' : 'Ocultar saldos'} onClick={() => void s.toggleHideBalances()} /><IconButton icon="check" label="Empezar desde hoy" text onClick={() => setStart(true)} /></span>}>
        {!others.some((a) => a.meta?.balance_from) && <div className="alert info" style={{ marginBottom: 8 }}><Icon name="bank" size={18} /><span className="grow">Pon lo que tienes hoy en cada cuenta para que los saldos sean reales.</span><button className="link-btn" style={{ width: 'auto', padding: 0 }} onClick={() => setStart(true)}>Empezar</button></div>}
        <div className="card">
          {others.map((a) => (
            <div key={a.id} className="row clickable" onClick={() => setDetail(a)}>
              <Badge icon={a.icon ?? ACCOUNT_ICON[a.type]} />
              <div className="grow"><div className="t">{a.name}</div><div className="s">{TYPE_LABEL[a.type]}</div></div>
              <div className="amt">{s.hideBalances ? '••••' : s.fmt(accountBalance(a, s.transactions))}</div>
            </div>
          ))}
          <div className="row"><div className="grow s">Total disponible</div><div className="amt">{s.hideBalances ? '••••' : s.fmt(others.reduce((t, a) => t + accountBalance(a, s.transactions), 0))}</div></div>
        </div>
      </Section>

      {start && <StartToday accounts={others} onClose={() => setStart(false)} />}
      {detail && <AccountDetail account={detail} onClose={() => setDetail(null)} onEdit={() => { setEditAcc(detail); setDetail(null) }} />}
      {editAcc && <AccountForm acc={editAcc === 'new' ? undefined : editAcc} onClose={() => setEditAcc(null)} />}
      {editSt && <StatementForm account={editSt.account} st={editSt.st} onClose={() => setEditSt(null)} />}
      {pay && <MovForm onClose={() => setPay(null)} preset={{ uiKind: 'card_payment', to_account_id: pay.account.id, amount_cents: pay.amount, date: todayISO(), note: `Pago ${pay.account.name}` }} />}
    </>
  )
}

export function AccountForm({ acc, onClose, onSaved, defaultType = 'bank' }: { acc?: Account; onClose: () => void; onSaved?: (id: string) => void; defaultType?: AccountType }) {
  const s = useStore()
  const [name, setName] = useState(acc?.name ?? '')
  const [type, setType] = useState<AccountType>(acc?.type ?? defaultType)
  const [opening, setOpening] = useState(acc ? (acc.opening_balance_cents / 100).toString() : '0')
  const [cut, setCut] = useState(String(acc?.meta.cut_day ?? ''))
  const [due, setDue] = useState(String(acc?.meta.due_day ?? ''))
  const [limit, setLimit] = useState(acc?.meta.credit_limit_cents ? (acc.meta.credit_limit_cents / 100).toString() : '')
  const [err, setErr] = useState('')
  const save = async () => {
    if (!name.trim()) return setErr('Ponle nombre a la cuenta')
    const meta = type === 'credit_card' ? { cut_day: Number(cut) || undefined, due_day: Number(due) || undefined, credit_limit_cents: limit ? toCents(limit) : undefined } : acc?.meta ?? {}
    const saved = await upsert<Account>('accounts', { id: acc?.id, created_at: acc?.created_at, workspace_id: s.ws!.id, name: name.trim(), type, currency: s.ws!.currency, icon: acc?.icon ?? ACCOUNT_ICON[type], color: acc?.color ?? null, sort: acc?.sort ?? s.accounts.length + 1, archived: acc?.archived ?? false, opening_balance_cents: toCents(opening), meta })
    onSaved?.(saved.id)
    onClose()
  }
  const remove = async () => { if (acc && confirm(`¿Borrar la cuenta ${acc.name}? Sus movimientos se conservan.`)) { await softDelete('accounts', acc.id); onClose() } }
  return (
    <Sheet title={acc ? 'Editar cuenta' : 'Nueva cuenta'} onClose={onClose} footer={<div className="actions">{acc && <IconButton icon="trash" label="Borrar cuenta" danger onClick={remove} />}<span className="spacer" /><button className="btn primary" onClick={save}>Guardar</button></div>}>
      {err && <p className="danger-text small">{err}</p>}
      <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Banco Industrial" /></Field>
      <Picker label="Tipo" value={type} options={(['cash', 'bank', 'credit_card', 'loan', 'investment'] as AccountType[]).map((t) => ({ id: t, label: TYPE_LABEL[t], icon: ACCOUNT_ICON[t] }))} onChange={(v) => setType(v as AccountType)} />
      {type !== 'credit_card' && type !== 'loan' && <Field label="Saldo inicial" hint="Lo que había antes de empezar a registrar"><input className="input" inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} /></Field>}
      {type === 'credit_card' && (
        <div className="inline-form">
          <Field label="Día de corte"><input className="input" inputMode="numeric" value={cut} onChange={(e) => setCut(e.target.value)} placeholder="19" /></Field>
          <Field label="Día límite de pago"><input className="input" inputMode="numeric" value={due} onChange={(e) => setDue(e.target.value)} placeholder="14" /></Field>
          <Field label="Límite de crédito"><input className="input" inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} /></Field>
        </div>
      )}
    </Sheet>
  )
}

function StatementForm({ account, st, onClose }: { account: Account; st?: Statement; onClose: () => void }) {
  const s = useStore()
  const [cut, setCut] = useState(st?.cut_date ?? todayISO())
  const [due, setDue] = useState(st?.due_date ?? todayISO())
  const [total, setTotal] = useState(st ? (st.total_due_cents / 100).toString() : '')
  const [min, setMin] = useState(st ? (st.min_due_cents / 100).toString() : '')
  const [err, setErr] = useState('')
  const save = async () => {
    if (!total) return setErr('Escribe el pago de contado')
    if (due < cut) return setErr('La fecha límite debe ser después del corte')
    await upsert<Statement>('statements', { id: st?.id, created_at: st?.created_at, workspace_id: s.ws!.id, account_id: account.id, cut_date: cut, due_date: due, total_due_cents: toCents(total), min_due_cents: toCents(min || '0'), note: st?.note ?? null })
    onClose()
  }
  return (
    <Sheet title={`Corte de ${account.name}`} onClose={onClose} footer={<button className="btn primary block" onClick={save}>Guardar</button>}>
      {err && <p className="danger-text small">{err}</p>}
      <div className="inline-form">
        <Field label="Fecha de corte"><input className="input" type="date" value={cut} onChange={(e) => setCut(e.target.value)} /></Field>
        <Field label="Fecha límite de pago"><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label="Pago de contado"><input className="input" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        <Field label="Pago mínimo"><input className="input" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} /></Field>
      </div>
    </Sheet>
  )
}

function AccountDetail({ account, onClose, onEdit }: { account: Account; onClose: () => void; onEdit: () => void }) {
  const s = useStore()
  const [bank, setBank] = useState('')
  const [editTx, setEditTx] = useState<Transaction | null>(null)
  const [saved, setSaved] = useState(false)
  const txs = s.transactions.filter((t) => t.account_id === account.id || t.to_account_id === account.id).slice(0, 40)
  const balance = accountBalance(account, s.transactions)
  const cat = (id?: string | null) => s.categories.find((c) => c.id === id)?.name
  const other = (t: Transaction) => s.accounts.find((a) => a.id === (t.account_id === account.id ? t.to_account_id : t.account_id))?.name
  // saldo real del banco → el saldo inicial se recalcula: inicial = real − (hoy − inicial)
  // el saldo que escribes es el saldo de HOY; lo anterior queda como historial y no lo mueve
  const [err, setErr] = useState('')
  const reconcile = async () => {
    if (bank === '') { setErr('Escribe el saldo que te muestra el banco y vuelve a tocar Cuadrar'); return }
    setErr('')
    await upsert<Account>('accounts', { ...account, opening_balance_cents: toCents(bank), meta: { ...account.meta, balance_from: todayISO(), balance_fixed_at: new Date().toISOString() } })
    setSaved(true); setBank(''); setTimeout(() => setSaved(false), 1500)
  }
  const from = account.meta?.balance_from as string | undefined
  const sign = (t: Transaction) => (t.kind === 'income' || (t.kind === 'transfer' && t.to_account_id === account.id) ? '+' : '−')
  return (
    <Sheet title={account.name} onClose={onClose} footer={<div className="actions"><IconButton icon="settings" label="Editar cuenta" onClick={onEdit} /><span className="spacer" /><button className="btn primary" onClick={onClose}>Listo</button></div>}>
      <div className="tiles">
        <div className={'tile wide ' + (balance >= 0 ? 'pos' : 'neg')}><div className="k">Saldo hoy</div><div className="v">{s.fmt(balance)}</div><div className="muted">{from ? `Saldo fijado el ${fmtShort(from)} más lo registrado desde entonces` : 'Entradas menos salidas de todo lo registrado'}</div></div>
      </div>
      <Field label="¿Cuánto hay en esta cuenta ahora mismo?" hint="Copia el saldo del banco o cuenta tu efectivo. Desde hoy, solo lo que registres mueve este saldo; lo anterior queda como historial.">
        <div className="actions">
          <input className="input" inputMode="decimal" placeholder="Ej. 1250.00" value={bank} onChange={(e) => { setBank(e.target.value); setErr('') }} />
          <button className="btn primary" onClick={reconcile}>{saved ? 'Listo' : 'Cuadrar'}</button>
        </div>
        {err && <p className="danger-text small">{err}</p>}
      </Field>
      <div className="section-head" style={{ marginTop: 12 }}><h3>Últimos movimientos</h3></div>
      {txs.length === 0 && <p className="muted">Sin movimientos en esta cuenta.</p>}
      {txs.map((t) => (
        <div key={t.id} className="row compact clickable" onClick={() => setEditTx(t)}>
          <div className="date-col">{fmtDayNum(t.date)}</div>
          <div className="grow"><div className="t" style={!countsForBalance(account, t) ? { opacity: .45 } : undefined}>{t.note || cat(t.category_id) || (t.kind === 'transfer' ? `Transferencia · ${other(t) ?? ''}` : 'Movimiento')}</div></div>
          <div className={'amt ' + (sign(t) === '+' ? 'in' : '')}>{sign(t)}{s.fmt(t.amount_cents)}</div>
        </div>
      ))}
      {editTx && <MovForm tx={editTx} onClose={() => setEditTx(null)} />}
    </Sheet>
  )
}

function StartToday({ accounts, onClose }: { accounts: Account[]; onClose: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>({})
  const [err, setErr] = useState('')
  const save = async () => {
    const filled = accounts.filter((a) => (vals[a.id] ?? '').trim() !== '')
    if (!filled.length) return setErr('Escribe al menos un saldo')
    for (const a of filled) await upsert<Account>('accounts', { ...a, opening_balance_cents: toCents(vals[a.id]), meta: { ...a.meta, balance_from: todayISO(), balance_fixed_at: new Date().toISOString() } })
    onClose()
  }
  return (
    <Sheet title="Empezar desde hoy" onClose={onClose} footer={<button className="btn primary block" onClick={save}>Guardar saldos</button>}>
      <p className="muted">Escribe cuánto hay hoy en cada cuenta. Desde este momento, solo lo que registres mueve estos saldos. Lo de meses anteriores queda como historial.</p>
      {err && <p className="danger-text small">{err}</p>}
      {accounts.map((a) => (
        <Field key={a.id} label={a.name}>
          <input className="input" inputMode="decimal" placeholder="0.00" value={vals[a.id] ?? ''} onChange={(e) => setVals({ ...vals, [a.id]: e.target.value })} />
        </Field>
      ))}
    </Sheet>
  )
}
