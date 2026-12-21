import { errMsg } from '@/lib/errors'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Check, CheckCircle2, LogIn, Copy, KeyRound, LogOut, Mail, Pencil, Plus, Trash2, Users, X } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { APP_URL, isDemo } from '@/lib/supabase'
import { formatDate } from '@/lib/format'
import { activateCode, generateCode, getOverview, revokeCode, setMaxPromoters, slugify, type CodeRow, type Overview, type Plan, type PlanMember, type TenantRow } from '@/lib/platform'
import { Badge, Empty, Field, Kpi, PageHeader, Panel } from '@/components/ui'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { Logo, Wordmark } from '@/components/Layout'
import { ChangePasswordButton } from '@/components/Password'

const emptyPlan = (): Plan => ({ tenant_name: '', slug: '', max_promoters: 30, members: [] })

function codeStatus(c: CodeRow): { label: string; tone: string } {
  if (c.redeemed_at) return { label: `Ativado ${formatDate(c.redeemed_at.slice(0, 10))}`, tone: 'bg-emerald-50 text-ok' }
  if (c.expires_at && c.expires_at < new Date().toISOString()) return { label: 'Expirado', tone: 'bg-red-50 text-danger' }
  return { label: 'Por usar', tone: 'bg-amber-50 text-warn' }
}

function shareText(c: { code: string; plan: Plan }) {
  return [
    `Olá! A ${c.plan.tenant_name} já pode usar a Lusoseg.`,
    ``,
    `1. Abra ${APP_URL}`,
    `2. Toque em "Ativar código" e introduza: ${c.code}`,
    `3. Crie a conta da Direção com o seu email e uma palavra-passe.`,
    c.plan.members.length ? `\nOs promotores (${c.plan.members.map((m) => m.full_name).join(', ')}) entram depois em "Fui convidado" com o email indicado.` : '',
    `\nQualquer dúvida, estamos no WhatsApp. Impact Force`,
  ].join('\n')
}

