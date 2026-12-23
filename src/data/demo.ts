import type { Claim, ClaimNote, Client, ClientDocument, Insurer, InsurerUpload, InsurerUploadRow, Lead, Policy, Profile, Tenant, TimesheetConfirmation } from '@/lib/types'
import { addDays, currentPeriod, todayISO } from '@/lib/format'

// Dados fictícios para o MODO DEMO (sem Supabase configurado). Nomes e NIFs inventados.

export const demoTenant: Tenant = { id: 't1', name: 'More Segurgal — Sociedade Mediação de Seguros', slug: 'segurgal', max_promoters: 30 }

export const demoProfiles: Profile[] = [
  { id: 'u-admin', tenant_id: 't1', role: 'admin', full_name: 'Direção Geral', phone: null, active: true },
  { id: 'u-ana', tenant_id: 't1', role: 'promoter', full_name: 'Ana Ribeiro', phone: '912000001', active: true, commission_rate: 0.5 },
  { id: 'u-joao', tenant_id: 't1', role: 'promoter', full_name: 'João Matos', phone: '912000002', active: true, commission_rate: 0.4 },
  { id: 'u-rita', tenant_id: 't1', role: 'promoter', full_name: 'Rita Lopes', phone: '912000003', active: true, commission_rate: 0.5 },
  // Comissionista sem acesso à app: tem carteira e comissões (e a apólice VI-77001 num cliente da Ana).
  { id: 'u-carlos', tenant_id: 't1', role: 'promoter', full_name: 'Carlos Neves', phone: '912000004', active: true, commission_rate: 0.5, app_access: false },
]

export const DEMO_INSURER_NAMES = ['Fidelidade', 'Zurich', 'Tranquilidade', 'Allianz', 'Ageas', 'Mapfre', 'Prévoir', 'Lusitania', 'Victoria', 'MGEN']

export const demoInsurers: Insurer[] = DEMO_INSURER_NAMES.map(
  (name, i) => ({ id: `i${i + 1}`, name }),
)

