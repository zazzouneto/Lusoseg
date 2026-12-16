import { useMemo, useState } from 'react'
import { Modal } from '@/components/Modal'
import { Check, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { MONTHS, currentPeriod } from '@/lib/format'
import { TIMESHEET_STATUS, type TimesheetStatus } from '@/lib/types'
import { Avatar, Badge, Empty, Field, Panel, ProgressBar, Segmented } from '@/components/ui'
import { useToast } from '@/components/Toast'

const FULL_MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

function shift(period: string, delta: number) {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function FolhaPonto() {
  const { profile } = useAuth()
  const { clients, timesheets, setTimesheetStatus, updateClient } = useData()
  const { promoterName } = useLookups()
  const toast = useToast()
  const [period, setPeriod] = useState(currentPeriod())
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null)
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
    <div className="space-y-4">
      {/* Navegação por mês */}
      <div className="flex items-center gap-2">
        <button className="circle-btn size-10 rounded-2xl" onClick={() => setPeriod(shift(period, -1))} aria-label="Mês anterior"><ChevronLeft className="size-5" /></button>
        <h1 className="min-w-0 flex-1 truncate text-center text-base font-extrabold sm:text-lg">{FULL_MONTHS[m - 1]} {y}</h1>
        <button className="circle-btn size-10 rounded-2xl" onClick={() => setPeriod(shift(period, 1))} aria-label="Mês seguinte"><ChevronRight className="size-5" /></button>
        <button className="btn-ghost px-3" onClick={() => setPeriod(currentPeriod())}>Hoje</button>
        <button className="btn-primary size-10 p-0 sm:w-auto sm:px-4" aria-label="Adicionar cliente" onClick={() => setAdding(true)}><Plus className="size-4" /> <span className="hidden sm:inline">Cliente</span></button>
      </div>

      <Panel title="Folha de Ponto" hint={`confirmação mensal · ${MONTHS[m - 1].toLowerCase()} ${y}`}>
        <div className="mb-1 flex justify-between text-sm font-semibold">
          <span>{done} de {rows.length} clientes confirmados</span>
          <span className={pct === 100 ? 'text-ok' : 'text-warn'}>{pct}%</span>
        </div>
        <ProgressBar pct={pct} />

        {rows.length === 0 ? (
          <div className="mt-4">
            <Empty>
              Ainda não há clientes com folha de ponto mensal.{' '}
              <button className="font-semibold text-accent" onClick={() => setAdding(true)}>Adicionar o primeiro</button>
            </Empty>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {rows.map(({ client, ts, status }) => {
              const st = TIMESHEET_STATUS[status]
              return (
                <li key={client.id} className="flex items-center gap-3 py-2.5">
                  <Avatar name={client.name} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{client.name}</p>
                    <p className="truncate text-sm text-graphite">
                      {profile?.role === 'admin' && client.promoter_id && `${promoterName(client.promoter_id)} · `}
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
                  <button className="hidden text-graphite hover:text-danger sm:block" title="Tirar da lista" aria-label="Tirar da lista" onClick={() => setRemoving({ id: client.id, name: client.name })}>
                    <X className="size-4" />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      {adding && <AddTimesheetClient onClose={() => setAdding(false)} />}
      <Modal
        open={!!removing}
        title="Tirar da folha de ponto?"
        onClose={() => setRemoving(null)}
        footer={
          <>
            <button className="btn-ghost" onClick={() => setRemoving(null)}>Cancelar</button>
            <button
              className="btn bg-danger text-white"
              onClick={async () => {
                try {
                  await updateClient(removing!.id, { requires_timesheet: false })
                  toast(`${removing!.name} saiu da folha de ponto.`)
                } catch (e) {
                  toast(e instanceof Error ? e.message : 'Erro ao atualizar.', 'error')
                }
                setRemoving(null)
              }}
            >
              Tirar da lista
            </button>
          </>
        }
      >
        <p className="text-sm">{removing?.name} deixa de aparecer no controlo mensal. O histórico dos meses anteriores mantém-se.</p>
      </Modal>
    </div>
  )
}

/** Adicionar um cliente à folha de ponto: um que já existe, ou um cliente novo. */
function AddTimesheetClient({ onClose }: { onClose: () => void }) {
  const { profile } = useAuth()
  const { clients, profiles, saveClient, updateClient } = useData()
  const toast = useToast()
  const available = clients.filter((c) => !c.requires_timesheet)
  const [tab, setTab] = useState<'existente' | 'novo'>(available.length ? 'existente' : 'novo')
  const [clientId, setClientId] = useState(available[0]?.id ?? '')
  const [f, setF] = useState({ name: '', nif: '', phone: '', promoter_id: '' })
  const nifOk = !f.nif || /^\d{9}$/.test(f.nif)
  const isAdmin = profile?.role === 'admin'

  async function save() {
    try {
      if (tab === 'existente') {
        await updateClient(clientId, { requires_timesheet: true })
      } else {
        await saveClient({
          name: f.name.trim(), nif: f.nif || null, phone: f.phone || null, requires_timesheet: true,
          ...(isAdmin && f.promoter_id ? { promoter_id: f.promoter_id } : {}),
        })
      }
      toast('Cliente adicionado à folha de ponto.')
      onClose()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao guardar.', 'error')
    }
  }

  return (
    <Modal
      open
      title="Adicionar à folha de ponto"
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={tab === 'existente' ? !clientId : !f.name.trim() || !nifOk} onClick={() => void save()}>Adicionar</button>
        </>
      }
    >
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { id: 'existente', label: 'Cliente existente' },
          { id: 'novo', label: 'Cliente novo' },
        ]}
      />
      {tab === 'existente' ? (
        available.length ? (
          <Field label="Cliente">
            <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              {available.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        ) : (
          <p className="text-sm text-graphite">Todos os clientes já estão na folha de ponto. Crie um cliente novo.</p>
        )
      ) : (
        <>
          <Field label="Nome / Razão Social"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="NIF / NIPC">
              <input className="input" inputMode="numeric" maxLength={9} value={f.nif} onChange={(e) => setF({ ...f, nif: e.target.value.replace(/\D/g, '') })} />
              {!nifOk && <span className="mt-1 block text-xs text-danger">O NIF tem 9 dígitos.</span>}
            </Field>
            <Field label="Telemóvel"><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          </div>
          {isAdmin && (
            <Field label="Promotor responsável">
              <select className="input" value={f.promoter_id} onChange={(e) => setF({ ...f, promoter_id: e.target.value })}>
                <option value="">— Direção —</option>
                {profiles.filter((p) => p.role === 'promoter' && p.active).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </Field>
          )}
        </>
      )}
    </Modal>
  )
}
