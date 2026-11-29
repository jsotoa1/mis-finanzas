// Dinero en centavos enteros. Nunca flotantes en la base de datos.

export function toCents(input: string | number): number {
  if (typeof input === 'number') return Math.round(input * 100)
  const clean = input.replace(/[^\d.,-]/g, '').replace(',', '.')
  const n = Number(clean)
  if (!Number.isFinite(n)) return 0
  return Math.round(n * 100)
}

export function fromCents(cents: number): number {
  return cents / 100
}

const fmtCache = new Map<string, Intl.NumberFormat>()

export function formatMoney(cents: number, currency = 'GTQ', locale = 'es-GT', opts?: { compact?: boolean; sign?: boolean }): string {
  const key = `${currency}|${locale}|${opts?.compact ? 1 : 0}`
  let f = fmtCache.get(key)
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: opts?.compact ? 0 : 2,
      maximumFractionDigits: opts?.compact ? 0 : 2,
    })
    fmtCache.set(key, f)
  }
  const s = f.format(Math.abs(cents) / 100)
  if (opts?.sign && cents !== 0) return (cents < 0 ? '−' : '+') + s
  return cents < 0 ? '−' + s : s
}

export function pct(part: number, total: number): number {
  if (!total) return part > 0 ? 1 : 0
  return part / total
}
