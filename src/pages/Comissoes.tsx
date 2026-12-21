import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData, useLookups } from '@/data/store'
import { MONTHS, formatEUR } from '@/lib/format'
import { Money } from '@/lib/privacy'
import { commissionsByPeriod, rateOf } from '@/lib/comissoes'
import { COMMISSION_DEDUCTION, type CommissionLine } from '@/lib/types'
import { Avatar, Badge, Empty, Panel, Segmented } from '@/components/ui'

const SERIES = ['#232B54', '#3B5199', '#059669', '#D97706', '#7C3AED', '#0EA5E9', '#525C6E', '#DC2626', '#6F84C4', '#94A3B8']
const label = (p: string) => `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(2, 4)}`
const pct = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`

type Metric = 'gross' | 'net'

/**
 * Visão geral (Direção): comissão mensal de cada promotor, a partir dos Relatórios de Comissão
 * validados. Bruta = parte do promotor (50%, ou a % definida na Equipa); líquida = bruta − 2%.
 */
export function ComissoesPromotores() {
  const { uploads, policies, clients, profiles, getCommissionLines } = useData()
  const { promoterName } = useLookups()
  const [lines, setLines] = useState<CommissionLine[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [periodSel, setPeriodSel] = useState('')
  const [metric, setMetric] = useState<Metric>('net')

  const fetchLines = useRef(getCommissionLines)
  fetchLines.current = getCommissionLines
  useEffect(() => {
    let alive = true
    fetchLines.current()
      .then((l) => alive && (setLines(l), setFailed(false)))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
  }, [uploads])

  const byPeriod = useMemo(() => commissionsByPeriod(lines ?? [], uploads, policies, clients, profiles), [lines, uploads, policies, clients, profiles])
  const periods = useMemo(() => [...byPeriod.keys()].sort().reverse(), [byPeriod])
  const period = periodSel && byPeriod.has(periodSel) ? periodSel : periods[0]
  const prevPeriod = period ? periods[periods.indexOf(period) + 1] : undefined

  const promoterIds = useMemo(() => {
    const ids = new Set<string>()
    for (const m of byPeriod.values()) for (const id of m.keys()) ids.add(id)
    return [...ids].sort((a, b) => promoterName(a).localeCompare(promoterName(b)))
  }, [byPeriod, promoterName])

  const rows = useMemo(() => {
    if (!period) return []
    const cur = byPeriod.get(period)!
    const prev = prevPeriod ? byPeriod.get(prevPeriod) : undefined
    return promoterIds
      .map((id) => {
        const c = cur.get(id) ?? { promoterId: id, generated: 0, gross: 0, net: 0 }
        const p = prev?.get(id)
        return { ...c, profile: profiles.find((x) => x.id === id), delta: p && p.net ? ((c.net - p.net) / p.net) * 100 : null }
      })
      .sort((a, b) => b.net - a.net)
  }, [byPeriod, period, prevPeriod, promoterIds, profiles])

  const evolution = useMemo(() => {
    const last = [...periods].slice(0, 12).reverse()
    return last.map((p) => {
      const row: Record<string, string | number> = { mes: label(p) }
      for (const id of promoterIds) row[promoterName(id)] = byPeriod.get(p)?.get(id)?.[metric] ?? 0
      return row
    })
  }, [periods, promoterIds, byPeriod, metric, promoterName])

  const totals = rows.reduce((s, r) => ({ generated: s.generated + r.generated, gross: s.gross + r.gross, net: s.net + r.net }), { generated: 0, gross: 0, net: 0 })

  return (
    <Panel
      title="Comissões dos promotores"
      hint={`bruta = % do promotor · líquida = bruta − ${Math.round(COMMISSION_DEDUCTION * 100)}%`}
      className="lg:col-span-2"
    >
      {failed ? (
        <Empty>Falta atualizar a base de dados para ver as comissões (patch <code>2026-12-21_regras_comissoes_ferias.sql</code>).</Empty>
      ) : !lines ? (
        <Empty>A carregar…</Empty>
      ) : periods.length === 0 ? (
        <Empty>Ainda não há comissões. Mapeie a coluna "Comissão" ao validar um <Link to="/relatorios-comissao" className="font-semibold text-accent">relatório de comissão</Link>.</Empty>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <select className="pill-select" value={period} onChange={(e) => setPeriodSel(e.target.value)} aria-label="Mês">
              {periods.map((p) => <option key={p} value={p}>{label(p)}</option>)}
            </select>
            <div className="ml-auto flex flex-wrap gap-x-5 gap-y-1 text-right">
              <Total label="Gerada (seguradoras)" v={totals.generated} />
              <Total label="Bruta" v={totals.gross} />
              <Total label="Líquida" v={totals.net} strong />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="text-left text-xs uppercase text-graphite">
                <tr>
                  <th className="py-2 pr-3">Promotor</th>
                  <th className="pr-3 text-right">%</th>
                  <th className="pr-3 text-right">Gerada</th>
                  <th className="pr-3 text-right">Bruta</th>
                  <th className="pr-3 text-right">Líquida</th>
                  <th className="text-right">vs. {prevPeriod ? label(prevPeriod) : 'mês ant.'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.promoterId} className="border-t border-line">
                    <td className="py-2 pr-3">
                      <span className="flex items-center gap-2">
                        <Avatar name={promoterName(r.promoterId)} size="size-8" />
                        <span className="truncate font-semibold">{promoterName(r.promoterId)}</span>
                        {r.profile?.app_access === false && <Badge className="bg-soft-2 text-graphite">sem app</Badge>}
                      </span>
                    </td>
                    <td className="pr-3 text-right">{Math.round(rateOf(r.profile) * 100)}%</td>
                    <td className="pr-3 text-right text-graphite"><Money v={r.generated} /></td>
                    <td className="pr-3 text-right"><Money v={r.gross} /></td>
                    <td className="pr-3 text-right font-bold text-navy"><Money v={r.net} /></td>
                    <td className={`text-right text-xs font-semibold ${r.delta === null ? 'text-graphite' : r.delta < 0 ? 'text-danger' : 'text-ok'}`}>{r.delta === null ? '—' : pct(r.delta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mb-2 mt-4 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold">Evolução</p>
            <Segmented<Metric> value={metric} onChange={setMetric} options={[{ id: 'gross', label: 'Bruta' }, { id: 'net', label: 'Líquida' }]} />
          </div>
          <div className="money h-64">
            <ResponsiveContainer>
              <LineChart data={evolution}>
                <CartesianGrid vertical={false} stroke="#EEF2FA" />
                <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#525C6E' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => `${Math.round(v)}`} tick={{ fontSize: 12, fill: '#525C6E' }} width={40} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => formatEUR(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={9} />
                {promoterIds.map((id, i) => (
                  <Line key={id} type="monotone" dataKey={promoterName(id)} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  )
}

function Total({ label, v, strong = false }: { label: string; v: number; strong?: boolean }) {
  return (
    <div>
      <p className="text-xs text-graphite">{label}</p>
      <p className={strong ? 'text-lg font-extrabold text-navy' : 'font-bold'}><Money v={v} /></p>
    </div>
  )
}

type Grain = 'mes' | 'trimestre' | 'semestre'
const BUCKETS: Record<Grain, { label: string; months: number[] }[]> = {
  mes: MONTHS.map((m, i) => ({ label: m, months: [i + 1] })),
  trimestre: [1, 2, 3, 4].map((q) => ({ label: `${q}.º trim.`, months: [q * 3 - 2, q * 3 - 1, q * 3] })),
  semestre: [1, 2].map((h) => ({ label: `${h}.º sem.`, months: Array.from({ length: 6 }, (_, i) => (h - 1) * 6 + i + 1) })),
}

/** Volume da carteira (prémios anuais ativos) por período de renovação, por promotor. */
export function VolumeCarteira() {
  const { policies, clients, insurers } = useData()
  const { promoterName } = useLookups()
  const [grain, setGrain] = useState<Grain>('trimestre')
  const [insurer, setInsurer] = useState('')

  const chart = useMemo(() => {
    const owner = new Map(clients.map((c) => [c.id, c.promoter_id]))
    const active = policies.filter((p) => p.active && (!insurer || p.insurer_id === insurer))
    const keyOf = (pid: string | null | undefined) => (pid ? promoterName(pid) : 'Direção')
    const series = [...new Set(active.map((p) => keyOf(owner.get(p.client_id))))].sort()
    const data = BUCKETS[grain].map((b) => {
      const row: Record<string, string | number> = { periodo: b.label }
      for (const p of active.filter((x) => b.months.includes(x.renewal_month))) {
        const k = keyOf(owner.get(p.client_id))
        row[k] = Math.round(((row[k] as number) ?? 0) + p.annual_premium)
      }
      return row
    })
    const totals = BUCKETS[grain].map((b) => ({ label: b.label, v: active.filter((x) => b.months.includes(x.renewal_month)).reduce((s, p) => s + p.annual_premium, 0) }))
    return { series, data, totals, total: active.reduce((s, p) => s + p.annual_premium, 0) }
  }, [policies, clients, insurer, grain, promoterName])

  return (
    <Panel title="Volume da carteira por período" hint="prémios anuais por período de renovação" className="lg:col-span-2">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented<Grain> value={grain} onChange={setGrain} options={[{ id: 'mes', label: 'Mês' }, { id: 'trimestre', label: 'Trimestre' }, { id: 'semestre', label: 'Semestre' }]} />
        <select className="pill-select" value={insurer} onChange={(e) => setInsurer(e.target.value)} aria-label="Seguradora">
          <option value="">Todas as seguradoras</option>
          {insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        <div className="ml-auto text-right">
          <p className="text-xs text-graphite">Carteira ativa</p>
          <p className="text-lg font-extrabold text-navy"><Money v={chart.total} /></p>
        </div>
      </div>
      {chart.total === 0 ? (
        <Empty>Sem apólices ativas {insurer ? 'nesta seguradora' : 'na carteira'}.</Empty>
      ) : (
        <>
          <div className="money h-64">
            <ResponsiveContainer>
              <BarChart data={chart.data}>
                <CartesianGrid vertical={false} stroke="#EEF2FA" />
                <XAxis dataKey="periodo" tick={{ fontSize: 12, fill: '#525C6E' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} tick={{ fontSize: 12, fill: '#525C6E' }} width={40} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => formatEUR(Number(v))} cursor={{ fill: '#EEF2FA' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={9} />
                {chart.series.map((s, i) => (
                  <Bar key={s} dataKey={s} stackId="v" fill={SERIES[i % SERIES.length]} radius={i === chart.series.length - 1 ? [6, 6, 0, 0] : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          {grain !== 'mes' && (
            <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
              {chart.totals.map((t) => (
                <li key={t.label} className="flex justify-between gap-2"><span className="text-graphite">{t.label}</span><Money v={t.v} className="font-bold" /></li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  )
}
