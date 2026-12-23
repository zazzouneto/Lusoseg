import { errMsg } from '@/lib/errors'
import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Check } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { MONTHS, currentPeriod, todayISO } from '@/lib/format'
import { Money } from '@/lib/privacy'
import { bucketReminders } from '@/lib/reminders'
import { feriasAlerts } from '@/lib/ferias'
import { isActiveClient, LEAD_STAGES } from '@/lib/types'
import { SliceTip, sliceTooltip } from '@/components/ChartTooltip'
import { Avatar, DateChip, Empty, Kpi, Panel, ProgressBar } from '@/components/ui'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'
import { claimLabel, claimsToCheck, sinceText } from './Sinistros'
import { Link } from 'react-router-dom'
import { BellRing } from 'lucide-react'
import { FaturacaoMensal } from './FaturacaoMensal'
import { portfolios } from '@/lib/comissoes'
import { ComissoesPromotores, VolumeCarteira } from './Comissoes'

// Séries de ramos derivadas da identidade (navy → accent → neutros).
const SERIES = ['#232B54', '#3B5199', '#6F84C4', '#A9B7E0', '#525C6E', '#94A3B8', '#D97706']

export function Dashboard() {
  const { profile } = useAuth()
  const { clients, policies, leads, timesheets, profiles, claims, updateLead } = useData()
  const { insurerName, promoterName, client } = useLookups()
  const toast = useToast()
  const period = currentPeriod()
  const month = Number(todayISO().slice(5, 7))
  const isAdmin = profile?.role === 'admin'

  const k = useMemo(() => {
    const active = policies.filter((p) => p.active)
    const tsClients = clients.filter((c) => c.requires_timesheet && isActiveClient(c))
    const tsDone = timesheets.filter((t) => t.period === period && t.status === 'realizada' && tsClients.some((c) => c.id === t.client_id)).length
    const renew = active.filter((p) => p.renewal_month === month)
    return {
      tsDone, tsTotal: tsClients.length, tsPct: tsClients.length ? Math.round((tsDone / tsClients.length) * 100) : 0,
      closed: leads.filter((l) => l.stage === 'fechado_aguardando').length,
      confirmed: leads.filter((l) => l.stage === 'confirmado').length,
      renewCount: renew.length, renewVolume: renew.reduce((s, p) => s + p.annual_premium, 0),
      clients: clients.filter(isActiveClient).length, policies: active.length,
    }
  }, [policies, clients, timesheets, leads, period, month])

  const r = useMemo(() => bucketReminders(leads), [leads])
  const ferias = useMemo(() => feriasAlerts(clients, timesheets), [clients, timesheets])
  const feriasNow = [...ferias.overdue, ...ferias.today]
  const attention = [...r.overdue, ...r.today]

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
    const book = portfolios(policies, clients)
    const rows = profiles
      .filter((p) => p.role === 'promoter' && p.active)
      .map((p) => ({ id: p.id, name: p.full_name, volume: book.get(p.id)?.premium ?? 0, leads: leads.filter((l) => l.promoter_id === p.id && !['confirmado', 'perdido'].includes(l.stage)).length }))
      .sort((a, b) => b.volume - a.volume)
    const max = Math.max(1, ...rows.map((x) => x.volume))
    return rows.map((x) => ({ ...x, pct: Math.round((x.volume / max) * 100) }))
  }, [clients, policies, profiles, leads])

  const funnel = useMemo(() => {
    const max = Math.max(1, ...LEAD_STAGES.map((s) => leads.filter((l) => l.stage === s.id).length))
    return LEAD_STAGES.map((s) => {
      const items = leads.filter((l) => l.stage === s.id)
      return { ...s, count: items.length, value: items.reduce((a, l) => a + l.estimated_premium, 0), pct: Math.round((items.length / max) * 100) }
    })
  }, [leads])

  async function done(id: string, name: string) {
    try {
      await updateLead(id, { follow_up_date: null })
      toast(`Lembrete de ${name} concluído.`)
    } catch (e) {
      toast(errMsg(e, 'Erro ao atualizar.'), 'error')
    }
  }

  return (
    <div className="space-y-4">
      <Panel title="Precisam de atenção" hint="lembretes e folhas de férias atrasados e para hoje">
        {feriasNow.length > 0 && (
          <ul className="mb-1 divide-y divide-line border-b border-line">
            {feriasNow.map((a) => (
              <li key={`${a.client.id}-${a.period}`}>
                <Link to="/folhas-ferias" className="flex items-center gap-3 py-2.5">
                  <DateChip iso={a.due} tone={a.due < todayISO() ? 'text-danger' : 'text-warn'} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{a.client.name}</p>
                    <p className="truncate text-sm text-graphite">
                      Folha de férias · {a.due < todayISO() ? 'atrasada' : 'entrega hoje'}
                      {isAdmin && a.client.promoter_id && ` · ${promoterName(a.client.promoter_id)}`}
                    </p>
                  </div>
                  <span className="btn-ghost px-3 py-1.5">Abrir</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {attention.length === 0 ? (
          feriasNow.length ? null :
          <Empty>Tudo em dia. Sem lembretes atrasados nem para hoje. 🎉</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {attention.map((l) => {
              const late = r.overdue.includes(l)
              return (
                <li key={l.id} className="flex items-center gap-3 py-2.5">
                  <DateChip iso={l.follow_up_date!} tone={late ? 'text-danger' : ''} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{l.name}</p>
                    <p className="truncate text-sm text-graphite">
                      {late ? 'Atrasado' : 'Hoje'} · {l.line ?? 'sem ramo'}
                      {isAdmin && ` · ${promoterName(l.promoter_id)}`}
                    </p>
                  </div>
                  <Money v={l.estimated_premium} className={`dashed hidden text-sm font-bold sm:inline ${late ? 'text-danger' : 'text-warn'}`} />
                  <WhatsAppAction round phone={l.whatsapp} text={`Olá ${l.name.split(' ')[0]}, `} />
                  <button className="circle-btn hover:border-ok hover:bg-ok hover:text-white" aria-label="Concluir lembrete" title="Concluir" onClick={() => void done(l.id, l.name)}>
                    <Check className="size-4" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      {isAdmin && claimsToCheck(claims).length > 0 && (
        <Panel title={<span className="flex items-center gap-2"><BellRing className="size-4 text-warn" /> Sinistros para verificar</span>} hint="aviso de 3 em 3 dias">
          <ul className="divide-y divide-line">
            {claimsToCheck(claims).map((c) => (
              <li key={c.id}>
                <Link to={`/sinistros?id=${c.id}`} className="flex items-center gap-3 py-2.5">
                  <DateChip iso={c.next_check_date!} tone="text-warn" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{claimLabel(c)}</p>
                    <p className="truncate text-sm">{client(c.client_id)?.name ?? '—'}</p>
                    <p className="truncate text-xs text-graphite">{insurerName(c.insurer_id)} · atualizado {sinceText(c.last_update_at)}</p>
                  </div>
                  <span className="btn-ghost px-3 py-1.5">Ver</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Folhas de férias" value={`${k.tsPct}%`} hint={`${k.tsDone} de ${k.tsTotal} entregues este mês${ferias.overdue.length ? ` · ${ferias.overdue.length} atrasada(s)` : ''}`} tone={k.tsPct === 100 ? 'text-ok' : 'text-warn'} />
        <Kpi label="Fechadas / confirmadas" value={`${k.closed} / ${k.confirmed}`} hint="aguardando lista vs. confirmadas" />
        <Kpi label={`Renovam em ${MONTHS[month - 1].toLowerCase()}`} value={k.renewCount} hint={<Money v={k.renewVolume} />} tone="text-accent" />
        <Kpi label="Carteira" value={k.clients} hint={`clientes · ${k.policies} apólices ativas`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {isAdmin && <FaturacaoMensal />}
        {isAdmin && <ComissoesPromotores />}
        {isAdmin && <VolumeCarteira />}

        {isAdmin && (
          <Panel title="Promotores" hint="volume de carteira">
            {byPromoter.length === 0 && <Empty>Ainda sem promotores. <Link to="/equipa?novo=1" className="font-semibold text-accent">Adicionar membro</Link></Empty>}
            <ul className="space-y-1">
              {byPromoter.map((p) => (
                <li key={p.id} className="grid grid-cols-[40px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 py-2">
                  <Avatar name={p.name} size="size-10" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{p.name}</p>
                    <p className="text-xs text-graphite">{p.leads} {p.leads === 1 ? 'lead em aberto' : 'leads em aberto'}</p>
                  </div>
                  <Money v={p.volume} className="text-right text-sm font-bold" />
                  <div className="col-start-2 col-end-4"><ProgressBar pct={p.pct} tone="bg-accent" /></div>
                </li>
              ))}
            </ul>
          </Panel>
        )}

        <Panel title="Funil de leads" hint="quantidade e prémio estimado">
          <ul className="space-y-3">
            {funnel.map((s) => (
              <li key={s.id}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-semibold">{s.label}</span>
                  <span className="text-graphite">{s.count} · <Money v={s.value} /></span>
                </div>
                <ProgressBar pct={s.pct} tone={s.id === 'perdido' ? 'bg-danger' : s.id === 'confirmado' ? 'bg-ok' : s.id === 'fechado_aguardando' ? 'bg-warn' : 'bg-accent'} />
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Seguradora e ramo" hint="prémios anuais" className={isAdmin ? 'lg:col-span-2' : ''}>
          {byInsurer.data.length === 0 ? (
            <Empty>O gráfico aparece quando houver apólices. <Link to="/clientes?novo=1" className="font-semibold text-accent">Criar o primeiro cliente</Link></Empty>
          ) : (
          <div className="money grafico-fatias h-72">
            <ResponsiveContainer>
              <BarChart data={byInsurer.data}>
                <CartesianGrid vertical={false} stroke="#EEF2FA" />
                <XAxis dataKey="seguradora" tick={{ fontSize: 12, fill: '#525C6E' }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} tick={{ fontSize: 12, fill: '#525C6E' }} width={36} axisLine={false} tickLine={false} />
                <Tooltip {...sliceTooltip} content={<SliceTip labelKey="seguradora" stack={byInsurer.lines} />} />
                <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" iconSize={9} />
                {byInsurer.lines.map((line, i) => (
                  <Bar key={line} dataKey={line} stackId="a" fill={SERIES[i % SERIES.length]} radius={i === byInsurer.lines.length - 1 ? [6, 6, 0, 0] : 0} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          )}
        </Panel>
      </div>
    </div>
  )
}
