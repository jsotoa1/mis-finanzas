import { useState } from 'react'
import { useStore } from '../../app/store'
import { accountBalance, goalProgress, planStatus, projectStatus } from '../../domain/calc'
import { upsert, softDelete } from '../../lib/repo'
import { toCents } from '../../lib/money'
import { fmtShort, todayISO } from '../../lib/dates'
import { ACCOUNT_ICON, Badge, Icon, Empty, Field, IconButton, Meter, Picker, Section, Sheet } from '../../ui/components'
import { MovForm } from '../movimientos/MovForm'
import type { Goal, PaymentPlan, Valuation, Project, ProjectKind } from '../../domain/types'
import { IconPicker } from '../../ui/components'

export function Deudas() {
  const s = useStore()
  const [editPlan, setEditPlan] = useState<PaymentPlan | 'new' | null>(null)
  const [editGoal, setEditGoal] = useState<Goal | 'new' | null>(null)
  const [payPlan, setPayPlan] = useState<PaymentPlan | null>(null)
  const [editProj, setEditProj] = useState<Project | 'new' | null>(null)
  const [valFor, setValFor] = useState<Project | null>(null)
  const [projMov, setProjMov] = useState<{ project: Project; kind: 'expense' | 'income' } | null>(null)
  const statuses = s.plans.map((p) => planStatus(p, s.transactions))
  const totalRemaining = statuses.reduce((a, b) => a + b.remainingCents, 0)
  const projects = s.projects.map((p) => projectStatus(p, s.transactions, s.valuations))
  const liquid = s.accounts.filter((a) => a.type === 'cash' || a.type === 'bank' || a.type === 'investment').reduce((t, a) => t + accountBalance(a, s.transactions), 0)
  const invested = projects.reduce((t, i) => t + i.value, 0)
  const netWorth = liquid + invested - totalRemaining
  const accName = (id?: string | null) => s.accounts.find((a) => a.id === id)?.name

  return (
    <>
      <div className="topbar"><h1>Patrimonio</h1></div>

      <div className="tiles">
        <div className={'tile wide ' + (netWorth >= 0 ? 'pos' : 'neg')}><div className="k"><Icon name="chart2" size={14} />Patrimonio neto</div><div className="v">{s.fmt(netWorth)}</div><div className="muted">Dinero {s.fmt(liquid, { compact: true })} + inversiones {s.fmt(invested, { compact: true })} − deudas {s.fmt(totalRemaining, { compact: true })}</div></div>
      </div>

      <Section title="Proyectos" right={<IconButton icon="plus" label="Nuevo proyecto" onClick={() => setEditProj('new')} />}>
        {projects.length === 0 && <Empty title="Sin proyectos" text="Un negocio, un bien o un fondo. Sus gastos e ingresos no tocan tu presupuesto personal." />}
        {projects.map((ps) => (
          <div key={ps.project.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Badge icon={ps.project.icon ?? 'briefcase'} tone="warn" size={28} />{ps.project.name}</strong>
              <span className={'pill ' + (ps.result > 0 ? 'ok' : ps.result < 0 ? 'over' : '')}>{ps.result >= 0 ? '+' : '−'}{s.fmt(Math.abs(ps.result), { compact: true })}</span>
            </div>
            <div className="row"><div className="grow s">{ps.project.kind === 'business' ? 'Gastos' : 'Invertido'}</div><div className="amt">{s.fmt(ps.invested)}</div></div>
            <div className="row"><div className="grow s">{ps.project.kind === 'business' ? 'Ventas e ingresos' : 'Retiros'}</div><div className="amt in">{s.fmt(ps.returned)}</div></div>
            {ps.project.kind !== 'business' && <div className="row"><div className="grow s">Valor{ps.lastValuation ? ` · ${fmtShort(ps.lastValuation.date)}` : ' estimado'}</div><div className="amt">{s.fmt(ps.value)}</div></div>}
            <div className="row"><div className="grow s">{ps.project.kind === 'business' ? 'Ganancia' : 'Resultado'}</div><div className={'amt ' + (ps.result >= 0 ? 'in' : '')}>{s.fmt(ps.result, { sign: true })}{ps.invested ? ` (${(ps.resultPct * 100).toFixed(1)} %)` : ''}</div></div>
            <div className="actions mt">
              <IconButton icon="edit" label="Editar proyecto" onClick={() => setEditProj(ps.project)} />
              {ps.project.kind !== 'business' && <IconButton icon="refresh" label="Actualizar valor" onClick={() => setValFor(ps.project)} />}
              <span className="spacer" />
              <IconButton icon="cart" label="Gasto" text onClick={() => setProjMov({ project: ps.project, kind: 'expense' })} />
              <IconButton icon="wallet" label="Ingreso" text primary onClick={() => setProjMov({ project: ps.project, kind: 'income' })} />
            </div>
          </div>
        ))}
      </Section>

      <Section title="Planes de pago" right={<IconButton icon="plus" label="Nuevo plan" onClick={() => setEditPlan('new')} />}>
        {statuses.length === 0 && <Empty title="Sin planes de pago" text="Cuotas de tarjeta, préstamos, lotes o cualquier compromiso en pagos fijos." />}
        {statuses.map((st) => (
          <div key={st.plan.id} className="card">
            <div className="line" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Badge icon="receipt" tone="accent" size={28} />{st.plan.name}</strong>
              <span className="muted">{st.paid} / {st.plan.total_installments}</span>
            </div>
            <Meter ratio={st.progress} level="info" />
            <p className="muted mt">
              {s.fmt(st.plan.installment_cents)} por cuota{accName(st.plan.account_id) ? ` en ${accName(st.plan.account_id)}` : ''}
              {st.nextDue ? ` · próxima ${fmtShort(st.nextDue)}` : ' · terminado'} · termina {fmtShort(st.lastDue)}
            </p>
            <p className="muted">Faltan {s.fmt(st.remainingCents)}{st.plan.note ? ` · ${st.plan.note}` : ''}</p>
            <div className="actions mt">
              <IconButton icon="edit" label="Editar plan" onClick={() => setEditPlan(st.plan)} />
              <span className="spacer" />
              {st.remaining > 0 && <IconButton icon="coins" label="Cuota" text primary onClick={() => setPayPlan(st.plan)} />}
            </div>
          </div>
        ))}
      </Section>

      <Section title="Metas de ahorro" right={<IconButton icon="plus" label="Nueva meta" onClick={() => setEditGoal('new')} />}>
        {s.goals.length === 0 && <Empty title="Sin metas" text="Fondo de emergencia, un viaje, un abono a capital." />}
        {s.goals.map((g) => {
          const pr = goalProgress(g, s.transactions)
          return (
            <div key={g.id} className="card clickable" onClick={() => setEditGoal(g)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Badge icon="target" tone={pr.ratio >= 1 ? 'ok' : 'accent'} size={28} />{g.name}</strong><span className="muted">{Math.round(pr.ratio * 100)} %</span></div>
              <Meter ratio={pr.ratio} level={pr.ratio >= 1 ? 'ok' : 'info'} />
              <p className="muted mt">{s.fmt(pr.saved)} de {s.fmt(g.target_cents)}{g.due_date ? ` · meta ${fmtShort(g.due_date)}` : ''}</p>
            </div>
          )
        })}
      </Section>

      {editPlan && <PlanForm plan={editPlan === 'new' ? undefined : editPlan} onClose={() => setEditPlan(null)} />}
      {editGoal && <GoalForm goal={editGoal === 'new' ? undefined : editGoal} onClose={() => setEditGoal(null)} />}
      {payPlan && (
        <MovForm onClose={() => setPayPlan(null)} preset={{
          uiKind: 'expense', amount_cents: payPlan.installment_cents, category_id: payPlan.category_id ?? undefined, plan_id: payPlan.id,
          account_id: payPlan.account_id ?? undefined, date: todayISO(), note: `${payPlan.name} · cuota ${planStatus(payPlan, s.transactions).paid + 1} de ${payPlan.total_installments}`,
        }} />
      )}
      {editProj && <ProjectForm project={editProj === 'new' ? undefined : editProj} onClose={() => setEditProj(null)} />}
      {valFor && <ValuationForm project={valFor} onClose={() => setValFor(null)} />}
      {projMov && <MovForm onClose={() => setProjMov(null)} preset={{ uiKind: projMov.kind, project_id: projMov.project.id, date: todayISO(), category_id: s.categories.find((c) => c.kind === projMov.kind && c.name === (projMov.kind === 'expense' ? 'Negocio' : 'Ventas'))?.id ?? s.categories.find((c) => c.kind === projMov.kind)?.id }} />}
    </>
  )
}

function PlanForm({ plan, onClose }: { plan?: PaymentPlan; onClose: () => void }) {
  const s = useStore()
  const [name, setName] = useState(plan?.name ?? '')
  const [inst, setInst] = useState(plan ? (plan.installment_cents / 100).toString() : '')
  const [total, setTotal] = useState(String(plan?.total_installments ?? ''))
  const [before, setBefore] = useState(String(plan?.paid_before ?? 0))
  const [first, setFirst] = useState(plan?.first_due ?? todayISO())
  const [account, setAccount] = useState<string | null>(plan?.account_id ?? null)
  const [category, setCategory] = useState<string | null>(plan?.category_id ?? s.categories.find((c) => c.name === 'Deudas y cuotas')?.id ?? null)
  const [note, setNote] = useState(plan?.note ?? '')
  const [err, setErr] = useState('')
  const expenseCats = s.categories.filter((c) => c.kind === 'expense')
  const save = async () => {
    if (!name.trim() || !inst || !total) return setErr('Nombre, cuota y número de cuotas son obligatorios')
    await upsert<PaymentPlan>('payment_plans', { id: plan?.id, created_at: plan?.created_at, workspace_id: s.ws!.id, name: name.trim(), account_id: account, category_id: category, installment_cents: toCents(inst), total_installments: Number(total), paid_before: Number(before) || 0, first_due: first, principal_cents: plan?.principal_cents ?? null, rate_monthly: plan?.rate_monthly ?? null, note: note.trim() || null, archived: false })
    onClose()
  }
  const remove = async () => { if (plan && confirm(`¿Borrar el plan ${plan.name}?`)) { await softDelete('payment_plans', plan.id); onClose() } }
  return (
    <Sheet title={plan ? 'Editar plan' : 'Nuevo plan de pago'} onClose={onClose} footer={<div className="actions">{plan && <IconButton icon="trash" label="Borrar plan" danger onClick={remove} />}<span className="spacer" /><button className="btn primary" onClick={save}>Guardar</button></div>}>
      {err && <p className="danger-text small">{err}</p>}
      <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Lote, celular, óptica…" /></Field>
      <div className="inline-form">
        <Field label="Monto de cada cuota"><input className="input" inputMode="decimal" value={inst} onChange={(e) => setInst(e.target.value)} /></Field>
        <Field label="Total de cuotas"><input className="input" inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
        <Field label="Cuotas pagadas antes de usar la app"><input className="input" inputMode="numeric" value={before} onChange={(e) => setBefore(e.target.value)} /></Field>
        <Field label="Fecha de la primera cuota"><input className="input" type="date" value={first} onChange={(e) => setFirst(e.target.value)} /></Field>
      </div>
      <Picker label="Se paga con" value={account ?? 'none'} options={[{ id: 'none', label: 'Sin definir', icon: 'x' }, ...s.accounts.map((a) => ({ id: a.id, label: a.name, icon: a.icon ?? ACCOUNT_ICON[a.type] }))]} onChange={(v) => setAccount(v === 'none' ? null : v)} />
      <Picker label="Categoría" value={category} options={expenseCats.map((c) => ({ id: c.id, label: c.name, icon: c.icon }))} onChange={setCategory} />
      <Field label="Nota"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tasa, contrato, lo que quieras recordar" /></Field>
    </Sheet>
  )
}

function GoalForm({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const s = useStore()
  const [name, setName] = useState(goal?.name ?? '')
  const [target, setTarget] = useState(goal ? (goal.target_cents / 100).toString() : '')
  const [due, setDue] = useState(goal?.due_date ?? '')
  const [category, setCategory] = useState<string | null>(goal?.category_id ?? s.categories.find((c) => c.kind === 'saving')?.id ?? null)
  const [account, setAccount] = useState<string | null>(goal?.account_id ?? null)
  const [err, setErr] = useState('')
  const savingCats = s.categories.filter((c) => c.kind === 'saving')
  const invAccounts = s.accounts.filter((a) => a.type === 'investment')
  const save = async () => {
    if (!name.trim() || !target) return setErr('Nombre y monto objetivo son obligatorios')
    await upsert<Goal>('goals', { id: goal?.id, created_at: goal?.created_at, workspace_id: s.ws!.id, name: name.trim(), target_cents: toCents(target), account_id: account, category_id: category, due_date: due || null, note: goal?.note ?? null, archived: false })
    onClose()
  }
  const remove = async () => { if (goal && confirm(`¿Borrar la meta ${goal.name}?`)) { await softDelete('goals', goal.id); onClose() } }
  return (
    <Sheet title={goal ? 'Editar meta' : 'Nueva meta'} onClose={onClose} footer={<div className="actions">{goal && <IconButton icon="trash" label="Borrar meta" danger onClick={remove} />}<span className="spacer" /><button className="btn primary" onClick={save}>Guardar</button></div>}>
      {err && <p className="danger-text small">{err}</p>}
      <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Fondo de emergencia" /></Field>
      <div className="inline-form">
        <Field label="Monto objetivo"><input className="input" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>
        <Field label="Fecha meta (opcional)"><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      </div>
      <Picker label="Categoría" value={category} options={savingCats.map((c) => ({ id: c.id, label: c.name, icon: c.icon }))} onChange={setCategory} />
      {invAccounts.length > 0 && <Picker label="Cuenta" value={account ?? 'none'} options={[{ id: 'none', label: 'Ninguna', icon: 'x' }, ...invAccounts.map((a) => ({ id: a.id, label: a.name, icon: a.icon ?? ACCOUNT_ICON[a.type] }))]} onChange={(v) => setAccount(v === 'none' ? null : v)} />}
    </Sheet>
  )
}

const PROJECT_KIND: Record<ProjectKind, string> = { business: 'Negocio (gastos y ventas)', asset: 'Bien (terreno, vehículo, equipo)', fund: 'Fondo o ahorro', other: 'Otro' }
const PROJECT_ICON: Record<ProjectKind, string> = { business: 'briefcase', asset: 'home', fund: 'piggy', other: 'sparkle' }

function ProjectForm({ project, onClose }: { project?: Project; onClose: () => void }) {
  const s = useStore()
  const [name, setName] = useState(project?.name ?? '')
  const [kind, setKind] = useState<ProjectKind>(project?.kind ?? 'business')
  const [icon, setIcon] = useState<string>(project?.icon ?? 'briefcase')
  const [note, setNote] = useState(project?.note ?? '')
  const [err, setErr] = useState('')
  const save = async () => {
    if (!name.trim()) return setErr('Ponle nombre al proyecto')
    await upsert<Project>('projects', { id: project?.id, created_at: project?.created_at, workspace_id: s.ws!.id, name: name.trim(), kind, icon, color: project?.color ?? null, note: note.trim() || null, archived: project?.archived ?? false })
    onClose()
  }
  const remove = async () => { if (project && confirm(`¿Borrar el proyecto ${project.name}? Sus movimientos pasan a personal.`)) { await softDelete('projects', project.id); onClose() } }
  return (
    <Sheet title={project ? 'Editar proyecto' : 'Nuevo proyecto'} onClose={onClose} footer={<div className="actions">{project && <IconButton icon="trash" label="Borrar proyecto" danger onClick={remove} />}<span className="spacer" /><button className="btn primary" onClick={save}>Guardar</button></div>}>
      {err && <p className="danger-text small">{err}</p>}
      <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Venta de iPods, Lote, Plazo fijo…" /></Field>
      <Picker label="Tipo" value={kind} options={(Object.keys(PROJECT_KIND) as ProjectKind[]).map((k) => ({ id: k, label: PROJECT_KIND[k], icon: PROJECT_ICON[k] }))} onChange={(v) => { setKind(v as ProjectKind); if (!project) setIcon(PROJECT_ICON[v as ProjectKind]) }} />
      <Field label="Icono"><IconPicker value={icon} onChange={setIcon} /></Field>
      <Field label="Nota"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opcional" /></Field>
    </Sheet>
  )
}

function ValuationForm({ project, onClose }: { project: Project; onClose: () => void }) {
  const s = useStore()
  const [date, setDate] = useState(todayISO())
  const [value, setValue] = useState('')
  const [err, setErr] = useState('')
  const save = async () => {
    if (!value) return setErr('Escribe el valor actual')
    await upsert<Valuation>('valuations', { workspace_id: s.ws!.id, project_id: project.id, account_id: null, date, value_cents: toCents(value), note: null })
    onClose()
  }
  return (
    <Sheet title={`Valor de ${project.name}`} onClose={onClose} footer={<button className="btn primary block" onClick={save}>Guardar</button>}>
      {err && <p className="danger-text small">{err}</p>}
      <div className="inline-form">
        <Field label="Fecha"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Valor actual"><input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
      </div>
    </Sheet>
  )
}
