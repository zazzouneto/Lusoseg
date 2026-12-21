import { supabase } from './supabase'
import { loadDb } from '@/data/local'

/**
 * Painel Impact Force (dono da plataforma).
 * - Supabase: funções platform_* (só para quem está em platform_admins).
 * - Demo: códigos guardados neste aparelho; a Direção da demonstração faz de Impact Force.
 */

export interface PlanMember {
  full_name: string
  email: string
  role: 'promoter' | 'admin'
}

export interface Plan {
  tenant_name: string
  slug: string
  max_promoters: number
  members: PlanMember[]
}

export interface CodeRow {
  code: string
  plan: Plan
  created_at: string
  expires_at: string | null
  redeemed_at: string | null
  tenant_id: string | null
}

export interface TenantRow {
  id: string
  name: string
  slug: string
  max_promoters: number
  created_at: string
  admins: number
  promoters: number
  pending: number
  clients: number
}

export interface Overview {
  codes: CodeRow[]
  tenants: TenantRow[]
}

// ---------------- Demo ----------------
const CODES_KEY = 'lusoseg:codigos'
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const PILOT: CodeRow = {
  code: 'LSG-SEGU-RGAL-2026',
  plan: { tenant_name: 'More Segurgal — Sociedade Mediação de Seguros', slug: 'segurgal', max_promoters: 30, members: [{ full_name: 'Luiz', email: 'luiz@exemplo.pt', role: 'promoter' }] },
  created_at: '2026-12-16T12:00:00Z',
  expires_at: null,
  redeemed_at: null,
  tenant_id: null,
}

export function demoCodes(): CodeRow[] {
  try {
    const saved = JSON.parse(localStorage.getItem(CODES_KEY) ?? '[]') as CodeRow[]
    return saved.some((c) => c.code === PILOT.code) ? saved : [...saved, PILOT]
  } catch {
    return [PILOT]
  }
}
const saveDemoCodes = (codes: CodeRow[]) => localStorage.setItem(CODES_KEY, JSON.stringify(codes))

/** Marca um código de demonstração como usado (chamado pela ativação local). */
export function markDemoCodeUsed(code: string, tenantId: string) {
  saveDemoCodes(demoCodes().map((c) => (c.code === code ? { ...c, redeemed_at: new Date().toISOString(), tenant_id: tenantId } : c)))
}

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('')
  return `LSG-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`
}

function validate(plan: Plan, existingSlugs: string[]) {
  if (!plan.tenant_name.trim()) throw new Error('Indique o nome da mediadora.')
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(plan.slug)) throw new Error('Identificador inválido: use 2 a 40 letras minúsculas, números ou hífenes.')
  if (existingSlugs.includes(plan.slug)) throw new Error(`Já existe uma mediadora ou um código por usar com o identificador "${plan.slug}".`)
  if (plan.max_promoters < 1 || plan.max_promoters > 500) throw new Error('O limite de promotores tem de estar entre 1 e 500.')
  for (const m of plan.members) {
    if (!m.full_name.trim()) throw new Error('Todos os membros precisam de nome.')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.email)) throw new Error(`Email inválido: ${m.email || '(vazio)'}`)
  }
  if (plan.members.filter((m) => m.role === 'promoter').length > plan.max_promoters) throw new Error(`Há mais promotores do que o limite do plano (${plan.max_promoters}).`)
}

function demoTenants(): TenantRow[] {
  return (['exemplo', 'zero'] as const).flatMap((mode) => {
    const raw = localStorage.getItem(`lusoseg:db:${mode}`)
    if (!raw && mode === 'zero') return []
    const db = loadDb(mode)
    return [
      {
        id: `${mode}:${db.tenant.id}`,
        name: mode === 'exemplo' ? `${db.tenant.name} (dados de exemplo)` : db.tenant.name,
        slug: db.tenant.slug,
        max_promoters: db.tenant.max_promoters,
        created_at: '2026-12-16T12:00:00Z',
        admins: db.profiles.filter((p) => p.role === 'admin' && p.active).length,
        promoters: db.profiles.filter((p) => p.role === 'promoter' && p.active).length,
        pending: 0,
        clients: db.clients.length,
      },
    ]
  })
}

// ---------------- API ----------------
export async function isPlatformAdmin(): Promise<boolean> {
  if (!supabase) return false
  const { data, error } = await supabase.rpc('is_platform_admin')
  return !error && data === true
}

export async function getOverview(): Promise<Overview> {
  if (!supabase) return { codes: demoCodes().sort((a, b) => b.created_at.localeCompare(a.created_at)), tenants: demoTenants() }
  const { data, error } = await supabase.rpc('platform_overview')
  if (error) throw error
  return data as Overview
}

export async function generateCode(plan: Plan, expiresAt: string | null): Promise<string> {
  const clean: Plan = {
    ...plan,
    tenant_name: plan.tenant_name.trim(),
    slug: plan.slug.trim().toLowerCase(),
    members: plan.members.map((m) => ({ ...m, full_name: m.full_name.trim(), email: m.email.trim().toLowerCase() })),
  }
  if (!supabase) {
    const codes = demoCodes()
    validate(clean, [...demoTenants().map((t) => t.slug), ...codes.filter((c) => !c.redeemed_at).map((c) => c.plan.slug)])
    const code = randomCode()
    saveDemoCodes([{ code, plan: clean, created_at: new Date().toISOString(), expires_at: expiresAt, redeemed_at: null, tenant_id: null }, ...codes])
    return code
  }
  const { data, error } = await supabase.rpc('platform_generate_code', { p_plan: clean, p_expires_at: expiresAt })
  if (error) throw error
  return data as string
}

/** Ativa um código sem ficar na equipa: a Direção e os promotores entram depois por convite. */
export async function activateCode(code: string) {
  if (!supabase) throw new Error('Na demonstração use "Ativar código" no ecrã de entrada.')
  const { error } = await supabase.rpc('platform_activate_code', { p_code: code })
  if (error) throw error
}

export async function revokeCode(code: string) {
  if (!supabase) {
    saveDemoCodes(demoCodes().filter((c) => c.code !== code || c.redeemed_at))
    return
  }
  const { error } = await supabase.rpc('platform_revoke_code', { p_code: code })
  if (error) throw error
}

export async function setMaxPromoters(tenantId: string, max: number) {
  if (!supabase) throw new Error('Na demonstração o limite muda-se no próprio código.')
  const { error } = await supabase.rpc('platform_set_max_promoters', { p_tenant: tenantId, p_max: max })
  if (error) throw error
}

/** "Mediadora Beira, Lda" → "mediadora-beira" */
export function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\b(lda|sa|unipessoal|sociedade|mediacao|de|seguros|e)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}
