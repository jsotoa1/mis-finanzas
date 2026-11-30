import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Icon } from '../../ui/components'

type Mode = 'login' | 'signup' | 'reset'

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const go = (m: Mode) => { setMode(m); setMsg(null) }

  const submit = async () => {
    if (!supabase) return
    setMsg(null)
    if (!email.trim()) return setMsg({ kind: 'err', text: 'Escribe tu correo' })
    if (mode !== 'reset' && pass.length < 8) return setMsg({ kind: 'err', text: 'La contraseña debe tener al menos 8 caracteres' })
    if (mode === 'signup' && !name.trim()) return setMsg({ kind: 'err', text: 'Dinos cómo te llamas' })
    setBusy(true)
    try {
      const redirect = location.origin + import.meta.env.BASE_URL
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass })
        if (error) setMsg({ kind: 'err', text: error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos' : error.message === 'Email not confirmed' ? 'Confirma tu correo primero. Revisa tu bandeja.' : error.message })
      } else if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email: email.trim(), password: pass, options: { data: { display_name: name.trim() }, emailRedirectTo: redirect } })
        if (error) setMsg({ kind: 'err', text: error.message.includes('already registered') ? 'Ese correo ya tiene cuenta. Entra con tu contraseña.' : error.message })
        else if (!data.session) { setMsg({ kind: 'ok', text: 'Te enviamos un correo. Ábrelo para confirmar tu cuenta y luego entra aquí.' }); setMode('login') }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect })
        setMsg(error ? { kind: 'err', text: error.message } : { kind: 'ok', text: 'Te enviamos un correo para cambiar la contraseña.' })
      }
    } finally { setBusy(false) }
  }

  const title = mode === 'login' ? 'Bienvenido de nuevo' : mode === 'signup' ? 'Crea tu cuenta' : 'Recuperar contraseña'
  const sub = mode === 'login' ? 'Entra para ver tus finanzas.' : mode === 'signup' ? 'Tus datos son solo tuyos y se guardan en tu cuenta.' : 'Te enviamos un enlace a tu correo.'

  return (
    <div className="login">
      <header className="login-hero">
        <div className="login-mark" aria-hidden="true"><Icon name="chart2" size={34} /></div>
        <div className="login-brand">Mis Finanzas</div>
        <div className="login-tag">Gastos · tarjetas · deudas · metas · proyectos</div>
      </header>

      <section className="login-panel">
        <h1>{title}</h1>
        <p className="muted">{sub}</p>

        {mode === 'signup' && (
          <label className="lf">
            <span className="lf-ico"><Icon name="user" size={18} /></span>
            <input autoComplete="name" placeholder="Tu nombre" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label className="lf">
          <span className="lf-ico"><Icon name="at" size={18} /></span>
          <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'reset' && (
          <label className="lf">
            <span className="lf-ico"><Icon name="lock" size={18} /></span>
            <input type={show ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder="Contraseña" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            <button type="button" className="lf-eye" aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setShow((v) => !v)}><Icon name={show ? 'eyeOff' : 'eye'} size={18} /></button>
          </label>
        )}

        {msg && <p className={'login-msg ' + msg.kind} role="alert">{msg.text}</p>}

        <button className="login-btn" disabled={busy} onClick={submit}>
          {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : mode === 'signup' ? 'Crear cuenta' : 'Enviar enlace'}
          {!busy && <Icon name="arrowR" size={18} />}
        </button>

        <div className="login-links">
          {mode === 'login' && <><button onClick={() => go('reset')}>Olvidé mi contraseña</button><button onClick={() => go('signup')}>Crear cuenta nueva</button></>}
          {mode === 'signup' && <button onClick={() => go('login')}>Ya tengo cuenta</button>}
          {mode === 'reset' && <button onClick={() => go('login')}>Volver a entrar</button>}
        </div>
      </section>

      <footer className="login-foot"><Icon name="shield" size={14} /> Solo tú puedes ver tus datos. Nadie entra sin tu cuenta.</footer>
    </div>
  )
}
