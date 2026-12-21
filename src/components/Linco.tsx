import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, MessageCircle, X } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useData } from '@/data/store'
import { bucketReminders } from '@/lib/reminders'
import { claimsToCheck } from '@/pages/Sinistros'
import { MONTHS, todayISO, whatsappLink } from '@/lib/format'
import { feriasAlerts } from '@/lib/ferias'
import { SUPPORT_WHATSAPP } from '@/lib/supabase'

const asset = (f: string) => `${import.meta.env.BASE_URL}${f}`

/** Linco, a mascote da Lusoseg (lince-ibérico). */
export function LincoAvatar({ size = 'size-11', ring = true }: { size?: string; ring?: boolean }) {
  return <img src={asset('linco-avatar.webp')} alt="Linco" className={`${size} shrink-0 rounded-full object-cover ${ring ? 'shadow-[0_0_0_2px_#fff,0_0_0_4px_#3B5199]' : ''}`} />
}

export function LincoFull({ className = '' }: { className?: string }) {
  return <img src={asset('linco.webp')} alt="Linco, a mascote da Lusoseg" className={`object-cover ${className}`} />
}

type Tone = 'danger' | 'warn' | 'info' | 'ok'
interface Tip { icon: string; text: string; tone: Tone; action?: { label: string; to: string } }

const TIPS = [
  'Um WhatsApp no próprio dia do follow-up fecha mais negócios do que três chamadas na semana seguinte.',
  'Clientes com Acidentes de Trabalho costumam precisar também de Multirriscos Empresa. Vale a pena perguntar.',
  'Marque as folhas de férias logo que as recebe: o Linco avisa pela data de entrega de cada cliente.',
  'Antes de cada renovação, confirme o capital seguro e as viaturas da frota. Evita surpresas no sinistro.',
  'Use o olho na faixa azul para esconder os valores quando mostrar o ecrã a um cliente.',
  'Carregue em "/" em qualquer ecrã para procurar um cliente, NIF, apólice ou matrícula.',
]

const TONE: Record<Tone, string> = {
  danger: 'border-l-danger',
  warn: 'border-l-warn',
  info: 'border-l-accent',
  ok: 'border-l-ok',
}

function useAdvice(): Tip[] {
  const { profile } = useAuth()
  const { leads, claims, clients, policies, timesheets, profiles } = useData()
  return useMemo(() => {
    const isAdmin = profile?.role === 'admin'
    const tips: Tip[] = []
    const month = Number(todayISO().slice(5, 7))

    // Base vazia: guiar os primeiros passos.
    if (clients.length === 0 && leads.length === 0) {
      if (isAdmin && profiles.filter((p) => p.role === 'promoter').length === 0) {
        tips.push({ icon: '👥', text: 'Comece por adicionar a sua equipa de promotores.', tone: 'info', action: { label: 'Adicionar membro', to: '/equipa?novo=1' } })
      }
      tips.push({ icon: '🧾', text: 'Ainda não há clientes. Crie o primeiro e depois as apólices dele.', tone: 'info', action: { label: 'Novo cliente', to: '/clientes?novo=1' } })
      tips.push({ icon: '🎯', text: 'Tem um contacto novo? Registe-o como lead e marque a data de follow-up.', tone: 'info', action: { label: 'Nova lead', to: '/leads?nova=1' } })
      return tips
    }

    const r = bucketReminders(leads)
    if (r.overdue.length) tips.push({ icon: '⏰', text: `Tem ${r.overdue.length} ${r.overdue.length === 1 ? 'lembrete atrasado' : 'lembretes atrasados'}. Um WhatsApp rápido resolve.`, tone: 'danger', action: { label: 'Ver lembretes', to: '/lembretes' } })
    if (r.today.length) tips.push({ icon: '📌', text: `${r.today.length} ${r.today.length === 1 ? 'follow-up marcado' : 'follow-ups marcados'} para hoje.`, tone: 'warn', action: { label: 'Abrir', to: '/lembretes' } })

    if (isAdmin) {
      const c = claimsToCheck(claims).length
      if (c) tips.push({ icon: '🛟', text: `${c} ${c === 1 ? 'sinistro está' : 'sinistros estão'} há 3 dias sem novidades. Ligue à seguradora.`, tone: 'warn', action: { label: 'Verificar', to: '/sinistros' } })
    }

    // Folhas de Férias: alertas pela data de entrega de cada cliente.
    const f = feriasAlerts(clients, timesheets)
    if (f.overdue.length) tips.push({ icon: '🗓️', text: `${f.overdue.length} ${f.overdue.length === 1 ? 'folha de férias passou' : 'folhas de férias passaram'} da data de entrega.`, tone: 'danger', action: { label: 'Folhas de Férias', to: '/folhas-ferias' } })
    if (f.today.length) tips.push({ icon: '🗓️', text: `${f.today.length} ${f.today.length === 1 ? 'folha de férias tem' : 'folhas de férias têm'} entrega hoje.`, tone: 'warn', action: { label: 'Folhas de Férias', to: '/folhas-ferias' } })
    else if (f.next7.length) tips.push({ icon: '🗓️', text: `${f.next7.length} ${f.next7.length === 1 ? 'folha de férias a entregar' : 'folhas de férias a entregar'} nos próximos 7 dias.`, tone: 'info', action: { label: 'Folhas de Férias', to: '/folhas-ferias' } })

    const renew = policies.filter((p) => p.active && p.renewal_month === (month % 12) + 1).length
    if (renew) tips.push({ icon: '🔁', text: `${renew} ${renew === 1 ? 'apólice renova' : 'apólices renovam'} em ${MONTHS[month % 12].toLowerCase()}. Boa altura para rever coberturas.`, tone: 'info', action: { label: 'Ver clientes', to: '/clientes' } })

    const noFollow = leads.filter((l) => !l.follow_up_date && l.stage === 'novo').length
    if (noFollow) tips.push({ icon: '🎯', text: `${noFollow} ${noFollow === 1 ? 'lead em aberto não tem' : 'leads em aberto não têm'} data de follow-up.`, tone: 'warn', action: { label: 'Ver leads', to: '/leads' } })

    const waiting = leads.filter((l) => l.stage === 'fechado_aguardando').length
    if (waiting) tips.push({ icon: '📋', text: `${waiting} ${waiting === 1 ? 'venda aguarda' : 'vendas aguardam'} a lista da seguradora para confirmar.`, tone: 'info', action: { label: 'Ver leads', to: '/leads' } })

    if (tips.length === 0) tips.push({ icon: '✅', text: 'Está tudo em dia. Bom trabalho!', tone: 'ok' })
    return tips
  }, [profile, leads, claims, clients, policies, timesheets, profiles])
}

