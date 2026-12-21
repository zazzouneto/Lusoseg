import { useMemo, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { ArrowLeft, Building2, Eye, EyeOff, LogOut, Plus } from 'lucide-react'
import { GlobalSearch } from './GlobalSearch'
import { LincoAdvisor } from './Linco'
import { getMode } from '@/data/local'
import { useAuth } from '@/lib/auth'
import { isDemo } from '@/lib/supabase'
import { usePrivacy, Money } from '@/lib/privacy'
import { bucketReminders } from '@/lib/reminders'
import { useData } from '@/data/store'
import { SupportWhatsAppButton } from './WhatsAppButton'
import { useToast } from './Toast'
import { ChangePasswordButton } from './Password'
import { errMsg } from '@/lib/errors'

const NAV = [
  { to: '/', label: 'Visão geral', end: true },
  { to: '/clientes', label: 'Clientes' },
  { to: '/leads', label: 'Leads' },
  { to: '/lembretes', label: 'Lembretes' },
  { to: '/folhas-ferias', label: 'Folhas de Férias' },
  { to: '/sinistros', label: 'Sinistros' },
  { to: '/equipa', label: 'Equipa', adminOnly: true },
  { to: '/relatorios-comissao', label: 'Relatórios de Comissão', adminOnly: true },
  { to: '/impact-force', label: 'Impact Force', platformOnly: true },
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
      pipeline: leads.filter((l) => l.stage === 'novo').reduce((a, l) => a + l.estimated_premium, 0),
      today: r.today.length,
      overdue: r.overdue.length,
    }
  }, [policies, leads])

  const Stat = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <div className="min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/70">{label}</p>
      <p className="truncate text-lg font-extrabold sm:text-xl">{children}</p>
    </div>
  )

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card bg-gradient-to-r from-navy to-accent px-4 py-3 text-white shadow-hero sm:px-5">
      <Stat label="Carteira anual"><Money v={s.volume} /></Stat>
      <Stat label="Pipeline de leads"><Money v={s.pipeline} /></Stat>
      <Stat label="Lembretes hoje">
        {s.today}
        {s.overdue > 0 && <span className="ml-2 align-middle text-sm font-semibold text-red-200">+{s.overdue} atrasados</span>}
      </Stat>
      <div className="ml-auto flex items-center gap-3">
        <button onClick={toggle} aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'} title={hidden ? 'Mostrar valores' : 'Ocultar valores'} className="grid size-9 place-items-center rounded-full border-[1.5px] border-white/50 hover:bg-white/10">
          {hidden ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
        </button>
        <button onClick={() => navigate('/leads?nova=1')} className="btn bg-white px-3.5 py-1.5 text-navy hover:bg-soft-2">
          <Plus className="size-4" /> Lead
        </button>
      </div>
    </div>
  )
}

/** Administrador do sistema: lembra que mediadora está aberta e volta ao painel. */
function TenantBar() {
  const { openTenant } = useAuth()
  const { tenant } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <div className="mb-3 flex items-center gap-2 rounded-2xl bg-[#FBEFE3] px-3 py-2 text-sm text-warn">
      <Building2 className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 truncate">
        Está em <strong>{tenant?.name ?? '…'}</strong> como administrador
      </p>
      <button
        type="button"
        className="inline-flex shrink-0 items-center gap-1 font-bold"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await openTenant(null)
          } catch (e) {
            toast(errMsg(e, 'Erro ao voltar ao painel.'), 'error')
            setBusy(false)
          }
        }}
      >
        <ArrowLeft className="size-4" /> Voltar ao painel
      </button>
    </div>
  )
}

export function Layout() {
  const { profile, signOut, isPlatformAdmin, viewingTenant } = useAuth()
  const navigate = useNavigate()
  const nav = NAV.filter((n) => (!n.adminOnly || profile?.role === 'admin') && (!n.platformOnly || (isPlatformAdmin && !viewingTenant)))

  return (
    <div className="min-h-full">
      <div className="mx-auto w-full max-w-7xl px-3 pb-28 sm:px-5">
        <header className="sticky top-0 z-30 -mx-3 bg-soft/90 px-3 pb-2 pt-3 backdrop-blur sm:-mx-5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <Logo size="size-9" />
            <Wordmark className="text-lg" />
            <span className="hidden rounded-full bg-soft-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent sm:inline">
              {viewingTenant ? 'Administrador' : profile?.role === 'admin' ? 'Direção' : 'Promotor'}
            </span>
            {isDemo && (
              <span className="rounded-full bg-[#FBEFE3] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-warn" title="Modo demonstração: dados guardados só neste aparelho">
                {getMode() === 'zero' ? 'Demo · do zero' : 'Demo'}
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              <GlobalSearch />
              <button className="btn-primary px-3.5 py-2" onClick={() => navigate('/clientes?novo=1')}>
                <Plus className="size-4" /> <span className="hidden sm:inline">Cliente</span>
              </button>
              {!isDemo && <ChangePasswordButton />}
              <button className="circle-btn" onClick={() => void signOut()} title={`Sair (${profile?.full_name})`} aria-label="Terminar sessão">
                <LogOut className="size-4" />
              </button>
            </div>
          </div>

          <nav className="no-scrollbar -mx-1 mt-2 flex gap-1 overflow-x-auto px-1">
            {nav.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${isActive ? 'bg-navy text-white' : 'text-graphite hover:bg-white hover:text-navy'}`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </header>

        <div className="pt-2">
          {viewingTenant && <TenantBar />}
          <Hero />
        </div>

        <main>
          <Outlet />
        </main>
      </div>

      <SupportWhatsAppButton />
      <LincoAdvisor />
    </div>
  )
}
