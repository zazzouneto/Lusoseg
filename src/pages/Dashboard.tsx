import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { currentPeriod, formatDate, formatEUR } from '@/lib/format'
import { bucketReminders } from '@/lib/reminders'
import { Empty, Kpi, PageHeader } from '@/components/ui'
import { WhatsAppAction } from '@/components/WhatsAppButton'

// Paleta derivada da identidade (navy → accent → neutros) para séries de ramos.
const SERIES = ['#232B54', '#3B5199', '#6F84C4', '#A9B7E0', '#525C6E', '#94A3B8', '#D97706']

export function Dashboard() {
  const { profile } = useAuth()
  const { clients, policies, leads, timesheets, profiles } = useData()
  const { insurerName, promoterName } = useLookups()
  const period = currentPeriod()

  const kpis = useMemo(() => {
    const active = policies.filter((p) => p.active)
    const volume = active.reduce((s, p) => s + p.annual_premium, 0)
    const tsClients = clients.filter((c) => c.requires_timesheet)
    const tsDone = timesheets.filter((t) => t.period === period && t.status === 'realizada').length
    const pipeline = leads
      .filter((l) => ['novo', 'em_cotacao', 'proposta_enviada'].includes(l.stage))
      .reduce((s, l) => s + l.estimated_premium, 0)
    const closed = leads.filter((l) => l.stage === 'fechado_aguardando').length
    const confirmed = leads.filter((l) => l.stage === 'confirmado').length
    return { volume, tsPct: tsClients.length ? Math.round((tsDone / tsClients.length) * 100) : 0, tsDone, tsTotal: tsClients.length, pipeline, closed, confirmed }
  }, [policies, clients, timesheets, leads, period])

  const reminders = useMemo(() => bucketReminders(leads), [leads])
  const urgent = [...reminders.overdue, ...reminders.today]

  const byInsurer = useMemo(() => {
    const lines = [...new Set(policies.map((p) => p.line))]
    const rows = new Map<string, Record<string, number | string>>()
    for (const p of policies.filter((x) => x.active)) {
      const name = insurerName(p.insurer_id)
      const row = rows.get(name) ?? { seguradora: name }
      row[p.line] = ((row[p.line] as number) ?? 0) + p.annual_premium
      rows.set(name, row)
    }
    return { lines, data: [...rows.values()] }
  }, [policies, insurerName])

  const byPromoter = useMemo(() => {
    const clientOwner = new Map(clients.map((c) => [c.id, c.promoter_id]))
    const totals = new Map<string, number>()
    for (const p of policies.filter((x) => x.active)) {
      const owner = clientOwner.get(p.client_id) ?? null
      const name = promoterName(owner)
      totals.set(name, (totals.get(name) ?? 0) + p.annual_premium)
    }
    return [...totals.entries()].map(([promotor, volume]) => ({ promotor, volume })).sort((a, b) => b.volume - a.volume)
  }, [clients, policies, promoterName])

  const isAdmin = profile?.role === 'admin'
  const activePromoters = profiles.filter((p) => p.role === 'promoter' && p.active).length

  return (
    <>
      <PageHeader
        title={isAdmin ? 'Dashboard Executivo' : `Olá, ${profile?.full_name.split(' ')[0]}`}
        subtitle={isAdmin ? `Carteira consolidada · ${activePromoters} promotores ativos` : 'A sua carteira e os seus lembretes'}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Faturação anual" value={formatEUR(kpis.volume)} hint="Prémios das apólices ativas" />
        <Kpi label="Folhas de ponto" value={`${kpis.tsPct}%`} hint={`${kpis.tsDone} de ${kpis.tsTotal} confirmadas este mês`} tone={kpis.tsPct === 100 ? 'text-ok' : 'text-warn'} />
        <Kpi label="Pipeline de leads" value={formatEUR(kpis.pipeline)} hint="Novo, Em Cotação e Proposta" tone="text-accent" />
        <Kpi label="Lembretes urgentes" value={urgent.length} hint={`${reminders.overdue.length} atrasados`} tone={reminders.overdue.length ? 'text-danger' : 'text-navy'} />
        <Kpi label="Fechadas / Confirmadas" value={`${kpis.closed} / ${kpis.confirmed}`} hint="Aguardando lista vs. confirmadas" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-4 font-bold">Volume por Seguradora e Ramo</h2>
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={byInsurer.data}>
                <CartesianGrid vertical={false} stroke="#EEF2FA" />
                <XAxis dataKey="seguradora" tick={{ fontSize: 12, fill: '#525C6E' }} />
                <YAxis tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} tick={{ fontSize: 12, fill: '#525C6E' }} width={40} />
                <Tooltip formatter={(v) => formatEUR(Number(v))} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {byInsurer.lines.map((line, i) => (
                  <Bar key={line} dataKey={line} stackId="a" fill={SERIES[i % SERIES.length]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 font-bold">Ação rápida</h2>
          {urgent.length === 0 ? (
            <Empty>Sem lembretes atrasados nem para hoje.</Empty>
          ) : (
            <ul className="space-y-3">
              {urgent.slice(0, 6).map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 rounded-xl bg-soft p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{l.name}</p>
                    <p className={`text-xs ${reminders.overdue.includes(l) ? 'text-danger' : 'text-warn'}`}>
                      {reminders.overdue.includes(l) ? 'Atrasado' : 'Hoje'} · {formatDate(l.follow_up_date!)}
                    </p>
                  </div>
                  <WhatsAppAction phone={l.whatsapp} text={`Olá ${l.name.split(' ')[0]}, `} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {isAdmin && (
        <section className="card mt-6 p-5">
          <h2 className="mb-4 font-bold">Volume de Carteira por Promotor</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={byPromoter} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid horizontal={false} stroke="#EEF2FA" />
                <XAxis type="number" tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} tick={{ fontSize: 12, fill: '#525C6E' }} />
                <YAxis type="category" dataKey="promotor" tick={{ fontSize: 12, fill: '#525C6E' }} width={110} />
                <Tooltip formatter={(v) => formatEUR(Number(v))} />
                <Bar dataKey="volume" name="Volume (€)" fill="#3B5199" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </>
  )
}