/** Linco flutuante no canto inferior direito: conselhos e alertas do dia. */
export function LincoAdvisor() {
  const { profile } = useAuth()
  const tips = useAdvice()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const alerts = tips.filter((t) => t.tone === 'danger' || t.tone === 'warn').length
  const tip = TIPS[Number(todayISO().slice(8, 10)) % TIPS.length]
  const hour = new Date().getHours()
  const hello = hour < 12 ? 'Bom dia' : hour < 20 ? 'Boa tarde' : 'Boa noite'

  // Abre sozinho uma vez por sessão quando há alertas.
  useEffect(() => {
    if (alerts > 0 && !sessionStorage.getItem('lusoseg:linco')) {
      sessionStorage.setItem('lusoseg:linco', '1')
      const t = setTimeout(() => setOpen(true), 900)
      return () => clearTimeout(t)
    }
  }, [alerts])

  return (
    <>
      {open && (
        <div role="dialog" aria-label="Conselhos do Linco" className="fixed bottom-24 right-3 z-50 grid max-h-[calc(100dvh-140px)] w-[min(400px,calc(100vw-24px))] gap-3 overflow-y-auto rounded-[22px] border-[1.5px] border-accent/30 bg-white p-4 shadow-[0_18px_50px_rgba(0,0,0,.18)] sm:right-5">
          <div className="flex items-center gap-3">
            <LincoAvatar size="size-12" />
            <div className="min-w-0 flex-1">
              <p className="font-bold">{hello}, {profile?.full_name.split(' ')[0]}!</p>
              <p className="text-xs text-graphite">Sou o Linco. Isto é o que importa hoje:</p>
            </div>
            <button className="circle-btn size-8" onClick={() => setOpen(false)} aria-label="Fechar"><X className="size-4" /></button>
          </div>
          <ul className="grid gap-2">
            {tips.map((t) => (
              <li key={t.text} className={`flex items-start gap-3 rounded-2xl border-l-4 bg-soft-2 px-3 py-2.5 text-sm ${TONE[t.tone]}`}>
                <span className="text-lg leading-none">{t.icon}</span>
                <div className="min-w-0 flex-1">
                  <p>{t.text}</p>
                  {t.action && (
                    <button className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-accent" onClick={() => { navigate(t.action!.to); setOpen(false) }}>
                      {t.action.label} <ArrowRight className="size-3" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="rounded-2xl bg-amber-50 px-3 py-2.5 text-sm">
            <p className="text-[11px] font-bold uppercase tracking-wider text-warn">Dica do dia</p>
            <p>{tip}</p>
          </div>
          <a href={whatsappLink(SUPPORT_WHATSAPP, 'Olá Impact Force, preciso de ajuda com o Lusoseg.')} target="_blank" rel="noreferrer" className="btn-ghost justify-center">
            <MessageCircle className="size-4 text-ok" /> Falar com o suporte Impact Force
          </a>
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label={`Linco: ${alerts} alertas`}
        className="fixed bottom-4 right-3 z-50 grid size-16 place-items-center rounded-full bg-white shadow-[0_8px_26px_rgba(0,0,0,.2)] transition hover:scale-105 sm:right-5"
      >
        <LincoAvatar size="size-14" />
        {alerts > 0 && (
          <span className="absolute -right-1 -top-1 grid h-6 min-w-6 place-items-center rounded-full border-2 border-white bg-warn px-1 text-xs font-extrabold text-white">{alerts}</span>
        )}
      </button>
    </>
  )
}
