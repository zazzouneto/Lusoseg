import { useMemo, useState } from 'react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { currentPeriod } from '@/lib/format'
import { TIMESHEET_STATUS, type TimesheetStatus } from '@/lib/types'
import { Badge, Empty, PageHeader } from '@/components/ui'
import { useToast } from '@/components/Toast'

export function FolhaPonto() {
  const { profile } = useAuth()
  const { clients, timesheets, setTimesheetStatus } = useData()
  const { promoterName } = useLookups()
  const toast = useToast()
  const [period, setPeriod] = useState(currentPeriod())

  const rows = useMemo(() => {
    const byClient = new Map(timesheets.filter((t) => t.period === period).map((t) => [t.client_id, t]))
    return clients
      .filter((c) => c.requires_timesheet)
      .map((c) => ({ client: c, ts: byClient.get(c.id), status: (byClient.get(c.id)?.status ?? 'pendente') as TimesheetStatus }))
  }, [clients, timesheets, period])

  const done = rows.filter((r) => r.status === 'realizada').length
  const pct = rows.length ? Math.round((done / rows.length) * 100) : 0

  async function cycle(clientId: string, status: TimesheetStatus) {
    const next = TIMESHEET_STATUS[status].next
    try {
      await setTimesheetStatus(clientId, period, next)
      toast(`Estado: ${TIMESHEET_STATUS[next].label}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao atualizar.', 'error')
    }
  }

  return (
    <>
      <PageHeader
        title="Folha de Ponto"
        subtitle="Confirmação mensal por cliente"
        actions={<input type="month" className="input w-auto" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} />}
      />

      <div className="card mb-4 p-5">
        <div className="mb-2 flex justify-between text-sm font-semibold">
          <span>{done} de {rows.length} clientes confirmados</span>
          <span className={pct === 100 ? 'text-ok' : 'text-warn'}>{pct}%</span>
        </div>
        <div className="h-3 overflow-hidden rounded-full bg-soft-2">
          <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {rows.length === 0 ? (
        <Empty>Nenhum cliente marcado como "exige folha de ponto".</Empty>
      ) : (
        <ul className="space-y-2">
          {rows.map(({ client, ts, status }) => (
            <li key={client.id} className="card flex items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{client.name}</p>
                <p className="text-xs text-graphite">
                  {profile?.role === 'admin' && `${promoterName(client.promoter_id)} · `}
                  {ts?.confirmed_at
                    ? `Confirmada a ${new Date(ts.confirmed_at).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })} por ${promoterName(ts.confirmed_by)}`
                    : 'Por confirmar'}
                </p>
              </div>
              <button onClick={() => void cycle(client.id, status)} title="Clique para avançar o estado">
                <Badge className={`${TIMESHEET_STATUS[status].tone} px-3 py-1.5 text-sm`}>{TIMESHEET_STATUS[status].label}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
