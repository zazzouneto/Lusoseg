import { COMMISSION_DEDUCTION, DEFAULT_COMMISSION_RATE, type Client, type CommissionLine, type InsurerUpload, type Policy, type Profile } from './types'

/**
 * Comissões dos promotores, a partir das linhas dos Relatórios de Comissão validados:
 * - Comissão gerada: a comissão que a seguradora paga pelas apólices dos clientes do promotor.
 * - Comissão bruta: a parte do promotor (50% por omissão; pode ser 40% ou outra, na Equipa).
 * - Comissão líquida: a bruta menos 2%.
 */

export const rateOf = (p: Pick<Profile, 'commission_rate'> | undefined) => p?.commission_rate ?? DEFAULT_COMMISSION_RATE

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
  const clientOf = new Map(policies.map((p) => [p.id, p.client_id]))
  const promoterOf = new Map(clients.map((c) => [c.id, c.promoter_id]))
  const profile = new Map(profiles.map((p) => [p.id, p]))
  const out = new Map<string, Map<string, PromoterCommission>>()
  for (const l of lines) {
    const period = periodOf.get(l.upload_id)
    const promoterId = l.policy_id ? promoterOf.get(clientOf.get(l.policy_id) ?? '') : null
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
