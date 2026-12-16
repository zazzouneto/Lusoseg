import type { Claim, ClaimNote, Client, Insurer, InsurerColumnMap, InsurerUpload, InsurerUploadRow, Lead, Policy, Profile, Tenant, TimesheetConfirmation } from '@/lib/types'
import * as demo from './demo'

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
  columnMaps: InsurerColumnMap[]
  uploads: InsurerUpload[]
  uploadRows: Record<string, InsurerUploadRow[]>
}

const MODE_KEY = 'lusoseg:modo'
const dbKey = (m: DemoMode) => `lusoseg:db:${m}`

export const getMode = (): DemoMode => (localStorage.getItem(MODE_KEY) === 'zero' ? 'zero' : 'exemplo')
export const setMode = (m: DemoMode) => localStorage.setItem(MODE_KEY, m)

export function seed(m: DemoMode): LocalDb {
  if (m === 'zero') {
    return {
      tenant: { ...demo.demoTenant, name: 'A sua mediadora' },
      profiles: [{ ...demo.demoProfiles[0] }],
      insurers: demo.demoInsurers,
      clients: [], policies: [], leads: [], timesheets: [], claims: [], claimNotes: [], columnMaps: [], uploads: [], uploadRows: {},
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
    columnMaps: [],
    uploads: demo.demoUploads,
    uploadRows: demo.demoUploadRows,
  }
}

export function loadDb(m: DemoMode = getMode()): LocalDb {
  try {
    const raw = localStorage.getItem(dbKey(m))
    if (raw) return { ...seed(m), ...(JSON.parse(raw) as Partial<LocalDb>) }
  } catch {
    /* dados corrompidos → volta ao início */
  }
  return seed(m)
}

export const saveDb = (m: DemoMode, db: LocalDb) => localStorage.setItem(dbKey(m), JSON.stringify(db))
export const resetDb = (m: DemoMode) => localStorage.removeItem(dbKey(m))

/**
 * Códigos de ativação da DEMONSTRAÇÃO (em produção os códigos vivem no Supabase).
 * O do piloto cria a More Segurgal com o promotor Luiz já na equipa.
 */
const DEMO_CODES: Record<string, { tenant: Tenant; members: { full_name: string; role: 'promoter' }[] }> = {
  'LSG-SEGU-RGAL-2026': {
    tenant: { id: 't1', name: 'More Segurgal — Sociedade Mediação de Seguros', slug: 'segurgal', max_promoters: 30 },
    members: [{ full_name: 'Luiz', role: 'promoter' }],
  },
}
export const DEMO_PILOT_CODE = 'LSG-SEGU-RGAL-2026'

/** Ativa uma mediadora nova na base local 'zero'. Devolve o id da Direção criada. */
export function activateDemo(code: string, adminName: string): string {
  const plan = DEMO_CODES[code.trim().toUpperCase()]
  if (!plan) throw new Error('Código de ativação inválido.')
  const adminId = crypto.randomUUID()
  const db: LocalDb = {
    ...seed('zero'),
    tenant: plan.tenant,
    profiles: [
      { id: adminId, tenant_id: plan.tenant.id, role: 'admin', full_name: adminName.trim() || 'Direção Geral', phone: null, active: true },
      ...plan.members.map((m) => ({ id: crypto.randomUUID(), tenant_id: plan.tenant.id, role: m.role, full_name: m.full_name, phone: null, active: true })),
    ],
  }
  saveDb('zero', db)
  setMode('zero')
  return adminId
}
