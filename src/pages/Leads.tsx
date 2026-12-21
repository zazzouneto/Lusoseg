import { errMsg } from '@/lib/errors'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { LayoutGrid, List, Plus } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { formatDate } from '@/lib/format'
import { Money } from '@/lib/privacy'
import { LEAD_STAGES, LINES, type Lead, type LeadStage } from '@/lib/types'
import { Avatar, Badge, Empty, Field, PageHeader, Segmented } from '@/components/ui'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'

const stageOf = (s: LeadStage) => LEAD_STAGES.find((x) => x.id === s)!

export function Leads() {
  const { profile } = useAuth()
  const { leads, updateLead } = useData()
  const { promoterName, insurerName } = useLookups()
  const toast = useToast()
  const isAdmin = profile?.role === 'admin'
  const [view, setView] = useState<'kanban' | 'lista'>('kanban')
  const [editing, setEditing] = useState<Partial<Lead> | null>(null)
  const [params, setParams] = useSearchParams()
  // Atalho "+ Lead" da faixa de destaque (/leads?nova=1).
  useEffect(() => {
    if (params.get('nova')) {
      setEditing({ stage: 'novo' })
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const byStage = useMemo(() => {
    const m = new Map<LeadStage, Lead[]>(LEAD_STAGES.map((s) => [s.id, []]))
    for (const l of leads) m.get(l.stage)!.push(l)
    return m
  }, [leads])

  async function move(lead: Lead, stage: LeadStage) {
    try {
      await updateLead(lead.id, { stage })
      toast(`${lead.name} → ${stageOf(stage).label}`)
    } catch (e) {
      toast(errMsg(e, 'Erro ao atualizar lead.'), 'error')
    }
  }

  return (
    <>
      <PageHeader
        title="Leads"
        subtitle={<>{leads.length} leads · pipeline <Money v={leads.filter((l) => l.stage === 'novo').reduce((s, l) => s + l.estimated_premium, 0)} className="font-bold text-navy" /></>}
        actions={
          <>
            <Segmented
              value={view}
              onChange={setView}
              options={[
                { id: 'kanban', label: <><LayoutGrid className="size-4" /> Quadro</> },
                { id: 'lista', label: <><List className="size-4" /> Lista</> },
              ]}
            />
            <button className="btn-primary" onClick={() => setEditing({ stage: 'novo' })}><Plus className="size-4" /> Nova lead</button>
          </>
        }
      />

      {leads.length === 0 ? (
        <Empty>Ainda não há leads. Registe a primeira.</Empty>
      ) : view === 'kanban' ? (
        <div className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-4">
          {LEAD_STAGES.map((s) => (
            <div
              key={s.id}
              className="w-72 shrink-0 snap-start rounded-card bg-soft-2 p-3"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const lead = leads.find((l) => l.id === e.dataTransfer.getData('text/plain'))
                if (lead && lead.stage !== s.id) void move(lead, s.id)
              }}
            >
              <div className="mb-3 flex items-center justify-between px-1">
                <Badge className={s.tone}>{s.label}</Badge>
                <span className="text-xs font-semibold text-graphite">{byStage.get(s.id)!.length}</span>
              </div>
              <div className="space-y-2">
                {byStage.get(s.id)!.map((l) => (
                  <article
                    key={l.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', l.id)}
                    className="card cursor-grab p-3.5 active:cursor-grabbing"
                    onClick={() => setEditing(l)}
                  >
                    <p className="font-semibold">{l.name}</p>
                    <p className="text-xs text-graphite">{l.line ?? '—'} · {insurerName(l.target_insurer_id)}</p>
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <Money v={l.estimated_premium} className="font-bold" />
                      {l.follow_up_date && <span className="text-graphite">{formatDate(l.follow_up_date)}</span>}
                    </div>
                    {isAdmin && <p className="mt-1 text-xs text-accent">{promoterName(l.promoter_id)}</p>}
                    {/* Mobile: mudar etapa sem drag & drop */}
                    <select
                      className="mt-2 w-full rounded-full border border-line px-3 py-1 text-xs lg:hidden"
                      value={l.stage}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => void move(l, e.target.value as LeadStage)}
                    >
                      {LEAD_STAGES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                  </article>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-graphite">
              <tr>
                <th className="px-4 py-2.5">Nome</th><th className="px-4">Ramo</th><th className="px-4">Etapa</th>
                {isAdmin && <th className="px-4">Promotor</th>}
                <th className="px-4">Follow-up</th><th className="px-4 text-right">Prémio est.</th><th className="px-4" />
              </tr>
            </thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} className="cursor-pointer border-t border-line hover:bg-soft/60" onClick={() => setEditing(l)}>
                  <td className="px-4 py-3 font-medium"><span className="flex items-center gap-3"><Avatar name={l.name} size="size-9" />{l.name}</span></td>
                  <td className="px-4">{l.line ?? '—'}</td>
                  <td className="px-4"><Badge className={stageOf(l.stage).tone}>{stageOf(l.stage).label}</Badge></td>
                  {isAdmin && <td className="px-4">{promoterName(l.promoter_id)}</td>}
                  <td className="px-4">{l.follow_up_date ? formatDate(l.follow_up_date) : '—'}</td>
                  <td className="px-4 text-right font-semibold"><Money v={l.estimated_premium} /></td>
                  <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}><WhatsAppAction round phone={l.whatsapp} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editing && <LeadModal lead={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function LeadModal({ lead, onClose }: { lead: Partial<Lead>; onClose: () => void }) {
  const { profile } = useAuth()
  const { insurers, profiles, clients, saveLead } = useData()
  const toast = useToast()
  const [f, setF] = useState<Partial<Lead>>(lead)
  const set = (patch: Partial<Lead>) => setF((x) => ({ ...x, ...patch }))
  const isAdmin = profile?.role === 'admin'
  const sameNif = f.nif?.length === 9 ? clients.find((c) => c.nif === f.nif) : undefined

  async function save() {
    if (!f.name?.trim()) return
    if (f.nif && !/^\d{9}$/.test(f.nif)) return toast('O NIF tem 9 dígitos.', 'warn')
    try {
      await saveLead({ ...f, name: f.name.trim() })
      toast(lead.id ? 'Lead atualizada.' : 'Lead registada.')
      onClose()
    } catch (e) {
      toast(errMsg(e, 'Erro ao guardar lead.'), 'error')
    }
  }

  return (
    <Modal
      open
      title={lead.id ? 'Editar lead' : 'Nova lead'}
      onClose={onClose}
      footer={<><button className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-primary" disabled={!f.name?.trim()} onClick={() => void save()}>Guardar</button></>}
    >
      <Field label="Nome"><input className="input" value={f.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="WhatsApp"><input className="input" inputMode="tel" value={f.whatsapp ?? ''} onChange={(e) => set({ whatsapp: e.target.value || null })} /></Field>
        <Field label="NIF / NIPC">
          <input className="input" inputMode="numeric" maxLength={9} value={f.nif ?? ''} onChange={(e) => set({ nif: e.target.value.replace(/\D/g, '') || null })} />
          {sameNif && <span className="mt-1 block text-xs text-accent">Cliente existente: {sameNif.name}. A lead fica associada a este NIF.</span>}
        </Field>
        <Field label="Ramo">
          <select className="input" value={f.line ?? ''} onChange={(e) => set({ line: e.target.value || null })}>
            <option value="">—</option>
            {LINES.map((l) => <option key={l}>{l}</option>)}
          </select>
        </Field>
        <Field label="Seguradora alvo">
          <select className="input" value={f.target_insurer_id ?? ''} onChange={(e) => set({ target_insurer_id: e.target.value || null })}>
            <option value="">—</option>
            {insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </Field>
        <Field label="Prémio estimado (€)"><input className="input" inputMode="decimal" value={f.estimated_premium ?? ''} onChange={(e) => set({ estimated_premium: Number(e.target.value.replace(',', '.')) || 0 })} /></Field>
        <Field label="Nº Proposta / Apólice"><input className="input" value={f.proposal_number ?? ''} onChange={(e) => set({ proposal_number: e.target.value || null })} /></Field>
        <Field label="Etapa">
          <select className="input" value={f.stage ?? 'novo'} onChange={(e) => set({ stage: e.target.value as LeadStage })}>
            {LEAD_STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Follow-up"><input className="input" type="date" value={f.follow_up_date ?? ''} onChange={(e) => set({ follow_up_date: e.target.value || null })} /></Field>
      </div>
      {isAdmin && (
        <Field label="Promotor">
          <select className="input" value={f.promoter_id ?? ''} onChange={(e) => set({ promoter_id: e.target.value || null })}>
            <option value="">— Direção —</option>
            {profiles.filter((p) => p.role === 'promoter' && p.active).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
        </Field>
      )}
      <Field label="Notas"><textarea className="input min-h-20" value={f.notes ?? ''} onChange={(e) => set({ notes: e.target.value || null })} /></Field>
    </Modal>
  )
}
