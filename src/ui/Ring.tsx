import { useEffect, useState, type ReactNode } from 'react'

/** Anillo de progreso. `ratio` 0..1 (se recorta a 1). El centro recibe texto o un icono. */
export function Ring({ ratio, size = 72, stroke = 7, color = 'var(--accent)', children, track = 'var(--surface-2)' }: { ratio: number; size?: number; stroke?: number; color?: string; children?: ReactNode; track?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const target = Math.max(0, Math.min(1, Number.isFinite(ratio) ? ratio : 0))
  // Arranca vacío y se llena al montar, para que se vea el avance.
  const [p, setP] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setP(target)); return () => cancelAnimationFrame(id) }, [target])
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - p)} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="ring-fill" />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  )
}
