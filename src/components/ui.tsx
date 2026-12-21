import type { ReactNode } from 'react'
import { MONTHS } from '@/lib/format'

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 className="text-lg font-extrabold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-graphite">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Cartão com título à esquerda e nota discreta à direita (ex.: "últimos 7 dias"). */
export function Panel({ title, hint, children, className = '' }: { title: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card min-w-0 p-4 sm:px-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {hint && <span className="text-xs text-graphite">{hint}</span>}
      </div>
      {children}
    </section>
  )
}

export function Kpi({ label, value, hint, tone = 'text-navy' }: { label: string; value: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className="card px-4 py-3">
      <p className="text-sm text-graphite">{label}</p>
      <p className={`mt-0.5 text-xl font-extrabold ${tone}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-graphite">{hint}</p>}
    </div>
  )
}

export function Badge({ className, children }: { className: string; children: ReactNode }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>{children}</span>
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-2xl bg-soft-2 p-6 text-center text-sm text-graphite">{children}</p>
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}

const AVATAR_TONES = ['bg-accent', 'bg-warn', 'bg-ok', 'bg-navy', 'bg-[#2D7FF9]', 'bg-[#8B5CF6]']

/** Círculo com iniciais e cor estável por nome. */
export function Avatar({ name, size = 'size-11' }: { name: string; size?: string }) {
  const words = name.replace(/[,.]/g, '').split(/\s+/).filter(Boolean)
  const ini = ((words[0]?.[0] ?? '') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase()
  let h = 0
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return <div className={`${size} grid shrink-0 place-items-center rounded-full text-sm font-extrabold text-white ${AVATAR_TONES[h % AVATAR_TONES.length]}`}>{ini}</div>
}

/** Chip de data (dia grande + mês abreviado). */
export function DateChip({ iso, tone = '' }: { iso: string; tone?: string }) {
  const [, m, d] = iso.split('-').map(Number)
  return (
    <div className={`grid w-12 shrink-0 place-items-center rounded-xl bg-soft-2 py-1.5 leading-tight ${tone}`}>
      <span className="text-base font-extrabold">{d}</span>
      <span className="text-[11px] lowercase text-graphite">{MONTHS[m - 1]}</span>
    </div>
  )
}

export function ProgressBar({ pct, tone = 'bg-ok' }: { pct: number; tone?: string }) {
  return (
    <div className="h-2.5 overflow-hidden rounded-full bg-soft-2">
      <i className={`block h-full rounded-full transition-all ${tone}`} style={{ width: `${Math.max(pct, pct > 0 ? 4 : 0)}%` }} />
    </div>
  )
}

/** Controlo segmentado (ex.: Quadro | Lista). */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-2xl bg-soft-2 p-1">
      {options.map((o) => (
        <button type="button" key={o.id} onClick={() => onChange(o.id)} className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${value === o.id ? 'bg-white text-navy shadow-sm' : 'text-graphite'}`}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
