import { NavLink, Outlet } from 'react-router-dom'
import { BellRing, ClipboardCheck, FileSpreadsheet, LayoutDashboard, LogOut, Target, Users, UserCog } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isDemo } from '@/lib/supabase'
import { demoProfiles } from '@/data/demo'
import { SupportWhatsAppButton } from './WhatsAppButton'

const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/leads', label: 'Leads', icon: Target },
  { to: '/lembretes', label: 'Lembretes', icon: BellRing },
  { to: '/folha-ponto', label: 'Folha de Ponto', icon: ClipboardCheck },
  { to: '/equipa', label: 'Equipa', icon: UserCog, adminOnly: true },
  { to: '/batimento', label: 'Batimento', icon: FileSpreadsheet, adminOnly: true, roadmap: true },
]

export function Wordmark({ className = '' }: { className?: string }) {
  return <span className={`font-brand font-bold tracking-tight ${className}`}>Lusoseg</span>
}

export function Layout() {
  const { profile, signOut, demoSwitch } = useAuth()
  const nav = NAV.filter((n) => !n.adminOnly || profile?.role === 'admin')

  return (
    <div className="flex min-h-full">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-navy text-white lg:flex">
        <div className="px-6 py-6">
          <Wordmark className="text-2xl" />
          <p className="mt-1 text-xs text-white/60">More Segurgal</p>
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {nav.map(({ to, label, icon: Icon, end, roadmap }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-accent text-white' : 'text-white/75 hover:bg-navy-hover hover:text-white'}`
              }
            >
              <Icon className="size-5" />
              <span className="flex-1">{label}</span>
              {roadmap && <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold uppercase">Fase 2</span>}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4 text-sm">
          <p className="font-semibold">{profile?.full_name}</p>
          <p className="text-xs text-white/60">{profile?.role === 'admin' ? 'Direção Geral' : 'Promotor'}</p>
          {!isDemo && (
            <button onClick={() => void signOut()} className="mt-3 flex items-center gap-2 text-xs text-white/70 hover:text-white">
              <LogOut className="size-4" /> Terminar sessão
            </button>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topo (mobile) */}
        <header className="sticky top-0 z-30 flex items-center justify-between bg-navy px-4 py-3 text-white lg:hidden">
          <Wordmark className="text-xl" />
          <span className="text-xs text-white/70">{profile?.full_name}</span>
        </header>

        {isDemo && (
          <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-warn">
            <strong>Modo demo</strong> (sem Supabase) — ver como:
            <select className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-navy" value={profile?.id} onChange={(e) => demoSwitch(e.target.value)}>
              {demoProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({p.role === 'admin' ? 'Direção' : 'Promotor'})
                </option>
              ))}
            </select>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Navegação inferior (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {nav.filter((n) => !n.roadmap).slice(0, 5).map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => `flex flex-1 flex-col items-center gap-1 py-2 text-[11px] font-medium ${isActive ? 'text-accent' : 'text-graphite'}`}
          >
            <Icon className="size-5" />
            {label.split(' ')[0]}
          </NavLink>
        ))}
      </nav>

      <SupportWhatsAppButton />
    </div>
  )
}
