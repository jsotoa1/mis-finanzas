import { useState } from 'react'
import { useStore } from '../../app/store'
import { DAY_NAMES, MEAL_SLOTS, addDays, iso, mealsFor, weekOf } from '../../domain/habits'
import type { Meal, MealSlot, ShoppingItem } from '../../domain/types'
import { softDelete, upsert } from '../../lib/repo'
import { Badge, Field, Icon, IconButton, Picker, Section, Sheet } from '../../ui/components'

export function Comida() {
  const s = useStore()
  const ws = s.ws!
  const today = iso(new Date())
  const [shift, setShift] = useState(0)
  const week = weekOf(addDays(today, shift * 7), ws.week_start)
  const [form, setForm] = useState<Meal | { date: string } | null>(null)
  const [newItem, setNewItem] = useState('')
  const pending = s.shopping.filter((i) => !i.checked)
  const checked = s.shopping.filter((i) => i.checked)

  const addItem = async () => {
    const name = newItem.trim()
    if (!name) return
    await upsert<ShoppingItem>('shopping_items', { workspace_id: ws.id, name, qty: null, checked: false, sort: s.shopping.length })
    setNewItem('')
  }
  const toggleItem = (id: string, checked: boolean) => { const it = s.shopping.find((x) => x.id === id); if (it) void upsert<ShoppingItem>('shopping_items', { ...it, checked }) }
  const clearChecked = async () => { for (const i of checked) await softDelete('shopping_items', i.id) }

  return (
    <>
      <div className="topbar">
        <h1>Comida</h1>
        <div className="period-nav">
          <button className="icon-btn" aria-label="Semana anterior" onClick={() => setShift((x) => x - 1)}><Icon name="chevL" /></button>
          <span className="label" style={{ minWidth: 110, fontSize: 14 }}>{shift === 0 ? 'Esta semana' : shift === 1 ? 'Próxima' : `${week[0].slice(5)} → ${week[6].slice(5)}`}</span>
          <button className="icon-btn" aria-label="Semana siguiente" onClick={() => setShift((x) => x + 1)}><Icon name="chevR" /></button>
        </div>
      </div>

      <Section title="Menú de la semana">
        <div className="card list">
          {week.map((d) => {
            const list = mealsFor(s.meals, d)
            const wd = new Date(d + 'T00:00:00').getDay()
            return (
              <div key={d} className={'meal-day' + (d === today ? ' today' : '') + (d < today ? ' past' : '')}>
                <div className="meal-head">
                  <span className="t">{DAY_NAMES[wd]} <span className="muted">{d.slice(8)}</span>{d === today && <span className="pill ok" style={{ marginLeft: 6 }}>hoy</span>}</span>
                  <button className="icon-btn" aria-label="Agregar comida" onClick={() => setForm({ date: d })}><Icon name="plus" size={18} /></button>
                </div>
                {list.length === 0 && <div className="s muted" style={{ paddingLeft: 2 }}>Sin menú</div>}
                {list.map((m) => (
                  <div key={m.id} className="row compact" style={{ padding: '4px 0' }}>
                    <button className={'check-btn sm' + (m.ready ? ' on' : '')} aria-label={m.ready ? 'Marcar como no lista' : 'Marcar como lista'} onClick={() => void upsert<Meal>('meals', { ...m, ready: !m.ready })}><Icon name="check" size={14} /></button>
                    <div className="grow clickable" onClick={() => setForm(m)}>
                      <div className="t" style={{ fontWeight: 500 }}>{m.name}</div>
                      <div className="s">{MEAL_SLOTS[m.slot]}{m.ready ? ' · lista, solo calentar' : ''}{m.note ? ` · ${m.note}` : ''}</div>
                    </div>
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      </Section>

      <Section title={`Lista de compras${pending.length ? ` · ${pending.length}` : ''}`} right={checked.length > 0 ? <button className="btn sm" onClick={() => void clearChecked()}>Quitar marcados</button> : undefined}>
        <div className="card list">
          <div className="row compact" style={{ gap: 8 }}>
            <input className="input" placeholder="Agregar: pollo, arroz, tomate…" value={newItem} onChange={(e) => setNewItem(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void addItem() }} />
            <IconButton icon="plus" label="Agregar" primary onClick={() => void addItem()} />
          </div>
          {s.shopping.length === 0 && <p className="muted" style={{ padding: '8px 0' }}>Nada en la lista.</p>}
          {[...pending, ...checked].map((i) => (
            <div key={i.id} className="row compact">
              <button className={'check-btn sm' + (i.checked ? ' on' : '')} aria-label={i.checked ? 'Desmarcar' : 'Marcar'} onClick={() => toggleItem(i.id, !i.checked)}><Icon name="check" size={14} /></button>
              <div className="grow"><div className="t" style={i.checked ? { color: 'var(--text-3)', textDecoration: 'line-through', fontWeight: 400 } : { fontWeight: 400 }}>{i.name}</div></div>
              <button className="icon-btn" aria-label="Quitar" onClick={() => void softDelete('shopping_items', i.id)}><Icon name="x" size={16} /></button>
            </div>
          ))}
        </div>
      </Section>

      {form && <MealForm meal={'id' in form ? form : null} date={form.date} onClose={() => setForm(null)} />}
    </>
  )
}

function MealForm({ meal, date: date0, onClose }: { meal: Meal | null; date: string; onClose: () => void }) {
  const s = useStore()
  const [name, setName] = useState(meal?.name ?? '')
  const [slot, setSlot] = useState<MealSlot>(meal?.slot ?? 'dinner')
  const [date, setDate] = useState(meal?.date ?? date0)
  const [note, setNote] = useState(meal?.note ?? '')
  const [ready, setReady] = useState(meal?.ready ?? false)
  const [err, setErr] = useState('')
  const save = async () => {
    if (!name.trim()) { setErr('Escribe qué se come.'); return }
    await upsert<Meal>('meals', { id: meal?.id, created_at: meal?.created_at, workspace_id: s.ws!.id, date, slot, name: name.trim(), note: note.trim() || null, ready })
    onClose()
  }
  const repeatWeek = async () => {
    if (!name.trim()) { setErr('Escribe qué se come.'); return }
    for (let i = 0; i < 7; i++) await upsert<Meal>('meals', { workspace_id: s.ws!.id, date: addDays(date, i), slot, name: name.trim(), note: note.trim() || null, ready })
    onClose()
  }
  return (
    <Sheet title={meal ? 'Editar comida' : 'Agregar comida'} onClose={onClose} footer={<div className="btn-row">{meal && <button className="btn danger" onClick={async () => { await softDelete('meals', meal.id); onClose() }}>Eliminar</button>}<button className="btn primary" onClick={save}>Guardar</button></div>}>
      <Field label="Qué"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pollo con vegetales" autoFocus /></Field>
      <div className="inline-form">
        <Picker label="Tiempo" value={slot} options={(Object.keys(MEAL_SLOTS) as MealSlot[]).map((k) => ({ id: k, label: MEAL_SLOTS[k] }))} onChange={(v) => setSlot(v as MealSlot)} />
        <Field label="Fecha"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Nota (opcional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Poco arroz, sacar del congelador en la mañana" /></Field>
      <label className="row"><input type="checkbox" checked={ready} onChange={(e) => setReady(e.target.checked)} /> <span><Badge icon="kitchen" size={22} tone="ok" /> Ya está preparada, solo calentar</span></label>
      {!meal && <button className="link-btn" onClick={repeatWeek}>Repetir los 7 días desde esta fecha</button>}
      {err && <p className="danger-text small">{err}</p>}
    </Sheet>
  )
}
