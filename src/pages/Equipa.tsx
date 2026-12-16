import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, UserPlus } from 'lucide-react'
import { useData } from '@/data/store'
import { isDemo } from '@/lib/supabase'
import { Modal } from '@/components/Modal'
import { Money } from '@/lib/privacy'
import { demoTenant } from '@/data/demo'
import { Avatar, Badge, Empty, Field, PageHeader, Panel, ProgressBar } from '@/components/ui'
import { useToast } from '@/components/Toast'

/** Gestão de promotores (apenas Direção). Convites de novos utilizadores: ver README (Edge Function). */
export function Equipa() {
  const { profiles, clients, policies, leads, setProfileActive } = useData()
  const toast = useToast()
  const [adding, setAdding] = useState(false)
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (params.get('novo')) {
      setAdding(true)
      setParams({}, { replace: true })
    }
  }, [params, setParams])
  const promoters = profiles.filter((p) => p.role === 'promoter')
  const active = promoters.filter((p) => p.active).length
  const limit = demoTenant.max_promoters // TODO: ler de tenants.max_promoters quando ligado ao Supabase

  const volumeOf = (id: string) => {
    const ids = new Set(clients.filter((c) => c.promoter_id === id).map((c) => c.id))
    return policies.filter((p) => ids.has(p.client_id) && p.active).reduce((s, p) => s + p.annual_premium, 0)
  }
  const rows = promoters.map((p) => ({ p, volume: volumeOf(p.id) }))
  const max = Math.max(1, ...rows.map((r) => r.volume))

  return (
    <>
      <PageHeader
        title="Equipa de Promotores"
        subtitle={`${active} de ${limit} promotores ativos`}
        actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus className="size-4" /> Membro</button>}
      />
      <Panel title="Promotores" hint="toque em Ativar/Desativar para gerir o acesso">
        <div className="mb-4">
          <ProgressBar pct={Math.round((active / limit) * 100)} tone="bg-accent" />
          <p className="mt-1 text-xs text-graphite">Lugares usados no plano contratado</p>
        </div>
        {rows.length === 0 && (
          <Empty>
            Ainda não há promotores.{' '}
            <button className="font-semibold text-accent" onClick={() => setAdding(true)}>Adicionar o primeiro</button>
          </Empty>
        )}
        <ul className="divide-y divide-line">
          {rows.map(({ p, volume }) => (
            <li key={p.id} className={`grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 py-3 sm:grid-cols-[44px_minmax(0,1fr)_160px_90px_auto] ${p.active ? '' : 'opacity-60'}`}>
              <Avatar name={p.full_name} />
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate font-semibold">
                  {p.full_name}
                  {p.active ? <Badge className="bg-emerald-50 text-ok">Ativo</Badge> : <Badge className="bg-slate-100 text-graphite">Inativo</Badge>}
                </p>
                <p className="text-xs text-graphite">
                  {clients.filter((c) => c.promoter_id === p.id).length} clientes · {leads.filter((l) => l.promoter_id === p.id).length} leads
                </p>
              </div>
              <div className="hidden sm:block"><ProgressBar pct={Math.round((volume / max) * 100)} tone="bg-accent" /></div>
              <Money v={volume} className="hidden text-right text-sm font-bold sm:block" />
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
            </li>
          ))}
        </ul>
      </Panel>
      {adding && <AddMember onClose={() => setAdding(false)} />}
    </>
  )
}

function AddMember({ onClose }: { onClose: () => void }) {
  const { addMember } = useData()
  const toast = useToast()
  const [f, setF] = useState({ full_name: '', email: '', phone: '', role: 'promoter' as 'admin' | 'promoter' })
  const [busy, setBusy] = useState(false)
  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)

  async function save() {
    setBusy(true)
    try {
      await addMember({ full_name: f.full_name.trim(), email: f.email.trim(), phone: f.phone || null, role: f.role })
      toast(isDemo ? `${f.full_name.trim()} entrou na equipa.` : `Convite enviado para ${f.email.trim()}.`)
      onClose()
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Erro ao adicionar.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      title="Novo membro da equipa"
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy || !f.full_name.trim() || !emailOk} onClick={() => void save()}>
            <UserPlus className="size-4" /> {isDemo ? 'Adicionar' : 'Enviar convite'}
          </button>
        </>
      }
    >
      <Field label="Nome completo"><input className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Telemóvel"><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <Field label="Papel">
        <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as 'admin' | 'promoter' })}>
          <option value="promoter">Promotor (vê só os seus dados)</option>
          <option value="admin">Direção (vê toda a mediadora)</option>
        </select>
      </Field>
      <p className="text-xs text-graphite">
        {isDemo
          ? 'Na demonstração o membro fica logo disponível no ecrã de login.'
          : 'A pessoa recebe um email para definir a palavra-passe e entrar.'}
      </p>
    </Modal>
  )
}
