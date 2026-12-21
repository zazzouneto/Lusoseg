import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { DataProvider } from '@/data/store'
import { Layout } from '@/components/Layout'
import { Login } from '@/pages/Login'
import { Dashboard } from '@/pages/Dashboard'
import { Clientes } from '@/pages/Clientes'
import { Leads } from '@/pages/Leads'
import { Lembretes } from '@/pages/Lembretes'
import { FolhaPonto } from '@/pages/FolhaPonto'
import { Equipa } from '@/pages/Equipa'
import { Batimento } from '@/pages/Batimento'
import { Sinistros } from '@/pages/Sinistros'
import { Plataforma, PlataformaStandalone } from '@/pages/Plataforma'

export function App() {
  const { profile, loading, session, isPlatformAdmin, viewingTenant } = useAuth()

  if (loading) {
    return <div className="flex h-full items-center justify-center font-brand text-2xl font-bold text-navy">Lusoseg</div>
  }
  // Dono da plataforma sem mediadora própria: só o painel Impact Force.
  if (!profile && session && isPlatformAdmin) return <PlataformaStandalone />
  if (!profile) return <Login />

  const isAdmin = profile.role === 'admin'
  return (
    <DataProvider key={profile.tenant_id}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="leads" element={<Leads />} />
          <Route path="lembretes" element={<Lembretes />} />
          <Route path="folhas-ferias" element={<FolhaPonto />} />
          <Route path="folha-ponto" element={<Navigate to="/folhas-ferias" replace />} />
          <Route path="sinistros" element={<Sinistros />} />
          {/* Rotas da Direção. A proteção real é o RLS; isto é apenas UX. */}
          {isAdmin && <Route path="equipa" element={<Equipa />} />}
          {isAdmin && <Route path="relatorios-comissao" element={<Batimento />} />}
          {isAdmin && <Route path="batimento" element={<Navigate to="/relatorios-comissao" replace />} />}
          {/* Painel Impact Force: só o dono da plataforma (protegido também na BD). */}
          {isPlatformAdmin && !viewingTenant && <Route path="impact-force" element={<Plataforma />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </DataProvider>
  )
}
