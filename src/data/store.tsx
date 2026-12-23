import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { isDemo, supabase } from '@/lib/supabase'
import { CLAIM_CHECK_DAYS, isActiveClient, type ClientDocument, type PendingMember, type Tenant, type Claim, type ClaimNote, type Client, type Insurer, type Lead, type Policy, type Profile, type TimesheetConfirmation, type TimesheetStatus, type ColumnMap, type InsurerColumnMap, type InsurerUpload, type InsurerUploadRow, type UploadLineTotal, type CommissionLine, normalizeStage } from '@/lib/types'
import { addDays, todayISO } from '@/lib/format'
import { useAuth } from '@/lib/auth'
import { getMode, loadDb, saveDb, type LocalDb } from './local'
import { validNif } from '@/lib/batimento'
import { fetchAll } from '@/lib/fetchAll'
import { docType, newDocPath, putFile, removeFile } from '@/lib/documentos'

/**
 * Camada de dados única para a app.
 * - Supabase: lê tudo o que o RLS permite e volta a carregar em eventos Realtime.
 * - Demo: dados locais (exemplo ou zerados), filtrados por papel para simular o RLS.
 */
interface DataState {
  loading: boolean
  tenant: Tenant | null
  /** Convites por aceitar (só a Direção vê). */
  pendingMembers: PendingMember[]
  profiles: Profile[]
  insurers: Insurer[]
  clients: Client[]
  policies: Policy[]
  leads: Lead[]
  timesheets: TimesheetConfirmation[]
  claims: Claim[]
  claimNotes: ClaimNote[]
  /** null = a base de dados ainda não tem a tabela dos documentos (patch por correr). */
  documents: ClientDocument[] | null
  /** Batimento (só a Direção vê). */
  columnMaps: InsurerColumnMap[]
  uploads: InsurerUpload[]
}

export interface ValidateUploadInput {
  insurer_id: string
  period: string
  file_name: string
  total_premium: number
  previous_total: number | null
  summary: InsurerUpload['summary']
  /**
   * Linhas da lista (e as 'em_falta' da carteira). Nas 'nova': client_id = cliente já existente;
   * lead_id = lead que a lista confirma; promoter_id = promotor indicado pela Direção.
   */
  rows: (InsurerUploadRow & { client_id?: string | null; lead_id?: string | null; promoter_id?: string | null })[]
  premiums: { policy_id: string; annual_premium: number }[]
  leadIds: string[]
  /** Registar na carteira as apólices novas (e os clientes que ainda não existem). */
  createNew: boolean
}

interface DataApi extends DataState {
  saveLead: (lead: Partial<Lead> & { name: string }) => Promise<void>
  updateLead: (id: string, patch: Partial<Lead>) => Promise<void>
  saveClient: (client: Partial<Client> & { name: string }) => Promise<void>
  savePolicy: (policy: Omit<Policy, 'id' | 'active'>) => Promise<void>
  /** Editar a apólice. Anular/reativar (active) é só da Direção (trigger). */
  updatePolicy: (id: string, patch: Partial<Policy>) => Promise<void>
  addDocument: (d: { client_id: string; policy_id: string | null; claim_id: string | null; file: File }) => Promise<void>
  deleteDocument: (doc: ClientDocument) => Promise<void>
  setTimesheetStatus: (clientId: string, period: string, status: TimesheetStatus) => Promise<void>
  setProfileActive: (id: string, active: boolean) => Promise<void>
  /** Direção: % de comissão do promotor (e, na demo, se tem acesso à app). */
  updateProfile: (id: string, patch: Pick<Partial<Profile>, 'commission_rate' | 'app_access' | 'phone'>) => Promise<void>
  /**
   * Direção: novo membro. Supabase: fica como convite pendente até a pessoa criar conta com esse email.
   * app_access = false: comissionista sem conta; entra logo na equipa, sem convite.
   */
  addMember: (m: { full_name: string; email: string; phone: string | null; role: 'admin' | 'promoter'; commission_rate?: number; app_access?: boolean }) => Promise<void>
  updateClient: (id: string, patch: Partial<Client>) => Promise<void>
  cancelInvite: (id: string) => Promise<void>
  /** Abrir é só da Direção (RLS); o promotor acompanha. Nº do processo opcional. */
  saveClaim: (claim: Partial<Claim> & { client_id: string }) => Promise<string>
  /** Só a Direção (RLS). Reagenda o aviso para daqui a 3 dias. */
  addClaimNote: (claimId: string, body: string) => Promise<void>
  /** Direção: "sem novidades" — volta a avisar daqui a 3 dias. */
  snoozeClaim: (claimId: string) => Promise<void>
  saveColumnMap: (insurerId: string, mapping: ColumnMap) => Promise<void>
  /** Linhas de uma carga validada (usadas como base do ano seguinte). */
  getUploadRows: (uploadId: string) => Promise<InsurerUploadRow[]>
  /** Direção: comissão de cada linha das listas validadas (comissões dos promotores). */
  getCommissionLines: () => Promise<CommissionLine[]>
  /** Direção: faturação de cada lista validada por ramo (vista insurer_upload_lines). */
  getUploadLines: () => Promise<UploadLineTotal[]>
  /** Direção: grava a carga, atualiza prémios e confirma leads — numa transação. */
  validateUpload: (input: ValidateUploadInput) => Promise<void>
  reload: () => Promise<void>
}

