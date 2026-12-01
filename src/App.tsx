import { useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useStore } from './app/store'
import { Resumen } from './features/resumen/Resumen'
import { Movimientos } from './features/movimientos/Movimientos'
import { MovForm } from './features/movimientos/MovForm'
import { Cuentas } from './features/cuentas/Cuentas'
import { Deudas } from './features/deudas/Deudas'
import { Ajustes } from './features/ajustes/Ajustes'
import { Avisos } from './features/avisos/Avisos'
import { Icon, Logo } from './ui/components'
import { AuthScreen } from './features/auth/Auth'
import { SetPasswordScreen } from './features/auth/SetPassword'
import { cloudEnabled, authLinkType } from './lib/supabase'

const tabs = [
  { to: '/', label: 'Resumen', icon: 'chart' },
  { to: '/movimientos', label: 'Movimientos', icon: 'list' },
  { to: '/cuentas', label: 'Cuentas', icon: 'card' },
  { to: '/deudas', label: 'Patrimonio', icon: 'bank' },
  { to: '/ajustes', label: 'Ajustes', icon: 'settings' },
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
  const showFab = loc.pathname === '/' || loc.pathname.startsWith('/movimientos')
  return (
    <div className="app">
      <main className="main">
        <Routes>
          <Route path="/" element={<Resumen />} />
          <Route path="/movimientos" element={<Movimientos />} />
          <Route path="/cuentas" element={<Cuentas />} />
          <Route path="/deudas" element={<Deudas />} />
          <Route path="/ajustes/*" element={<Ajustes />} />
          <Route path="/avisos" element={<Avisos />} />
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
