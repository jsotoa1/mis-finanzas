import { useEffect, useState } from 'react'
import { db, kvGet, kvSet } from '../../lib/db'
import { Link, Route, Routes } from 'react-router-dom'
import { useStore } from '../../app/store'
import { budgetFor } from '../../domain/calc'
import { upsert, softDelete, updateWorkspace, exportWorkspace, importWorkspace, wipeLocal } from '../../lib/repo'
import { toCents } from '../../lib/money'
import { todayISO } from '../../lib/dates'
import { cloudEnabled, supabase } from '../../lib/supabase'
import { onSync, syncNow, migrateLocalToCloud, type SyncState } from '../../lib/sync'
import { seedNoviembre2026, hasSeed } from '../../lib/seed'
import { pushState, enablePush, disablePush, sendTestPush, runChecksNow, type PushState } from '../../lib/push'
import type { ReminderRule } from '../../domain/types'
import { useLiveQuery } from 'dexie-react-hooks'
import { Badge, Field, Icon, IconButton, IconPicker, Picker, Sheet } from '../../ui/components'
import type { Budget, Category, CategoryKind } from '../../domain/types'

export function Ajustes() {
  return (
    <Routes>
      <Route index element={<Menu />} />
      <Route path="presupuestos" element={<Categorias />} />
      <Route path="espacio" element={<Espacio />} />
      <Route path="datos" element={<Datos />} />
      <Route path="nube" element={<Nube />} />
      <Route path="perfil" element={<Perfil />} />
      <Route path="notificaciones" element={<Notificaciones />} />
    </Routes>
  )
}

function Menu() {
  const s = useStore()
  const items = [
    { to: 'perfil', icon: 'user', t: 'Mi perfil', d: s.user?.email ?? '' },
    { to: 'presupuestos', icon: 'tag', t: 'Categorías y presupuesto', d: `${s.categories.length} categorías` },
    { to: 'espacio', icon: 'home', t: 'Espacio', d: `${s.ws?.name} · ${s.ws?.currency}` },
    { to: 'notificaciones', icon: 'bell', t: 'Notificaciones', d: 'Avisos en este dispositivo' },
    { to: 'nube', icon: 'cloud', t: 'Cuenta y sincronización', d: cloudEnabled ? (s.user ? s.user.email ?? 'Conectado' : 'Sin cuenta') : 'Solo en este dispositivo' },
    { to: 'datos', icon: 'download', t: 'Datos y respaldo', d: '' },
  ]
  return (
    <>
      <div className="topbar"><h1>Ajustes</h1></div>
      <div className="card">
        {items.map((i) => (
          <Link key={i.to} to={i.to} className="row">
            <Badge icon={i.icon} tone="accent" />
            <div className="grow"><div className="t">{i.t}</div>{i.d && <div className="s">{i.d}</div>}</div>
            <Icon name="chevR" />
          </Link>
        ))}
      </div>
    </>
  )
}

function Back({ title }: { title: string }) {
  return (
    <div className="topbar">
      <Link to="/ajustes" className="icon-btn back" aria-label="Volver"><Icon name="chevL" /></Link>
      <h1>{title}</h1>
    </div>
  )
}

const KIND_LABEL: Record<CategoryKind, string> = { expense: 'Gasto', income: 'Ingreso', saving: 'Ahorro' }

function Categorias() {
  const s = useStore()
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [edit, setEdit] = useState<Category | 'new' | null>(null)
  const list = s.categories.filter((c) => c.kind === kind)
  return (
    <>
      <Back title="Categorías y presupuesto" />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <div className="seg">{(['expense', 'income', 'saving'] as const).map((k) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>)}</div>
        <IconButton icon="plus" label="Nueva categoría" onClick={() => setEdit('new')} />
      </div>
      <div className="card">
        {list.map((c) => {
          const b = budgetFor(s.budgets, c.id, todayISO())
          return (
            <div key={c.id} className="row clickable" onClick={() => setEdit(c)}>
              <Badge icon={c.icon} />
              <div className="grow"><div className="t">{c.name}{c.archived ? ' (archivada)' : ''}</div>{kind === 'expense' && <div className="s">{b?.amount_cents ? `Presupuesto ${s.fmt(b.amount_cents)} por período` : 'Sin presupuesto'}</div>}</div>
              <Icon name="edit" size={18} />
            </div>
          )
        })}
      </div>
      {edit && <CategoryForm cat={edit === 'new' ? undefined : edit} kind={kind} onClose={() => setEdit(null)} />}
    </>
  )
}