const DataContext = createContext<DataApi | null>(null)

const empty: DataState = { loading: true, tenant: null, pendingMembers: [], profiles: [], insurers: [], clients: [], policies: [], leads: [], timesheets: [], claims: [], claimNotes: [], documents: [], columnMaps: [], uploads: [] }

const uid = () => crypto.randomUUID()

export function DataProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const [state, setState] = useState<DataState>(empty)

  // ---------------- Demo (guardado no aparelho) ----------------
  const [demoDb, setDemoDb] = useState(() => loadDb())
  useEffect(() => {
    if (isDemo) saveDb(getMode(), demoDb)
  }, [demoDb])

  const load = useCallback(async () => {
    if (!profile) return
    if (isDemo || !supabase) {
      // Simulação do RLS: promotor só vê o que é seu.
      const mine = profile.role === 'admin'
      const clients = mine ? demoDb.clients : demoDb.clients.filter((c) => c.promoter_id === profile.id)
      const ids = new Set(clients.map((c) => c.id))
      setState({
        loading: false,
        tenant: demoDb.tenant,
        pendingMembers: [],
        profiles: mine ? demoDb.profiles : demoDb.profiles.map((p) => (p.id === profile.id ? p : { ...p, phone: null, commission_rate: null })),
        insurers: demoDb.insurers,
        clients,
        policies: demoDb.policies.filter((p) => ids.has(p.client_id)),
        leads: mine ? demoDb.leads : demoDb.leads.filter((l) => l.promoter_id === profile.id),
        timesheets: demoDb.timesheets.filter((t) => ids.has(t.client_id)),
        claims: demoDb.claims.filter((c) => ids.has(c.client_id)),
        claimNotes: demoDb.claimNotes.filter((n) => demoDb.claims.some((c) => c.id === n.claim_id && ids.has(c.client_id))),
        documents: demoDb.documents.filter((d) => ids.has(d.client_id)),
        columnMaps: mine ? demoDb.columnMaps : [],
        uploads: mine ? demoDb.uploads : [],
      })
      return
    }
    const sb = supabase
    const [tenant, pending, profiles, insurers, clients, policies, leads, timesheets, claims, claimNotes, columnMaps, uploads, documents, team] = await Promise.all([
      supabase.from('tenants').select('id,name,slug,max_promoters').single(),
      supabase.from('pending_members').select('id,email,full_name,phone,role,created_at').order('created_at'),
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('insurers').select('id,name').order('name'),
      fetchAll((a, b) => sb.from('clients').select('*').order('name').order('id').range(a, b)),
      fetchAll((a, b) => sb.from('policies').select('*').order('id').range(a, b)),
      fetchAll((a, b) => sb.from('leads').select('*').order('created_at', { ascending: false }).order('id').range(a, b)),
      fetchAll((a, b) => sb.from('timesheet_confirmations').select('*').order('id').range(a, b)),
      fetchAll((a, b) => sb.from('claims').select('*').order('opened_at', { ascending: false }).order('id').range(a, b)),
      fetchAll((a, b) => sb.from('claim_notes').select('*').order('created_at').order('id').range(a, b)),
      supabase.from('insurer_column_maps').select('insurer_id,mapping,updated_at'),
      fetchAll((a, b) => sb.from('insurer_uploads').select('*').order('period', { ascending: false }).order('id').range(a, b)),
      fetchAll((a, b) => sb.from('documents').select('*').order('created_at', { ascending: false }).order('id').range(a, b)),
      // Promotor: só lê o próprio perfil; dos colegas recebe os nomes, sem telefone nem comissão.
      profile.role === 'admin' ? null : supabase.rpc('team_names').order('full_name'),
    ])
    const err = [tenant, pending, profiles, insurers, clients, policies, leads, timesheets, claims, claimNotes, columnMaps, uploads].find((r) => r.error)?.error
    if (err) throw err
    // A app pode ser publicada antes de o patch dos documentos correr: sem a tabela, o resto funciona.
    const noDocuments = !!documents.error && ['42P01', 'PGRST205'].includes((documents.error as { code?: string }).code ?? '')
    if (documents.error && !noDocuments) throw documents.error
    // Se team_names falhar (patch ainda por aplicar), só ficam por mostrar os nomes dos colegas.
    const own = new Set((profiles.data ?? []).map((p) => p.id))
    const colleagues = ((team?.data ?? []) as Profile[]).filter((p) => !own.has(p.id)).map((p) => ({ ...p, phone: null, commission_rate: null }))
    setState({
      loading: false,
      tenant: tenant.data,
      pendingMembers: pending.data ?? [],
      profiles: [
        ...(profiles.data ?? []).map((p) => ({ ...p, commission_rate: p.commission_rate == null ? null : Number(p.commission_rate) })),
        ...colleagues,
      ],
      insurers: insurers.data ?? [],
      clients: clients.data ?? [],
      policies: (policies.data ?? []).map((p) => ({ ...p, annual_premium: Number(p.annual_premium) })),
      leads: (leads.data ?? []).map((l) => ({ ...l, stage: normalizeStage(l.stage), estimated_premium: Number(l.estimated_premium) })),
      timesheets: timesheets.data ?? [],
      claims: claims.data ?? [],
      claimNotes: claimNotes.data ?? [],
      documents: noDocuments ? null : (documents.data ?? []),
      columnMaps: columnMaps.data ?? [],
      uploads: (uploads.data ?? []).map((u) => ({ ...u, total_premium: Number(u.total_premium), previous_total: u.previous_total === null ? null : Number(u.previous_total) })),
    })
  }, [profile, demoDb])

  useEffect(() => {
    void load()
  }, [load])

  // Realtime: qualquer alteração na mediadora recarrega (o RLS filtra o que chega).
  useEffect(() => {
    if (!supabase || !profile) return
    const sb = supabase
    // Uma carga grande gera milhares de eventos seguidos: basta recarregar uma vez no fim.
    let timer: ReturnType<typeof setTimeout> | undefined
    const channel = sb
      .channel('lusoseg-sync')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => {
        clearTimeout(timer)
        timer = setTimeout(() => void load(), 400)
      })
      .subscribe()
    return () => {
      clearTimeout(timer)
      void sb.removeChannel(channel)
    }
  }, [profile, load])

  const api = useMemo<DataApi>(() => {
    const sb = supabase
    const ensureOk = (r: { error: unknown }) => {
      if (r.error) throw r.error
    }
    return {
      ...state,
      reload: load,

      async saveLead(input) {
        // Associação pelo NIF: a lead fica ligada ao cliente com o mesmo contribuinte.
        const byNif = input.nif && !input.client_id ? state.clients.find((c) => c.nif === input.nif) : undefined
        const lead = byNif ? { ...input, client_id: byNif.id } : input
        if (!sb) {
          setDemoDb((db) => {
            const exists = lead.id && db.leads.some((l) => l.id === lead.id)
            const leads = exists
              ? db.leads.map((l) => (l.id === lead.id ? { ...l, ...lead } : l))
              : [
                  {
                    id: uid(), promoter_id: profile?.role === 'admin' ? (lead.promoter_id ?? null) : (profile?.id ?? null),
                    client_id: null, whatsapp: null, nif: null, line: null, target_insurer_id: null, estimated_premium: 0,
                    proposal_number: null, stage: 'novo' as const, follow_up_date: null, notes: null,
                    created_at: new Date().toISOString(), ...lead,
                  },
                  ...db.leads,
                ]
            return { ...db, leads }
          })
          return
        }
        ensureOk(await sb.from('leads').upsert(lead))
        await load()
      },

      async updateLead(id, patch) {
        const finalStage = patch.stage === 'confirmado' || patch.stage === 'perdido'
        const p = finalStage ? { ...patch, follow_up_date: null } : patch
        if (!sb) {
          setDemoDb((db) => ({ ...db, leads: db.leads.map((l) => (l.id === id ? { ...l, ...p } : l)) }))
          return
        }
        ensureOk(await sb.from('leads').update(p).eq('id', id))
        await load()
      },

      async saveClient(client) {
        const dup = client.nif ? state.clients.find((c) => c.nif === client.nif && c.id !== client.id) : undefined
        if (dup) throw new Error(`O NIF ${client.nif} já é de ${dup.name}. Junte as apólices a esse cliente.`)
        if (!sb) {
          setDemoDb((db) => {
            const exists = client.id && db.clients.some((c) => c.id === client.id)
            const clients = exists
              ? db.clients.map((c) => (c.id === client.id ? { ...c, ...client } : c))
              : [
                  ...db.clients,
                  {
                    id: uid(), promoter_id: profile?.role === 'admin' ? (client.promoter_id ?? null) : (profile?.id ?? null),
                    nif: null, phone: null, email: null, requires_timesheet: false, notes: null, ...client,
                  },
                ]
            return { ...db, clients }
          })
          return
        }
        ensureOk(await sb.from('clients').upsert(client))
        await load()
      },

      async savePolicy(policy) {
        if (!sb) {
          setDemoDb((db) => {
            const policies = [...db.policies, { id: uid(), active: true, ...policy }]
            return { ...db, policies, clients: reviveClients(db.clients, policies) }
          })
          return
        }
        ensureOk(await sb.from('policies').insert(policy))
        await load()
      },

      async updatePolicy(id, patch) {
        const current = state.policies.find((p) => p.id === id)
        const next = { ...current, ...patch }
        if (next.insurer_id && state.policies.some((p) => p.id !== id && p.insurer_id === next.insurer_id && p.policy_number === next.policy_number)) {
          throw new Error('Já existe uma apólice com este número nesta seguradora.')
        }
        if (!sb) {
          setDemoDb((db) => {
            const policies = db.policies.map((p) => (p.id === id ? stampCancel(p, patch) : p))
            return { ...db, policies, clients: reviveClients(db.clients, policies) }
          })
          return
        }
        ensureOk(await sb.from('policies').update(patch).eq('id', id))
        await load()
      },

      async addDocument({ client_id, policy_id, claim_id, file }) {
        const tenantId = state.tenant?.id
        if (!tenantId) throw new Error('Mediadora por carregar.')
        const path = newDocPath(tenantId, client_id, file.name)
        const row = { client_id, policy_id, claim_id, name: file.name.slice(-200), path, mime_type: docType(file.name) ?? null, size_bytes: file.size }
        await putFile(path, file)
        if (!sb) {
          setDemoDb((db) => ({ ...db, documents: [{ id: uid(), uploaded_by: profile?.id ?? null, created_at: new Date().toISOString(), ...row }, ...db.documents] }))
          return
        }
        const r = await sb.from('documents').insert(row)
        if (r.error) {
          await removeFile(path).catch(() => undefined) // não deixar um ficheiro sem registo
          throw r.error
        }
        await load()
      },

      async deleteDocument(doc) {
        if (!sb) {
          await removeFile(doc.path)
          setDemoDb((db) => ({ ...db, documents: db.documents.filter((d) => d.id !== doc.id) }))
          return
        }
        await removeFile(doc.path)
        ensureOk(await sb.from('documents').delete().eq('id', doc.id))
        await load()
      },

      async setTimesheetStatus(clientId, period, status) {
        if (!sb) {
          setDemoDb((db) => {
            const done = status === 'realizada'
            const row = {
              client_id: clientId, period, status,
              confirmed_at: done ? new Date().toISOString() : null,
              confirmed_by: done ? (profile?.id ?? null) : null,
            }
            const exists = db.timesheets.some((t) => t.client_id === clientId && t.period === period)
            const timesheets = exists
              ? db.timesheets.map((t) => (t.client_id === clientId && t.period === period ? { ...t, ...row } : t))
              : [...db.timesheets, { id: uid(), ...row }]
            return { ...db, timesheets }
          })
          return
        }
        // confirmed_at / confirmed_by são gravados pelo trigger na base de dados.
        ensureOk(await sb.from('timesheet_confirmations').upsert({ client_id: clientId, period, status }, { onConflict: 'client_id,period' }))
        await load()
      },

      async saveClaim(input) {
        const isNew = !input.id || !state.claims.some((c) => c.id === input.id)
        const claim = { ...input, id: input.id ?? uid(), ...('process_number' in input ? { process_number: input.process_number?.trim() || null } : {}) }
        if (isNew && profile?.role !== 'admin') throw new Error('Só a Direção abre sinistros.')
        if (!sb) {
          setDemoDb((db) => {
            const exists = !isNew
            if (exists) {
              const claims = db.claims.map((c) => {
                if (c.id !== claim.id) return c
                const next = { ...c, ...claim }
                if (next.status === 'encerrado') return { ...next, next_check_date: null, closed_at: c.closed_at ?? new Date().toISOString() }
                if (c.status === 'encerrado') return { ...next, closed_at: null, next_check_date: addDays(todayISO(), CLAIM_CHECK_DAYS) }
                return next
              })
              return { ...db, claims }
            }
            const opened = claim.opened_at ?? todayISO()
            const row: Claim = {
              process_number: null, policy_id: null, insurer_id: null, description: null, status: 'aberto', opened_at: opened,
              last_update_at: new Date().toISOString(), next_check_date: addDays(opened, CLAIM_CHECK_DAYS), closed_at: null, ...claim,
            }
            return { ...db, claims: [row, ...db.claims] }
          })
          return claim.id
        }
        ensureOk(isNew ? await sb.from('claims').insert(claim) : await sb.from('claims').update(claim).eq('id', claim.id))
        await load()
        return claim.id
      },

      async addClaimNote(claimId, body) {
        if (!sb) {
          if (profile?.role !== 'admin') throw new Error('Só a Direção pode escrever notas.')
          setDemoDb((db) => ({
            ...db,
            claimNotes: [...db.claimNotes, { id: uid(), claim_id: claimId, author_id: profile.id, body, created_at: new Date().toISOString() }],
            claims: db.claims.map((c) =>
              c.id === claimId
                ? { ...c, last_update_at: new Date().toISOString(), status: c.status === 'aberto' ? 'em_curso' : c.status, next_check_date: c.status === 'encerrado' ? null : addDays(todayISO(), CLAIM_CHECK_DAYS) }
                : c,
            ),
          }))
          return
        }
        ensureOk(await sb.from('claim_notes').insert({ claim_id: claimId, body }))
        await load()
      },

      async snoozeClaim(claimId) {
        const next_check_date = addDays(todayISO(), CLAIM_CHECK_DAYS)
        if (!sb) {
          setDemoDb((db) => ({ ...db, claims: db.claims.map((c) => (c.id === claimId ? { ...c, next_check_date } : c)) }))
          return
        }
        ensureOk(await sb.from('claims').update({ next_check_date }).eq('id', claimId))
        await load()
      },

      async addMember(m) {
        if (!sb) {
          const activeCount = demoDb.profiles.filter((p) => p.role === 'promoter' && p.active).length
          if (m.role === 'promoter' && activeCount >= demoDb.tenant.max_promoters) {
            throw new Error(`Limite de ${demoDb.tenant.max_promoters} promotores do plano atingido.`)
          }
          setDemoDb((db) => ({
            ...db,
            profiles: [
              ...db.profiles,
              {
                id: uid(), tenant_id: db.tenant.id, role: m.role, full_name: m.full_name, phone: m.phone, active: true,
                ...(m.role === 'promoter' ? { commission_rate: m.commission_rate ?? null, app_access: m.app_access ?? true } : {}),
              },
            ],
          }))
          return
        }
        if (m.app_access === false) {
          ensureOk(await sb.from('profiles').insert({
            tenant_id: profile?.tenant_id ?? state.tenant?.id, role: 'promoter', full_name: m.full_name, phone: m.phone,
            app_access: false, ...(m.commission_rate == null ? {} : { commission_rate: m.commission_rate }),
          }))
          await load()
          return
        }
        ensureOk(await sb.from('pending_members').insert({ email: m.email, full_name: m.full_name, phone: m.phone, role: m.role }))
        await load()
      },

      async cancelInvite(id) {
        if (!sb) return
        ensureOk(await sb.from('pending_members').delete().eq('id', id))
        await load()
      },

      async updateClient(id, patch) {
        const dup = patch.nif ? state.clients.find((c) => c.nif === patch.nif && c.id !== id) : undefined
        if (dup) throw new Error(`O NIF ${patch.nif} já é de ${dup.name}.`)
        if (!sb) {
          setDemoDb((db) => ({
            ...db,
            clients: db.clients.map((c) => (c.id === id ? stampCancel(c, patch) : c)),
            // Anular o cliente anula as apólices dele (na base de dados é um trigger).
            policies: patch.active === false
              ? db.policies.map((p) => (p.client_id === id && p.active ? stampCancel(p, { active: false, cancel_reason: patch.cancel_reason ?? 'Cliente anulado' }) : p))
              : db.policies,
          }))
          return
        }
        ensureOk(await sb.from('clients').update(patch).eq('id', id))
        await load()
      },

      async saveColumnMap(insurerId, mapping) {
        if (!sb) {
          setDemoDb((db) => ({
            ...db,
            columnMaps: [...db.columnMaps.filter((m) => m.insurer_id !== insurerId), { insurer_id: insurerId, mapping, updated_at: new Date().toISOString() }],
          }))
          return
        }
        ensureOk(await sb.from('insurer_column_maps').upsert({ insurer_id: insurerId, mapping, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id,insurer_id' }))
        await load()
      },

      async getUploadLines() {
        if (!sb) {
          const lineOf = new Map(demoDb.policies.map((p) => [p.id, p.line]))
          const totals = new Map<string, UploadLineTotal>()
          for (const [upload_id, rows] of Object.entries(demoDb.uploadRows)) {
            for (const r of rows.filter((x) => x.status !== 'em_falta')) {
              const line = (r.policy_id && lineOf.get(r.policy_id)) || r.line?.trim() || 'Não indicado'
              const k = `${upload_id}|${line}`
              const t = totals.get(k) ?? { upload_id, line, total: 0 }
              t.total = Math.round((t.total + r.premium) * 100) / 100
              totals.set(k, t)
            }
          }
          return [...totals.values()]
        }
        const r = await fetchAll((a, b) => sb.from('insurer_upload_lines').select('upload_id,line,total').order('upload_id').order('line').range(a, b))
        ensureOk(r)
        return (r.data ?? []).map((x) => ({ ...x, total: Number(x.total) }))
      },

      async getCommissionLines() {
        if (!sb) {
          return Object.entries(demoDb.uploadRows).flatMap(([upload_id, rows]) =>
            rows.filter((r) => r.commission).map((r) => ({ upload_id, policy_id: r.policy_id, commission: r.commission! })),
          )
        }
        const r = await fetchAll((a, b) => sb.from('insurer_upload_rows').select('upload_id,policy_id,commission').not('commission', 'is', null).order('id').range(a, b))
        ensureOk(r)
        return (r.data ?? []).map((x) => ({ ...x, commission: Number(x.commission) }))
      },

      async getUploadRows(uploadId) {
        if (!sb) return demoDb.uploadRows[uploadId] ?? []
        const r = await fetchAll((a, b) => sb.from('insurer_upload_rows').select('*').eq('upload_id', uploadId).order('id').range(a, b))
        ensureOk(r)
        return (r.data ?? []).map((x) => ({ ...x, premium: Number(x.premium), commission: x.commission == null ? null : Number(x.commission) })) as InsurerUploadRow[]
      },

      async validateUpload(input) {
        if (profile?.role !== 'admin') throw new Error('Apenas a Direção pode validar o batimento.')
        if (!sb) {
          setDemoDb((db) => applyUploadLocally(db, input, profile.id))
          return
        }
        ensureOk(
          await sb.rpc('validate_insurer_upload', {
            p_upload: {
              insurer_id: input.insurer_id, period: input.period, file_name: input.file_name,
              total_premium: input.total_premium, previous_total: input.previous_total, summary: input.summary,
              create_new: input.createNew,
            },
            p_rows: input.rows,
            p_premiums: input.premiums,
            p_leads: input.leadIds,
          }),
        )
        await load()
      },

      async updateProfile(id, patch) {
        if (!sb) {
          setDemoDb((db) => ({ ...db, profiles: db.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
          return
        }
        const { app_access: _ignored, ...dbPatch } = patch
        ensureOk(await sb.from('profiles').update(dbPatch).eq('id', id))
        await load()
      },

      async setProfileActive(id, active) {
        if (!sb) {
          const activeCount = demoDb.profiles.filter((p) => p.role === 'promoter' && p.active).length
          if (active && activeCount >= demoDb.tenant.max_promoters) {
            throw new Error(`Limite de ${demoDb.tenant.max_promoters} promotores do plano atingido.`)
          }
          setDemoDb((db) => ({ ...db, profiles: db.profiles.map((p) => (p.id === id ? { ...p, active } : p)) }))
          return
        }
        ensureOk(await sb.from('profiles').update({ active }).eq('id', id))
        await load()
      },
    }
  }, [state, load, profile, demoDb])

  return <DataContext.Provider value={api}>{children}</DataContext.Provider>
}

/** Modo demo: data da anulação (na base de dados é o trigger guard_cancellation). */
function stampCancel<T extends { active?: boolean; cancelled_at?: string | null; cancel_reason?: string | null }>(row: T, patch: Partial<T>): T {
  const next = { ...row, ...patch }
  if (next.active !== false) return { ...next, cancelled_at: null, cancel_reason: null }
  return { ...next, cancelled_at: row.active === false ? row.cancelled_at : new Date().toISOString() }
}

/** Modo demo: um cliente anulado com uma apólice ativa volta à carteira. */
const reviveClients = (clients: Client[], policies: Policy[]) =>
  clients.map((c) => (!isActiveClient(c) && policies.some((p) => p.active && p.client_id === c.id) ? stampCancel(c, { active: true }) : c))

/**
 * Modo demo: o mesmo que validate_insurer_upload (supabase/schema.sql) faz na base de dados.
 * Prémios, dados das coincidentes, clientes e apólices novas, ligação e confirmação das leads.
 */
function applyUploadLocally(db: LocalDb, input: ValidateUploadInput, userId: string): LocalDb {
  const old = db.uploads.find((u) => u.insurer_id === input.insurer_id && u.period === input.period)
  const id = uid()
  const month = Number(input.period.slice(5)) || new Date().getMonth() + 1
  const premiums = new Map(input.premiums.map((p) => [p.policy_id, p.annual_premium]))
  let clients = [...db.clients]
  let policies = db.policies.map((p) => (premiums.has(p.id) ? { ...p, annual_premium: premiums.get(p.id)! } : p))
  let leads = [...db.leads]
  const created = new Set<string>()
  let newPolicies = 0
  const fill = (cid: string, r: { nif: string | null; phone: string | null; email: string | null }) => {
    clients = clients.map((c) => (c.id === cid ? { ...c, nif: c.nif ?? r.nif, phone: c.phone ?? r.phone, email: c.email ?? r.email } : c))
  }

  const rows: InsurerUploadRow[] = input.rows.map(({ client_id, lead_id, promoter_id, ...row }) => {
    const nif = validNif(row.nif)
    const contact = { nif, phone: row.phone?.trim() || null, email: row.email?.includes('@') ? row.email.trim().toLowerCase() : null }
    if (row.status === 'coincide' && row.policy_id) {
      const pol = policies.find((p) => p.id === row.policy_id)
      if (pol) {
        policies = policies.map((p) => (p.id === pol.id ? { ...p, insured_object: row.insured_object || p.insured_object, renewal_month: row.renewal_month ?? p.renewal_month } : p))
        fill(pol.client_id, contact)
      }
      return row
    }
    if (row.status !== 'nova' || !input.createNew) return row

    const lead = lead_id ? leads.find((l) => l.id === lead_id) : undefined
    const name = row.holder_name?.trim() || lead?.name || `Tomador da apólice ${row.policy_number}`
    let client =
      clients.find((c) => c.id === client_id) ??
      (nif ? clients.find((c) => c.nif === nif) : clients.find((c) => created.has(c.id) && c.name.toLowerCase() === name.toLowerCase()))
    if (!client) {
      client = {
        id: uid(), promoter_id: promoter_id ?? lead?.promoter_id ?? null, name, nif, phone: contact.phone ?? lead?.whatsapp ?? null, email: contact.email,
        requires_timesheet: false, notes: `Criado pelo batimento da lista ${input.period}.`,
      }
      clients = [...clients, client]
      created.add(client.id)
    } else {
      fill(client.id, contact)
    }
    const cid = client.id
    // Um cliente que já existe continua com quem está: a apólice nova é que fica com o promotor
    // indicado. Só um cliente sem promotor e sem apólices passa para ele.
    const given = promoter_id ?? (created.has(cid) ? lead?.promoter_id : null) ?? null
    let current = clients.find((c) => c.id === cid)!.promoter_id
    const setPromoter = (id: string | null) => {
      clients = clients.map((c) => (c.id === cid ? { ...c, promoter_id: id } : c))
      current = id
    }
    if (given && !current && !policies.some((p) => p.client_id === cid)) setPromoter(given)
    else if (promoter_id !== undefined && !given && current && created.has(cid)) {
      // Cliente criado nesta lista e afinal partilhado com a Direção: fica com a Direção.
      const first = current
      policies = policies.map((p) => (p.client_id === cid ? { ...p, promoter_id: p.promoter_id ?? first } : p))
      setPromoter(null)
    }
    const policyPromoter = given === current ? null : given

    const line = row.line?.trim() || 'Não indicado'
    const premium = Math.max(row.premium, 0)
    const same = policies.find((p) => p.insurer_id === input.insurer_id && p.policy_number === row.policy_number)
    let policyId: string
    if (same) {
      policyId = same.id
      policies = policies.map((p) =>
        p.id === same.id
          ? { ...p, client_id: cid, promoter_id: promoter_id === undefined ? p.promoter_id : policyPromoter, active: true, cancelled_at: null, cancel_reason: null, line: row.line?.trim() || p.line, insured_object: row.insured_object || p.insured_object, renewal_month: row.renewal_month ?? p.renewal_month, annual_premium: premium }
          : p,
      )
    } else {
      policyId = uid()
      policies = [
        ...policies,
        { id: policyId, client_id: cid, promoter_id: policyPromoter, policy_number: row.policy_number, insurer_id: input.insurer_id, line, insured_object: row.insured_object || null, renewal_month: row.renewal_month ?? month, annual_premium: premium, active: true },
      ]
    }
    newPolicies++
    if (lead) leads = leads.map((l) => (l.id === lead.id ? { ...l, client_id: l.client_id ?? cid } : l))
    return { ...row, policy_id: policyId }
  })

  const leadIds = new Set(input.leadIds)
  leads = leads.map((l) => (leadIds.has(l.id) && l.stage === 'fechado_aguardando' ? { ...l, stage: 'confirmado' as const, follow_up_date: null } : l))
  const uploadRows = { ...db.uploadRows, [id]: rows }
  if (old) delete uploadRows[old.id]
  return {
    ...db,
    uploads: [
      {
        id, insurer_id: input.insurer_id, period: input.period, file_name: input.file_name, row_count: rows.filter((r) => r.status !== 'em_falta').length,
        total_premium: input.total_premium, previous_total: input.previous_total,
        summary: { ...input.summary, clientes_criados: created.size, apolices_criadas: newPolicies },
        validated_at: new Date().toISOString(), validated_by: userId,
      },
      ...db.uploads.filter((u) => u !== old),
    ],
    uploadRows,
    clients: reviveClients(clients, policies),
    policies,
    leads,
  }
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData fora de DataProvider')
  return ctx
}

/** Helpers de lookup reutilizados pelos ecrãs. */
export function useLookups() {
  const { profiles, insurers, clients } = useData()
  return useMemo(() => {
    const p = new Map(profiles.map((x) => [x.id, x.full_name]))
    const i = new Map(insurers.map((x) => [x.id, x.name]))
    const c = new Map(clients.map((x) => [x.id, x]))
    return {
      promoterName: (id: string | null) => (id ? (p.get(id) ?? '—') : '—'),
      /** Autor de notas e confirmações: sem perfil = administrador do sistema (Impact Force). */
      authorName: (id: string | null) => (id ? (p.get(id) ?? '—') : 'Administrador do sistema'),
      insurerName: (id: string | null) => (id ? (i.get(id) ?? '—') : '—'),
      client: (id: string) => c.get(id),
    }
  }, [profiles, insurers, clients])
}
