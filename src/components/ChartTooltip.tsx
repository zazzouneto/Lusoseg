import { useActiveTooltipCoordinate, useActiveTooltipDataPoints, useYAxisScale, type TooltipContentProps } from 'recharts'
import { formatEUR } from '@/lib/format'

/**
 * Dicas dos gráficos: mostram só o dado sob o rato (a fatia da barra ou a linha mais próxima),
 * nunca a lista de todas as séries, que com muitas seguradoras ou promotores tapava o gráfico.
 */

type Row = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

function Tip({ color, name, label, value, note }: { color?: string; name: string; label?: string | number; value: number; note?: string }) {
  return (
    <div className="max-w-60 rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-lg">
      <p className="flex items-start gap-1.5 font-semibold">
        <span className="mt-1 size-2 shrink-0 rounded-full" style={{ background: color }} />
        <span className="min-w-0 break-words">{name}</span>
      </p>
      <p className="mt-0.5 text-base font-extrabold text-navy">{formatEUR(value)}</p>
      <p className="text-graphite">{label}{note && ` · ${note}`}</p>
    </div>
  )
}

/**
 * Barras: usar com `<Tooltip {...sliceTooltip} content={…} />`. `labelKey` = campo do eixo X (sem dica partilhada o
 * Recharts não envia o rótulo); `stack` = séries empilhadas, para a percentagem da barra.
 */
export function SliceTip({ active, payload, labelKey, stack }: Partial<TooltipContentProps> & { labelKey: string; stack?: string[] }) {
  const item = payload?.[0]
  if (!active || !item) return null
  const row = item.payload as Row
  const value = num(item.value)
  const total = stack ? stack.reduce((s, k) => s + num(row[k]), 0) : 0
  const share = total > 0 ? (value / total) * 100 : 0
  return (
    <Tip
      color={item.color}
      name={String(item.name ?? '')}
      label={String(row[labelKey] ?? '')}
      value={value}
      note={total > 0 ? `${share > 0 && share < 1 ? '<1' : Math.round(share)}% da barra` : undefined}
    />
  )
}

/** Só a fatia apontada reage; o realce é feito em index.css (.grafico-fatias). */
export const sliceTooltip = { shared: false, cursor: false, isAnimationActive: false } as const

/** Linhas: a série mais próxima do rato no mês apontado (e as que passam exatamente no mesmo valor). */
function useNearest(series: { key: string; color: string }[]) {
  const scale = useYAxisScale()
  const at = useActiveTooltipCoordinate()
  const row = useActiveTooltipDataPoints<Row>()?.[0]
  if (!scale || !at || !row) return null
  const points = series.map((s) => ({ ...s, value: num(row[s.key]), y: Number(scale(num(row[s.key]))) }))
  if (points.length === 0) return null
  const best = points.reduce((a, b) => (Math.abs(b.y - at.y) < Math.abs(a.y - at.y) ? b : a))
  return { ...best, x: at.x, names: points.filter((p) => p.value === best.value).map((p) => p.key) }
}

export function NearestLineTip({ active, label, series }: Partial<TooltipContentProps> & { series: { key: string; color: string }[] }) {
  const p = useNearest(series)
  if (!active || !p) return null
  const more = p.names.length - 3
  return <Tip color={p.color} name={p.names.slice(0, 3).join(', ') + (more > 0 ? ` e mais ${more}` : '')} label={label} value={p.value} />
}

/** Marca no gráfico o ponto a que a dica se refere. */
export function NearestDot({ series }: { series: { key: string; color: string }[] }) {
  const p = useNearest(series)
  return p && <circle cx={p.x} cy={p.y} r={5} fill={p.color} stroke="#fff" strokeWidth={2} pointerEvents="none" />
}
