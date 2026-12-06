import { useEffect, useState, type ReactNode } from 'react'

const paths: Record<string, string> = {
  chart: 'M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-6',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  card: 'M3 7a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 10h18M7 15h3',
  bank: 'M3 21h18M3 10h18M5 6l7-3 7 3M6 10v11M10 10v11M14 10v11M18 10v11',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6L6 18M6 6l12 12',
  chevL: 'M15 6l-6 6 6 6',
  chevR: 'M9 6l6 6-6 6',
  trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 002 2h8a2 2 0 002-2l1-12M9 7V4h6v3',
  bell: 'M10 5a2 2 0 114 0 7 7 0 014 6v3a4 4 0 002 3H4a4 4 0 002-3v-3a7 7 0 014-6M9 17v1a3 3 0 006 0v-1',
  check: 'M5 12l5 5L20 7',
  cloud: 'M7 18a4.6 4.4 0 010-9 5 4.5 0 0110 0 4 4 0 010 9H7',
  edit: 'M4 20h4L18.5 9.5a2 2 0 00-4-4L4 16v4M13.5 6.5l4 4',
  calendar: 'M4 7a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2zM16 3v4M8 3v4M4 11h16M12 14v4M10 16h4',
  pay: 'M3 8a2 2 0 012-2h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 11h18M12 21v-6m0 0l-2 2m2-2l2 2',
  coins: 'M9 11a6 3 0 1012 0 6 3 0 10-12 0M9 11v4c0 1.7 2.7 3 6 3s6-1.3 6-3v-4M3 7a6 3 0 1012 0A6 3 0 103 7M3 7v4c0 1.3 1.6 2.4 4 2.8M3 11v4c0 1.3 1.6 2.4 4 2.8',
  target: 'M12 12m-9 0a9 9 0 1018 0 9 9 0 10-18 0M12 12m-5 0a5 5 0 1010 0 5 5 0 10-10 0M12 12m-1 0a1 1 0 102 0 1 1 0 10-2 0',
  home: 'M5 12H3l9-9 9 9h-2M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7M9 21v-6a2 2 0 012-2h2a2 2 0 012 2v6',
  receipt: 'M9 7h6M9 11h6M9 15h4M5 21V5a2 2 0 012-2h10a2 2 0 012 2v16l-3-2-3 2-3-2-3 2',
  cart: 'M6 19a2 2 0 104 0 2 2 0 00-4 0M15 19a2 2 0 104 0 2 2 0 00-4 0M17 17H6V3H4M6 5l14 1-1 7H6',
  burger: 'M4 15h16a4 4 0 01-4 4H8a4 4 0 01-4-4zM12 4C7 4 4 7 4 10h16c0-3-3-6-8-6zM4 12h16',
  gas: 'M14 11h1a2 2 0 012 2v3a1.5 1.5 0 003 0V9l-3-3M4 20V6a2 2 0 012-2h6a2 2 0 012 2v14M3 20h12M6 10h6',
  health: 'M12 21s-8-5-8-11a4 4 0 018-2 4 4 0 018 2c0 6-8 11-8 11zM12 8v6M9 11h6',
  wifi: 'M12 18h.01M9.2 15.2a4 4 0 015.6 0M6.3 12.3a8 8 0 0111.4 0M3.5 9.5a12 12 0 0117 0',
  tools: 'M7 10h3v3H7zM6.3 7.3L3 4l1-1 3.3 3.3M12 12l8 8 1.5-1.5-8-8M14 7a3 3 0 104 4l3-3-4-4z',
  toy: 'M5 11l1.5-4h11L19 11M3 11h18v5H3zM7 16v2M17 16v2M7 13h.01M17 13h.01',
  briefcase: 'M3 9a2 2 0 012-2h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM8 7V5a2 2 0 012-2h4a2 2 0 012 2v2M3 13h18',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  wallet: 'M17 8V5a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2v-3M21 11h-6a2 2 0 000 4h6zM17 13h.01',
  tag: 'M4 4h7l9 9-7 7-9-9zM8 8h.01',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
  store: 'M3 21h18M5 21V10M19 21V10M3 10l2-5h14l2 5c0 1.5-1.5 2.5-3 2.5S15 11.5 15 10c0 1.5-1.5 2.5-3 2.5S9 11.5 9 10c0 1.5-1.5 2.5-3 2.5S3 11.5 3 10zM9 21v-6h6v6',
  barbell: 'M2 12h3M19 12h3M5 8v8M19 8v8M8 6v12M16 6v12M8 12h8',
  cash: 'M3 8a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2zM12 12m-2 0a2 2 0 104 0 2 2 0 10-4 0M6 9h.01M18 15h.01',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  car: 'M5 17a2 2 0 104 0 2 2 0 00-4 0M15 17a2 2 0 104 0 2 2 0 00-4 0M5 17H3v-6l2-5h11l3 5h2v6h-2M3 11h18',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2',
  book: 'M3 19a9 9 0 019 0 9 9 0 019 0M3 6a9 9 0 019 0 9 9 0 019 0v13M12 6v13',
  coffee: 'M3 14c.8 4 3 6 6 6h2c3 0 5.2-2 6-6V8H3zM17 10h2a2 2 0 010 4h-2M6 2v2M10 2v2',
  paw: 'M12 21c-3 0-5-2-5-4s2-3 5-3 5 1 5 3-2 4-5 4zM7 8a2 2 0 100-4 2 2 0 000 4zM17 8a2 2 0 100-4 2 2 0 000 4zM4 13a2 2 0 100-4 2 2 0 000 4zM20 13a2 2 0 100-4 2 2 0 000 4z',
  plane: 'M16 10h4a2 2 0 010 4h-4l-4 7h-3l2-7H8l-2 2H3l2-4-2-4h3l2 2h3L9 3h3z',
  music: 'M9 17a3 3 0 11-6 0 3 3 0 016 0zM21 15a3 3 0 11-6 0 3 3 0 016 0zM9 17V4l12-2v13',
  shirt: 'M15 4l6 2-1 5-3-1v10H7V10L4 11 3 6l6-2a3 3 0 006 0',
  heart: 'M19.5 12.6L12 20l-7.5-7.4A5 5 0 0112 6a5 5 0 017.5 6.6',
  bolt: 'M13 3L4 14h7l-1 7 9-11h-7z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z',
  school: 'M22 9L12 4 2 9l10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6',
  gift: 'M3 8h18v4H3zM5 12v8h14v-8M12 8v12M12 8c-2 0-4-1-4-3a2 2 0 014 0M12 8c2 0 4-1 4-3a2 2 0 00-4 0',
  pill: 'M10.5 20.5l10-10a4.95 4.95 0 00-7-7l-10 10a4.95 4.95 0 007 7zM8.5 8.5l7 7',
  bus: 'M4 17a2 2 0 104 0 2 2 0 00-4 0M16 17a2 2 0 104 0 2 2 0 00-4 0M4 17H3V7a2 2 0 012-2h14a2 2 0 012 2v10h-1M8 17h8M3 11h18',
  sparkle: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
  piggy: 'M15 11v.01M5.2 10.8A6 6 0 0111 6h3a6 6 0 016 6v2h2v-4M5 13H3v4h2l2 3h2v-2h6v2h2l2-3',
  chart2: 'M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-6',
  at: 'M12 12m-4 0a4 4 0 108 0 4 4 0 10-8 0M16 12v1.5a2.5 2.5 0 005 0V12a9 9 0 10-5.5 8.3',
  lock: 'M5 11a2 2 0 012-2h10a2 2 0 012 2v7a2 2 0 01-2 2H7a2 2 0 01-2-2zM8 9V7a4 4 0 018 0v2M12 14v2',
  eye: 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 12m-3 0a3 3 0 106 0 3 3 0 10-6 0',
  eyeOff: 'M3 3l18 18M10.6 10.6A3 3 0 0013.4 13.4M9.9 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 3.9M6.6 6.6C3.7 8.5 2 12 2 12s3.5 7 10 7a9.7 9.7 0 004.6-1.1',
  arrowR: 'M5 12h14M13 6l6 6-6 6',
  dashboard: 'M4 4h6v8H4zM14 4h6v4h-6zM14 12h6v8h-6zM4 16h6v4H4z',
  checkbox: 'M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2zM9 12l2 2 4-4',
  square: 'M4 6a2 2 0 012-2h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2z',
  kitchen: 'M3 11h18c0 4-3 8-9 8s-9-4-9-8zM8 8c0-1 1-1 1-2s-1-1-1-2M12 8c0-1 1-1 1-2s-1-1-1-2M16 8c0-1 1-1 1-2s-1-1-1-2',
  clock: 'M12 12m-9 0a9 9 0 1018 0 9 9 0 10-18 0M12 7v5l3 2',
  flame: 'M12 3c1 3 5 5 5 10a5 5 0 01-10 0c0-2 1-3.5 1.5-4 .5 1.5 1.5 2.5 2.5 2.5 0-3-1-5 1-8.5z',
  repeat: 'M17 2l4 4-4 4M3 11V9a4 4 0 014-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 01-4 4H3',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l12 8-12 8z',
  minus: 'M5 12h14',
  chevD: 'M6 9l6 6 6-6',
  timer: 'M12 13m-7 0a7 7 0 1014 0 7 7 0 10-14 0M12 10v3l2 2M10 2h4M12 2v4',
  salad: 'M4 13h16l-1 5a2 2 0 01-2 2H7a2 2 0 01-2-2zM7 13c0-3 2-6 5-6s5 3 5 6M12 7V4',
  apple: 'M12 7c-3-2-7 0-7 5s3 9 5 9 2-1 2-1 0 1 2 1 5-4 5-9-4-7-7-5zM12 7c0-2 1-3 3-4',
}

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name] ?? ''} />
    </svg>
  )
}

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = '' }
  }, [onClose])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Cerrar" onClick={onClose}><Icon name="x" /></button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  )
}

