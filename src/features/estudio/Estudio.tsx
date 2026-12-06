import { useState } from 'react'
import { useStore } from '../../app/store'
import { addDays, fmtMin, iso, minutesInWeek, topicStats, weekOf } from '../../domain/habits'
import type { StudySession, StudyTopic } from '../../domain/types'
import { fmtShort } from '../../lib/dates'
import { softDelete, upsert } from '../../lib/repo'
import { Badge, Field, Icon, IconButton, IconPicker, Picker, Section, Sheet } from '../../ui/components'
import { Ring } from '../../ui/Ring'

export function Estudio() {
  const s = useStore()
  const ws = s.ws!
  const today = iso(new Date())
  const week = weekOf(today, ws.week_start)
  const [topicForm, setTopicForm] = useState<StudyTopic | 'new' | null>(null)
  const [sessionForm, setSessionForm] = useState<StudySession | 'new' | null>(null)
  const total = minutesInWeek(s.sessions, week)
  const goal = s.topics.reduce((t, x) => t + x.goal_minutes_week, 0)
  const recent = [...s.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)).slice(0, 30)
  const lastWeek = minutesInWeek(s.sessions, weekOf(addDays(today, -7), ws.week_start))

  return (
    <>
      <div className="topbar">
        <h1>Estudio</h1>
        <IconButton icon="plus" label="Registrar sesión" primary onClick={() => setSessionForm('new')} />
      </div>

      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <Ring ratio={goal ? total / goal : 0} size={84} stroke={8} color="var(--study)"><span style={{ fontSize: 18 }}>{fmtMin(total).replace(' min', 'm')}</span></Ring>
        <div className="grow">
          <div className="t" style={{ fontWeight: 600 }}>Esta semana</div>
          <div className="s muted">{goal ? `Meta ${fmtMin(goal)}` : 'Sin meta semanal'} · semana pasada {fmtMin(lastWeek)}</div>
        </div>
      </div>

      <Section title="Temas" right={<IconButton icon="plus" label="Nuevo tema" onClick={() => setTopicForm('new')} />}>
        <div className="card list">
          {s.topics.length === 0 && <p className="muted" style={{ padding: '10px 0' }}>Agrega un tema: inglés, IA, un libro, un curso.</p>}
          {s.topics.map((t) => {
            const st = topicStats(t, s.sessions, week)
            return (
              <div key={t.id} className="row compact clickable" onClick={() => setTopicForm(t)}>
                <Ring ratio={st.ratio} size={40} stroke={4} color="var(--study)"><Icon name={t.icon ?? 'book'} size={16} /></Ring>
                <div className="grow"><div className="t">{t.name}</div><div className="s">{fmtMin(st.minutes)}{t.goal_minutes_week ? ` de ${fmtMin(t.goal_minutes_week)} esta semana` : ' esta semana'}</div></div>
                <button className="link-btn" style={{ width: 'auto', fontSize: 13 }} onClick={(e) => { e.stopPropagation(); setSessionForm({ id: '', workspace_id: ws.id, topic_id: t.id, date: today, minutes: 30, source: 'app', created_at: '', updated_at: '' }) }}>+ sesión</button>
              </div>
            )
          })}
        </div>
      </Section>

      <Section title="Sesiones">
        <div className="card list">
          {recent.length === 0 && <p className="muted" style={{ padding: '10px 0' }}>Sin sesiones registradas.</p>}
          {recent.map((x) => (
            <div key={x.id} className="row compact clickable" onClick={() => setSessionForm(x)}>
              <div className="date-col">{fmtShort(x.date)}</div>
              <Badge icon={s.topics.find((t) => t.id === x.topic_id)?.icon ?? 'book'} size={28} />
              <div className="grow"><div className="t">{s.topics.find((t) => t.id === x.topic_id)?.name ?? 'Tema'}</div>{x.note && <div className="s">{x.note}</div>}</div>
              <div className="amt">{fmtMin(x.minutes)}</div>
            </div>
          ))}
        </div>
      </Section>

      {topicForm && <TopicForm topic={topicForm === 'new' ? null : topicForm} onClose={() => setTopicForm(null)} />}
      {sessionForm && <SessionForm session={sessionForm === 'new' ? null : sessionForm} onClose={() => setSessionForm(null)} />}
    </>
  )
}

export function TopicForm({ topic, onClose }: { topic: StudyTopic | null; onClose: () => void }) {
  const s = useStore()
  const [name, setName] = useState(topic?.name ?? '')
  const [icon, setIcon] = useState(topic?.icon ?? 'book')
  const [goal, setGoal] = useState(String(topic?.goal_minutes_week ?? 60))
  const [err, setErr] = useState('')
  const save = async () => {
    if (!name.trim()) { setErr('Ponle un nombre.'); return }
    await upsert<StudyTopic>('study_topics', { id: topic?.id, created_at: topic?.created_at, workspace_id: s.ws!.id, name: name.trim(), icon, color: null, goal_minutes_week: Math.max(0, Number(goal) || 0), note: topic?.note ?? null, sort: topic?.sort ?? s.topics.length, archived: false })
    onClose()
  }
  return (
    <Sheet title={topic ? 'Editar tema' : 'Nuevo tema'} onClose={onClose} footer={<div className="btn-row">{topic && <button className="btn danger" onClick={async () => { await softDelete('study_topics', topic.id); onClose() }}>Eliminar</button>}<button className="btn primary" onClick={save}>Guardar</button></div>}>
      <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Inglés" autoFocus /></Field>
      <Field label="Icono"><IconPicker value={icon} onChange={setIcon} /></Field>
      <Field label="Meta por semana (minutos)" hint="0 = sin meta"><input className="input" type="number" inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value)} /></Field>
      {err && <p className="danger-text small">{err}</p>}
    </Sheet>
  )
}

export function SessionForm({ session, onClose }: { session: StudySession | null; onClose: () => void }) {
  const s = useStore()
  const isNew = !session?.id
  const [topic, setTopic] = useState(session?.topic_id ?? s.topics[0]?.id ?? '')
  const [minutes, setMinutes] = useState(String(session?.minutes ?? 30))
  const [date, setDate] = useState(session?.date ?? iso(new Date()))
  const [note, setNote] = useState(session?.note ?? '')
  const [err, setErr] = useState('')
  const save = async () => {
    if (!topic) { setErr('Elige un tema.'); return }
    const m = Number(minutes)
    if (!m || m <= 0) { setErr('Pon los minutos.'); return }
    await upsert<StudySession>('study_sessions', { id: isNew ? undefined : session!.id, created_at: isNew ? undefined : session!.created_at, workspace_id: s.ws!.id, topic_id: topic, date, minutes: Math.round(m), note: note.trim() || null, source: 'app', created_by: s.user?.id ?? null })
    onClose()
  }
  return (
    <Sheet title={isNew ? 'Registrar sesión' : 'Editar sesión'} onClose={onClose} footer={<div className="btn-row">{!isNew && <button className="btn danger" onClick={async () => { await softDelete('study_sessions', session!.id); onClose() }}>Eliminar</button>}<button className="btn primary" onClick={save}>Guardar</button></div>}>
      <Picker label="Tema" value={topic} options={s.topics.map((t) => ({ id: t.id, label: t.name, icon: t.icon }))} onChange={setTopic} />
      <div className="inline-form">
        <Field label="Minutos"><input className="input" type="number" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} autoFocus /></Field>
        <Field label="Fecha"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Field label="Nota (opcional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Unidad 4, podcast, práctica" /></Field>
      {err && <p className="danger-text small">{err}</p>}
    </Sheet>
  )
}