export function CategoryForm({ cat, kind, onClose, onSaved }: { cat?: Category; kind: CategoryKind; onClose: () => void; onSaved?: (id: string) => void }) {
  const s = useStore()
  const current = cat ? budgetFor(s.budgets, cat.id, todayISO()) : undefined
  const [name, setName] = useState(cat?.name ?? '')
  const [tope, setTope] = useState(current ? (current.amount_cents / 100).toString() : '')
  const [archived, setArchived] = useState(cat?.archived ?? false)
  const [icon, setIcon] = useState<string>(cat?.icon ?? 'dots')
  const [err, setErr] = useState('')
  const save = async () => {
    if (!name.trim()) return setErr('Ponle nombre')
    const saved = await upsert<Category>('categories', { id: cat?.id, created_at: cat?.created_at, workspace_id: s.ws!.id, parent_id: cat?.parent_id ?? null, name: name.trim(), kind, icon, color: cat?.color ?? null, sort: cat?.sort ?? s.categories.length + 1, archived })
    if (kind === 'expense') {
      const cents = tope === '' ? null : toCents(tope)
      if (cents !== null && cents !== (current?.amount_cents ?? -1)) {
        const from = s.period.start <= todayISO() && todayISO() <= s.period.end ? s.period.start : todayISO()
        if (current && current.effective_from === from) await upsert<Budget>('budgets', { ...current, amount_cents: cents })
        else {
          if (current) await upsert<Budget>('budgets', { ...current, effective_to: from })
          await upsert<Budget>('budgets', { workspace_id: s.ws!.id, category_id: saved.id, amount_cents: cents, effective_from: from, effective_to: null })
        }
      }
    }
    onSaved?.(saved.id)
    onClose()
  }
  const remove = async () => { if (cat && confirm(`¿Borrar ${cat.name}? Los movimientos quedan sin categoría.`)) { await softDelete('categories', cat.id); onClose() } }
  return (
    <Sheet title={cat ? 'Editar categoría' : `Nueva categoría de ${KIND_LABEL[kind].toLowerCase()}`} onClose={onClose} footer={<div className="actions">{cat && <IconButton icon="trash" label="Borrar categoría" danger onClick={remove} />}<span className="spacer" /><button className="btn primary" onClick={save}>Guardar</button></div>}>
      {err && <p className="danger-text small">{err}</p>}
      <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Icono"><IconPicker value={icon} onChange={setIcon} /></Field>
      {kind === 'expense' && <Field label="Presupuesto por período" hint="Vacío = sin límite. 0 = aquí no debería haber ningún gasto."><input className="input" inputMode="decimal" value={tope} onChange={(e) => setTope(e.target.value)} /></Field>}
      {cat && <label className="row"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> <span>Archivada (no aparece al registrar)</span></label>}
    </Sheet>
  )
}

