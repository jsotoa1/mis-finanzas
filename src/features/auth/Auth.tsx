import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Field, Icon } from '../../ui/components'

type Mode = 'login' | 'signup' | 'reset'

export function AuthScreen({ onLocal }: { onLocal: () => void }) {
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const submit = async () => {
    if (!supabase) return
    setMsg(null)
    if (!email.trim()) return setMsg({ kind: 'err', text: 'Escribe tu correo' })
    if (mode !== 'reset' && pass.length < 8) return setMsg({ kind: 'err', text: 'La contraseña debe tener al menos 8 caracteres' })
    if (mode === 'signup' && !name.trim()) return setMsg({ kind: 'err', text: 'Dinos cómo te llamas' })
    setBusy(true)
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass })
        if (error) setMsg({ kind: 'err', text: error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos' : error.message === 'Email not confirmed' ? 'Confirma tu correo primero. Revisa tu bandeja.' : error.message })
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password: pass, options: { data: { display_name: name.trim() }, emailRedirectTo: location.origin + import.meta.env.BASE_URL } })
        if (error) setMsg({ kind: 'err', text: error.message })
        else if (data.session) setMsg({ kind: 'ok', text: 'Cuenta creada' })
        else { setMsg({ kind: 'ok', text: 'Te enviamos un correo. Ábrelo para confirmar tu cuenta y luego entra aquí.' }); setMode('login') }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + import.meta.env.BASE_URL })
        setMsg(error ? { kind: 'err', text: error.message } : { kind: 'ok', text: 'Te enviamos un correo para cambiar la contraseña.' })
      }
    } finally { setBusy(false) }
  }

  return (
    <div className="auth">
      <div className="auth-brand">
        <span className="auth-logo"><Icon name="chart2" size={30} /></span>
        <h1>Mis Finanzas</h1>
        <p className="muted">Gastos, tarjetas, deudas, metas y proyectos. Tuyo, en todos tus dispositivos.</p>
      </div>
      <div className="card">
        <div className="seg" style={{ width: '100%', marginBottom: 6 }}>
          <button className={mode === 'login' ? 'on' : ''} style={{ flex: 1 }} onClick={() => { setMode('login'); setMsg(null) }}>Entrar</button>
          <button className={mode === 'signup' ? 'on' : ''} style={{ flex: 1 }} onClick={() => { setMode('signup'); setMsg(null) }}>Crear cuenta</button>
        </div>
        {mode === 'signup' && <Field label="Tu nombre"><input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        <Field label="Correo"><input className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode !== 'reset' && <Field label="Contraseña"><input className="input" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} /></Field>}
        {msg && <p className={'small ' + (msg.kind === 'err' ? 'danger-text' : 'ok-text')} role="alert">{msg.text}</p>}
        <button className="btn primary block mt" disabled={busy} onClick={submit}>
          {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : mode === 'signup' ? 'Crear cuenta' : 'Enviar correo'}
        </button>
        {mode === 'login' && <button className="link-btn" onClick={() => setMode('reset')}>Olvidé mi contraseña</button>}
        {mode === 'reset' && <button className="link-btn" onClick={() => setMode('login')}>Volver</button>}
      </div>
      <button className="link-btn" onClick={onLocal}>Usar sin cuenta solo en este dispositivo</button>
    </div>
  )
}
