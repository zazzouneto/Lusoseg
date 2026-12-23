import { errMsg } from '@/lib/errors'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Ban, ChevronDown, Pencil, Plus, RotateCcw, Search } from 'lucide-react'
import { policyOwners } from '@/lib/comissoes'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { MONTHS, normalize, todayISO } from '@/lib/format'
import { Money } from '@/lib/privacy'
import { isActiveClient, LINES, type Client, type Policy } from '@/lib/types'
import { Avatar, Badge, Empty, Field, PageHeader } from '@/components/ui'
import { Documentos } from '@/components/Documentos'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'

export function Clientes() {
  const { profile } = useAuth()
  const { clients, policies, profiles, insurers, saveClient, savePolicy, updateClient, updatePolicy } = useData()
  const { promoterName, insurerName } = useLookups()
  const owners = useMemo(() => policyOwners(policies, clients), [policies, clients])
  const toast = useToast()
  const isAdmin = profile?.role === 'admin'

  // Motor de busca combinado
  const [q, setQ] = useState('')
  const [promoter, setPromoter] = useState('')
  const [insurer, setInsurer] = useState('')
  const [month, setMonth] = useState('')
  const [status, setStatus] = useState<'ativos' | 'anulados'>('ativos')
  const [open, setOpen] = useState<string | null>(null)
  const [newClient, setNewClient] = useState(false)
  const [params, setParams] = useSearchParams()
  // Atalho "+ Cliente" do topo abre o formulário (/clientes?novo=1).
  // Busca global (/clientes?q=…&open=id) abre o cliente encontrado.
  useEffect(() => {
    if (!params.size) return
    if (params.get('novo')) setNewClient(true)
    if (params.has('q')) setQ(params.get('q') ?? '')
    if (params.get('open')) setOpen(params.get('open'))
    setParams({}, { replace: true })
  }, [params, setParams])
  const [policyFor, setPolicyFor] = useState<Client | null>(null)
  const [editClient, setEditClient] = useState<Client | null>(null)
  const [editPolicy, setEditPolicy] = useState<Policy | null>(null)
  const [cancelling, setCancelling] = useState<Cancelling | null>(null)

  async function run(action: () => Promise<void>, ok: string, fail: string) {
    try {
      await action()
      toast(ok)
      return true
    } catch (e) {
      toast(errMsg(e, fail), 'error')
      return false
    }
  }

  const results = useMemo(() => {
    const text = normalize(q.trim())
    const out: { client: Client; matched: Policy[]; cancelled: Policy[]; volume: number }[] = []
    for (const c of clients) {
      // Escrever na busca encontra também os anulados (assinalados).
      if (!text && isActiveClient(c) !== (status === 'ativos')) continue
      const all = policies.filter((p) => p.client_id === c.id)
      // Por promotor: os clientes dele e, nos partilhados, só as apólices dele.
      if (promoter && c.promoter_id !== promoter && !all.some((p) => owners.get(p.id) === promoter)) continue
      const own = all.filter(
        (p) => (!promoter || owners.get(p.id) === promoter) && (!insurer || p.insurer_id === insurer) && (!month || p.renewal_month === Number(month)),
      )
      const filtered = own.filter((p) => p.active)
      const cancelled = own.filter((p) => !p.active)
      if ((insurer || month) && filtered.length === 0 && (isActiveClient(c) || cancelled.length === 0)) continue
      if (text) {
        const hitClient = normalize(c.name).includes(text) || (c.nif ?? '').includes(text)
        const hit = (p: Policy) => normalize(p.policy_number).includes(text) || normalize(p.insured_object ?? '').includes(text)
        const hitPolicies = filtered.filter(hit)
        const hitCancelled = cancelled.filter(hit)
        if (!hitClient && hitPolicies.length + hitCancelled.length === 0) continue
        const matched = hitClient ? filtered : hitPolicies
        out.push({ client: c, matched, cancelled: hitClient ? cancelled : hitCancelled, volume: matched.reduce((s, p) => s + p.annual_premium, 0) })
        continue
      }
      out.push({ client: c, matched: filtered, cancelled, volume: filtered.reduce((s, p) => s + p.annual_premium, 0) })
    }
    return out
  }, [clients, policies, owners, q, promoter, insurer, month, status])

  const chip = 'pill-select shrink-0 py-1.5 pr-8 text-sm'
  const chipOn = 'border-navy bg-navy text-white'
  const total = results.reduce((s, r) => s + r.volume, 0)
  const promoters = profiles.filter((p) => p.role === 'promoter')

  return (
    <>
      <PageHeader
        title="Clientes & Apólices"
        subtitle={<>{results.length} clientes · volume filtrado <Money v={total} className="font-bold text-navy" /></>}
        actions={
          <button className="btn-primary hidden sm:inline-flex" onClick={() => setNewClient(true)}>
            <Plus className="size-4" /> Novo cliente
          </button>
        }
      />

      <div className="mb-3 space-y-2 md:flex md:items-center md:gap-2 md:space-y-0">
        <div className="relative md:flex-1">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-graphite" />
          <input className="input rounded-full bg-white pl-9 shadow-card" placeholder="Nome, NIF, nº apólice ou matrícula" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {/* Filtros em fila deslizante no telemóvel */}
        <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 md:mx-0 md:px-0">
          {isAdmin && (
            <select className={`${chip} ${promoter ? chipOn : ''}`} value={promoter} onChange={(e) => setPromoter(e.target.value)} aria-label="Promotor">
              <option value="">Promotor</option>
              {promoters.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          )}
          <select className={`${chip} ${insurer ? chipOn : ''}`} value={insurer} onChange={(e) => setInsurer(e.target.value)} aria-label="Seguradora">
            <option value="">Seguradora</option>
            {insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
          <select className={`${chip} ${month ? chipOn : ''}`} value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Mês de renovação">
            <option value="">Mês de renovação</option>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>Renova {String(i + 1).padStart(2, '0')} · {m}</option>)}
          </select>
          <select className={`${chip} ${status === 'anulados' ? chipOn : ''}`} value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Estado">
            <option value="ativos">Ativos</option>
            <option value="anulados">Anulados</option>
          </select>
          {(promoter || insurer || month || q || status === 'anulados') && (
            <button className="shrink-0 rounded-full px-3 text-sm font-semibold text-accent" onClick={() => { setPromoter(''); setInsurer(''); setMonth(''); setQ(''); setStatus('ativos') }}>
              Limpar
            </button>
          )}
        </div>
      </div>

      {results.length === 0 ? (
        <Empty>Nenhum cliente corresponde aos filtros.</Empty>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {results.map(({ client: c, matched, cancelled, volume }) => (
            <li key={c.id}>
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft/70 sm:px-5" onClick={() => setOpen(open === c.id ? null : c.id)}>
                <Avatar name={c.name} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 font-semibold">
                    <span className="truncate">{c.name}</span>
                    {!isActiveClient(c) && <Badge className="bg-slate-100 text-graphite">Anulado</Badge>}
                  </p>
                  <p className="truncate text-xs text-graphite">
                    {matched.length} {matched.length === 1 ? 'apólice' : 'apólices'}
                    {isAdmin && c.promoter_id && ` · ${promoterName(c.promoter_id)}`}
                    <span className="hidden sm:inline"> · NIF {c.nif ?? '—'}</span>
                  </p>
                </div>
                <Money v={volume} className="font-bold" />
                <ChevronDown className={`size-5 text-graphite transition ${open === c.id ? 'rotate-180' : ''}`} />
              </button>
              {open === c.id && (
                <div className="bg-soft/70 px-4 py-4 sm:px-5">
                  <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-graphite">
                    <div className="grid w-full gap-0.5 text-xs sm:flex sm:w-auto sm:gap-3 sm:text-sm">
                      <span className="sm:hidden">NIF {c.nif ?? '—'}</span>
                      <span>📞 {c.phone ?? 'sem telefone'}</span>
                      <span className="truncate">✉️ {c.email ?? 'sem email'}</span>
                    </div>
                    <span className="hidden flex-1 sm:block" />
                    <WhatsAppAction phone={c.phone} />
                    {isActiveClient(c) ? (
                      <>
                        <button className="btn-ghost px-3 py-1.5" onClick={() => setPolicyFor(c)}>
                          <Plus className="size-4" /> Apólice
                        </button>
                        <button className="btn-ghost px-3 py-1.5" onClick={() => setEditClient(c)}>
                          <Pencil className="size-4" /> Editar
                        </button>
                      </>
                    ) : isAdmin && (
                      <button className="btn-ghost px-3 py-1.5" onClick={() => void run(() => updateClient(c.id, { active: true }), 'Cliente reativado. Reative as apólices que se mantêm.', 'Erro ao reativar o cliente.')}>
                        <RotateCcw className="size-4" /> Reativar cliente
                      </button>
                    )}
                  </div>
                  {isAdmin && c.notes && <p className="mb-3 whitespace-pre-line text-sm text-graphite">{c.notes}</p>}
                  {!isActiveClient(c) && <p className="mb-3 text-sm text-graphite">{cancelText(c, 'Anulado')}</p>}
                  {/* Telemóvel: apólices em cartões */}
                  <ul className="space-y-2 sm:hidden">
                    {matched.map((p) => (
                      <li key={p.id} className="rounded-2xl bg-white p-3 shadow-card">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="font-semibold">{p.policy_number}</p>
                          <Money v={p.annual_premium} className="font-bold" />
                        </div>
                        <p className="text-sm text-graphite">{insurerName(p.insurer_id)} · {p.line}</p>
                        <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-graphite">
                          {p.insured_object && <span>🚗 {p.insured_object}</span>}
                          <span>Renova em {MONTHS[p.renewal_month - 1].toLowerCase()}</span>
                          {isAdmin && p.promoter_id && <span>Comissão: {promoterName(p.promoter_id)}</span>}
                          <button className="ml-auto font-semibold text-accent" aria-label={`Editar apólice ${p.policy_number}`} onClick={() => setEditPolicy(p)}>Editar</button>
                        </p>
                      </li>
                    ))}
                    {matched.length === 0 && !cancelled.length && <li className="text-sm text-graphite">Sem apólices.</li>}
                  </ul>
                  <div className={`hidden overflow-x-auto ${matched.length || !cancelled.length ? 'sm:block' : ''}`}>
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs uppercase text-graphite">
                        <tr>
                          <th className="py-2 pr-4">Nº Apólice</th><th className="pr-4">Seguradora</th><th className="pr-4">Ramo</th>
                          <th className="pr-4">Objeto</th><th className="pr-4">Renova</th><th className="text-right">Prémio</th><th className="w-12"><span className="sr-only">Editar</span></th>
                        </tr>
                      </thead>
                      <tbody>
                        {matched.map((p) => (
                          <tr key={p.id} className="border-t border-line">
                            <td className="py-2 pr-4 font-medium">
                              {p.policy_number}
                              {isAdmin && p.promoter_id && <span className="block text-xs font-normal text-graphite">Comissão: {promoterName(p.promoter_id)}</span>}
                            </td>
                            <td className="pr-4">{insurerName(p.insurer_id)}</td>
                            <td className="pr-4">{p.line}</td>
                            <td className="pr-4">{p.insured_object ?? '—'}</td>
                            <td className="pr-4">{String(p.renewal_month).padStart(2, '0')}</td>
                            <td className="text-right font-semibold"><Money v={p.annual_premium} /></td>
                            <td className="py-1 text-right">
                              <button className="p-2 text-graphite hover:text-accent" aria-label={`Editar apólice ${p.policy_number}`} title="Editar apólice" onClick={() => setEditPolicy(p)}>
                                <Pencil className="size-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {cancelled.length > 0 && (
                    <details className="mt-3" open={matched.length === 0}>
                      <summary className="cursor-pointer text-sm font-semibold text-graphite">
                        {cancelled.length} {cancelled.length === 1 ? 'apólice anulada' : 'apólices anuladas'}
                      </summary>
                      <ul className="mt-2 divide-y divide-line">
                        {cancelled.map((p) => (
                          <li key={p.id} className="flex items-center gap-3 py-2 text-sm text-graphite">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium">{p.policy_number} · {insurerName(p.insurer_id)} · {p.line}</span>
                              <span className="block text-xs">{cancelText(p)}</span>
                            </span>
                            {isAdmin && (
                              <button className="btn-ghost px-3 py-1.5" aria-label={`Reativar apólice ${p.policy_number}`} onClick={() => void run(() => updatePolicy(p.id, { active: true }), 'Apólice reativada.', 'Erro ao reativar a apólice.')}>
                                <RotateCcw className="size-4" /> Reativar
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="mt-4 border-t border-line pt-3">
                    <Documentos clientId={c.id} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {(newClient || editClient) && <ClientModal
        key={editClient?.id ?? 'novo'}
        client={editClient}
        onClose={() => { setNewClient(false); setEditClient(null) }}
        clients={clients}
        onCancelClient={isAdmin && editClient ? () => { setCancelling({ kind: 'cliente', item: editClient }); setEditClient(null) } : undefined}
        onUseExisting={(c) => {
          setNewClient(false)
          setOpen(c.id)
          setPolicyFor(c)
        }}
        isAdmin={isAdmin}
        promoters={promoters.map((p) => ({ id: p.id, name: p.full_name }))}
        onSave={async (c) => {
          const ok = editClient
            ? await run(() => updateClient(editClient.id, c), 'Cliente atualizado.', 'Erro ao guardar cliente.')
            : await run(() => saveClient(c), 'Cliente criado.', 'Erro ao guardar cliente.')
          if (ok) { setNewClient(false); setEditClient(null) }
        }}
      />}

      {(policyFor || editPolicy) && (() => {
        const owner = policyFor ?? clients.find((c) => c.id === editPolicy!.client_id)
        return owner && <PolicyModal
          key={editPolicy?.id ?? owner.id}
          client={owner}
          policy={editPolicy}
          insurers={insurers}
          promoters={isAdmin ? promoters.map((p) => ({ id: p.id, name: p.full_name })) : null}
          clientPromoter={promoterName(owner.promoter_id)}
          onCancelPolicy={isAdmin && editPolicy ? () => { setCancelling({ kind: 'apolice', item: editPolicy }); setEditPolicy(null) } : undefined}
          onClose={() => { setPolicyFor(null); setEditPolicy(null) }}
          onSave={async (p) => {
            const ok = editPolicy
              ? await run(() => updatePolicy(editPolicy.id, p), 'Apólice atualizada.', 'Erro ao guardar apólice.')
              : await run(() => savePolicy(p), 'Apólice adicionada.', 'Erro ao guardar apólice.')
            if (ok) { setPolicyFor(null); setEditPolicy(null) }
          }}
        />
      })()}

      {cancelling && (
        <CancelModal
          target={cancelling}
          activePolicies={cancelling.kind === 'cliente' ? policies.filter((p) => p.active && p.client_id === cancelling.item.id).length : 0}
          onClose={() => setCancelling(null)}
          onConfirm={async (reason) => {
            const patch = { active: false, cancel_reason: reason || null }
            const ok = cancelling.kind === 'cliente'
              ? await run(() => updateClient(cancelling.item.id, patch), 'Cliente anulado.', 'Erro ao anular o cliente.')
              : await run(() => updatePolicy(cancelling.item.id, patch), 'Apólice anulada.', 'Erro ao anular a apólice.')
            if (ok) setCancelling(null)
          }}
        />
      )}
    </>
  )
}

type Cancelling = { kind: 'cliente'; item: Client } | { kind: 'apolice'; item: Policy }

const cancelText = (x: Pick<Policy, 'cancelled_at' | 'cancel_reason'>, word = 'Anulada') =>
  `${word}${x.cancelled_at ? ` em ${new Date(x.cancelled_at).toLocaleDateString('pt-PT')}` : ''}${x.cancel_reason ? ` · ${x.cancel_reason}` : ''}`

function CancelModal({ target, activePolicies, onClose, onConfirm }: {
  target: Cancelling
  activePolicies: number
  onClose: () => void
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const isClient = target.kind === 'cliente'
  return (
    <Modal
      open
      title={isClient ? 'Anular cliente' : `Anular apólice ${target.item.policy_number}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Voltar</button>
          <button className="btn bg-danger text-white" onClick={() => onConfirm(reason.trim())}>Anular</button>
        </>
      }
    >
      <p className="text-sm">
        {isClient ? (
          <><strong>{target.item.name}</strong> sai da carteira e das folhas de férias
            {activePolicies > 0 && <>, e {activePolicies === 1 ? 'a apólice ativa dele é anulada' : <>as <strong>{activePolicies}</strong> apólices ativas dele são anuladas</>}</>}.</>
        ) : (
          <>A apólice deixa de contar para a carteira e para as renovações.</>
        )}{' '}
        O histórico e os documentos ficam guardados e pode reativar mais tarde.
      </p>
      <Field label="Motivo (opcional)">
        <input className="input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ex.: mudou de mediador, vendeu a viatura" />
      </Field>
    </Modal>
  )
}

function ClientModal({ client, onClose, onSave, onCancelClient, isAdmin, promoters, clients, onUseExisting }: {
  /** Cliente a editar; null = cliente novo. */
  client: Client | null
  onCancelClient?: () => void
  onClose: () => void
  clients: Client[]
  /** O NIF já existe: as apólices juntam-se a esse cliente (um NIF, várias apólices). */
  onUseExisting: (c: Client) => void
  onSave: (c: Partial<Client> & { name: string }) => void
  isAdmin: boolean
  promoters: { id: string; name: string }[]
}) {
  const [f, setF] = useState({
    name: client?.name ?? '', nif: client?.nif ?? '', phone: client?.phone ?? '', email: client?.email ?? '', promoter_id: client?.promoter_id ?? '', notes: client?.notes ?? '',
    requires_timesheet: client?.requires_timesheet ?? false, timesheet_date: client?.timesheet_date ?? todayISO(),
  })
  const nifOk = !f.nif || /^\d{9}$/.test(f.nif)
  const sameNif = f.nif.length === 9 ? clients.find((c) => c.nif === f.nif && c.id !== client?.id) : undefined
  return (
    <Modal
      open
      title={client ? 'Editar cliente' : 'Novo cliente'}
      onClose={onClose}
      footer={
        <>
          {onCancelClient && <button className="btn mr-auto px-2 text-danger" onClick={onCancelClient}><Ban className="size-4" /> Anular cliente</button>}
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button
            className="btn-primary"
            disabled={!f.name.trim() || !nifOk || !!sameNif}
            onClick={() =>
              onSave({
                name: f.name.trim(), nif: f.nif || null, phone: f.phone.trim() || null, email: f.email.trim() || null, ...(isAdmin ? { notes: f.notes.trim() || null } : {}),
                requires_timesheet: f.requires_timesheet, timesheet_date: f.requires_timesheet ? f.timesheet_date || null : null, ...(isAdmin && (client || f.promoter_id) ? { promoter_id: f.promoter_id || null } : {}),
              })
            }
          >
            Guardar
          </button>
        </>
      }
    >
      <Field label="Nome / Razão Social"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="NIF / NIPC">
        <input className="input" inputMode="numeric" maxLength={9} value={f.nif} onChange={(e) => setF({ ...f, nif: e.target.value.replace(/\D/g, '') })} />
        {!nifOk && <span className="mt-1 block text-xs text-danger">O NIF tem 9 dígitos.</span>}
        {sameNif && (
          <span className="mt-1 block rounded-xl bg-amber-50 p-2 text-xs text-warn">
            Este NIF já é de <strong>{sameNif.name}</strong>{isActiveClient(sameNif) ? '' : ' (anulado)'}.
            {!client && (isActiveClient(sameNif) || isAdmin) && (
              <> Um contribuinte pode ter várias apólices:{' '}
                <button type="button" className="font-bold text-accent underline" onClick={() => onUseExisting(sameNif)}>juntar a apólice a este cliente</button>.</>
            )}
          </span>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Telemóvel"><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
      </div>
      {isAdmin && (
        <Field label="Promotor responsável">
          <select className="input" value={f.promoter_id} onChange={(e) => setF({ ...f, promoter_id: e.target.value })}>
            <option value="">— Direção —</option>
            {promoters.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {client && f.promoter_id !== (client.promoter_id ?? '') && (
            <span className="mt-1 block text-xs text-warn">O cliente, as apólices e os documentos passam para {f.promoter_id ? 'este promotor' : 'a Direção'}, incluindo as comissões já apuradas. Só ficam de fora as apólices com comissão indicada para outra pessoa.</span>
          )}
        </Field>
      )}
      {isAdmin && <Field label="Notas (só a Direção vê aqui)"><textarea className="input min-h-16" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={f.requires_timesheet} onChange={(e) => setF({ ...f, requires_timesheet: e.target.checked })} />
        Entrega mensal de folha de férias
      </label>
      {f.requires_timesheet && (
        <Field label="Data de entrega da folha de férias">
          <input type="date" className="input" value={f.timesheet_date} onChange={(e) => setF({ ...f, timesheet_date: e.target.value })} />
          <span className="mt-1 block text-xs text-graphite">Repete-se todos os meses nesse dia.</span>
        </Field>
      )}
    </Modal>
  )
}

type PolicyInput = Pick<Policy, 'client_id' | 'policy_number' | 'insurer_id' | 'line' | 'insured_object' | 'renewal_month' | 'annual_premium' | 'promoter_id'>

function PolicyModal({ client, policy, insurers, promoters, clientPromoter, onCancelPolicy, onClose, onSave }: {
  client: Client
  /** Apólice a editar; null = apólice nova. */
  policy: Policy | null
  /** Só a Direção escolhe quem recebe a comissão; null para o promotor. */
  promoters: { id: string; name: string }[] | null
  clientPromoter: string
  onCancelPolicy?: () => void
  insurers: { id: string; name: string }[]
  onClose: () => void
  onSave: (p: PolicyInput) => void
}) {
  const [f, setF] = useState({
    policy_number: policy?.policy_number ?? '', insurer_id: policy?.insurer_id ?? '', line: policy?.line ?? LINES[0], insured_object: policy?.insured_object ?? '',
    renewal_month: String(policy?.renewal_month ?? 1), annual_premium: policy ? String(policy.annual_premium) : '', promoter_id: policy?.promoter_id ?? '',
  })
  const premium = f.annual_premium.trim() === '' ? 0 : Number(f.annual_premium)
  const premiumOk = Number.isFinite(premium) && premium >= 0
  // Os ramos das listas das seguradoras podem não estar na lista base.
  const lines = LINES.includes(f.line) ? LINES : [f.line, ...LINES]
  return (
    <Modal
      open
      title={policy ? `Editar apólice · ${client.name}` : `Nova apólice · ${client.name}`}
      onClose={onClose}
      footer={
        <>
          {onCancelPolicy && <button className="btn mr-auto px-2 text-danger" onClick={onCancelPolicy}><Ban className="size-4" /> Anular apólice</button>}
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button
            className="btn-primary"
            disabled={!f.policy_number.trim() || !premiumOk}
            onClick={() =>
              onSave({
                client_id: client.id, policy_number: f.policy_number.trim(), insurer_id: f.insurer_id || null, line: f.line,
                insured_object: f.insured_object.trim() || null, renewal_month: Number(f.renewal_month), annual_premium: premium,
                ...(promoters ? { promoter_id: f.promoter_id && f.promoter_id !== client.promoter_id ? f.promoter_id : null } : {}),
              })
            }
          >
            Guardar
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nº Apólice"><input className="input" value={f.policy_number} onChange={(e) => setF({ ...f, policy_number: e.target.value })} /></Field>
        <Field label="Seguradora">
          <select className="input" value={f.insurer_id} onChange={(e) => setF({ ...f, insurer_id: e.target.value })}>
            <option value="">—</option>
            {insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </Field>
        <Field label="Ramo">
          <select className="input" value={f.line} onChange={(e) => setF({ ...f, line: e.target.value })}>
            {lines.map((l) => <option key={l}>{l}</option>)}
          </select>
        </Field>
        <Field label="Objeto / Matrícula"><input className="input" value={f.insured_object} onChange={(e) => setF({ ...f, insured_object: e.target.value })} /></Field>
        <Field label="Mês de renovação">
          <select className="input" value={f.renewal_month} onChange={(e) => setF({ ...f, renewal_month: e.target.value })}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{String(i + 1).padStart(2, '0')} · {m}</option>)}
          </select>
        </Field>
        <Field label="Prémio anual (€)"><input className="input" inputMode="decimal" value={f.annual_premium} onChange={(e) => setF({ ...f, annual_premium: e.target.value.replace(',', '.') })} />
          {!premiumOk && <span className="mt-1 block text-xs text-danger">Escreva só o valor, por exemplo 1250,50.</span>}
        </Field>
      </div>
      {promoters && (
        <Field label="Comissão para">
          <select className="input" value={f.promoter_id} onChange={(e) => setF({ ...f, promoter_id: e.target.value })}>
            <option value="">{client.promoter_id ? `Promotor do cliente (${clientPromoter})` : 'Direção'}</option>
            {promoters.filter((p) => p.id !== client.promoter_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
      )}
    </Modal>
  )
}