export function Meter({ ratio, level }: { ratio: number; level: 'ok' | 'warn' | 'over' | 'none' | 'info' }) {
  const w = Math.max(0, Math.min(1, ratio)) * 100
  return (
    <div className="meter" role="progressbar" aria-valuenow={Math.round(ratio * 100)} aria-valuemin={0} aria-valuemax={100}>
      <i className={`meter-fill lv-${level}`} style={{ width: `${w}%` }} />
    </div>
  )
}

export function Chips<T extends string>({ options, value, onChange, labels, icons }: { options: readonly T[]; value: T | null; onChange: (v: T) => void; labels?: Record<string, string>; icons?: Record<string, string | null | undefined> }) {
  return (
    <div className="chips" role="radiogroup">
      {options.map((o) => (
        <button key={o} type="button" role="radio" aria-checked={value === o} className={'chip' + (value === o ? ' on' : '')} onClick={() => onChange(o)}>
          {icons?.[o] && <Icon name={icons[o]!} size={16} />}
          {labels?.[o] ?? o}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {text && <p>{text}</p>}
    </div>
  )
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head"><h3>{title}</h3>{right}</div>
      {children}
    </section>
  )
}

/** Botón con icono. `label` se muestra solo si `text` es true; siempre va como aria-label. */
export function IconButton({ icon, label, onClick, primary, danger, text }: { icon: string; label: string; onClick?: () => void; primary?: boolean; danger?: boolean; text?: boolean }) {
  return (
    <button type="button" className={'ibtn' + (primary ? ' primary' : '') + (danger ? ' danger' : '') + (text ? ' with-text' : '')} aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={20} />
      {text && <span>{label}</span>}
    </button>
  )
}

export const ICON_CHOICES = ['home','receipt','cart','burger','gas','car','bus','health','pill','wifi','phone','tools','toy','briefcase','wallet','tag','shield','store','barbell','cash','bank','card','coffee','paw','plane','music','shirt','heart','bolt','drop','school','book','gift','sparkle','piggy','chart2','user','dots','checkbox','kitchen','salad','apple','clock','flame','timer','repeat'] as const

/** Icono redondo para categorías y cuentas. */
export function Badge({ icon, tone = 'neutral', size = 36 }: { icon?: string | null; tone?: 'neutral' | 'accent' | 'ok' | 'warn' | 'over' | 'next'; size?: number }) {
  return (
    <span className={'badge tone-' + tone} style={{ width: size, height: size }} aria-hidden="true">
      <Icon name={icon && paths[icon] ? icon : 'dots'} size={Math.round(size * 0.55)} />
    </span>
  )
}

export function IconPicker({ value, onChange }: { value: string | null | undefined; onChange: (v: string) => void }) {
  return (
    <div className="icon-grid" role="radiogroup" aria-label="Icono">
      {ICON_CHOICES.map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={i} className={'icon-cell' + (value === i ? ' on' : '')} onClick={() => onChange(i)}>
          <Icon name={i} size={20} />
        </button>
      ))}
    </div>
  )
}

