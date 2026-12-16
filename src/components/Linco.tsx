import { useMemo, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { useData } from '@/data/store'
import { bucketReminders } from '@/lib/reminders'
import { claimsToCheck } from '@/pages/Sinistros'
import { currentPeriod } from '@/lib/format'
import { Wordmark } from './Layout'

const asset = (f: string) => `${import.meta.env.BASE_URL}${f}`

/** Linco, a mascote da Lusoseg (lince-ibérico). */
export function LincoAvatar({ size = 'size-11' }: { size?: string }) {
  return <img src={asset('linco-avatar.webp')} alt="Linco" className={`${size} shrink-0 rounded-full object-cover shadow-[0_0_0_2px_#fff,0_0_0_4px_#3B5199]`} />
}

export function LincoFull({ className = '' }: { className?: string }) {
  return <img src={asset('linco.webp')} alt="Linco, a mascote da Lusoseg" className={`object-contain ${className}`} />
}

const KEY = 'lusoseg:boas-vindas'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite'
}

/** Ecrã inicial: aparece uma vez por sessão, com o Linco e o resumo do dia. */
export function WelcomeScreen() {
  const { profile } = useAuth()
  const { leads, claims, clients, timesheets, loading } = useData()
  const [open, setOpen] = useState(() => sessionStorage.getItem(KEY) !== '1')

  const summary = useMemo(() => {
    const r = bucketReminders(leads)
    const period = currentPeriod()
    const tsPending = clients.filter((c) => c.requires_timesheet).length - timesheets.filter((t) => t.period === period && t.status === 'realizada').length
    const items = [
      { n: r.overdue.length, text: r.overdue.length === 1 ? 'lembrete atrasado' : 'lembretes atrasados', tone: 'text-red-200' },
      { n: r.today.length, text: r.today.length === 1 ? 'lembrete para hoje' : 'lembretes para hoje', tone: 'text-amber-200' },
      { n: Math.max(0, tsPending), text: 'folhas de ponto por confirmar', tone: 'text-white' },
    ]
    if (profile?.role === 'admin') items.push({ n: claimsToCheck(claims).length, text: 'sinistros para verificar', tone: 'text-amber-200' })
    return items
  }, [leads, claims, clients, timesheets, profile])

  if (!open || !profile || loading) return null
  const close = () => {
    sessionStorage.setItem(KEY, '1')
    setOpen(false)
  }

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-gradient-to-br from-navy via-navy to-accent text-white" role="dialog" aria-label="Boas-vindas">
      <div className="mx-auto flex min-h-full max-w-5xl flex-col items-center justify-center gap-6 px-6 py-10 md:flex-row md:gap-12">
        <LincoFull className="h-[38dvh] rounded-[28px] shadow-[0_20px_50px_rgba(0,0,0,.4)] md:h-[70dvh]" />
        <div className="max-w-md text-center md:text-left">
          <Wordmark light className="text-2xl" />
          <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-4xl">
            {greeting()}, {profile.full_name.split(' ')[0]}!<br />
            <span className="text-white/80">Eu sou o Linco.</span>
          </h1>
          <p className="mt-3 text-white/75">Estou de olho na carteira por si. Hoje temos:</p>
          <ul className="mt-4 space-y-2">
            {summary.map((s) => (
              <li key={s.text} className="flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-2.5 backdrop-blur">
                <span className={`text-2xl font-extrabold ${s.n ? s.tone : 'text-white/50'}`}>{s.n}</span>
                <span className="text-sm">{s.text}</span>
              </li>
            ))}
          </ul>
          <button onClick={close} className="btn mt-6 bg-white px-6 py-3 text-base text-navy hover:bg-soft-2" autoFocus>
            Vamos lá <ArrowRight className="size-5" />
          </button>
        </div>
      </div>
    </div>
  )
}
