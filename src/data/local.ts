import { normalizeStage, type Claim, ClaimNote, Client, Insurer, InsurerColumnMap, InsurerUpload, InsurerUploadRow, ClientDocument, Lead, Policy, Profile, Tenant, TimesheetConfirmation } from '@/lib/types'
import * as demo from './demo'
import { demoCodes, markDemoCodeUsed } from '@/lib/platform'

/**
 * Base de dados local do MODO DEMO (sem Supabase), guardada no aparelho (localStorage).
 * - 'exemplo': carteira fictícia para demonstrar a app.
 * - 'zero':    só a Direção e a lista de seguradoras — para mostrar como os dados nascem.
 */
export type DemoMode = 'exemplo' | 'zero'

export interface LocalDb {
  tenant: Tenant
  profiles: Profile[]
  insurers: Insurer[]
  clients: Client[]
  policies: Policy[]
  leads: Lead[]
  timesheets: TimesheetConfirmation[]
  claims: Claim[]
  claimNotes: ClaimNote[]
  documents: ClientDocument[]
  columnMaps: InsurerColumnMap[]
  uploads: InsurerUpload[]
  uploadRows: Record<string, InsurerUploadRow[]>
}

const MODE_KEY = 'lusoseg:modo'
// Os dados de exemplo mudaram com as regras de dez/2026 (v2); a base "zero" é migrada no lugar.
const dbKey = (m: DemoMode) => (m === 'exemplo' ? 'lusoseg:db:v2:exemplo' : `lusoseg:db:${m}`)

export const getMode = (): DemoMode => (localStorage.getItem(MODE_KEY) === 'zero' ? 'zero' : 'exemplo')
export const setMode = (m: DemoMode) => localStorage.setItem(MODE_KEY, m)

export function seed(m: DemoMode): LocalDb {
  if (m === 'zero') {
    return {
      tenant: { ...demo.demoTenant, name: 'A sua mediadora' },
      profiles: [{ ...demo.demoProfiles[0] }],
      insurers: demo.demoInsurers,
      clients: [], policies: [], leads: [], timesheets: [], claims: [], claimNotes: [], documents: [], columnMaps: [], uploads: [], uploadRows: {},
    }
  }
  return {
    tenant: demo.demoTenant,
    profiles: demo.demoProfiles,
    insurers: demo.demoInsurers,
    clients: demo.demoClients,
    policies: demo.demoPolicies,
    leads: demo.demoLeads,
    timesheets: demo.demoTimesheets,
    claims: demo.demoClaims,
    claimNotes: demo.demoClaimNotes,
    documents: demo.demoDocuments,
    columnMaps: [],
    uploads: demo.demoUploads,
    uploadRows: demo.demoUploadRows,
  }
}

export function loadDb(m: DemoMode = getMode()): LocalDb {
  try {
    const raw = localStorage.getItem(dbKey(m))
    if (raw) return migrate({ ...seed(m), ...(JSON.parse(raw) as Partial<LocalDb>) })
  } catch {
    /* dados corrompidos → volta ao início */
  }
  return seed(m)
}

/** Bases guardadas antes das regras novas: seguradoras novas e etapas antigas das leads. */
function migrate(db: LocalDb): LocalDb {
  const names = new Set(db.insurers.map((i) => i.name.toLowerCase()))
  const missing = demo.DEMO_INSURER_NAMES.filter((n) => !names.has(n.toLowerCase()))
  return {
    ...db,
    insurers: [...db.insurers, ...missing.map((name) => ({ id: crypto.randomUUID(), name }))],
    leads: db.leads.map((l) => ({ ...l, stage: normalizeStage(l.stage) })),
  }
}

export const saveDb = (m: DemoMode, db: LocalDb) => localStorage.setItem(dbKey(m), JSON.stringify(db))
export const resetDb = (m: DemoMode) => localStorage.removeItem(dbKey(m))

/** Código do piloto na demonstração (em produção os códigos vivem no Supabase). */
export const DEMO_PILOT_CODE = 'LSG-SEGU-RGAL-2026'

/**
 * Ativa uma mediadora nova na base local 'zero' com um código de demonstração
 * (o do piloto ou um gerado no painel Impact Force). Devolve o id da Direção criada.
 */
export function activateDemo(code: string, adminName: string): string {
  const row = demoCodes().find((c) => c.code === code.trim().toUpperCase())
  if (!row) throw new Error('Código de ativação inválido.')
  if (row.redeemed_at && row.code !== DEMO_PILOT_CODE) throw new Error('Este código já foi usado.')
  const tenant: Tenant = { id: row.code === DEMO_PILOT_CODE ? 't1' : crypto.randomUUID(), name: row.plan.tenant_name, slug: row.plan.slug, max_promoters: row.plan.max_promoters }
  const adminId = crypto.randomUUID()
  const db: LocalDb = {
    ...seed('zero'),
    tenant,
    profiles: [
      { id: adminId, tenant_id: tenant.id, role: 'admin', full_name: adminName.trim() || 'Direção Geral', phone: null, active: true },
      ...row.plan.members.map((m) => ({ id: crypto.randomUUID(), tenant_id: tenant.id, role: m.role, full_name: m.full_name, phone: null, active: true })),
    ],
  }
  saveDb('zero', db)
  setMode('zero')
  markDemoCodeUsed(row.code, tenant.id)
  return adminId
}
