import { useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { MONTHS, currentPeriod } from '@/lib/format'
import { TIMESHEET_STATUS, type TimesheetStatus } from '@/lib/types'
import { Avatar, Badge, Empty, Panel, ProgressBar } from '@/components/ui'
import { useToast } from '@/components/Toast'

const FULL_MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

function shift(period: string, delta: number) {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function FolhaPonto() {
  const { profile } = useAuth()
  const { clients, timesheets, setTimesheetStatus } = useData()
  const { promoterName } = useLookups()
  const toast = useToast()
  const [period, setPeriod] = useState(currentPeriod())
  const [y, m] = period.split('-').map(Number)

  const rows = useMemo(() => {
    const byClient = new Map(timesheets.filter((t) => t.period === period).map((t) => [t.client_id, t]))
    return clients
      .filter((c) => c.requires_timesheet)
      .map((c) => ({ client: c, ts: byClient.get(c.id), status: (byClient.get(c.id)?.status ?? 'pendente') as TimesheetStatus }))
  }, [clients, timesheets, period])

  const done = rows.filter((r) => r.status === 'realizada').length
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 0

  async function set(clientId: string, next: TimesheetStatus) {
    try {
      await setTimesheetStatus(clientId, period, next)
      toast(`Estado: ${TIMESHEET_STATUS[next].label}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao atualizar.', 'error')
    }
  }

  return (
    <div className="space-y-5">
      {/* Navegação por mês */}
      <div className="flex items-center gap-3">
        <button className="circle-btn size-11 rounded-2xl" onClick={() => setPeriod(shift(period, -1))} aria-label="Mês anterior"><ChevronLeft className="size-5" /></button>
        <h1 className="flex-1 text-center text-xl font-extrabold">{FULL_MONTHS[m - 1]} {y}</h1>
        <button className="circle-btn size-11 rounded-2xl" onClick={() => setPeriod(shift(period, 1))} aria-label="Mês seguinte"><ChevronRight className="size-5" /></button>
        <button className="btn-ghost" onClick={() => setPeriod(currentPeriod())}>Hoje</button>
      </div>

      <Panel title="Folha de Ponto" hint={`confirmação mensal · ${MONTHS[m - 1].toLowerCase()} ${y}`}>
        <div className="mb-1 flex justify-between text-sm font-semibold">
          <span>{done} de {rows.length} clientes confirmados</span>
          <span className={pct === 100 ? 'text-ok' : 'text-warn'}>{pct}%</span>
        </div>
        <ProgressBar pct={pct} />

        {rows.length === 0 ? (
          <div className="mt-4"><Empty>Nenhum cliente marcado como "exige folha de ponto".</Empty></div>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {rows.map(({ client, ts, status }) => {
              const st = TIMESHEET_STATUS[status]
              return (
                <li key={client.id} className="flex items-center gap-3 py-3">
                  <Avatar name={client.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{client.name}</p>
                    <p className="truncate text-sm text-graphite">
                      {profile?.role === 'admin' && `${promoterName(client.promoter_id)} · `}
                      {ts?.confirmed_at
                        ? `Confirmada a ${new Date(ts.confirmed_at).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })} por ${promoterName(ts.confirmed_by)}`
                        : 'Por confirmar'}
                    </p>
                  </div>
                  <button onClick={() => void set(client.id, st.next)} title="Avançar estado">
                    <Badge className={st.tone}>{st.label}</Badge>
                  </button>
                  <button
                    aria-label={status === 'realizada' ? 'Desmarcar' : 'Marcar como realizada'}
                    title={status === 'realizada' ? 'Desmarcar' : 'Marcar como realizada'}
                    onClick={() => void set(client.id, status === 'realizada' ? 'pendente' : 'realizada')}
                    className={`circle-btn ${status === 'realizada' ? 'border-ok bg-ok text-white hover:text-white' : ''}`}
                  >
                    <Check className="size-4" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>
    </div>
  )
}
