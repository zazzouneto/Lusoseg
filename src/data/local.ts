import type { Claim, ClaimNote, Client, Insurer, Lead, Policy, Profile, TimesheetConfirmation } from '@/lib/types'
import * as demo from './demo'

/**
 * Base de dados local do MODO DEMO (sem Supabase), guardada no aparelho (localStorage).
 * - 'exemplo': carteira fictícia para demonstrar a app.
 * - 'zero':    só a Direção e a lista de seguradoras — para mostrar como os dados nascem.
 */
export type DemoMode = 'exemplo' | 'zero'

export interface LocalDb {
  profiles: Profile[]
  insurers: Insurer[]
  clients: Client[]
  policies: Policy[]
  leads: Lead[]
  timesheets: TimesheetConfirmation[]
  claims: Claim[]
  claimNotes: ClaimNote[]
}

const MODE_KEY = 'lusoseg:modo'
const dbKey = (m: DemoMode) => `lusoseg:db:${m}`

export const getMode = (): DemoMode => (localStorage.getItem(MODE_KEY) === 'zero' ? 'zero' : 'exemplo')
export const setMode = (m: DemoMode) => localStorage.setItem(MODE_KEY, m)

export function seed(m: DemoMode): LocalDb {
  if (m === 'zero') {
    return {
      profiles: [{ ...demo.demoProfiles[0] }],
      insurers: demo.demoInsurers,
      clients: [], policies: [], leads: [], timesheets: [], claims: [], claimNotes: [],
    }
  }
  return {
    profiles: demo.demoProfiles,
    insurers: demo.demoInsurers,
    clients: demo.demoClients,
    policies: demo.demoPolicies,
    leads: demo.demoLeads,
    timesheets: demo.demoTimesheets,
    claims: demo.demoClaims,
    claimNotes: demo.demoClaimNotes,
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
