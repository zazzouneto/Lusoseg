import { useData } from '@/data/store'
import { formatEUR } from '@/lib/format'
import { demoTenant } from '@/data/demo'
import { Badge, PageHeader } from '@/components/ui'
import { useToast } from '@/components/Toast'

/** Gestão de promotores (apenas Direção). Convites de novos utilizadores: ver README (Edge Function). */
export function Equipa() {
  const { profiles, clients, policies, leads, setProfileActive } = useData()
  const toast = useToast()
  const promoters = profiles.filter((p) => p.role === 'promoter')
  const active = promoters.filter((p) => p.active).length
  const limit = demoTenant.max_promoters // TODO: ler de tenants.max_promoters quando ligado ao Supabase

  const volumeOf = (id: string) => {
    const ids = new Set(clients.filter((c) => c.promoter_id === id).map((c) => c.id))
    return policies.filter((p) => ids.has(p.client_id) && p.active).reduce((s, p) => s + p.annual_premium, 0)
  }

  return (
    <>
      <PageHeader title="Equipa de Promotores" subtitle={`${active} de ${limit} promotores ativos`} />
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-soft text-left text-xs uppercase text-graphite">
            <tr><th className="px-4 py-3">Promotor</th><th className="px-4">Clientes</th><th className="px-4">Leads</th><th className="px-4 text-right">Carteira</th><th className="px-4">Estado</th><th className="px-4" /></tr>
          </thead>
          <tbody>
            {promoters.map((p) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="px-4 py-3 font-medium">{p.full_name}</td>
                <td className="px-4">{clients.filter((c) => c.promoter_id === p.id).length}</td>
                <td className="px-4">{leads.filter((l) => l.promoter_id === p.id).length}</td>
                <td className="px-4 text-right font-semibold">{formatEUR(volumeOf(p.id))}</td>
                <td className="px-4">{p.active ? <Badge className="bg-emerald-50 text-ok">Ativo</Badge> : <Badge className="bg-slate-100 text-graphite">Inativo</Badge>}</td>
                <td className="px-4 py-2 text-right">
                  <button
                    className="btn-ghost px-3 py-1.5"
                    onClick={async () => {
                      try {
                        await setProfileActive(p.id, !p.active)
                        toast(p.active ? `${p.full_name} desativado.` : `${p.full_name} ativado.`)
                      } catch (e) {
                        toast(e instanceof Error ? e.message : 'Erro ao atualizar.', 'error')
                      }
                    }}
                  >
                    {p.active ? 'Desativar' : 'Ativar'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
