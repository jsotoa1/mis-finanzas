import { NavLink, Route, Routes } from 'react-router-dom'
import { Resumen } from '../resumen/Resumen'
import { Movimientos } from '../movimientos/Movimientos'
import { Cuentas } from '../cuentas/Cuentas'
import { Deudas } from '../deudas/Deudas'
import { Icon } from '../../ui/components'

const sub = [
  { to: '/finanzas', label: 'Resumen', icon: 'chart' },
  { to: '/finanzas/movimientos', label: 'Movimientos', icon: 'list' },
  { to: '/finanzas/cuentas', label: 'Cuentas', icon: 'card' },
  { to: '/finanzas/patrimonio', label: 'Patrimonio', icon: 'bank' },
] as const

export function Finanzas() {
  return (
    <>
      <nav className="subtabs" aria-label="Finanzas">
        {sub.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/finanzas'} className={({ isActive }) => 'subtab' + (isActive ? ' on' : '')}>
            <Icon name={t.icon} size={16} /><span>{t.label}</span>
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<Resumen />} />
        <Route path="movimientos" element={<Movimientos />} />
        <Route path="cuentas" element={<Cuentas />} />
        <Route path="patrimonio" element={<Deudas />} />
      </Routes>
    </>
  )
}