function Espacio() {
  const s = useStore()
  const ws = s.ws!
  const [name, setName] = useState(ws.name)
  const [currency, setCurrency] = useState(ws.currency)
  const [mode, setMode] = useState<'month' | 'cycle'>(ws.period_mode)
  const [day, setDay] = useState(String(ws.period_start_day))
  const [saved, setSaved] = useState(false)
  const save = async () => {
    await updateWorkspace({ ...ws, name: name.trim() || ws.name, currency, period_mode: mode, period_start_day: Math.min(28, Math.max(1, Number(day) || 1)) })
    setSaved(true); setTimeout(() => setSaved(false), 1500)
  }
  return (
    <>
      <Back title="Espacio" />
      <div className="card">
        <Field label="Nombre del espacio"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Picker label="Moneda" value={currency} options={[{ id: 'GTQ', label: 'Quetzal (GTQ)', icon: 'cash' }, { id: 'USD', label: 'Dólar (USD)', icon: 'cash' }, { id: 'MXN', label: 'Peso mexicano (MXN)', icon: 'cash' }, { id: 'EUR', label: 'Euro (EUR)', icon: 'cash' }]} onChange={setCurrency} />
        <Picker label="Período" value={mode} options={[{ id: 'month', label: 'Mes calendario', icon: 'calendar', hint: 'Del 1 al último día del mes' }, { id: 'cycle', label: 'Ciclo personalizado', icon: 'refresh', hint: 'Empieza el día que tú elijas' }]} onChange={(v) => setMode(v as 'month' | 'cycle')} />
        {mode === 'cycle' && <Field label="Día en que inicia el ciclo"><input className="input" inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} /></Field>}
        <button className="btn primary block mt" onClick={save}>{saved ? 'Guardado' : 'Guardar'}</button>
      </div>
    </>
  )
}

