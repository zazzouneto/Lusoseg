import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { isDemo, supabase } from '@/lib/supabase'
import type { Client, Insurer, Lead, Policy, Profile, TimesheetConfirmation, TimesheetStatus } from '@/lib/types'
import { useAuth } from '@/lib/auth'
import * as demo from './demo'

/**
 * Camada de dados única para a app.
 * - Supabase: lê tudo o que o RLS permite e volta a carregar em eventos Realtime.
 * - Demo: dados em memória, filtrados por papel para simular o RLS.
 */
interface DataState {
  loading: boolean
  profiles: Profile[]
  insurers: Insurer[]
  clients: Client[]
  policies: Policy[]
  leads: Lead[]
  timesheets: TimesheetConfirmation[]
}

interface DataApi extends DataState {
  saveLead: (lead: Partial<Lead> & { name: string }) => Promise<void>
  updateLead: (id: string, patch: Partial<Lead>) => Promise<void>
  saveClient: (client: Partial<Client> & { name: string }) => Promise<void>
  savePolicy: (policy: Omit<Policy, 'id' | 'active'>) => Promise<void>
  setTimesheetStatus: (clientId: string, period: string, status: TimesheetStatus) => Promise<void>
  setProfileActive: (id: string, active: boolean) => Promise<void>
  reload: () => Promise<void>
}

const DataContext = createContext<DataApi | null>(null)

const empty: DataState = { loading: true, profiles: [], insurers: [], clients: [], policies: [], leads: [], timesheets: [] }

const uid = () => crypto.randomUUID()

export function DataProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const [state, setState] = useState<DataState>(empty)

  // ---------------- Demo (em memória) ----------------
  const [demoDb, setDemoDb] = useState(() => ({
    profiles: demo.demoProfiles,
    insurers: demo.demoInsurers,
    clients: demo.demoClients,
    policies: demo.demoPolicies,
    leads: demo.demoLeads,
    timesheets: demo.demoTimesheets,
  }))

  const load = useCallback(async () => {
    if (!profile) return
    if (isDemo || !supabase) {
      // Simulação do RLS: promotor só vê o que é seu.
      const mine = profile.role === 'admin'
      const clients = mine ? demoDb.clients : demoDb.clients.filter((c) => c.promoter_id === profile.id)
      const ids = new Set(clients.map((c) => c.id))
      setState({
        loading: false,
        profiles: demoDb.profiles,
        insurers: demoDb.insurers,
        clients,
        policies: demoDb.policies.filter((p) => ids.has(p.client_id)),
        leads: mine ? demoDb.leads : demoDb.leads.filter((l) => l.promoter_id === profile.id),
        timesheets: demoDb.timesheets.filter((t) => ids.has(t.client_id)),
      })
      return
    }
    const [profiles, insurers, clients, policies, leads, timesheets] = await Promise.all([
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('insurers').select('id,name').order('name'),
      supabase.from('clients').select('*').order('name'),
      supabase.from('policies').select('*'),
      supabase.from('leads').select('*').order('created_at', { ascending: false }),
      supabase.from('timesheet_confirmations').select('*'),
    ])
    const err = [profiles, insurers, clients, policies, leads, timesheets].find((r) => r.error)?.error
    if (err) throw err
    setState({
      loading: false,
      profiles: profiles.data ?? [],
      insurers: insurers.data ?? [],
      clients: clients.data ?? [],
      policies: (policies.data ?? []).map((p) => ({ ...p, annual_premium: Number(p.annual_premium) })),
      leads: (leads.data ?? []).map((l) => ({ ...l, estimated_premium: Number(l.estimated_premium) })),
      timesheets: timesheets.data ?? [],
    })
  }, [profile, demoDb])

  useEffect(() => {
    void load()
  }, [load])

  // Realtime: qualquer alteração na mediadora recarrega (o RLS filtra o que chega).
  useEffect(() => {
    if (!supabase || !profile) return
    const sb = supabase
    const channel = sb
      .channel('lusoseg-sync')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => void load())
      .subscribe()
    return () => {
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

      async saveLead(lead) {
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
          setDemoDb((db) => ({ ...db, policies: [...db.policies, { id: uid(), active: true, ...policy }] }))
          return
        }
        ensureOk(await sb.from('policies').insert(policy))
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

      async setProfileActive(id, active) {
        if (!sb) {
          const activeCount = demoDb.profiles.filter((p) => p.role === 'promoter' && p.active).length
          if (active && activeCount >= demo.demoTenant.max_promoters) {
            throw new Error(`Limite de ${demo.demoTenant.max_promoters} promotores ativos atingido.`)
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
      insurerName: (id: string | null) => (id ? (i.get(id) ?? '—') : '—'),
      client: (id: string) => c.get(id),
    }
  }, [profiles, insurers, clients])
}
