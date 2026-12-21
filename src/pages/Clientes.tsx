import { errMsg } from '@/lib/errors'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, Plus, Search } from 'lucide-react'
import { policyOwners } from '@/lib/comissoes'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { MONTHS, normalize, todayISO } from '@/lib/format'
import { Money } from '@/lib/privacy'
import { LINES, type Client } from '@/lib/types'
import { Avatar, Empty, Field, PageHeader } from '@/components/ui'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'

export function Clientes() {
  const { profile } = useAuth()
  const { clients, policies, profiles, insurers, saveClient, savePolicy } = useData()
  const { promoterName, insurerName } = useLookups()
  const owners = useMemo(() => policyOwners(policies, clients), [policies, clients])
  const toast = useToast()
  const isAdmin = profile?.role === 'admin'

  // Motor de busca combinado
  const [q, setQ] = useState('')
  const [promoter, setPromoter] = useState('')
  const [insurer, setInsurer] = useState('')
  const [month, setMonth] = useState('')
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

  const results = useMemo(() => {
    const text = normalize(q.trim())
    const out: { client: Client; matched: typeof policies; volume: number }[] = []
    for (const c of clients) {
      const all = policies.filter((p) => p.client_id === c.id)
      // Por promotor: os clientes dele e, nos partilhados, só as apólices dele.
      if (promoter && c.promoter_id !== promoter && !all.some((p) => owners.get(p.id) === promoter)) continue
      const own = all.filter((p) => p.active && (!promoter || owners.get(p.id) === promoter))
      const filtered = own.filter(
        (p) => (!insurer || p.insurer_id === insurer) && (!month || p.renewal_month === Number(month)),
      )
      if ((insurer || month) && filtered.length === 0) continue
      if (text) {
        const hitClient = normalize(c.name).includes(text) || (c.nif ?? '').includes(text)
        const hitPolicies = filtered.filter(
          (p) => normalize(p.policy_number).includes(text) || normalize(p.insured_object ?? '').includes(text),
        )
        if (!hitClient && hitPolicies.length === 0) continue
        const matched = hitClient ? filtered : hitPolicies
        out.push({ client: c, matched, volume: matched.reduce((s, p) => s + p.annual_premium, 0) })
        continue
      }
      out.push({ client: c, matched: filtered, volume: filtered.reduce((s, p) => s + p.annual_premium, 0) })
    }
    return out
  }, [clients, policies, owners, q, promoter, insurer, month])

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
          {(promoter || insurer || month || q) && (
            <button className="shrink-0 rounded-full px-3 text-sm font-semibold text-accent" onClick={() => { setPromoter(''); setInsurer(''); setMonth(''); setQ('') }}>
              Limpar
            </button>
          )}
        </div>
      </div>

      {results.length === 0 ? (
        <Empty>Nenhum cliente corresponde aos filtros.</Empty>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {results.map(({ client: c, matched, volume }) => (
            <li key={c.id}>
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft/70 sm:px-5" onClick={() => setOpen(open === c.id ? null : c.id)}>
                <Avatar name={c.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.name}</p>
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
                    <button className="btn-ghost px-3 py-1.5" onClick={() => setPolicyFor(c)}>
                      <Plus className="size-4" /> Apólice
                    </button>
                  </div>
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
                        </p>
                      </li>
                    ))}
                    {matched.length === 0 && <li className="text-sm text-graphite">Sem apólices.</li>}
                  </ul>
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full text-sm">
                      <thead className="text-left text-xs uppercase text-graphite">
                        <tr>
                          <th className="py-2 pr-4">Nº Apólice</th><th className="pr-4">Seguradora</th><th className="pr-4">Ramo</th>
                          <th className="pr-4">Objeto</th><th className="pr-4">Renova</th><th className="text-right">Prémio</th>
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
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ClientModal
        open={newClient}
        onClose={() => setNewClient(false)}
        clients={clients}
        onUseExisting={(c) => {
          setNewClient(false)
          setOpen(c.id)
          setPolicyFor(c)
        }}
        isAdmin={isAdmin}
        promoters={promoters.map((p) => ({ id: p.id, name: p.full_name }))}
        onSave={async (c) => {
          try {
            await saveClient(c)
            toast('Cliente criado.')
            setNewClient(false)
          } catch (e) {
            toast(errMsg(e, 'Erro ao guardar cliente.'), 'error')
          }
        }}
      />

      <PolicyModal
        client={policyFor}
        insurers={insurers}
        onClose={() => setPolicyFor(null)}
        onSave={async (p) => {
          try {
            await savePolicy(p)
            toast('Apólice adicionada.')
            setPolicyFor(null)
          } catch (e) {
            toast(errMsg(e, 'Erro ao guardar apólice.'), 'error')
          }
        }}
      />
    </>
  )
}

function ClientModal({ open, onClose, onSave, isAdmin, promoters, clients, onUseExisting }: {
  open: boolean
  onClose: () => void
  clients: Client[]
  /** O NIF já existe: as apólices juntam-se a esse cliente (um NIF, várias apólices). */
  onUseExisting: (c: Client) => void
  onSave: (c: Partial<Client> & { name: string }) => void
  isAdmin: boolean
  promoters: { id: string; name: string }[]
}) {
  const [f, setF] = useState({ name: '', nif: '', phone: '', email: '', promoter_id: '', requires_timesheet: false, timesheet_date: todayISO() })
  const nifOk = !f.nif || /^\d{9}$/.test(f.nif)
  const sameNif = f.nif.length === 9 ? clients.find((c) => c.nif === f.nif) : undefined
  return (
    <Modal
      open={open}
      title="Novo cliente"
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button
            className="btn-primary"
            disabled={!f.name.trim() || !nifOk || !!sameNif}
            onClick={() =>
              onSave({
                name: f.name.trim(), nif: f.nif || null, phone: f.phone || null, email: f.email || null,
                requires_timesheet: f.requires_timesheet, timesheet_date: f.requires_timesheet ? f.timesheet_date || null : null, ...(isAdmin && f.promoter_id ? { promoter_id: f.promoter_id } : {}),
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
            Este NIF já é de <strong>{sameNif.name}</strong>. Um contribuinte pode ter várias apólices:{' '}
            <button type="button" className="font-bold text-accent underline" onClick={() => onUseExisting(sameNif)}>juntar a apólice a este cliente</button>.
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
        </Field>
      )}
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

function PolicyModal({ client, insurers, onClose, onSave }: {
  client: Client | null
  insurers: { id: string; name: string }[]
  onClose: () => void
  onSave: (p: { client_id: string; policy_number: string; insurer_id: string | null; line: string; insured_object: string | null; renewal_month: number; annual_premium: number }) => void
}) {
  const [f, setF] = useState({ policy_number: '', insurer_id: '', line: LINES[0], insured_object: '', renewal_month: '1', annual_premium: '' })
  if (!client) return null
  return (
    <Modal
      open
      title={`Nova apólice · ${client.name}`}
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button
            className="btn-primary"
            disabled={!f.policy_number.trim()}
            onClick={() =>
              onSave({
                client_id: client.id, policy_number: f.policy_number.trim(), insurer_id: f.insurer_id || null, line: f.line,
                insured_object: f.insured_object || null, renewal_month: Number(f.renewal_month), annual_premium: Number(f.annual_premium) || 0,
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
            {LINES.map((l) => <option key={l}>{l}</option>)}
          </select>
        </Field>
        <Field label="Objeto / Matrícula"><input className="input" value={f.insured_object} onChange={(e) => setF({ ...f, insured_object: e.target.value })} /></Field>
        <Field label="Mês de renovação">
          <select className="input" value={f.renewal_month} onChange={(e) => setF({ ...f, renewal_month: e.target.value })}>
            {MONTHS.map((m, i) => <option key={m} value={i + 1}>{String(i + 1).padStart(2, '0')} · {m}</option>)}
          </select>
        </Field>
        <Field label="Prémio anual (€)"><input className="input" inputMode="decimal" value={f.annual_premium} onChange={(e) => setF({ ...f, annual_premium: e.target.value.replace(',', '.') })} /></Field>
      </div>
    </Modal>
  )
}
