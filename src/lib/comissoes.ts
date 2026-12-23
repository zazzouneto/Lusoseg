import { COMMISSION_DEDUCTION, DEFAULT_COMMISSION_RATE, isActiveClient, type Client, type CommissionLine, type InsurerUpload, type Policy, type Profile } from './types'

/**
 * Comissões dos promotores, a partir das linhas dos Relatórios de Comissão validados:
 * - Comissão gerada: a comissão que a seguradora paga pelas apólices do promotor (ver policyOwners).
 * - Comissão bruta: a parte do promotor (50% por omissão; pode ser 40% ou outra, na Equipa).
 * - Comissão líquida: a bruta menos 2%.
 */

export const rateOf = (p: Pick<Profile, 'commission_rate'> | undefined) => p?.commission_rate ?? DEFAULT_COMMISSION_RATE

/** Quem recebe a comissão de uma apólice: o indicado na apólice ou, sem ele, o promotor do cliente. */
export function policyOwners(policies: Policy[], clients: Client[]): Map<string, string | null> {
  const promoterOf = new Map(clients.map((c) => [c.id, c.promoter_id]))
  return new Map(policies.map((p) => [p.id, p.promoter_id ?? promoterOf.get(p.client_id) ?? null]))
}

export interface PromoterPortfolio {
  clients: number
  policies: number
  premium: number
}

/** Carteira de cada promotor: clientes dele (ou com apólices ativas dele), apólices ativas e prémio anual. */
export function portfolios(policies: Policy[], clients: Client[]): Map<string, PromoterPortfolio> {
  const owners = policyOwners(policies, clients)
  const acc = new Map<string, { clients: Set<string>; policies: number; premium: number }>()
  const of = (id: string) => {
    const row = acc.get(id) ?? { clients: new Set<string>(), policies: 0, premium: 0 }
    acc.set(id, row)
    return row
  }
  for (const c of clients) if (c.promoter_id && isActiveClient(c)) of(c.promoter_id).clients.add(c.id)
  for (const p of policies) {
    const id = owners.get(p.id)
    if (!id) continue
    const row = of(id)
    if (p.active) {
      row.clients.add(p.client_id)
      row.policies++
      row.premium += p.annual_premium
    }
  }
  return new Map([...acc].map(([id, r]) => [id, { clients: r.clients.size, policies: r.policies, premium: round2(r.premium) }]))
}

export interface PromoterCommission {
  promoterId: string
  generated: number
  gross: number
  net: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Por período (YYYY-MM) → por promotor. Apólices sem promotor ficam de fora (são da Direção). */
export function commissionsByPeriod(
  lines: CommissionLine[],
  uploads: InsurerUpload[],
  policies: Policy[],
  clients: Client[],
  profiles: Profile[],
): Map<string, Map<string, PromoterCommission>> {
  const periodOf = new Map(uploads.map((u) => [u.id, u.period]))
  const owners = policyOwners(policies, clients)
  const profile = new Map(profiles.map((p) => [p.id, p]))
  const out = new Map<string, Map<string, PromoterCommission>>()
  for (const l of lines) {
    const period = periodOf.get(l.upload_id)
    const promoterId = l.policy_id ? owners.get(l.policy_id) : null
    if (!period || !promoterId || !l.commission) continue
    const byPromoter = out.get(period) ?? new Map<string, PromoterCommission>()
    const row = byPromoter.get(promoterId) ?? { promoterId, generated: 0, gross: 0, net: 0 }
    row.generated = round2(row.generated + l.commission)
    row.gross = round2(row.generated * rateOf(profile.get(promoterId)))
    row.net = round2(row.gross * (1 - COMMISSION_DEDUCTION))
    byPromoter.set(promoterId, row)
    out.set(period, byPromoter)
  }
  return out
}