export const ACCOUNT_ICON: Record<string, string> = { cash: 'cash', bank: 'bank', credit_card: 'card', loan: 'receipt', investment: 'piggy' }

export interface PickOption { id: string; label: string; icon?: string | null; hint?: string }

/** Campo tipo lista desplegable: al tocar, las opciones se abren debajo de la fila, sin otra ventana. */
export function Picker({ label, value, options, onChange, placeholder = 'Elegir', onCreate, createLabel = 'Agregar nuevo' }: { label: string; value: string | null | undefined; options: PickOption[]; onChange: (id: string) => void; placeholder?: string; onCreate?: () => void; createLabel?: string }) {
  const [open, setOpen] = useState(false)
  const cur = options.find((o) => o.id === value)
  return (
    <div className={'picker-wrap' + (open ? ' open' : '')}>
      <button type="button" className="picker" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="picker-label">{label}</span>
        <span className="picker-value">
          {cur?.icon && <Badge icon={cur.icon} size={22} tone="accent" />}
          <span className={cur ? '' : 'muted'}>{cur?.label ?? placeholder}</span>
        </span>
        <Icon name={open ? 'chevL' : 'chevR'} size={16} />
      </button>
      {open && (
        <div className="pick-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <button key={o.id} type="button" role="option" aria-selected={o.id === value} className={'pick-row' + (o.id === value ? ' on' : '')} onClick={() => { onChange(o.id); setOpen(false) }}>
              <Badge icon={o.icon} size={24} tone={o.id === value ? 'accent' : 'neutral'} />
              <span className="grow"><span className="t">{o.label}</span></span>
            </button>
          ))}
          {onCreate && (
            <button type="button" className="pick-row create" onClick={() => { setOpen(false); onCreate() }}>
              <Badge icon="plus" size={24} tone="accent" />
              <span className="grow"><span className="t">{createLabel}</span></span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Logotipo: moneda con barras que suben. */
export function Logo({ size = 72, rounded = true }: { size?: number; rounded?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      {rounded && <rect x="0" y="0" width="100" height="100" rx="24" fill="#2f6fed" />}
      <circle cx="68" cy="34" r="13" fill="#ffd84d" stroke="#e0b320" strokeWidth="3" />
      <text x="68" y="39" textAnchor="middle" fontSize="15" fontWeight="700" fill="#8a6a00" fontFamily="Arial, sans-serif">Q</text>
      <rect x="22" y="56" width="12" height="22" rx="3" fill="#ffffff" />
      <rect x="40" y="46" width="12" height="32" rx="3" fill="#ffffff" />
      <rect x="58" y="54" width="12" height="24" rx="3" fill="#ffffff" opacity=".85" />
      <path d="M22 44 L40 32 L52 40 L70 24" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
