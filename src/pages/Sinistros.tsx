import { errMsg } from '@/lib/errors'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BellRing, Clock, FileWarning, Plus, Search, Send } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { formatDate, todayISO } from '@/lib/format'
import { CLAIM_CHECK_DAYS, CLAIM_STATUS, type Claim, type ClaimStatus } from '@/lib/types'
import { Avatar, Badge, DateChip, Empty, Field, PageHeader, Panel, Segmented } from '@/components/ui'
import { Documentos } from '@/components/Documentos'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'
import { LincoAvatar } from '@/components/Linco'

/** Sinistros com o aviso de verificação vencido (hoje ou antes). Só para a Direção. */
export function claimsToCheck(claims: Claim[], today = todayISO()) {
  return claims
    .filter((c) => c.status !== 'encerrado' && c.next_check_date && c.next_check_date <= today)
    .sort((a, b) => a.next_check_date!.localeCompare(b.next_check_date!))
}

/** Nº do processo, ou "Sem nº" enquanto a seguradora não o dá. */
export const claimLabel = (c: Pick<Claim, 'process_number'>) => c.process_number || 'Sem nº de processo'

export function sinceText(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  return days <= 0 ? 'hoje' : days === 1 ? 'há 1 dia' : `há ${days} dias`
}

type Filter = 'abertos' | 'encerrados' | 'todos'

