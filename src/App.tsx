import { useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useStore } from './app/store'
import { Panel } from './features/panel/Panel'
import { Finanzas } from './features/finanzas/Finanzas'
import { Habitos } from './features/habitos/Habitos'
import { Comida } from './features/comida/Comida'
import { Estudio } from './features/estudio/Estudio'
import { MovForm } from './features/movimientos/MovForm'
import { Ajustes } from './features/ajustes/Ajustes'
import { Avisos } from './features/avisos/Avisos'
import { Icon, Logo } from './ui/components'
import { AuthScreen } from './features/auth/Auth'
import { SetPasswordScreen } from './features/auth/SetPassword'
import { cloudEnabled, authLinkType } from './lib/supabase'

const tabs = [
  { to: '/', label: 'Panel', icon: 'dashboard' },
  { to: '/finanzas', label: 'Finanzas', icon: 'wallet' },
  { to: '/habitos', label: 'Hábitos', icon: 'checkbox' },
  { to: '/comida', label: 'Comida', icon: 'kitchen' },
  { to: '/estudio', label: 'Estudio', icon: 'book' },
] as const

export default function App() {
  const { ready, ws, auth } = useStore()
  const [adding, setAdding] = useState(false)
  const [needsPassword, setNeedsPassword] = useState(() => authLinkType === 'invite' || authLinkType === 'recovery' || /type=(invite|recovery)/.test(location.hash))
  const loc = useLocation()
  if (cloudEnabled && auth === 'loading') return <div className="splash"><Logo size={88} /></div>
  if (cloudEnabled && auth !== 'signed_in') return <AuthScreen />
  if (cloudEnabled && needsPassword) return <SetPasswordScreen onDone={() => setNeedsPassword(false)} />
  if (!ready || !ws) return <div className="splash"><Logo size={88} /></div>
  const showFab = loc.pathname === '/finanzas' || loc.pathname.startsWith('/finanzas/movimientos')
  const isPanel = loc.pathname === '/'
  return (
    <div className="app">
      <main className={'main' + (isPanel ? ' wide' : '')}>
        <Routes>
          <Route path="/" element={<Panel />} />
          <Route path="/finanzas/*" element={<Finanzas />} />
          <Route path="/habitos" element={<Habitos />} />
          <Route path="/comida" element={<Comida />} />
          <Route path="/estudio" element={<Estudio />} />
          <Route path="/ajustes/*" element={<Ajustes />} />
          <Route path="/avisos" element={<Avisos />} />
          <Route path="/movimientos" element={<Navigate to="/finanzas/movimientos" replace />} />
          <Route path="/cuentas" element={<Navigate to="/finanzas/cuentas" replace />} />
          <Route path="/deudas" element={<Navigate to="/finanzas/patrimonio" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {showFab && (
        <button className="fab" aria-label="Agregar movimiento" onClick={() => setAdding(true)}>
          <Icon name="plus" size={26} />
        </button>
      )}
      <nav className="tabbar" aria-label="Secciones">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => 'tab' + (isActive ? ' active' : '')}>
            <Icon name={t.icon} size={22} />
            <span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
      {adding && <MovForm onClose={() => setAdding(false)} />}
    </div>
  )
}
