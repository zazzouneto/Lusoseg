import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Clock, Copy, Plus, UserPlus, X } from 'lucide-react'
import { useData } from '@/data/store'
import { APP_URL, isDemo } from '@/lib/supabase'
import { whatsappLink } from '@/lib/format'
import { Modal } from '@/components/Modal'
import { Money } from '@/lib/privacy'
import { Avatar, Badge, Empty, Field, PageHeader, Panel, ProgressBar } from '@/components/ui'
import { useToast } from '@/components/Toast'

/** Gestão de promotores (apenas Direção). Em Supabase, novos membros entram por convite (pending_members). */
export function Equipa() {
  const { profiles, clients, policies, leads, setProfileActive, tenant, pendingMembers, cancelInvite } = useData()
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
  const pendingPromoters = pendingMembers.filter((m) => m.role === 'promoter').length
  const active = promoters.filter((p) => p.active).length
  const used = active + pendingPromoters
  const limit = tenant?.max_promoters ?? 30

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
        subtitle={`${active} de ${limit} promotores ativos${pendingPromoters ? ` · ${pendingPromoters} convite(s) pendente(s)` : ''}`}
        actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus className="size-4" /> Membro</button>}
      />
      <Panel title="Promotores" hint="toque em Ativar/Desativar para gerir o acesso">
        <div className="mb-4">
          <ProgressBar pct={Math.round((used / limit) * 100)} tone="bg-accent" />
          <p className="mt-1 text-xs text-graphite">{used} de {limit} lugares usados no plano contratado{tenant ? ` · ${tenant.name}` : ''}</p>
        </div>
        {pendingMembers.length > 0 && (
          <ul className="mb-2 divide-y divide-line rounded-2xl bg-soft-2 px-3">
            {pendingMembers.map((m) => (
              <li key={m.id} className="grid grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 py-3">
                <span className="grid size-11 place-items-center rounded-full bg-white text-warn"><Clock className="size-5" /></span>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 truncate font-semibold">
                    {m.full_name}
                    <Badge className="bg-amber-50 text-warn">Convite pendente</Badge>
                  </p>
                  <p className="truncate text-xs text-graphite">{m.email} · {m.role === 'admin' ? 'Direção' : 'Promotor'}</p>
                </div>
                <div className="flex items-center gap-1">
                  <InviteShare name={m.full_name} email={m.email} phone={m.phone} />
                  <button
                    className="circle-btn text-danger"
                    title="Cancelar convite"
                    aria-label="Cancelar convite"
                    onClick={async () => {
                      try {
                        await cancelInvite(m.id)
                        toast('Convite cancelado.')
                      } catch (e) {
                        toast(e instanceof Error ? e.message : 'Erro ao cancelar.', 'error')
                      }
                    }}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {rows.length === 0 && pendingMembers.length === 0 && (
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

function inviteText(name: string, email: string) {
  return `Olá ${name.split(' ')[0]}! Foi convidado para a Lusoseg. Abra ${APP_URL}, toque em "Fui convidado" e crie a conta com o email ${email}.`
}

function InviteShare({ name, email, phone }: { name: string; email: string; phone: string | null }) {
  const toast = useToast()
  const text = inviteText(name, email)
  return phone ? (
    <a className="circle-btn bg-emerald-50 text-ok" href={whatsappLink(phone, text)} target="_blank" rel="noreferrer" title="Enviar convite por WhatsApp" aria-label="Enviar convite por WhatsApp">
      <svg viewBox="0 0 24 24" className="size-4 fill-current" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-3.3-.8-2.8-1.1-4.5-3.9-4.7-4.1-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z"/></svg>
    </a>
  ) : (
    <button
      className="circle-btn"
      title="Copiar mensagem de convite"
      aria-label="Copiar mensagem de convite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          toast('Mensagem de convite copiada.')
        } catch {
          toast('Não foi possível copiar.', 'error')
        }
      }}
    >
      <Copy className="size-4" />
    </button>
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
      toast(isDemo ? `${f.full_name.trim()} entrou na equipa.` : `Convite criado: ${f.full_name.trim()} cria a conta com ${f.email.trim()}.`)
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
            <UserPlus className="size-4" /> {isDemo ? 'Adicionar' : 'Criar convite'}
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
          : 'Fica um convite pendente. A pessoa abre a Lusoseg, toca em "Fui convidado" e cria a conta com este email; entra logo na sua mediadora. Pode enviar-lhe a mensagem por WhatsApp a partir da lista.'}
      </p>
    </Modal>
  )
}
