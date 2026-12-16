import { errMsg } from '@/lib/errors'
import { CalendarClock, Check } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { addDays, todayISO } from '@/lib/format'
import { Money } from '@/lib/privacy'
import { bucketReminders } from '@/lib/reminders'
import type { Lead } from '@/lib/types'
import { DateChip, Empty, PageHeader, Panel } from '@/components/ui'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'

export function Lembretes() {
  const { profile } = useAuth()
  const { leads, updateLead } = useData()
  const { promoterName } = useLookups()
  const toast = useToast()
  const b = bucketReminders(leads)
  const today = todayISO()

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
      <PageHeader title="Central de Lembretes" subtitle="Follow-ups das leads em aberto" />
      <div className="space-y-4">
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
