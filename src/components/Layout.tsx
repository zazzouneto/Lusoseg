import { useMemo } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Eye, EyeOff, LogOut, Plus } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isDemo } from '@/lib/supabase'
import { usePrivacy, Money } from '@/lib/privacy'
import { bucketReminders } from '@/lib/reminders'
import { useData } from '@/data/store'
import { demoProfiles } from '@/data/demo'
import { SupportWhatsAppButton } from './WhatsAppButton'
import { WelcomeScreen } from './Linco'

const NAV = [
  { to: '/', label: 'Visão geral', end: true },
  { to: '/clientes', label: 'Clientes' },
  { to: '/leads', label: 'Leads' },
  { to: '/lembretes', label: 'Lembretes' },
  { to: '/folha-ponto', label: 'Folha de Ponto' },
  { to: '/sinistros', label: 'Sinistros' },
  { to: '/equipa', label: 'Equipa', adminOnly: true },
  { to: '/batimento', label: 'Batimento', adminOnly: true, roadmap: true },
]

export function Wordmark({ className = '', light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={`font-brand font-bold tracking-tight ${className}`}>
      <span className={light ? 'text-white' : 'text-navy'}>Luso</span>
      <span className={light ? 'text-white/75' : 'text-accent'}>seg</span>
    </span>
  )
}

export function Logo({ size = 'size-10' }: { size?: string }) {
  return <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className={`${size} rounded-full shadow-[0_0_0_2px_#fff,0_0_0_4px_#3B5199]`} />
}

/** Faixa de destaque (gradiente) com os números que importam, o olho e a ação principal. */
function Hero() {
  const { policies, leads } = useData()
  const { hidden, toggle } = usePrivacy()
  const navigate = useNavigate()
  const s = useMemo(() => {
    const r = bucketReminders(leads)
    return {
      volume: policies.filter((p) => p.active).reduce((a, p) => a + p.annual_premium, 0),
      pipeline: leads.filter((l) => ['novo', 'em_cotacao', 'proposta_enviada'].includes(l.stage)).reduce((a, l) => a + l.estimated_premium, 0),
      today: r.today.length,
      overdue: r.overdue.length,
    }
  }, [policies, leads])

  const Stat = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="min-w-0">
      <p className="text-[11px] font-bold uppercase tracking-wider text-white/70">{label}</p>
      <p className="truncate text-xl font-extrabold sm:text-2xl">{children}</p>
    </div>
  )

  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-card bg-gradient-to-r from-navy to-accent px-5 py-4 text-white shadow-hero sm:px-6">
      <Stat label="Carteira anual"><Money v={s.volume} /></Stat>
      <Stat label="Pipeline de leads"><Money v={s.pipeline} /></Stat>
      <Stat label="Lembretes hoje">
        {s.today}
        {s.overdue > 0 && <span className="ml-2 align-middle text-sm font-semibold text-red-200">+{s.overdue} atrasados</span>}
      </Stat>
      <div className="ml-auto flex items-center gap-3">
        <button onClick={toggle} aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'} title={hidden ? 'Mostrar valores' : 'Ocultar valores'} className="grid size-10 place-items-center rounded-full border-[1.5px] border-white/50 hover:bg-white/10">
          {hidden ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
        <button onClick={() => navigate('/leads?nova=1')} className="btn bg-white text-navy hover:bg-soft-2">
          <Plus className="size-4" /> Lead
        </button>
      </div>
    </div>
  )
}

export function Layout() {
  const { profile, signOut, demoSwitch } = useAuth()
  const navigate = useNavigate()
  const nav = NAV.filter((n) => !n.adminOnly || profile?.role === 'admin')

  return (
    <div className="min-h-full">
      {isDemo && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 bg-[#FBEFE3] px-4 py-2.5 text-center text-sm">
          <span>👀 Está a ver uma <strong>demonstração</strong> com dados de exemplo — ver como:</span>
          <select className="pill-select py-1.5" value={profile?.id} onChange={(e) => demoSwitch(e.target.value)}>
            {demoProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name} ({p.role === 'admin' ? 'Direção' : 'Promotor'})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mx-auto w-full max-w-7xl px-3 pb-28 sm:px-6">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 lg:flex-nowrap">
          <div className="flex items-center gap-2.5">
            <Logo />
            <Wordmark className="text-xl" />
            <span className="hidden rounded-full bg-soft-2 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-accent xl:inline">
              {profile?.role === 'admin' ? 'Direção' : 'Promotor'}
            </span>
          </div>

          <nav className="no-scrollbar order-3 flex basis-full gap-1 overflow-x-auto lg:order-none lg:min-w-0 lg:flex-1 lg:basis-auto">
            {nav.map(({ to, label, end, roadmap }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2 text-[15px] font-semibold transition ${isActive ? 'bg-navy text-white' : 'text-graphite hover:text-navy'}`
                }
              >
                {label}
                {roadmap && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-warn">F2</span>}
              </NavLink>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <button className="btn-primary" onClick={() => navigate('/clientes?novo=1')}>
              <Plus className="size-4" /> Cliente
            </button>
            {!isDemo && (
              <button className="btn-ghost" onClick={() => void signOut()} title="Terminar sessão">
                <LogOut className="size-4" /> <span className="hidden sm:inline">Sair</span>
              </button>
            )}
          </div>
        </header>

        <Hero />

        <main>
          <Outlet />
        </main>
      </div>

      <SupportWhatsAppButton />
      <WelcomeScreen />
    </div>
  )
}