export function Sinistros() {
  const { profile } = useAuth()
  const { claims, claimNotes, snoozeClaim } = useData()
  const { client, insurerName, promoterName } = useLookups()
  const toast = useToast()
  const isAdmin = profile?.role === 'admin'
  const [filter, setFilter] = useState<Filter>('abertos')
  const [openId, setOpenId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [params, setParams] = useSearchParams()

  useEffect(() => {
    const id = params.get('id')
    if (id) {
      setOpenId(id)
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  const toCheck = useMemo(() => (isAdmin ? claimsToCheck(claims) : []), [claims, isAdmin])
  const list = claims.filter((c) => (filter === 'todos' ? true : filter === 'abertos' ? c.status !== 'encerrado' : c.status === 'encerrado'))
  const lastNote = (id: string) => claimNotes.filter((n) => n.claim_id === id).at(-1)
  const today = todayISO()

  async function snooze(c: Claim) {
    try {
      await snoozeClaim(c.id)
      toast(`Sem novidades. Volto a lembrar daqui a ${CLAIM_CHECK_DAYS} dias.`)
    } catch (e) {
      toast(errMsg(e, 'Erro ao atualizar.'), 'error')
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sinistros"
        subtitle={(() => { const n = claims.filter((c) => c.status !== 'encerrado').length; return `${n} ${n === 1 ? 'processo' : 'processos'} em aberto` })()}
        actions={
          <>
            <Segmented<Filter>
              value={filter}
              onChange={setFilter}
              options={[
                { id: 'abertos', label: 'Em aberto' },
                { id: 'encerrados', label: 'Encerrados' },
                { id: 'todos', label: 'Todos' },
              ]}
            />
            {isAdmin && (
              <button className="btn-primary" onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Sinistro
              </button>
            )}
          </>
        }
      />

      {isAdmin && (
        <Panel
          title={<span className="flex items-center gap-2"><BellRing className="size-4 text-warn" /> Verificar novidades</span>}
          hint={`aviso de ${CLAIM_CHECK_DAYS} em ${CLAIM_CHECK_DAYS} dias · só a Direção vê`}
        >
          {toCheck.length === 0 ? (
            <div className="flex items-center gap-3 rounded-2xl bg-soft-2 p-4 text-sm text-graphite">
              <LincoAvatar size="size-10" />
              Nenhum sinistro à espera de verificação hoje.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {toCheck.map((c) => {
                const cl = client(c.client_id)
                const late = c.next_check_date! < today
                return (
                  <li key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                    <DateChip iso={c.next_check_date!} tone={late ? 'text-danger' : 'text-warn'} />
                    <button className="min-w-0 text-left" onClick={() => setOpenId(c.id)}>
                      <p className="truncate font-semibold">{claimLabel(c)}</p>
                      <p className="truncate text-sm">{cl?.name ?? '—'}</p>
                      <p className="truncate text-xs text-graphite">
                        {insurerName(c.insurer_id)} · última atualização {sinceText(c.last_update_at)}
                      </p>
                    </button>
                    <div className="col-span-2 flex items-center justify-end gap-2 sm:col-span-1">
                      <WhatsAppAction round phone={cl?.phone ?? null} text={`Olá, sobre o sinistro${c.process_number ? ` ${c.process_number}` : ''}: `} />
                      <button className="btn border border-amber-200 bg-amber-50 px-3 py-1.5 text-warn hover:bg-amber-100" onClick={() => void snooze(c)} title={`Voltar a lembrar daqui a ${CLAIM_CHECK_DAYS} dias`}>
                        <Clock className="size-4" /> Sem novidades
                      </button>
                      <button className="btn-primary px-3 py-1.5" onClick={() => setOpenId(c.id)}>Nota</button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      )}

      {!isAdmin && (
        <p className="flex items-center gap-3 rounded-2xl bg-soft-2 p-3 text-sm text-graphite">
          <LincoAvatar size="size-9" />
          Os sinistros dos seus clientes são abertos pela Direção. Aqui acompanha o estado e as observações de cada processo.
        </p>
      )}

      <Panel title={isAdmin ? 'Processos' : 'Acompanhamento'} hint={isAdmin ? 'toque para ver e escrever notas' : 'toque para ver as observações da Direção'}>
        {list.length === 0 ? (
          <Empty>Sem sinistros nesta vista.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((c) => {
              const cl = client(c.client_id)
              const note = lastNote(c.id)
              return (
                <li key={c.id}>
                  <button className="flex w-full items-center gap-3 py-3 text-left" onClick={() => setOpenId(c.id)}>
                    <Avatar name={cl?.name ?? '?'} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-semibold">
                        <span className="truncate">{isAdmin || c.process_number ? claimLabel(c) : cl?.name ?? 'Sinistro'}</span>
                        <Badge className={CLAIM_STATUS[c.status].tone}>{CLAIM_STATUS[c.status].label}</Badge>
                      </p>
                      <p className="truncate text-sm text-graphite">
                        {cl?.name ?? '—'} · {insurerName(c.insurer_id)}
                        {isAdmin && ` · ${promoterName(cl?.promoter_id ?? null)}`}
                      </p>
                      {note && <p className="mt-0.5 truncate text-sm text-navy">💬 {note.body}</p>}
                    </div>
                    {isAdmin && c.next_check_date && (
                      <span className={`hidden text-xs font-semibold sm:block ${c.next_check_date <= today ? 'text-warn' : 'text-graphite'}`}>
                        aviso {formatDate(c.next_check_date)}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      {openId && <ClaimModal id={openId} onClose={() => setOpenId(null)} />}
      {creating && <NewClaimModal onClose={() => setCreating(false)} onCreated={(id) => { setFilter('abertos'); setOpenId(id) }} />}
    </div>
  )
}

function ClaimModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { profile } = useAuth()
  const { claims, claimNotes, policies, addClaimNote, saveClaim } = useData()
  const { client, insurerName, promoterName, authorName } = useLookups()
  const toast = useToast()
  const [body, setBody] = useState('')
  const isAdmin = profile?.role === 'admin'
  const c = claims.find((x) => x.id === id)
  if (!c) return null
  const cl = client(c.client_id)
  const policy = policies.find((p) => p.id === c.policy_id)
  const notes = claimNotes.filter((n) => n.claim_id === c.id)

  async function addNote() {
    if (!body.trim()) return
    try {
      await addClaimNote(c!.id, body.trim())
      setBody('')
      toast(`Nota guardada. Próximo aviso daqui a ${CLAIM_CHECK_DAYS} dias.`)
    } catch (e) {
      toast(errMsg(e, 'Erro ao guardar nota.'), 'error')
    }
  }

  async function setStatus(status: ClaimStatus) {
    try {
      await saveClaim({ id: c!.id, client_id: c!.client_id, status })
      toast(`Estado: ${CLAIM_STATUS[status].label}`)
    } catch (e) {
      toast(errMsg(e, 'Erro ao atualizar.'), 'error')
    }
  }

  return (
    <Modal open title={c.process_number ? `Sinistro ${c.process_number}` : `Sinistro · ${cl?.name ?? ''}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <Info label="Cliente">{cl?.name ?? '—'}</Info>
        <Info label="Seguradora">{insurerName(c.insurer_id)}</Info>
        <Info label="Apólice">{policy ? `${policy.policy_number} · ${policy.line}` : '—'}</Info>
        <Info label="Aberto em">{formatDate(c.opened_at)}</Info>
        <Info label="Nº do processo">{c.process_number ?? '—'}</Info>
        {isAdmin && <Info label="Promotor">{promoterName(cl?.promoter_id ?? null)}</Info>}
        {isAdmin && <Info label="Próximo aviso">{c.next_check_date ? formatDate(c.next_check_date) : '—'}</Info>}
      </div>

      {isAdmin && !c.process_number && <ProcessNumber claimId={c.id} clientId={c.client_id} />}
      {isAdmin && <NotifyPromoter claimId={c.id} />}

      {isAdmin ? (
        <Field label="Estado">
          <select className="input" value={c.status} onChange={(e) => void setStatus(e.target.value as ClaimStatus)}>
            {(Object.keys(CLAIM_STATUS) as ClaimStatus[]).map((s) => <option key={s} value={s}>{CLAIM_STATUS[s].label}</option>)}
          </select>
        </Field>
      ) : (
        <Badge className={CLAIM_STATUS[c.status].tone}>{CLAIM_STATUS[c.status].label}</Badge>
      )}

      {c.description && <p className="rounded-2xl bg-soft-2 p-3 text-sm">{c.description}</p>}

      <div>
        <p className="label">{isAdmin ? 'Notas de acompanhamento' : 'Observações da Direção'}</p>
        {notes.length === 0 ? (
          <p className="text-sm text-graphite">Ainda sem observações.</p>
        ) : (
          <ol className="space-y-3 border-l-2 border-line pl-4">
            {notes.map((n) => (
              <li key={n.id} className="relative">
                <i className="absolute -left-[23px] top-1.5 size-3 rounded-full border-2 border-white bg-accent" />
                <p className="text-sm">{n.body}</p>
                <p className="text-xs text-graphite">
                  {new Date(n.created_at).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })} · {authorName(n.author_id)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>

      <Documentos clientId={c.client_id} claimId={c.id} />

      {isAdmin && c.status !== 'encerrado' && (
        <div className="space-y-2">
          <textarea className="input min-h-20" placeholder="Ex.: Peritagem marcada para sexta-feira." value={body} onChange={(e) => setBody(e.target.value)} />
          <div className="flex justify-end">
            <button className="btn-primary" disabled={!body.trim()} onClick={() => void addNote()}>
              <Send className="size-4" /> Guardar nota
            </button>
          </div>
          <p className="text-xs text-graphite">O promotor do cliente vê esta nota. O aviso volta daqui a {CLAIM_CHECK_DAYS} dias.</p>
        </div>
      )}
    </Modal>
  )
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs text-graphite">{label}</p>
      <p className="font-semibold">{children}</p>
    </div>
  )
}

/** Direção: acrescentar o nº do processo quando a seguradora o der. */
function ProcessNumber({ claimId, clientId }: { claimId: string; clientId: string }) {
  const { claims, saveClaim } = useData()
  const toast = useToast()
  const [v, setV] = useState('')
  const duplicate = !!v.trim() && claims.some((c) => c.id !== claimId && c.process_number?.trim().toLowerCase() === v.trim().toLowerCase())
  return (
    <div className="flex items-end gap-2">
      <Field label="Nº do processo (quando a seguradora o der)">
        <input className="input" value={v} onChange={(e) => setV(e.target.value)} placeholder="Ex.: SIN-2026-00123" />
        {duplicate && <span className="mt-1 block text-xs text-danger">Já existe um sinistro com este número.</span>}
      </Field>
      <button
        className="btn-ghost mb-0.5"
        disabled={!v.trim() || duplicate}
        onClick={async () => {
          try {
            await saveClaim({ id: claimId, client_id: clientId, process_number: v.trim() })
            toast('Nº do processo guardado.')
          } catch (e) {
            toast(errMsg(e, 'Erro ao guardar.'), 'error')
          }
        }}
      >
        Guardar
      </button>
    </div>
  )
}

/** Direção: informar o promotor do cliente (WhatsApp) sobre o sinistro. */
function NotifyPromoter({ claimId }: { claimId: string }) {
  const { claims, profiles } = useData()
  const { client, insurerName } = useLookups()
  const c = claims.find((x) => x.id === claimId)
  const cl = c ? client(c.client_id) : undefined
  const promoter = profiles.find((p) => p.id === cl?.promoter_id)
  if (!c || !cl) return null
  if (!promoter) return <p className="text-xs text-graphite">Este cliente não tem promotor atribuído.</p>
  const text = `Olá ${promoter.full_name.split(' ')[0]}! Abrimos um sinistro do seu cliente ${cl.name}` +
    `${c.insurer_id ? ` na ${insurerName(c.insurer_id)}` : ''}${c.process_number ? ` (processo ${c.process_number})` : ''}.` +
    `${c.description ? ` ${c.description}` : ''} Pode acompanhar em Sinistros na Lusoseg.`
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-50 p-3 text-sm">
      <span className="min-w-0 flex-1">Informar <strong>{promoter.full_name}</strong> (promotor do cliente).</span>
      {promoter.phone ? <WhatsAppAction phone={promoter.phone} text={text} /> : <span className="text-xs text-graphite">Sem telemóvel na Equipa.</span>}
    </div>
  )
}

function NewClaimModal({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { clients, policies, insurers, claims, saveClaim } = useData()
  const { promoterName } = useLookups()
  const toast = useToast()
  const [f, setF] = useState({ client_id: '', policy_id: '', insurer_id: '', process_number: '', opened_at: todayISO(), description: '' })
  const [q, setQ] = useState('')
  // Associação pelo NIF: escolher o contribuinte mostra todas as apólices dele.
  const found = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return clients
    return clients.filter((c) => c.name.toLowerCase().includes(t) || (c.nif ?? '').includes(t))
  }, [clients, q])
  const chosen = clients.find((c) => c.id === f.client_id)
  const clientPolicies = policies.filter((p) => p.client_id === f.client_id)
  const duplicate = !!f.process_number.trim() && claims.some((c) => c.process_number?.trim().toLowerCase() === f.process_number.trim().toLowerCase())

  async function save() {
    try {
      const id = await saveClaim({
        client_id: f.client_id,
        process_number: f.process_number.trim() || null,
        policy_id: f.policy_id || null,
        insurer_id: f.insurer_id || null,
        opened_at: f.opened_at,
        description: f.description.trim() || null,
      })
      toast(`Sinistro aberto. Informe o promotor; a Direção é avisada de ${CLAIM_CHECK_DAYS} em ${CLAIM_CHECK_DAYS} dias.`)
      onCreated(id)
      onClose()
    } catch (e) {
      toast(errMsg(e, 'Erro ao abrir sinistro.'), 'error')
    }
  }

  return (
    <Modal
      open
      title="Abrir sinistro"
      onClose={onClose}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={!f.client_id || duplicate} onClick={() => void save()}>
            <FileWarning className="size-4" /> Abrir processo
          </button>
        </>
      }
    >
      <div>
        <span className="label">Cliente</span>
        {chosen ? (
          <div className="flex items-center gap-3 rounded-2xl border border-line bg-soft-2 px-3 py-2">
            <Avatar name={chosen.name} size="size-9" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{chosen.name}</p>
              <p className="truncate text-xs text-graphite">
                {chosen.nif ? `NIF ${chosen.nif} · ` : ''}{clientPolicies.length} {clientPolicies.length === 1 ? 'apólice' : 'apólices'} · promotor: {promoterName(chosen.promoter_id)}
              </p>
            </div>
            <button type="button" className="text-sm font-semibold text-accent" onClick={() => { setF({ ...f, client_id: '', policy_id: '' }); setQ('') }}>Trocar</button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-graphite" />
              <input className="input pl-9" autoFocus placeholder="Escreva o nome ou o NIF do cliente" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Procurar cliente" />
            </div>
            <ul className="mt-2 max-h-52 divide-y divide-line overflow-y-auto rounded-2xl border border-line">
              {found.slice(0, 50).map((c) => (
                <li key={c.id}>
                  <button type="button" className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-soft-2" onClick={() => setF({ ...f, client_id: c.id, policy_id: '' })}>
                    <Avatar name={c.name} size="size-8" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{c.name}</span>
                      <span className="block truncate text-xs text-graphite">{c.nif ? `NIF ${c.nif}` : 'sem NIF'} · {promoterName(c.promoter_id)}</span>
                    </span>
                  </button>
                </li>
              ))}
              {found.length === 0 && <li className="px-3 py-3 text-sm text-graphite">Nenhum cliente com esse nome ou NIF.</li>}
            </ul>
          </>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Apólice">
          <select
            className="input"
            value={f.policy_id}
            disabled={!f.client_id}
            onChange={(e) => {
              const p = policies.find((x) => x.id === e.target.value)
              setF({ ...f, policy_id: e.target.value, insurer_id: p?.insurer_id ?? f.insurer_id })
            }}
          >
            <option value="">—</option>
            {clientPolicies.map((p) => <option key={p.id} value={p.id}>{p.policy_number} · {p.line}{p.active ? '' : ' (anulada)'}</option>)}
          </select>
        </Field>
        <Field label="Seguradora">
          <select className="input" value={f.insurer_id} onChange={(e) => setF({ ...f, insurer_id: e.target.value })}>
            <option value="">—</option>
            {insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nº do processo (opcional)">
          <input className="input" value={f.process_number} onChange={(e) => setF({ ...f, process_number: e.target.value })} placeholder="Pode ficar para depois" />
          {duplicate && <span className="mt-1 block text-xs text-danger">Já existe um sinistro com este número.</span>}
        </Field>
        <Field label="Data de abertura"><input type="date" className="input" value={f.opened_at} onChange={(e) => setF({ ...f, opened_at: e.target.value || todayISO() })} /></Field>
      </div>
      <Field label="Descrição"><textarea className="input min-h-20" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <p className="text-xs text-graphite">Depois de abrir, use "Informar promotor" na ficha do sinistro. O promotor vê o processo e as suas notas na app.</p>
    </Modal>
  )
}
