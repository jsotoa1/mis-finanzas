import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Icon, Logo } from '../../ui/components'

type Mode = 'login' | 'reset'

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login')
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
    setBusy(true)
    try {
      const redirect = location.origin + import.meta.env.BASE_URL
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass })
        if (error) setMsg({ kind: 'err', text: error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos' : error.message === 'Email not confirmed' ? 'Confirma tu correo primero. Revisa tu bandeja.' : error.message })
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect })
        setMsg(error ? { kind: 'err', text: error.message } : { kind: 'ok', text: 'Te enviamos un correo para cambiar la contraseña.' })
      }
    } finally { setBusy(false) }
  }

  const title = mode === 'login' ? 'Bienvenido de nuevo' : 'Recuperar contraseña'

  return (
    <div className="login">
      <header className="login-hero">
        <div className="login-mark"><Logo size={84} /></div>
        <div className="login-brand">Mis Finanzas</div>
      </header>

      <section className="login-panel">
        <h1>{title}</h1>

        <label className="lf">
          <span className="lf-ico"><Icon name="at" size={18} /></span>
          <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'reset' && (
          <label className="lf">
            <span className="lf-ico"><Icon name="lock" size={18} /></span>
            <input type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Contraseña" value={pass} onChange={(e) => setPass(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            <button type="button" className="lf-eye" aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'} onClick={() => setShow((v) => !v)}><Icon name={show ? 'eyeOff' : 'eye'} size={18} /></button>
          </label>
        )}

        {msg && <p className={'login-msg ' + msg.kind} role="alert">{msg.text}</p>}

        <button className="login-btn" disabled={busy} onClick={submit}>
          {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : 'Enviar enlace'}
          {!busy && <Icon name="arrowR" size={18} />}
        </button>

        <div className="login-links">
          {mode === 'login' && <button onClick={() => go('reset')}><Icon name="lock" size={16} />Olvidé mi contraseña</button>}
          {mode === 'reset' && <button onClick={() => go('login')}><Icon name="chevL" size={16} />Volver</button>}
        </div>
      </section>

    </div>
  )
}
