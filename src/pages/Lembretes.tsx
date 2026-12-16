import { CalendarClock, Check } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { addDays, formatDate, formatEUR, todayISO } from '@/lib/format'
import { bucketReminders } from '@/lib/reminders'
import type { Lead } from '@/lib/types'
import { Empty, PageHeader } from '@/components/ui'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'

export function Lembretes() {
  const { profile } = useAuth()
  const { leads, updateLead } = useData()
  const { promoterName } = useLookups()
  const toast = useToast()
  const b = bucketReminders(leads)

  async function act(l: Lead, patch: Partial<Lead>, msg: string) {
    try {
      await updateLead(l.id, patch)
      toast(msg)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao atualizar.', 'error')
    }
  }

  const Section = ({ title, items, tone }: { title: string; items: Lead[]; tone: string }) => (
    <section>
      <h2 className={`mb-3 flex items-center gap-2 font-bold ${tone}`}>
        {title} <span className="rounded-full bg-white px-2 py-0.5 text-xs shadow-sm">{items.length}</span>
      </h2>
      {items.length === 0 ? (
        <Empty>Nada aqui.</Empty>
      ) : (
        <ul className="space-y-2">
          {items.map((l) => (
            <li key={l.id} className="card flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{l.name}</p>
                <p className="text-xs text-graphite">
                  {formatDate(l.follow_up_date!)} · {l.line ?? '—'} · {formatEUR(l.estimated_premium)}
                  {profile?.role === 'admin' && ` · ${promoterName(l.promoter_id)}`}
                </p>
                {l.notes && <p className="mt-1 text-xs text-graphite">{l.notes}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <WhatsAppAction phone={l.whatsapp} text={`Olá ${l.name.split(' ')[0]}, `} />
                <button className="btn bg-amber-50 px-3 py-1.5 text-warn hover:bg-amber-100" onClick={() => void act(l, { follow_up_date: addDays(todayISO() > l.follow_up_date! ? todayISO() : l.follow_up_date!, 3) }, 'Reagendado +3 dias.')}>
                  <CalendarClock className="size-4" /> +3 dias
                </button>
                <button className="btn bg-soft-2 px-3 py-1.5 text-accent hover:brightness-95" onClick={() => void act(l, { follow_up_date: null }, 'Lembrete concluído.')}>
                  <Check className="size-4" /> Concluir
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )

  return (
    <>
      <PageHeader title="Central de Lembretes" subtitle="Follow-ups das leads em aberto" />
      <div className="space-y-8">
        <Section title="Atrasados" items={b.overdue} tone="text-danger" />
        <Section title="Para hoje" items={b.today} tone="text-warn" />
        <Section title="Próximos 7 dias" items={b.next7} tone="text-accent" />
      </div>
    </>
  )
}
