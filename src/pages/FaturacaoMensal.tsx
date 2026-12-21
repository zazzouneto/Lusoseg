import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { TrendingDown, TrendingUp } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { MONTHS, currentPeriod } from '@/lib/format'
import { Money } from '@/lib/privacy'
import type { UploadLineTotal } from '@/lib/types'
import { SliceTip, sliceTooltip } from '@/components/ChartTooltip'
import { Empty, Panel, Segmented } from '@/components/ui'

const SERIES = ['#232B54', '#3B5199', '#6F84C4', '#A9B7E0', '#525C6E', '#94A3B8', '#D97706', '#059669', '#7C3AED', '#0EA5E9']
const MONTHS_SHOWN = 12

const shift = (period: string, delta: number) => {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const label = (p: string) => `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(2, 4)}`
const pct = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`

type Mode = 'seguradora' | 'ramo' | 'anos'
type Grain = 'mes' | 'trimestre' | 'semestre'
const GRAIN_BUCKETS: Record<Grain, { label: string; months: number[] }[]> = {
  mes: MONTHS.map((m, i) => ({ label: m, months: [i + 1] })),
  trimestre: [1, 2, 3, 4].map((q) => ({ label: `${q}.º trim.`, months: [q * 3 - 2, q * 3 - 1, q * 3] })),
  semestre: [1, 2].map((h) => ({ label: `${h}.º sem.`, months: Array.from({ length: 6 }, (_, i) => (h - 1) * 6 + i + 1) })),
}

/**
 * Visão geral (Direção): faturação de cada mês segundo as listas validadas no Batimento,
 * repartida por seguradora ou por ramo. Meses sem lista de uma seguradora contam zero.
 */
export function FaturacaoMensal() {
  const { uploads, getUploadLines } = useData()
  const { insurerName } = useLookups()
  const [mode, setMode] = useState<Mode>('seguradora')
  const [insurer, setInsurer] = useState('')
  const [lines, setLines] = useState<UploadLineTotal[] | null>(null)
  const [linesError, setLinesError] = useState(false)
  const [grain, setGrain] = useState<Grain>('mes')
  const years = useMemo(() => [...new Set(uploads.map((u) => Number(u.period.slice(0, 4))))].sort((a, b) => b - a), [uploads])
  const [yearSel, setYearSel] = useState<number | null>(null)
  const year = yearSel ?? years[0] ?? Number(currentPeriod().slice(0, 4))

  // Só volta a pedir os ramos quando as listas mudam (a função muda a cada atualização da store).
  const fetchLines = useRef(getUploadLines)
  fetchLines.current = getUploadLines
  useEffect(() => {
    let alive = true
    fetchLines.current()
      .then((l) => alive && (setLines(l), setLinesError(false)))
      .catch(() => alive && setLinesError(true))
    return () => {
      alive = false
    }
  }, [uploads])

  const months = useMemo(() => Array.from({ length: MONTHS_SHOWN }, (_, i) => shift(currentPeriod(), i - MONTHS_SHOWN + 1)), [])
  const insurerIds = useMemo(() => [...new Set(uploads.map((u) => u.insurer_id))].sort((a, b) => insurerName(a).localeCompare(insurerName(b))), [uploads, insurerName])

  const chart = useMemo(() => {
    const inRange = uploads.filter((u) => months.includes(u.period))
    const scoped = mode === 'ramo' && insurer ? inRange.filter((u) => u.insurer_id === insurer) : inRange
    const byUpload = new Map<string, UploadLineTotal[]>()
    for (const l of lines ?? []) byUpload.set(l.upload_id, [...(byUpload.get(l.upload_id) ?? []), l])

    const totals = new Map<string, number>() // série → total no período (para ordenar)
    const data = months.map((p) => {
      const row: Record<string, number | string> = { mes: label(p), period: p }
      for (const u of scoped.filter((x) => x.period === p)) {
        const parts = mode === 'seguradora' ? [{ key: insurerName(u.insurer_id), total: u.total_premium }] : (byUpload.get(u.id) ?? []).map((l) => ({ key: l.line, total: l.total }))
        for (const part of parts) {
          row[part.key] = round2(((row[part.key] as number) ?? 0) + part.total)
          totals.set(part.key, (totals.get(part.key) ?? 0) + part.total)
        }
      }
      return row
    })
    const series = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
    const monthTotal = (p: string) => scoped.filter((u) => u.period === p).reduce((s, u) => s + u.total_premium, 0)
    const last = [...months].reverse().find((p) => scoped.some((u) => u.period === p)) ?? null
    const lastRow = last ? data.find((d) => d.period === last)! : null
    const breakdown = lastRow ? series.map((k) => ({ key: k, v: (lastRow[k] as number) ?? 0 })).filter((x) => x.v > 0) : []
    const prevMonth = last ? monthTotal(shift(last, -1)) : 0
    // Ano anterior: as listas desse mês podem estar fora dos 12 meses do gráfico.
    const ly = last ? (mode === 'ramo' && insurer ? uploads.filter((u) => u.insurer_id === insurer) : uploads).filter((u) => u.period === shift(last, -12)).reduce((s, u) => s + u.total_premium, 0) : 0
    return { data, series, last, total: last ? monthTotal(last) : 0, prevMonth, ly, breakdown, empty: scoped.length === 0 }
  }, [uploads, lines, months, mode, insurer, insurerName])

  // Faturação periódica: ano escolhido vs. ano anterior, por mês, trimestre ou semestre.
  const yoy = useMemo(() => {
    const total = (y: number, months: number[]) =>
      round2(uploads.filter((u) => Number(u.period.slice(0, 4)) === y && months.includes(Number(u.period.slice(5)))).reduce((s, u) => s + u.total_premium, 0))
    const data = GRAIN_BUCKETS[grain].map((b) => ({ mes: b.label, [String(year - 1)]: total(year - 1, b.months), [String(year)]: total(year, b.months) }))
    // Acumulado: só os meses que o ano escolhido já tem, para comparar o mesmo período.
    const have = [...new Set(uploads.filter((u) => Number(u.period.slice(0, 4)) === year).map((u) => Number(u.period.slice(5))))]
    const cur = total(year, have)
    const prev = total(year - 1, have)
    return { data, cur, prev, months: have.length }
  }, [uploads, year, grain])

  const vsPrev = chart.prevMonth ? ((chart.total - chart.prevMonth) / chart.prevMonth) * 100 : null
  const vsLy = chart.ly ? ((chart.total - chart.ly) / chart.ly) * 100 : null

  return (
    <Panel
      title={mode === 'anos' ? 'Faturação periódica' : 'Faturação mensal das listas'}
      hint={mode === 'anos' ? `relatórios de comissão validados · ${year} vs. ${year - 1}` : 'relatórios de comissão validados · últimos 12 meses'}
      className="lg:col-span-2"
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented<Mode> value={mode} onChange={setMode} options={[{ id: 'seguradora', label: 'Por seguradora' }, { id: 'ramo', label: 'Por ramo' }, { id: 'anos', label: 'Ano vs. ano' }]} />
        {mode === 'anos' && (
          <>
            <select className="pill-select" value={year} onChange={(e) => setYearSel(Number(e.target.value))} aria-label="Ano">
              {[...new Set([...years, Number(currentPeriod().slice(0, 4)) + 1])].sort((a, b) => b - a).map((y) => <option key={y} value={y}>{y} vs. {y - 1}</option>)}
            </select>
            <select className="pill-select" value={grain} onChange={(e) => setGrain(e.target.value as Grain)} aria-label="Período">
              <option value="mes">Por mês</option>
              <option value="trimestre">Por trimestre</option>
              <option value="semestre">Por semestre</option>
            </select>
          </>
        )}
        {mode === 'ramo' && (
          <select className="pill-select" value={insurer} onChange={(e) => setInsurer(e.target.value)} aria-label="Seguradora">
            <option value="">Todas as seguradoras</option>
            {insurerIds.map((id) => <option key={id} value={id}>{insurerName(id)}</option>)}
          </select>
        )}
        {mode === 'anos' && yoy.months > 0 && (
          <div className="ml-auto text-right">
            <p className="text-xs text-graphite">{year} · {yoy.months} {yoy.months === 1 ? 'mês' : 'meses'} com listas</p>
            <p className="text-lg font-extrabold text-navy"><Money v={yoy.cur} /></p>
            {yoy.prev > 0 && <p className="text-xs font-semibold"><Delta v={((yoy.cur - yoy.prev) / yoy.prev) * 100} text={`vs. ${year - 1} (mesmos meses)`} /></p>}
          </div>
        )}
        {mode !== 'anos' && chart.last && (
          <div className="ml-auto text-right">
            <p className="text-xs text-graphite">{label(chart.last)}</p>
            <p className="text-lg font-extrabold text-navy"><Money v={chart.total} /></p>
            <p className="flex flex-wrap justify-end gap-x-2 text-xs font-semibold">
              {vsPrev !== null && <Delta v={vsPrev} text="vs. mês anterior" />}
              {vsLy !== null && <Delta v={vsLy} text="vs. ano anterior" />}
            </p>
          </div>
        )}
      </div>

      {mode === 'anos' ? (
        yoy.data.every((d) => !d[String(year)] && !d[String(year - 1)]) ? (
          <Empty>Sem listas validadas em {year - 1} nem em {year}. <Link to="/relatorios-comissao" className="font-semibold text-accent">Carregar um relatório</Link></Empty>
        ) : (
          <div className="money grafico-fatias h-72">
            <ResponsiveContainer>
              <BarChart data={yoy.data}>
                <CartesianGrid vertical={false} stroke="#EEF2FA" />
                <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#525C6E' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} tick={{ fontSize: 12, fill: '#525C6E' }} width={40} axisLine={false} tickLine={false} />
                <Tooltip {...sliceTooltip} content={<SliceTip labelKey="mes" />} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={9} />
                <Bar dataKey={String(year - 1)} fill="#A9B7E0" radius={[6, 6, 0, 0]} />
                <Bar dataKey={String(year)} fill="#232B54" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )
      ) : chart.empty ? (
        <Empty>Ainda não há listas validadas nos últimos 12 meses. <Link to="/relatorios-comissao" className="font-semibold text-accent">Carregar o primeiro relatório</Link></Empty>
      ) : mode === 'ramo' && linesError ? (
        <Empty>Falta atualizar a base de dados para ver os ramos (patch <code>2026-12-21_faturacao_mensal.sql</code>).</Empty>
      ) : (
        <>
          <div className="money grafico-fatias h-72">
            <ResponsiveContainer>
              <BarChart data={chart.data}>
                <CartesianGrid vertical={false} stroke="#EEF2FA" />
                <XAxis dataKey="mes" tick={{ fontSize: 12, fill: '#525C6E' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} tick={{ fontSize: 12, fill: '#525C6E' }} width={40} axisLine={false} tickLine={false} />
                <Tooltip {...sliceTooltip} content={<SliceTip labelKey="mes" stack={chart.series} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={9} />
                {chart.series.map((s, i) => (
                  <Bar key={s} dataKey={s} stackId="m" fill={SERIES[i % SERIES.length]} radius={i === chart.series.length - 1 ? [6, 6, 0, 0] : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          {chart.last && chart.breakdown.length > 0 && (
            <>
            <p className="mt-3 text-xs font-semibold text-graphite">{label(chart.last)} {mode === 'seguradora' ? 'por seguradora' : 'por ramo'}</p>
            <ul className="mt-1.5 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {chart.breakdown.map((b) => (
                <li key={b.key} className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: SERIES[chart.series.indexOf(b.key) % SERIES.length] }} />
                  <span className="min-w-0 flex-1 truncate">{b.key}</span>
                  <Money v={b.v} className="font-bold" />
                  <span className="w-10 text-right text-xs text-graphite">{chart.total ? Math.round((b.v / chart.total) * 100) : 0}%</span>
                </li>
              ))}
            </ul>
            </>
          )}
        </>
      )}
    </Panel>
  )
}

function Delta({ v, text }: { v: number; text: string }) {
  const down = v < 0
  return (
    <span className={down ? 'text-danger' : 'text-ok'}>
      {down ? <TrendingDown className="mr-0.5 inline size-3.5" /> : <TrendingUp className="mr-0.5 inline size-3.5" />}
      {pct(v)} {text}
    </span>
  )
}

const round2 = (n: number) => Math.round(n * 100) / 100
