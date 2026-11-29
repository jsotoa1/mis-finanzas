import { useEffect, useState } from 'react'
import { kvGet, kvSet } from '../../lib/db'
import { Link, Route, Routes } from 'react-router-dom'
import { useStore } from '../../app/store'
import { budgetFor } from '../../domain/calc'
import { upsert, softDelete, updateWorkspace, exportWorkspace, importWorkspace, wipeLocal } from '../../lib/repo'
import { toCents } from '../../lib/money'
import { todayISO } from '../../lib/dates'
import { cloudEnabled, supabase } from '../../lib/supabase'
import { onSync, syncNow, migrateLocalToCloud, type SyncState } from '../../lib/sync'
import { seedNoviembre2026, hasSeed } from '../../lib/seed'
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
    </Routes>
  )
}

function Menu() {
  const s = useStore()
  const items = [
    { to: 'perfil', icon: 'user', t: 'Mi perfil', d: s.user?.email ?? '' },
    { to: 'presupuestos', icon: 'tag', t: 'Categorías y presupuesto', d: `${s.categories.length} categorías` },
    { to: 'espacio', icon: 'home', t: 'Espacio', d: `${s.ws?.name} · ${s.ws?.currency}` },
    { to: 'nube', icon: 'cloud', t: 'Cuenta y sincronización', d: cloudEnabled ? (s.user ? 'Conectado' : 'Sin sesión') : 'Solo en este dispositivo' },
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
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => { const off = onSync(setSt); return () => { off() } }, [])
  if (!cloudEnabled) {
    return (
      <>
        <Back title="Cuenta y sincronización" />
        <div className="card">
          <p className="muted">Solo en este dispositivo. La sincronización se activa al publicar la app.</p>
        </div>
      </>
    )
  }
  const login = async (signup: boolean) => {
    setMsg('')
    const fn = signup ? supabase!.auth.signUp({ email, password: pass }) : supabase!.auth.signInWithPassword({ email, password: pass })
    const { error } = await fn
    if (error) return setMsg(error.message)
    if (signup) setMsg('Revisa tu correo para confirmar la cuenta.')
  }
  const connectWorkspace = async () => {
    setMsg('Creando espacio en la nube…')
    const { data, error } = await supabase!.rpc('bootstrap_workspace', { p_name: s.ws!.name })
    if (error) return setMsg(error.message)
    const cloudId = data as string
    await migrateLocalToCloud(s.ws!.id, cloudId)
    await s.switchWorkspace(cloudId)
    await syncNow(cloudId)
    setMsg('Listo: tus datos ya están en la nube.')
  }
  return (
    <>
      <Back title="Cuenta y sincronización" />
      <div className="card">
        {s.user ? (
          <>
            <p><strong>{s.user.email}</strong></p>
            <p className="muted">Estado: {st.status === 'syncing' ? 'sincronizando…' : st.status === 'error' ? `error: ${st.error}` : st.status === 'offline' ? 'sin conexión' : 'al día'} · pendientes: {st.pending}</p>
            <div className="btn-row mt">
              <button className="btn" onClick={() => syncNow(s.ws!.id)}>Sincronizar ahora</button>
              <button className="btn" onClick={() => supabase!.auth.signOut()}>Cerrar sesión</button>
            </div>
            {s.ws && !s.ws.created_by && <button className="btn primary block mt" onClick={connectWorkspace}>Subir este espacio a la nube</button>}
          </>
        ) : (
          <>
            <Field label="Correo"><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label="Contraseña"><input className="input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} /></Field>
            <div className="btn-row"><button className="btn" onClick={() => login(true)}>Crear cuenta</button><button className="btn primary" onClick={() => login(false)}>Entrar</button></div>
          </>
        )}
        {msg && <p className="muted mt">{msg}</p>}
      </div>
    </>
  )
}

function Perfil() {
  const s = useStore()
  const [name, setName] = useState('')
  const [saved, setSaved] = useState(false)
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
    </>
  )
}
