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

export function App() {
  const { profile, loading } = useAuth()

  if (loading) {
    return <div className="flex h-full items-center justify-center font-brand text-2xl font-bold text-navy">Lusoseg</div>
  }
  if (!profile) return <Login />

  const isAdmin = profile.role === 'admin'
  return (
    <DataProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="clientes" element={<Clientes />} />
          <Route path="leads" element={<Leads />} />
          <Route path="lembretes" element={<Lembretes />} />
          <Route path="folha-ponto" element={<FolhaPonto />} />
          <Route path="sinistros" element={<Sinistros />} />
          {/* Rotas da Direção. A proteção real é o RLS; isto é apenas UX. */}
          {isAdmin && <Route path="equipa" element={<Equipa />} />}
          {isAdmin && <Route path="batimento" element={<Batimento />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </DataProvider>
  )
}