/** Painel Impact Force: gerar códigos de ativação e acompanhar as mediadoras. */
export function Plataforma() {
  const toast = useToast()
  const navigate = useNavigate()
  const { profile, openTenant } = useAuth()
  // Só a conta sem mediadora própria abre as dos clientes.
  const canOpen = !isDemo && !profile
  const [opening, setOpening] = useState<string | null>(null)
  const [data, setData] = useState<Overview | null>(null)
  const [plan, setPlan] = useState<Plan>(emptyPlan)
  const [slugTouched, setSlugTouched] = useState(false)
  const [expires, setExpires] = useState('')
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{ code: string; plan: Plan } | null>(null)
  const [revoking, setRevoking] = useState<CodeRow | null>(null)
  const [activating, setActivating] = useState<CodeRow | null>(null)
  const [limitOf, setLimitOf] = useState<TenantRow | null>(null)
  const [newLimit, setNewLimit] = useState(30)

  const load = useCallback(async () => {
    try {
      setData(await getOverview())
    } catch (e) {
      toast(errMsg(e, 'Erro ao carregar o painel.'), 'error')
    }
  }, [toast])
  useEffect(() => {
    void load()
  }, [load])

  const setMember = (i: number, patch: Partial<PlanMember>) => setPlan({ ...plan, members: plan.members.map((m, j) => (j === i ? { ...m, ...patch } : m)) })

  async function submit() {
    setBusy(true)
    try {
      const code = await generateCode(plan, expires ? new Date(`${expires}T23:59:59`).toISOString() : null)
      setCreated({ code, plan: { ...plan, slug: plan.slug.trim().toLowerCase() } })
      setPlan(emptyPlan())
      setSlugTouched(false)
      setExpires('')
      await load()
    } catch (e) {
      toast(errMsg(e, 'Erro ao gerar o código.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function activateSelected(c: CodeRow) {
    setBusy(true)
    try {
      await activateCode(c.code)
      toast('Mediadora ativada. Já a pode abrir.')
      setActivating(null)
      await load()
    } catch (e) {
      toast(errMsg(e, 'Erro ao ativar.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function open(t: TenantRow) {
    setOpening(t.id)
    try {
      navigate('/')
      await openTenant(t.id)
    } catch (e) {
      toast(errMsg(e, 'Erro ao abrir a mediadora.'), 'error')
      setOpening(null)
    }
  }

  async function copy(text: string, what = 'Copiado.') {
    try {
      await navigator.clipboard.writeText(text)
      toast(what)
    } catch {
      toast('Não foi possível copiar.', 'error')
    }
  }

  const codes = data?.codes ?? []
  const tenants = data?.tenants ?? []
  const openCodes = codes.filter((c) => codeStatus(c).label === 'Por usar').length

  return (
    <>
      <PageHeader title="Impact Force · Painel da plataforma" subtitle="Códigos de ativação e mediadoras clientes" />
      {isDemo && (
        <p className="mb-3 rounded-2xl bg-[#FBEFE3] p-3 text-sm text-warn">
          Demonstração: na versão real só a conta da Impact Force vê este painel. Os códigos gerados aqui funcionam em "Ativar código" neste aparelho.
        </p>
      )}

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Mediadoras" value={tenants.length} />
        <Kpi label="Códigos por usar" value={openCodes} tone="text-warn" />
        <Kpi label="Promotores ativos" value={tenants.reduce((s, t) => s + t.promoters, 0)} tone="text-accent" />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Gerar código */}
        <Panel title={<span className="inline-flex items-center gap-2"><KeyRound className="size-4 text-accent" /> Nova mediadora</span>} hint="gera um código de uso único">
          <div className="space-y-3">
            <Field label="Nome da mediadora">
              <input
                className="input"
                value={plan.tenant_name}
                placeholder="Ex.: Mediadora Beira, Lda"
                onChange={(e) => setPlan({ ...plan, tenant_name: e.target.value, slug: slugTouched ? plan.slug : slugify(e.target.value) })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Identificador">
                <input className="input font-mono" value={plan.slug} placeholder="beira" onChange={(e) => { setSlugTouched(true); setPlan({ ...plan, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') }) }} />
              </Field>
              <Field label="Limite de promotores">
                <input className="input" type="number" min={1} max={500} value={plan.max_promoters} onChange={(e) => setPlan({ ...plan, max_promoters: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label="Validade do código (opcional)">
              <input className="input" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
            </Field>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="label mb-0">Equipa inicial</span>
                <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-accent" onClick={() => setPlan({ ...plan, members: [...plan.members, { full_name: '', email: '', role: 'promoter' }] })}>
                  <Plus className="size-4" /> Membro
                </button>
              </div>
              {plan.members.length === 0 ? (
                <p className="rounded-2xl bg-soft-2 p-3 text-xs text-graphite">Sem membros: a Direção convida a equipa depois, no ecrã Equipa.</p>
              ) : (
                <ul className="space-y-2">
                  {plan.members.map((m, i) => (
                    <li key={i} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-2xl bg-soft-2 p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto_auto]">
                      <input className="input bg-white" placeholder="Nome" value={m.full_name} onChange={(e) => setMember(i, { full_name: e.target.value })} />
                      <button type="button" className="circle-btn self-center text-danger sm:order-last" aria-label="Remover membro" onClick={() => setPlan({ ...plan, members: plan.members.filter((_, j) => j !== i) })}><X className="size-4" /></button>
                      <input className="input bg-white" type="email" placeholder="email@mediadora.pt" value={m.email} onChange={(e) => setMember(i, { email: e.target.value })} />
                      <select className="input bg-white" value={m.role} onChange={(e) => setMember(i, { role: e.target.value as PlanMember['role'] })}>
                        <option value="promoter">Promotor</option>
                        <option value="admin">Direção</option>
                      </select>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end">
              <button type="button" className="btn-primary" disabled={busy || !plan.tenant_name.trim() || plan.slug.length < 2} onClick={() => void submit()}>
                <KeyRound className="size-4" /> {busy ? 'A gerar…' : 'Gerar código'}
              </button>
            </div>
          </div>
        </Panel>

        {/* Códigos */}
        <Panel title="Códigos" hint={`${codes.length} no total`}>
          {codes.length === 0 ? <Empty>Ainda não há códigos.</Empty> : (
            <ul className="divide-y divide-line">
              {codes.map((c) => {
                const st = codeStatus(c)
                return (
                  <li key={c.code} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{c.plan.tenant_name}</p>
                      <p className="truncate font-mono text-xs text-graphite">{c.code}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-graphite">
                        <Badge className={st.tone}>{st.label}</Badge>
                        <span>até {c.plan.max_promoters} promotores{c.plan.members.length ? ` · ${c.plan.members.length} na equipa inicial` : ''}</span>
                      </p>
                    </div>
                    {!c.redeemed_at && (
                      <div className="flex gap-1">
                        {canOpen && codeStatus(c).label === 'Por usar' && (
                          <button type="button" className="circle-btn text-ok" title="Ativar eu próprio" aria-label="Ativar código" onClick={() => setActivating(c)}><CheckCircle2 className="size-4" /></button>
                        )}
                        <button type="button" className="circle-btn" title="Copiar mensagem" aria-label="Copiar mensagem" onClick={() => void copy(shareText(c), 'Mensagem com o código copiada.')}><Copy className="size-4" /></button>
                        <button type="button" className="circle-btn text-danger" title="Revogar" aria-label="Revogar código" onClick={() => setRevoking(c)}><Trash2 className="size-4" /></button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      {/* Mediadoras */}
      <Panel className="mt-4" title="Mediadoras" hint="ativadas com código">
        {tenants.length === 0 ? <Empty>Nenhuma mediadora ativada ainda.</Empty> : (
          <ul className="divide-y divide-line">
            {tenants.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-soft-2 text-accent"><Building2 className="size-5" /></span>
                <div className="min-w-0 flex-1 basis-48">
                  <p className="truncate font-semibold">{t.name}</p>
                  <p className="truncate text-xs text-graphite">
                    <span className="font-mono">{t.slug}</span> · {t.admins} na Direção · {t.clients} clientes{t.pending ? ` · ${t.pending} convite(s)` : ''}
                  </p>
                </div>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-ghost shrink-0 px-3 py-1.5 text-sm"
                    title="Alterar limite de promotores"
                    onClick={() => { if (isDemo) { toast('Na versão real o limite muda-se aqui.'); return } setLimitOf(t); setNewLimit(t.max_promoters) }}
                  >
                    <Users className="size-4 text-accent" /> {t.promoters} de {t.max_promoters} promotores <Pencil className="size-3.5 text-accent" />
                  </button>
                  {canOpen && (
                    <button type="button" className="btn-primary shrink-0 px-3.5 py-1.5" disabled={opening !== null} onClick={() => void open(t)}>
                      <LogIn className="size-4" /> {opening === t.id ? 'A abrir…' : 'Abrir'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {created && (
        <Modal
          open
          title="Código gerado"
          onClose={() => setCreated(null)}
          footer={<button type="button" className="btn-primary" onClick={() => setCreated(null)}><Check className="size-4" /> Feito</button>}
        >
          <p className="text-sm text-graphite">Envie este código à Direção da <strong className="text-navy">{created.plan.tenant_name}</strong>. Só pode ser usado uma vez.</p>
          <p className="my-3 rounded-2xl bg-soft-2 p-4 text-center font-mono text-xl font-bold tracking-widest text-navy">{created.code}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-ghost" onClick={() => void copy(created.code, 'Código copiado.')}><Copy className="size-4" /> Copiar código</button>
            <button type="button" className="btn-ghost" onClick={() => void copy(shareText(created), 'Mensagem copiada.')}><Copy className="size-4" /> Copiar mensagem</button>
            <a className="btn bg-emerald-50 text-ok hover:bg-emerald-100" href={`https://wa.me/?text=${encodeURIComponent(shareText(created))}`} target="_blank" rel="noreferrer">WhatsApp</a>
            <a className="btn-ghost" href={`mailto:?subject=${encodeURIComponent('Ativação da Lusoseg')}&body=${encodeURIComponent(shareText(created))}`}><Mail className="size-4" /> Email</a>
          </div>
        </Modal>
      )}

      {activating && (
        <Modal
          open
          title={`Ativar ${activating.plan.tenant_name}`}
          onClose={() => setActivating(null)}
          footer={
            <>
              <button type="button" className="btn-ghost" onClick={() => setActivating(null)}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => void activateSelected(activating)}>
                <CheckCircle2 className="size-4" /> {busy ? 'A ativar…' : 'Ativar'}
              </button>
            </>
          }
        >
          <p className="text-sm">A mediadora fica criada e pode abri-la no painel para carregar e conferir a carteira. A sua conta não entra na equipa, e o código deixa de poder ser usado.</p>
          {activating.plan.members.length > 0 ? (
            <>
              <p className="mt-3 text-sm">Ficam convidados e entram com o email indicado:</p>
              <ul className="mt-2 space-y-1 rounded-2xl bg-soft-2 p-3 text-sm">
                {activating.plan.members.map((m) => (
                  <li key={m.email}><strong>{m.full_name}</strong> · {m.role === 'admin' ? 'Direção' : 'Promotor'} · {m.email}</li>
                ))}
              </ul>
            </>
          ) : null}
          {!activating.plan.members.some((m) => m.role === 'admin') && (
            <p className="mt-3 rounded-2xl bg-[#FBEFE3] p-3 text-sm text-warn">Este código não tem ninguém da Direção. Depois de ativar, abra a mediadora e convide a Direção em Equipa.</p>
          )}
        </Modal>
      )}

      {revoking && (
        <Modal
          open
          title="Revogar código"
          onClose={() => setRevoking(null)}
          footer={
            <>
              <button type="button" className="btn-ghost" onClick={() => setRevoking(null)}>Cancelar</button>
              <button
                type="button"
                className="btn bg-danger text-white hover:bg-red-700"
                onClick={async () => {
                  try {
                    await revokeCode(revoking.code)
                    toast('Código revogado.')
                    setRevoking(null)
                    await load()
                  } catch (e) {
                    toast(errMsg(e, 'Erro ao revogar.'), 'error')
                  }
                }}
              >
                <Trash2 className="size-4" /> Revogar
              </button>
            </>
          }
        >
          <p className="text-sm">O código <span className="font-mono font-semibold">{revoking.code}</span> da {revoking.plan.tenant_name} deixa de funcionar. Pode gerar outro a seguir.</p>
        </Modal>
      )}

      {limitOf && (
        <Modal
          open
          title={`Limite de promotores · ${limitOf.name}`}
          onClose={() => setLimitOf(null)}
          footer={
            <>
              <button type="button" className="btn-ghost" onClick={() => setLimitOf(null)}>Cancelar</button>
              <button
                type="button"
                className="btn-primary"
                onClick={async () => {
                  try {
                    await setMaxPromoters(limitOf.id, newLimit)
                    toast('Limite atualizado.')
                    setLimitOf(null)
                    await load()
                  } catch (e) {
                    toast(errMsg(e, 'Erro ao atualizar.'), 'error')
                  }
                }}
              >
                Guardar
              </button>
            </>
          }
        >
          <Field label="Promotores ativos permitidos">
            <input className="input" type="number" min={1} max={500} value={newLimit} onChange={(e) => setNewLimit(Number(e.target.value))} />
          </Field>
          <p className="text-xs text-graphite">Hoje: {limitOf.promoters} ativos e {limitOf.pending} convite(s). O limite não pode ficar abaixo disso.</p>
        </Modal>
      )}
    </>
  )
}

/** Conta da Impact Force sem mediadora própria: só o painel. */
export function PlataformaStandalone() {
  const { signOut, session } = useAuth()
  return (
    <div className="min-h-full">
      <div className="mx-auto w-full max-w-7xl px-3 pb-20 sm:px-5">
        <header className="flex items-center gap-2.5 py-3">
          <Logo size="size-9" />
          <Wordmark className="text-lg" />
          <span className="rounded-full bg-soft-2 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-accent">Impact Force</span>
          <ChangePasswordButton className="ml-auto" />
          <button type="button" className="circle-btn" onClick={() => void signOut()} title={`Sair (${session?.user.email ?? ''})`} aria-label="Terminar sessão">
            <LogOut className="size-4" />
          </button>
        </header>
        <Plataforma />
      </div>
    </div>
  )
}
