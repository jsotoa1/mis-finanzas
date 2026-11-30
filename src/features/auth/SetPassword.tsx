import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Icon, Logo } from '../../ui/components'

export function SetPasswordScreen({ onDone }: { onDone: () => void }) {
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async () => {
    if (p1.length < 8) return setErr('Mínimo 8 caracteres')
    if (p1 !== p2) return setErr('Las contraseñas no coinciden')
    setBusy(true)
    const { error } = await supabase!.auth.updateUser({ password: p1 })
    setBusy(false)
    if (error) return setErr(error.message)
    history.replaceState(null, '', location.pathname)
    onDone()
  }
  return (
    <div className="login">
      <header className="login-hero">
        <div className="login-mark"><Logo size={84} /></div>
        <div className="login-brand">Mis Finanzas</div>
      </header>
      <section className="login-panel">
        <h1>Crea tu contraseña</h1>
        <label className="lf">
          <span className="lf-ico"><Icon name="lock" size={18} /></span>
          <input type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="Nueva contraseña" value={p1} onChange={(e) => { setP1(e.target.value); setErr('') }} />
          <button type="button" className="lf-eye" aria-label={show ? 'Ocultar' : 'Mostrar'} onClick={() => setShow((v) => !v)}><Icon name={show ? 'eyeOff' : 'eye'} size={18} /></button>
        </label>
        <label className="lf">
          <span className="lf-ico"><Icon name="lock" size={18} /></span>
          <input type={show ? 'text' : 'password'} autoComplete="new-password" placeholder="Repetir contraseña" value={p2} onChange={(e) => { setP2(e.target.value); setErr('') }} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </label>
        {err && <p className="login-msg err" role="alert">{err}</p>}
        <button className="login-btn" disabled={busy} onClick={save}>{busy ? 'Guardando…' : 'Guardar y entrar'}{!busy && <Icon name="arrowR" size={18} />}</button>
      </section>
    </div>
  )
}
