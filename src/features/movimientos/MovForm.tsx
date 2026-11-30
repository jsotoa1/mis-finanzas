import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../../app/store'
import { upsert, softDelete } from '../../lib/repo'
import { toCents } from '../../lib/money'
import { todayISO } from '../../lib/dates'
import { ACCOUNT_ICON, Field, IconButton, Picker, Sheet, type PickOption } from '../../ui/components'
import type { Transaction, TxKind } from '../../domain/types'
import { CategoryForm } from '../ajustes/Ajustes'
import { AccountForm } from '../cuentas/Cuentas'

type UiKind = 'expense' | 'income' | 'transfer' | 'card_payment' | 'saving'
const KIND_LABELS: Record<UiKind, string> = { expense: 'Gasto', income: 'Ingreso', card_payment: 'Pago tarjeta', transfer: 'Transferencia', saving: 'Ahorro' }

interface Props { tx?: Transaction; onClose: () => void; preset?: Partial<Transaction> & { uiKind?: UiKind } }

export function MovForm({ tx, onClose, preset }: Props) {
  const s = useStore()
  const ws = s.ws!
  const cards = s.accounts.filter((a) => a.type === 'credit_card' || a.type === 'loan')
  const payers = s.accounts.filter((a) => a.type === 'cash' || a.type === 'bank')
  const savingAccounts = s.accounts.filter((a) => a.type === 'investment')

  const initialKind = (): UiKind => {
    if (preset?.uiKind) return preset.uiKind
    if (!tx) return 'expense'
    if (tx.kind === 'transfer') {
      const to = s.accounts.find((a) => a.id === tx.to_account_id)
      if (to?.type === 'credit_card' || to?.type === 'loan') return 'card_payment'
      if (to?.type === 'investment') return 'saving'
      return 'transfer'
    }
    if (tx.kind === 'expense' && s.categories.find((c) => c.id === tx.category_id)?.kind === 'saving') return 'saving'
    return tx.kind
  }
  const [kind, setKind] = useState<UiKind>(initialKind)
  const [amount, setAmount] = useState(tx ? (tx.amount_cents / 100).toFixed(2) : preset?.amount_cents ? (preset.amount_cents / 100).toFixed(2) : '')
  const [date, setDate] = useState(tx?.date ?? preset?.date ?? todayISO())
  const [category, setCategory] = useState<string | null>(tx?.category_id ?? preset?.category_id ?? null)
  const [account, setAccount] = useState<string | null>(tx?.account_id ?? preset?.account_id ?? null)
  const [toAccount, setToAccount] = useState<string | null>(tx?.to_account_id ?? preset?.to_account_id ?? null)
  const [note, setNote] = useState(tx?.note ?? preset?.note ?? '')
  const [plan, setPlan] = useState<string | null>(tx?.plan_id ?? preset?.plan_id ?? null)
  const [project, setProject] = useState<string | null>(tx?.project_id ?? preset?.project_id ?? null)
  const [err, setErr] = useState('')
  const [newCat, setNewCat] = useState(false)
  const [newAcc, setNewAcc] = useState<null | 'from' | 'to'>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!tx) amountRef.current?.focus() }, [tx])

  const catKind = kind === 'income' ? 'income' : kind === 'saving' ? 'saving' : 'expense'
  const cats = useMemo(() => s.categories.filter((c) => !c.archived && c.kind === catKind), [s.categories, catKind])
  const kindIcons: Record<UiKind, string> = { expense: 'cart', income: 'wallet', card_payment: 'pay', saving: 'piggy', transfer: 'refresh' }

  // valores por defecto sensatos
  useEffect(() => {
    if (kind === 'expense' || kind === 'saving') { if (!account || !s.accounts.find((a) => a.id === account)) setAccount(payers.find((a) => a.type === 'bank')?.id ?? s.accounts[0]?.id ?? null); if (kind === 'expense') setToAccount(null) }
    if (kind === 'income') { if (!account || !payers.find((a) => a.id === account)) setAccount(payers.find((a) => a.type === 'bank')?.id ?? payers[0]?.id ?? null); setToAccount(null) }
    if (kind === 'card_payment') { if (!account || !payers.find((a) => a.id === account)) setAccount(payers.find((a) => a.type === 'bank')?.id ?? payers[0]?.id ?? null); if (!toAccount || !cards.find((a) => a.id === toAccount)) setToAccount(cards[0]?.id ?? null); setCategory(null) }
    if (kind === 'transfer') { if (!account) setAccount(payers[0]?.id ?? null); setCategory(null) }
    if (!cats.find((c) => c.id === category) && kind !== 'card_payment' && kind !== 'transfer') setCategory(cats[0]?.id ?? null)
  }, [kind]) // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const cents = toCents(amount)
    if (cents <= 0) return setErr('Escribe un monto mayor que cero')
    if ((kind === 'card_payment' || kind === 'transfer') && (!account || !toAccount)) return setErr('Elige cuenta origen y destino')
    if ((kind === 'card_payment' || kind === 'transfer') && account === toAccount) return setErr('Origen y destino no pueden ser la misma cuenta')
    if ((kind === 'expense' || kind === 'income') && !category) return setErr('Elige una categoría')
    const dbKind: TxKind = kind === 'income' ? 'income' : kind === 'card_payment' || kind === 'transfer' ? 'transfer' : kind === 'saving' && toAccount ? 'transfer' : 'expense'
    await upsert<Transaction>('transactions', {
      id: tx?.id, created_at: tx?.created_at, workspace_id: ws.id, kind: dbKind, date, amount_cents: cents, currency: ws.currency,
      category_id: dbKind === 'transfer' ? null : category, account_id: account, to_account_id: dbKind === 'transfer' ? toAccount : null,
      note: note.trim() || null, tags: tx?.tags ?? [], source: tx?.source ?? 'app', status: 'confirmed', merchant: tx?.merchant ?? null, external_id: tx?.external_id ?? null, plan_id: plan, project_id: kind === 'expense' || kind === 'income' ? project : null, recurring_id: tx?.recurring_id ?? null, attachment_path: tx?.attachment_path ?? null,
    })
    onClose()
  }
  const remove = async () => {
    if (!tx) return
    if (!confirm('¿Borrar este movimiento?')) return
    await softDelete('transactions', tx.id)
    onClose()
  }

  const kinds: UiKind[] = ['expense', 'income', 'card_payment', 'saving', 'transfer']
  const kindOpts: PickOption[] = kinds.map((k) => ({ id: k, label: KIND_LABELS[k], icon: kindIcons[k] }))
  const toOpts = (list: typeof s.accounts): PickOption[] => list.map((a) => ({ id: a.id, label: a.name, icon: a.icon ?? ACCOUNT_ICON[a.type] }))
  const catOpts: PickOption[] = cats.map((c) => ({ id: c.id, label: c.name, icon: c.icon }))
  const projectOpts: PickOption[] = [{ id: 'none', label: 'Personal', icon: 'user' }, ...s.projects.map((p) => ({ id: p.id, label: p.name, icon: p.icon ?? 'briefcase' }))]
  const planOpts: PickOption[] = [{ id: 'none', label: 'No es cuota', icon: 'x' }, ...s.plans.map((p) => ({ id: p.id, label: p.name, icon: 'receipt' }))]
  return (
    <Sheet title={tx ? 'Editar movimiento' : 'Nuevo movimiento'} onClose={onClose}
      footer={
        <div className="actions">
          {tx && <IconButton icon="trash" label="Borrar movimiento" danger onClick={remove} />}
          <span className="spacer" />
          <button className="btn primary" onClick={save}>Guardar</button>
        </div>
      }>
      <div className="amount-wrap">
        <input ref={amountRef} className="amount-input" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => { setAmount(e.target.value); setErr('') }} aria-label="Monto" />
        {ws.currency}
      </div>
      {err && <p className="danger-text small" role="alert">{err}</p>}

      <Picker label="Tipo" value={kind} options={kindOpts} onChange={(v) => setKind(v as UiKind)} />

      {kind !== 'card_payment' && kind !== 'transfer' && (
        <Picker label="Categoría" value={category} options={catOpts} onChange={setCategory} onCreate={() => setNewCat(true)} createLabel="Nueva categoría" />
      )}
      {(kind === 'expense' || kind === 'income' || kind === 'saving') && (
        <Picker label={kind === 'income' ? 'Entra a' : 'Sale de'} value={account} options={toOpts(kind === 'income' ? payers : s.accounts)} onChange={setAccount} onCreate={() => setNewAcc('from')} createLabel="Nueva cuenta" />
      )}
      {kind === 'saving' && savingAccounts.length > 0 && (
        <Picker label="Hacia" value={toAccount} options={toOpts(savingAccounts)} onChange={setToAccount} placeholder="Opcional" />
      )}
      {(kind === 'card_payment' || kind === 'transfer') && (
        <>
          <Picker label="Sale de" value={account} options={toOpts(payers)} onChange={setAccount} onCreate={() => setNewAcc('from')} createLabel="Nueva cuenta" />
          <Picker label={kind === 'card_payment' ? 'Tarjeta' : 'Entra a'} value={toAccount} options={toOpts(kind === 'card_payment' ? cards : s.accounts.filter((a) => a.id !== account))} onChange={setToAccount} onCreate={() => setNewAcc('to')} createLabel="Nueva cuenta" />
        </>
      )}
      {(kind === 'expense' || kind === 'income') && s.projects.length > 0 && (
        <Picker label="Proyecto" value={project ?? 'none'} options={projectOpts} onChange={(v) => setProject(v === 'none' ? null : v)} />
      )}
      {kind === 'expense' && s.plans.length > 0 && (
        <Picker label="Cuota de" value={plan ?? 'none'} options={planOpts} onChange={(v) => setPlan(v === 'none' ? null : v)} />
      )}

      <div className="inline-form">
        <Field label="Fecha"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Nota"><input className="input" placeholder="Opcional" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {newCat && <CategoryForm kind={catKind} onClose={() => setNewCat(false)} onSaved={(id) => setCategory(id)} />}
      {newAcc && <AccountForm onClose={() => setNewAcc(null)} onSaved={(id) => (newAcc === 'to' ? setToAccount(id) : setAccount(id))} />}
    </Sheet>
  )
}
