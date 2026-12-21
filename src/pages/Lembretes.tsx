import { errMsg } from '@/lib/errors'
import { CalendarClock, Check } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { addDays, formatDate, todayISO } from '@/lib/format'
import { feriasAlerts } from '@/lib/ferias'
import { Link } from 'react-router-dom'
import { Money } from '@/lib/privacy'
import { bucketReminders } from '@/lib/reminders'
import type { Lead } from '@/lib/types'
import { DateChip, Empty, PageHeader, Panel } from '@/components/ui'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'

export function Lembretes() {
  const { profile } = useAuth()
  const { leads, updateLead, clients, timesheets, setTimesheetStatus } = useData()
  const { promoterName } = useLookups()
  const toast = useToast()
  const b = bucketReminders(leads)
  const today = todayISO()
  const f = feriasAlerts(clients, timesheets, today)
  const ferias = [...f.overdue, ...f.today, ...f.next7]

  async function act(l: Lead, patch: Partial<Lead>, msg: string) {
    try {
      await updateLead(l.id, patch)
      toast(msg)
    } catch (e) {
      toast(errMsg(e, 'Erro ao atualizar.'), 'error')
    }
  }

  const sections = [
    { title: 'Atrasados', items: b.overdue, tone: 'text-danger', dot: 'bg-danger' },
    { title: 'Para hoje', items: b.today, tone: 'text-warn', dot: 'bg-warn' },
    { title: 'Próximos 7 dias', items: b.next7, tone: 'text-accent', dot: 'bg-accent' },
  ]

  return (
    <>
      <PageHeader title="Central de Lembretes" subtitle="Follow-ups das leads em aberto e entregas das folhas de férias" />
      <div className="space-y-4">
        {ferias.length > 0 && (
          <Panel
            title={<span className="flex items-center gap-2"><i className="size-2.5 rounded-full bg-warn" />Folhas de férias</span>}
            hint={<Link to="/folhas-ferias" className="font-semibold text-accent">{ferias.length} por entregar · abrir</Link>}
          >
            <ul className="divide-y divide-line">
              {ferias.map((a) => {
                const late = a.due < today
                return (
                  <li key={`${a.client.id}-${a.period}`} className="flex items-center gap-3 py-3">
                    <DateChip iso={a.due} tone={late ? 'text-danger' : a.due === today ? 'text-warn' : ''} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{a.client.name}</p>
                      <p className={`truncate text-sm ${late ? 'text-danger' : 'text-graphite'}`}>
                        {late ? 'Atrasada' : a.due === today ? 'Entrega hoje' : `Entrega a ${formatDate(a.due)}`}
                        {profile?.role === 'admin' && a.client.promoter_id && ` · ${promoterName(a.client.promoter_id)}`}
                      </p>
                    </div>
                    <WhatsAppAction round phone={a.client.phone} text={`Olá! Lembramos a entrega da folha de férias deste mês. Obrigado!`} />
                    <button
                      className="circle-btn hover:border-ok hover:bg-ok hover:text-white"
                      aria-label="Marcar como realizada"
                      title="Marcar como realizada"
                      onClick={() => void setTimesheetStatus(a.client.id, a.period, 'realizada').then(() => toast('Folha de férias realizada.'), (e) => toast(errMsg(e, 'Erro ao atualizar.'), 'error'))}
                    >
                      <Check className="size-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          </Panel>
        )}
        {sections.map((s) => (
          <Panel
            key={s.title}
            title={<span className="flex items-center gap-2"><i className={`size-2.5 rounded-full ${s.dot}`} />{s.title}</span>}
            hint={`${s.items.length} ${s.items.length === 1 ? 'lembrete' : 'lembretes'}`}
          >
            {s.items.length === 0 ? (
              <Empty>Nada aqui.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {s.items.map((l) => (
                  <li key={l.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
                    <DateChip iso={l.follow_up_date!} tone={s.title === 'Atrasados' ? 'text-danger' : ''} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{l.name}</p>
                      <p className="line-clamp-2 text-sm text-graphite sm:truncate">
                        {l.line ?? 'sem ramo'}
                        {profile?.role === 'admin' && ` · ${promoterName(l.promoter_id)}`}
                        {l.notes && ` · ${l.notes}`}
                      </p>
                    </div>
                    <Money v={l.estimated_premium} className={`dashed text-sm font-bold ${s.tone}`} />
                    <div className="col-span-3 flex items-center justify-end gap-2 sm:col-span-1">
                      <WhatsAppAction round phone={l.whatsapp} text={`Olá ${l.name.split(' ')[0]}, `} />
                      <button
                        className="btn border border-amber-200 bg-amber-50 px-3 py-1.5 text-warn hover:bg-amber-100"
                        onClick={() => void act(l, { follow_up_date: addDays(today > l.follow_up_date! ? today : l.follow_up_date!, 3) }, 'Reagendado +3 dias.')}
                      >
                        <CalendarClock className="size-4" /> +3 dias
                      </button>
                      <button className="circle-btn hover:border-ok hover:bg-ok hover:text-white" aria-label="Concluir" title="Concluir" onClick={() => void act(l, { follow_up_date: null }, 'Lembrete concluído.')}>
                        <Check className="size-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        ))}
      </div>
    </>
  )
}
