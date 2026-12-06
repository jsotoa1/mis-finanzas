import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../../app/store'
import { DAY_LETTERS, addDays, fmtMin, habitWeek, iso, streak, todayHabits, weekOf } from '../../domain/habits'
import type { Habit, HabitKind, HabitLog, StudySession, StudyTopic } from '../../domain/types'
import { softDelete, upsert } from '../../lib/repo'
import { Badge, Field, Icon, IconButton, IconPicker, Picker, Section, Sheet } from '../../ui/components'
import { Ring } from '../../ui/Ring'

const KIND_LABEL: Record<HabitKind, string> = { check: 'Hecho / no hecho', minutes: 'Minutos', count: 'Veces' }

export function Habitos() {
  const s = useStore()
  const ws = s.ws!
  const today = iso(new Date())
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  const [weekShift, setWeekShift] = useState(0)
  const week = weekOf(addDays(today, weekShift * 7), ws.week_start)
  const hoy = todayHabits(s.habits, s.habitLogs, s.sessions, today).sort((a, b) => Number(a.done) - Number(b.done) || (a.habit.time ?? '99').localeCompare(b.habit.time ?? '99'))
  const done = hoy.filter((h) => h.done).length

  const toggle = async (h: Habit, date: string, isDone: boolean) => {
    if (h.study_topic_id) {
      const ses = s.sessions.filter((x) => x.topic_id === h.study_topic_id && x.date === date)
      if (isDone) { for (const x of ses) await softDelete('study_sessions', x.id) }
      else await upsert<StudySession>('study_sessions', { workspace_id: ws.id, topic_id: h.study_topic_id, date, minutes: Math.max(1, h.target), source: 'app', created_by: s.user?.id ?? null })
      return
    }
    const logs = s.habitLogs.filter((l) => l.habit_id === h.id && l.date === date)
    if (isDone) { for (const l of logs) await softDelete('habit_logs', l.id) }
    else await upsert<HabitLog>('habit_logs', { workspace_id: ws.id, habit_id: h.id, date, value: Math.max(1, h.target), source: 'app', created_by: s.user?.id ?? null })
  }

  return (
    <>
      <div className="topbar">
        <h1>Hábitos</h1>
        <IconButton icon="plus" label="Nuevo hábito" primary onClick={() => setEditing('new')} />
      </div>

      {s.habits.length === 0 && (
        <div className="card">
          <p className="muted">Todavía no hay hábitos. Puedes empezar con los sugeridos y ajustarlos después.</p>
          <button className="btn primary block" style={{ marginTop: 10 }} onClick={() => void seedSuggested(ws.id, s.topics)}>Agregar los sugeridos</button>
        </div>
      )}

      {hoy.length > 0 && (
        <Section title={`Hoy · ${done} de ${hoy.length}`} right={<Ring ratio={hoy.length ? done / hoy.length : 0} size={30} stroke={4} />}>
          <div className="card list">
            {hoy.map(({ habit: h, done: d, value }) => (
              <div key={h.id} className="row compact">
                <button className={'check-btn' + (d ? ' on' : '')} aria-label={d ? 'Desmarcar' : 'Marcar hecho'} onClick={() => void toggle(h, today, d)}><Icon name="check" size={18} /></button>
                <Badge icon={h.icon ?? 'checkbox'} size={28} tone={d ? 'ok' : 'neutral'} />
                <div className="grow clickable" onClick={() => setEditing(h)}>
                  <div className="t" style={d ? { color: 'var(--text-3)', textDecoration: 'line-through' } : undefined}>{h.name}</div>
                  <div className="s">{h.time ?? 'Sin hora'}{h.kind !== 'check' ? ` · ${h.kind === 'minutes' ? fmtMin(value) : value} de ${h.kind === 'minutes' ? fmtMin(h.target) : h.target}` : ''}</div>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {s.habits.length > 0 && (
        <Section title="Semana" right={<div className="period-nav"><button className="icon-btn" aria-label="Semana anterior" onClick={() => setWeekShift((w) => w - 1)}><Icon name="chevL" /></button><span className="label" style={{ minWidth: 90, fontSize: 13 }}>{weekShift === 0 ? 'Esta semana' : weekShift === -1 ? 'Semana pasada' : `${week[0].slice(5)} → ${week[6].slice(5)}`}</span><button className="icon-btn" aria-label="Semana siguiente" disabled={weekShift >= 0} onClick={() => setWeekShift((w) => Math.min(0, w + 1))}><Icon name="chevR" /></button></div>}>
          <div className="card list">
            {s.habits.map((h) => {
              const w = habitWeek(h, s.habitLogs, s.sessions, week)
              const st = streak(h, s.habitLogs, s.sessions, today)
              const due = w.filter((d) => d.due).length
              const ok = w.filter((d) => d.due && d.done).length
              return (
                <div key={h.id} className="row compact">
                  <Badge icon={h.icon ?? 'checkbox'} size={28} tone={h.featured ? 'next' : 'neutral'} />
                  <div className="grow clickable" onClick={() => setEditing(h)}>
                    <div className="t">{h.name}</div>
                    <div className="s">{ok} de {due}{st > 0 ? ` · racha ${st}` : ''}</div>
                  </div>
                  <div className="week-dots">
                    {w.map((d) => (
                      <button key={d.date} className={'wd' + (d.done ? ' done' : d.due ? ' due' : '') + (d.date === today ? ' today' : '')} disabled={!d.due || d.date > today} aria-label={`${DAY_LETTERS[new Date(d.date + 'T00:00:00').getDay()]} ${d.date}`} onClick={() => void toggle(h, d.date, d.done)}>
                        {DAY_LETTERS[new Date(d.date + 'T00:00:00').getDay()]}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </Section>
      )}

      <p className="muted small" style={{ marginTop: 14 }}>Los hábitos ligados a un tema se marcan desde <Link to="/estudio">Estudio</Link> o con "Hecho" aquí.</p>

      {editing && <HabitForm habit={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

export function HabitForm({ habit, onClose }: { habit: Habit | null; onClose: () => void }) {
  const s = useStore()
  const ws = s.ws!
  const [name, setName] = useState(habit?.name ?? '')
  const [icon, setIcon] = useState(habit?.icon ?? 'checkbox')
  const [days, setDays] = useState<number[]>(habit?.days ?? [1, 2, 3, 4, 5])
  const [time, setTime] = useState(habit?.time ?? '')
  const [kind, setKind] = useState<HabitKind>(habit?.kind ?? 'check')
  const [target, setTarget] = useState(String(habit?.target ?? 1))
  const [featured, setFeatured] = useState(habit?.featured ?? false)
  const [topic, setTopic] = useState<string | null>(habit?.study_topic_id ?? null)
  const [aliases, setAliases] = useState((habit?.aliases ?? []).join(', '))
  const [err, setErr] = useState('')
  const order = [1, 2, 3, 4, 5, 6, 0]
  const save = async () => {
    if (!name.trim()) { setErr('Ponle un nombre.'); return }
    if (!days.length) { setErr('Elige al menos un día.'); return }
    await upsert<Habit>('habits', {
      id: habit?.id, created_at: habit?.created_at, workspace_id: ws.id, name: name.trim(), icon, color: null, kind, target: Math.max(1, Number(target) || 1), days: [...days].sort(), time: time || null,
      remind: Boolean(time), featured, study_topic_id: topic, aliases: aliases.split(',').map((a) => a.trim()).filter(Boolean), note: habit?.note ?? null, sort: habit?.sort ?? s.habits.length, archived: false,
    })
    onClose()
  }
  return (
    <Sheet title={habit ? 'Editar hábito' : 'Nuevo hábito'} onClose={onClose} footer={<div className="btn-row">{habit && <button className="btn danger" onClick={async () => { await softDelete('habits', habit.id); onClose() }}>Eliminar</button>}<button className="btn primary" onClick={save}>Guardar</button></div>}>
      <Field label="Nombre"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Gym" autoFocus /></Field>
      <Field label="Icono"><IconPicker value={icon} onChange={setIcon} /></Field>
      <Field label="Días">
        <div className="day-pick">{order.map((d) => <button key={d} type="button" className={'wd big' + (days.includes(d) ? ' done' : '')} onClick={() => setDays((x) => x.includes(d) ? x.filter((y) => y !== d) : [...x, d])}>{DAY_LETTERS[d]}</button>)}</div>
      </Field>
      <div className="inline-form">
        <Field label="Hora (opcional)"><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
        <Picker label="Tipo" value={kind} options={(Object.keys(KIND_LABEL) as HabitKind[]).map((k) => ({ id: k, label: KIND_LABEL[k] }))} onChange={(v) => setKind(v as HabitKind)} />
      </div>
      {kind !== 'check' && <Field label={kind === 'minutes' ? 'Minutos por día' : 'Veces por día'}><input className="input" type="number" inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} /></Field>}
      <Picker label="Tema de estudio" value={topic ?? ''} options={[{ id: '', label: 'Ninguno' }, ...s.topics.map((t): { id: string; label: string; icon?: string | null } => ({ id: t.id, label: t.name, icon: t.icon }))]} onChange={(v) => { setTopic(v || null); if (v && kind === 'check') { setKind('minutes'); setTarget('30') } }} />
      <label className="row"><input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} /> <span>Destacado en el Panel (anillo propio con la semana)</span></label>
      <Field label="Otros nombres para Siri" hint="Separados por coma. Sirven para el atajo “Hecho”."><input className="input" value={aliases} onChange={(e) => setAliases(e.target.value)} placeholder="gimnasio, ejercicio" /></Field>
      {err && <p className="danger-text small">{err}</p>}
    </Sheet>
  )
}

/** Hábitos y temas sugeridos. Se agregan una vez; todo se edita después. */
async function seedSuggested(wsId: string, topics: StudyTopic[]) {
  const topicId = async (name: string, icon: string) => {
    const t = topics.find((x) => x.name.toLowerCase() === name.toLowerCase())
    if (t) return t.id
    const r = await upsert<StudyTopic>('study_topics', { workspace_id: wsId, name, icon, color: null, goal_minutes_week: 60, note: null, sort: topics.length, archived: false })
    return r.id
  }
  const ia = await topicId('IA', 'sparkle')
  const en = await topicId('Inglés', 'book')
  const base = { workspace_id: wsId, color: null, remind: true, note: null, archived: false, aliases: [] as string[], study_topic_id: null as string | null }
  const rows = [
    { ...base, name: 'Gym', icon: 'barbell', kind: 'check' as HabitKind, target: 1, days: [1, 3, 5], time: '17:00', featured: true, aliases: ['gimnasio', 'ejercicio'], sort: 0 },
    { ...base, name: 'Licuado y bolsa', icon: 'coffee', kind: 'check' as HabitKind, target: 1, days: [0, 1, 2, 3, 4, 5, 6], time: '21:00', featured: false, aliases: ['licuado', 'bolsa'], sort: 1 },
    { ...base, name: 'Noche 5 min', icon: 'clock', kind: 'check' as HabitKind, target: 1, days: [0, 1, 2, 3, 4, 5, 6], time: '21:00', featured: false, aliases: ['noche', 'ordenar'], sort: 2 },
    { ...base, name: 'Estudio IA', icon: 'sparkle', kind: 'minutes' as HabitKind, target: 30, days: [1, 3], time: '19:00', featured: false, study_topic_id: ia, aliases: ['ia', 'inteligencia artificial'], sort: 3 },
    { ...base, name: 'Inglés', icon: 'book', kind: 'minutes' as HabitKind, target: 30, days: [2, 4], time: '19:00', featured: false, study_topic_id: en, aliases: ['ingles'], sort: 4 },
    { ...base, name: 'Cocinar la semana', icon: 'kitchen', kind: 'check' as HabitKind, target: 1, days: [6], time: '19:00', featured: false, aliases: ['cocinar', 'cocina'], sort: 5 },
  ]
  for (const r of rows) await upsert<Habit>('habits', r)
}