const t = todayISO()
const period = currentPeriod()
const shiftPeriod = (n: number) => {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 1 + n, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
// Folhas de Férias: data de entrega (começou no mês passado, repete todos os meses nesse dia).
const tsDate = (day: number) => `${shiftPeriod(-1)}-${String(Math.min(Math.max(day, 1), 28)).padStart(2, '0')}`
const todayDay = Number(t.slice(8, 10))

export const demoClients: Client[] = [
  { id: 'c1', promoter_id: 'u-ana', name: 'Padaria Estrela do Dão, Lda', nif: '509000001', phone: '232000001', email: 'geral@estreladodao.pt', requires_timesheet: true, timesheet_date: tsDate(8), notes: null },
  { id: 'c2', promoter_id: 'u-ana', name: 'Manuel Ferreira', nif: '200000002', phone: '913000002', email: null, requires_timesheet: false, notes: null },
  { id: 'c3', promoter_id: 'u-joao', name: 'Construções Serra da Estrela, SA', nif: '510000003', phone: '232000003', email: 'rh@cserra.pt', requires_timesheet: true, timesheet_date: tsDate(todayDay - 3), notes: 'AT com 42 trabalhadores' },
  { id: 'c4', promoter_id: 'u-joao', name: 'Carla Sousa', nif: '200000004', phone: '914000004', email: 'carla.s@mail.pt', requires_timesheet: false, notes: null },
  { id: 'c5', promoter_id: 'u-rita', name: 'Clínica Viseu Saúde, Lda', nif: '511000005', phone: '232000005', email: 'admin@viseusaude.pt', requires_timesheet: true, timesheet_date: tsDate(todayDay), notes: null },
  { id: 'c6', promoter_id: 'u-rita', name: 'Transportes Beira Alta, Lda', nif: '512000006', phone: '232000006', email: null, requires_timesheet: true, timesheet_date: tsDate(todayDay + 4), notes: 'Frota de 12 viaturas' },
  { id: 'c8', promoter_id: 'u-carlos', name: 'Oficina Dão Lafões, Lda', nif: '519000009', phone: '232000009', email: null, requires_timesheet: false, notes: null },
  { id: 'c7', promoter_id: 'u-ana', name: 'Restaurante O Lagar', nif: '513000007', phone: '232000007', email: null, requires_timesheet: true, timesheet_date: tsDate(todayDay + 6), notes: null },
]

export const demoPolicies: Policy[] = [
  { id: 'p1', client_id: 'c1', policy_number: 'AT-77120', insurer_id: 'i1', line: 'Acidentes de Trabalho', insured_object: null, renewal_month: 1, annual_premium: 2840, active: true },
  { id: 'p2', client_id: 'c1', policy_number: 'MR-33019', insurer_id: 'i3', line: 'Multirriscos Empresa', insured_object: 'Rua Direita 120, Viseu', renewal_month: 4, annual_premium: 960, active: true },
  { id: 'p3', client_id: 'c2', policy_number: 'AU-55810', insurer_id: 'i2', line: 'Automóvel', insured_object: 'AA-12-BB', renewal_month: 3, annual_premium: 412, active: true },
  { id: 'p4', client_id: 'c3', policy_number: 'AT-90011', insurer_id: 'i4', line: 'Acidentes de Trabalho', insured_object: null, renewal_month: 1, annual_premium: 11250, active: true },
  { id: 'p5', client_id: 'c3', policy_number: 'RC-10002', insurer_id: 'i4', line: 'Responsabilidade Civil', insured_object: null, renewal_month: 6, annual_premium: 1780, active: true },
  { id: 'p6', client_id: 'c4', policy_number: 'SA-44001', insurer_id: 'i6', line: 'Saúde', insured_object: null, renewal_month: 9, annual_premium: 640, active: true },
  { id: 'p7', client_id: 'c4', policy_number: 'AU-55999', insurer_id: 'i1', line: 'Automóvel', insured_object: '45-XY-90', renewal_month: 12, annual_premium: 385, active: true },
  { id: 'p8', client_id: 'c5', policy_number: 'AT-12345', insurer_id: 'i5', line: 'Acidentes de Trabalho', insured_object: null, renewal_month: 2, annual_premium: 3420, active: true },
  { id: 'p9', client_id: 'c5', policy_number: 'SA-77777', insurer_id: 'i7', line: 'Saúde', insured_object: null, renewal_month: 2, annual_premium: 5100, active: true },
  { id: 'p10', client_id: 'c6', policy_number: 'FR-20201', insurer_id: 'i2', line: 'Automóvel', insured_object: 'Frota (12)', renewal_month: 7, annual_premium: 14600, active: true },
  { id: 'p11', client_id: 'c6', policy_number: 'AT-20202', insurer_id: 'i3', line: 'Acidentes de Trabalho', insured_object: null, renewal_month: 7, annual_premium: 4200, active: true },
  { id: 'p12', client_id: 'c7', policy_number: 'AT-31313', insurer_id: 'i1', line: 'Acidentes de Trabalho', insured_object: null, renewal_month: 11, annual_premium: 1650, active: true },
  { id: 'p13', client_id: 'c8', policy_number: 'LS-400812', insurer_id: 'i8', line: 'Multirriscos Empresa', insured_object: 'Zona Industrial de Mangualde', renewal_month: 5, annual_premium: 1320, active: true },
  { id: 'p14', client_id: 'c8', policy_number: 'LS-400813', insurer_id: 'i8', line: 'Acidentes de Trabalho', insured_object: null, renewal_month: 5, annual_premium: 2150, active: true },
  { id: 'p15', client_id: 'c2', policy_number: 'VI-77001', insurer_id: 'i9', line: 'Vida', insured_object: null, renewal_month: 10, annual_premium: 310, active: true, promoter_id: 'u-carlos' },
  { id: 'p16', client_id: 'c4', policy_number: 'MG-12003', insurer_id: 'i10', line: 'Saúde', insured_object: null, renewal_month: 3, annual_premium: 540, active: true },
]

export const demoLeads: Lead[] = [
  { id: 'l1', promoter_id: 'u-ana', client_id: null, name: 'Oficina Auto Mangualde', whatsapp: '915000001', nif: '514000001', line: 'Acidentes de Trabalho', target_insurer_id: 'i1', estimated_premium: 2300, proposal_number: null, stage: 'novo', follow_up_date: addDays(t, -2), notes: '8 mecânicos', created_at: addDays(t, -10) },
  { id: 'l2', promoter_id: 'u-ana', client_id: null, name: 'Sofia Martins', whatsapp: '915000002', nif: null, line: 'Automóvel', target_insurer_id: 'i2', estimated_premium: 520, proposal_number: 'PR-8812', stage: 'novo', follow_up_date: t, notes: null, created_at: addDays(t, -6) },
  { id: 'l3', promoter_id: 'u-joao', client_id: null, name: 'Quinta do Vale Vinhos', whatsapp: '915000003', nif: '515000003', line: 'Multirriscos Empresa', target_insurer_id: 'i3', estimated_premium: 1900, proposal_number: null, stage: 'novo', follow_up_date: addDays(t, 3), notes: null, created_at: addDays(t, -1) },
  { id: 'l4', promoter_id: 'u-joao', client_id: null, name: 'Pedro Almeida', whatsapp: '915000004', nif: null, line: 'Saúde', target_insurer_id: 'i6', estimated_premium: 780, proposal_number: 'AP-55120', stage: 'fechado_aguardando', follow_up_date: addDays(t, 5), notes: 'Aguardar lista de janeiro', created_at: addDays(t, -20) },
  { id: 'l5', promoter_id: 'u-rita', client_id: null, name: 'Ginásio Fit Viseu', whatsapp: '915000005', nif: '516000005', line: 'Responsabilidade Civil', target_insurer_id: 'i4', estimated_premium: 650, proposal_number: null, stage: 'novo', follow_up_date: addDays(t, -1), notes: null, created_at: addDays(t, -4) },
  { id: 'l6', promoter_id: 'u-rita', client_id: null, name: 'Farmácia Central', whatsapp: '915000006', nif: '517000006', line: 'Acidentes de Trabalho', target_insurer_id: 'i5', estimated_premium: 1400, proposal_number: 'AP-66001', stage: 'confirmado', follow_up_date: null, notes: null, created_at: addDays(t, -40) },
  { id: 'l8', promoter_id: 'u-ana', client_id: null, name: 'Café Rossio, Lda', whatsapp: '915000008', nif: '518000008', line: 'Automóvel', target_insurer_id: 'i1', estimated_premium: 440, proposal_number: 'AU-60418', stage: 'fechado_aguardando', follow_up_date: addDays(t, 4), notes: 'Aguardar lista da Fidelidade', created_at: addDays(t, -12) },
  { id: 'l7', promoter_id: 'u-ana', client_id: null, name: 'Rui Costa', whatsapp: '915000007', nif: null, line: 'Vida', target_insurer_id: 'i7', estimated_premium: 360, proposal_number: null, stage: 'perdido', follow_up_date: null, notes: 'Preço', created_at: addDays(t, -30) },
]

export const demoTimesheets: TimesheetConfirmation[] = [
  // Mês anterior: todas entregues.
  ...['c1', 'c3', 'c5', 'c6', 'c7'].map((client_id) => ({ id: `ts-prev-${client_id}`, client_id, period: shiftPeriod(-1), status: 'realizada' as const, confirmed_at: `${shiftPeriod(-1)}-20T10:00:00Z`, confirmed_by: 'u-admin' })),
  { id: 'ts1', client_id: 'c1', period, status: 'realizada', confirmed_at: new Date().toISOString(), confirmed_by: 'u-ana' },
  { id: 'ts2', client_id: 'c3', period, status: 'em_andamento', confirmed_at: null, confirmed_by: null },
]

const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
export const demoClaims: Claim[] = [
  { id: 'sn1', client_id: 'c2', policy_id: 'p3', insurer_id: 'i2', process_number: 'SIN-2026-04412', description: 'Colisão traseira na A25, sem feridos.', status: 'em_curso', opened_at: addDays(t, -9), last_update_at: ago(4), next_check_date: addDays(t, -1), closed_at: null },
  { id: 'sn2', client_id: 'c3', policy_id: 'p4', insurer_id: 'i4', process_number: 'AT-SIN-88120', description: 'Acidente de trabalho em obra — entorse.', status: 'aberto', opened_at: addDays(t, -3), last_update_at: ago(3), next_check_date: t, closed_at: null },
  { id: 'sn3', client_id: 'c6', policy_id: 'p10', insurer_id: 'i2', process_number: 'FR-SIN-30077', description: 'Quebra de vidro em viatura da frota.', status: 'em_curso', opened_at: addDays(t, -6), last_update_at: ago(1), next_check_date: addDays(t, 2), closed_at: null },
  { id: 'sn5', client_id: 'c5', policy_id: 'p8', insurer_id: 'i5', process_number: null, description: 'Queda de funcionária na receção. A aguardar nº de processo da Ageas.', status: 'aberto', opened_at: addDays(t, -1), last_update_at: ago(1), next_check_date: addDays(t, 2), closed_at: null },
  { id: 'sn4', client_id: 'c1', policy_id: 'p2', insurer_id: 'i3', process_number: 'MR-SIN-11002', description: 'Infiltração na loja.', status: 'encerrado', opened_at: addDays(t, -40), last_update_at: ago(12), next_check_date: null, closed_at: ago(12) },
]

// Os três abrem o mesmo PDF fictício (public/exemplos/).
const demoDoc = (id: string, d: Pick<ClientDocument, 'client_id' | 'policy_id' | 'claim_id' | 'name' | 'uploaded_by'>, days: number): ClientDocument => ({
  id, path: 'exemplos/documento_exemplo.pdf', mime_type: 'application/pdf', size_bytes: 21780, created_at: ago(days), ...d,
})
export const demoDocuments: ClientDocument[] = [
  demoDoc('d1', { client_id: 'c2', policy_id: 'p3', claim_id: null, name: 'Condições particulares AU-55810.pdf', uploaded_by: 'u-ana' }, 60),
  demoDoc('d2', { client_id: 'c2', policy_id: null, claim_id: 'sn1', name: 'Participação do sinistro.pdf', uploaded_by: 'u-admin' }, 9),
  demoDoc('d3', { client_id: 'c3', policy_id: 'p4', claim_id: null, name: 'Apólice AT-90011.pdf', uploaded_by: 'u-joao' }, 30),
]

export const demoClaimNotes: ClaimNote[] = [
  { id: 'cn1', claim_id: 'sn1', author_id: 'u-admin', body: 'Participação enviada à Zurich. Aguarda marcação de peritagem.', created_at: ago(8) },
  { id: 'cn2', claim_id: 'sn1', author_id: 'u-admin', body: 'Peritagem feita. Oficina aguarda autorização de reparação.', created_at: ago(4) },
  { id: 'cn3', claim_id: 'sn3', author_id: 'u-admin', body: 'Seguradora aprovou a substituição. Cliente pode marcar na Glassdrive.', created_at: ago(1) },
  { id: 'cn4', claim_id: 'sn4', author_id: 'u-admin', body: 'Indemnização paga. Processo encerrado.', created_at: ago(12) },
]

// Relatórios de Comissão: listas validadas dos últimos 23 meses (todas as seguradoras com apólices),
// com comissão por linha, pequenas variações de prémio e algumas apólices em falta que voltam (ou não)
// no mês seguinte. As planilhas de exemplo em public/exemplos/ correspondem ao mês atual.
const COMMISSION_RATE: Record<string, number> = {
  'Acidentes de Trabalho': 0.1, Automóvel: 0.12, Saúde: 0.1, 'Multirriscos Habitação': 0.2, 'Multirriscos Empresa': 0.18, Vida: 0.15, 'Responsabilidade Civil': 0.15,
}
/** Meses (a contar para trás) em que a apólice faltou na lista. */
const MISSING: Record<string, number[]> = { p7: [4], p12: [3, 2], p3: [1], p9: [7, 6], p14: [2] }
const HISTORY_MONTHS = Array.from({ length: 23 }, (_, i) => 23 - i) // 23 … 1
const FILES: Record<string, [string, string]> = { i1: ['fidelidade', 'csv'], i2: ['zurich', 'xlsx'] }
const r2 = (n: number) => Math.round(n * 100) / 100

export const demoUploadRows: Record<string, InsurerUploadRow[]> = {}
export const demoUploads: InsurerUpload[] = []
for (const ins of demoInsurers) {
  const book = demoPolicies.filter((p) => p.insurer_id === ins.id)
  if (!book.length) continue
  for (const n of HISTORY_MONTHS) {
    const p = shiftPeriod(-n)
    const id = `up-${ins.id}-${p}`
    const rows: InsurerUploadRow[] = book.map((pol) => {
      const factor = 1 - n * 0.004 + (((n * 7 + pol.id.length + ins.id.length) % 5) - 2) * 0.003
      const premium = r2(pol.annual_premium * factor)
      const missing = MISSING[pol.id]?.includes(n)
      return {
        policy_number: pol.policy_number, policy_id: pol.id, premium, nif: null, holder_name: null, line: null,
        status: missing ? 'em_falta' : 'coincide',
        commission: missing ? null : r2((premium * (COMMISSION_RATE[pol.line] ?? 0.1)) / 12),
      }
    })
    demoUploadRows[id] = rows
    const listed = rows.filter((r) => r.status !== 'em_falta')
    const [file, ext] = FILES[ins.id] ?? [ins.name.toLowerCase(), 'csv']
    demoUploads.push({
      id, insurer_id: ins.id, period: p, file_name: `${file}_${p}.${ext}`, row_count: listed.length,
      total_premium: r2(listed.reduce((a, r) => a + r.premium, 0)), previous_total: null,
      summary: { coincide: listed.length, em_falta: rows.length - listed.length, comissao: r2(listed.reduce((a, r) => a + (r.commission ?? 0), 0)) },
      validated_at: `${p}-15T10:00:00Z`, validated_by: 'u-admin',
    })
  }
}