function Datos() {
  const s = useStore()
  const [busy, setBusy] = useState('')
  const doExport = async () => {
    const json = await exportWorkspace(s.ws!.id)
    const blob = new Blob([json], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `finanzas-${todayISO()}.json`; a.click()
    URL.revokeObjectURL(a.href)
  }
  const doImport = async (f: File) => {
    setBusy('Importando…')
    await importWorkspace(await f.text(), s.ws!.id)
    setBusy('')
  }
  const doSeed = async () => {
    if (!confirm('Esto vuelve a cargar los movimientos de noviembre 2026. Los que ya existan se sobreescriben, no se duplican. ¿Continuar?')) return
    setBusy('Cargando…'); await seedNoviembre2026(s.ws!.id); setBusy('')
  }
  return (
    <>
      <Back title="Datos y respaldo" />
      <div className="card">
        <button className="btn block" onClick={doExport}>Exportar respaldo (JSON)</button>
        <label className="btn block mt" style={{ display: 'block', textAlign: 'center' }}>
          Importar respaldo
          <input type="file" accept="application/json" hidden onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
        </label>
        {hasSeed && <button className="btn block mt" onClick={doSeed}>Recargar noviembre 2026 (datos iniciales)</button>}
        <button className="btn block danger mt" onClick={() => confirm('Se borra TODO lo guardado en este dispositivo. Si tienes nube, se vuelve a descargar al iniciar sesión. ¿Seguro?') && wipeLocal()}>Reiniciar este dispositivo</button>
        {busy && <p className="muted mt">{busy}</p>}
      </div>
    </>
  )
}

function Nube() {
  const s = useStore()
  const [st, setSt] = useState<SyncState>({ status: 'disabled', pending: 0 })
  const [msg, setMsg] = useState('')
  const [localCount, setLocalCount] = useState(0)
  const [localId, setLocalId] = useState<string | null>(null)
  useEffect(() => { const off = onSync(setSt); return () => { off() } }, [])
  useEffect(() => {
    void (async () => {
      const id = await kvGet<string | null>('localWorkspace', null)
      if (!id || id === s.ws?.id) return
      setLocalId(id)
      setLocalCount(await db.transactions.where('workspace_id').equals(id).count())
    })()
  }, [s.ws?.id])
  if (!cloudEnabled) {
    return (
      <>
        <Back title="Cuenta y sincronización" />
        <div className="card"><p className="muted">Solo en este dispositivo. La sincronización se activa al publicar la app.</p></div>
      </>
    )
  }
  const uploadLocal = async () => {
    if (!localId || !s.ws) return
    setMsg('Subiendo…')
    await migrateLocalToCloud(localId, s.ws.id)
    await syncNow(s.ws.id)
    setLocalCount(0)
    setMsg('Listo: tus datos locales ya están en la nube.')
  }
  return (
    <>
      <Back title="Cuenta y sincronización" />
      <div className="card">
        {s.user ? (
          <>
            <div className="row" style={{ paddingTop: 0 }}>
              <Badge icon="user" tone="accent" />
              <div className="grow"><div className="t">{s.user.email}</div><div className="s">{st.status === 'syncing' ? 'Sincronizando…' : st.status === 'error' ? `Error: ${st.error}` : st.status === 'offline' ? 'Sin conexión' : st.pending ? `${st.pending} cambios por subir` : 'Todo sincronizado'}</div></div>
            </div>
            <div className="actions mt">
              <IconButton icon="refresh" label="Sincronizar ahora" onClick={() => syncNow(s.ws!.id)} />
              <span className="spacer" />
              <IconButton icon="x" label="Cerrar sesión" text onClick={() => s.signOut()} />
            </div>
            {localCount > 0 && <button className="btn primary block mt" onClick={uploadLocal}>Subir {localCount} movimientos guardados en este dispositivo</button>}
          </>
        ) : null}
        {msg && <p className="muted mt">{msg}</p>}
      </div>
    </>
  )
}

function Perfil() {
  const s = useStore()
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [pmsg, setPmsg] = useState('')
  const changePassword = async () => {
    if (!supabase) return
    if (p1.length < 8) return setPmsg('Mínimo 8 caracteres')
    if (p1 !== p2) return setPmsg('Las contraseñas no coinciden')
    const { error } = await supabase.auth.updateUser({ password: p1 })
    setPmsg(error ? error.message : 'Contraseña guardada')
    if (!error) { setP1(''); setP2('') }
  }
  useEffect(() => { void kvGet<string>('profile.name', '').then(setName) }, [])
  useEffect(() => {
    if (!supabase || !s.user) return
    supabase.from('profiles').select('display_name').eq('id', s.user.id).maybeSingle().then(({ data }) => { if (data?.display_name) setName(data.display_name) })
  }, [s.user])
  const save = async () => {
    await kvSet('profile.name', name.trim())
    if (supabase && s.user) await supabase.from('profiles').upsert({ id: s.user.id, display_name: name.trim() })
    setSaved(true); setTimeout(() => setSaved(false), 1500)
  }
  return (
    <>
      <Back title="Mi perfil" />
      <div className="card">
        <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Cómo quieres que te llame la app" /></Field>
        <Field label="Correo"><input className="input" value={s.user?.email ?? 'Sin cuenta en la nube todavía'} readOnly /></Field>
        <button className="btn primary block mt" onClick={save}>{saved ? 'Guardado' : 'Guardar'}</button>
      </div>
      {s.user && (
        <div className="card mt">
          <strong>Contraseña</strong>
          <div className="inline-form mt">
            <Field label="Nueva"><input className="input" type="password" autoComplete="new-password" value={p1} onChange={(e) => { setP1(e.target.value); setPmsg('') }} /></Field>
            <Field label="Repetir"><input className="input" type="password" autoComplete="new-password" value={p2} onChange={(e) => { setP2(e.target.value); setPmsg('') }} /></Field>
          </div>
          {pmsg && <p className={'small ' + (pmsg === 'Contraseña guardada' ? 'ok-text' : 'danger-text')}>{pmsg}</p>}
          <button className="btn block mt" onClick={changePassword}>Guardar contraseña</button>
        </div>
      )}
    </>
  )
}

const RULE_LABEL: Record<string, { t: string; d: (p: Record<string, unknown>) => string }> = {
  statement_due: { t: 'Pago de tarjeta', d: (p) => `${p.days_before ?? 3} días antes de la fecha límite` },
  plan_due: { t: 'Cuota de plan', d: (p) => `${p.days_before ?? 2} días antes` },
  budget_threshold: { t: 'Presupuesto superado', d: () => 'Cuando una categoría pasa su monto' },
  weekly_report: { t: 'Resumen semanal', d: (p) => `${['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][Number(p.weekday ?? 0)]} ${String(p.hour ?? 19).padStart(2, '0')}:${String(p.minute ?? 0).padStart(2, '0')}` },
  recurring_due: { t: 'Recurrencia', d: () => 'Cuando toca un pago fijo' },
  custom: { t: 'Personalizado', d: () => '' },
}

function Notificaciones() {
  const s = useStore()
  const [state, setState] = useState<PushState>('off')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const rules = useLiveQuery(() => (s.ws ? db.reminder_rules.where('workspace_id').equals(s.ws.id).toArray() : []), [s.ws?.id]) ?? []
  useEffect(() => { void pushState().then(setState) }, [])
  const toggle = async () => {
    setBusy(true); setMsg('')
    try { setState(state === 'on' ? await disablePush() : await enablePush()) } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) }
  }
  const toggleRule = async (r: ReminderRule) => {
    const channels = r.channels.includes('push') ? r.channels.filter((c) => c !== 'push') : [...r.channels, 'push' as const]
    await upsert<ReminderRule>('reminder_rules', { ...r, channels })
  }
  const setDays = async (r: ReminderRule, days: number) => upsert<ReminderRule>('reminder_rules', { ...r, params: { ...r.params, days_before: days } })
  const label = state === 'on' ? 'Activadas en este dispositivo' : state === 'denied' ? 'Bloqueadas en Ajustes del sistema' : state === 'needs_install' ? 'Agrega la app a la pantalla de inicio' : state === 'unsupported' ? 'No disponibles en este navegador' : 'Desactivadas'
  return (
    <>
      <Back title="Notificaciones" />
      <div className="card">
        <div className="row" style={{ paddingTop: 0 }}>
          <Badge icon="bell" tone={state === 'on' ? 'ok' : 'neutral'} />
          <div className="grow"><div className="t">Este dispositivo</div><div className="s">{label}</div></div>
          {(state === 'on' || state === 'off') && <button className="btn sm" disabled={busy} onClick={toggle}>{state === 'on' ? 'Apagar' : 'Activar'}</button>}
        </div>
        {state === 'needs_install' && <p className="muted mt">En iPhone: Safari → Compartir → "Agregar a pantalla de inicio", y abre la app desde el icono.</p>}
        {state === 'on' && (
          <div className="actions mt">
            <IconButton icon="bell" label="Enviar prueba" text onClick={async () => setMsg(await sendTestPush())} />
            <IconButton icon="refresh" label="Revisar ahora" text onClick={async () => setMsg(await runChecksNow(s.ws!.id))} />
          </div>
        )}
        {msg && <p className="muted mt">{msg}</p>}
      </div>
      <div className="card mt">
        {rules.filter((r) => !r.deleted_at).map((r) => {
          const meta = RULE_LABEL[r.type] ?? RULE_LABEL.custom
          const on = r.channels.includes('push')
          return (
            <div key={r.id} className="row">
              <div className="grow">
                <div className="t">{meta.t}</div>
                <div className="s">{meta.d(r.params)}</div>
                {(r.type === 'statement_due' || r.type === 'plan_due') && on && (
                  <div className="seg mt" style={{ marginTop: 6 }}>
                    {[1, 2, 3, 5, 7].map((d) => <button key={d} className={Number(r.params.days_before ?? (r.type === 'statement_due' ? 3 : 2)) === d ? 'on' : ''} onClick={() => setDays(r, d)}>{d} d</button>)}
                  </div>
                )}
              </div>
              <button className={'btn sm' + (on ? ' primary' : '')} onClick={() => toggleRule(r)}>{on ? 'Sí' : 'No'}</button>
            </div>
          )
        })}
      </div>
    </>
  )
}
