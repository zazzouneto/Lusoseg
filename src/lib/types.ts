export type Role = 'admin' | 'promoter'

/** Funil: Novo → Fechado (Aguardando Lista) → Confirmado / Perdido. */
export type LeadStage = 'novo' | 'fechado_aguardando' | 'confirmado' | 'perdido'

export type TimesheetStatus = 'pendente' | 'em_andamento' | 'realizada'

export interface Tenant {
  id: string
  name: string
  slug: string
  max_promoters: number
}

export interface Profile {
  id: string
  tenant_id: string
  role: Role
  full_name: string
  phone: string | null
  active: boolean
  /** Parte do promotor na comissão da apólice (0.5 = 50%). */
  commission_rate?: number | null
  /** false = comissionista: tem carteira e comissões, mas não tem conta na app. */
  app_access?: boolean
}

export interface Insurer {
  id: string
  name: string
}

export interface Client {
  id: string
  promoter_id: string | null
  name: string
  nif: string | null
  phone: string | null
  email: string | null
  requires_timesheet: boolean
  /** Folhas de Férias: data de entrega (repete todos os meses nesse dia). */
  timesheet_date?: string | null
  notes: string | null
  /** false = anulado: fora da carteira, com o histórico guardado. Usar isActiveClient. */
  active?: boolean
  cancelled_at?: string | null
  cancel_reason?: string | null
}

export const isActiveClient = (c: Pick<Client, 'active'>) => c.active !== false

export interface Policy {
  id: string
  client_id: string
  policy_number: string
  insurer_id: string | null
  line: string
  insured_object: string | null
  renewal_month: number
  annual_premium: number
  active: boolean
  /** Quem recebe a comissão desta apólice, quando não é o promotor do cliente (clientes partilhados). */
  promoter_id?: string | null
  /** Preenchidos pela base de dados / Direção quando active = false. */
  cancelled_at?: string | null
  cancel_reason?: string | null
}

/** Documento anexado a um cliente (e, opcionalmente, a uma apólice ou sinistro dele). */
export interface ClientDocument {
  id: string
  client_id: string
  policy_id: string | null
  claim_id: string | null
  name: string
  path: string
  mime_type: string | null
  size_bytes: number
  uploaded_by: string | null
  created_at: string
}

export interface Lead {
  id: string
  promoter_id: string | null
  client_id: string | null
  name: string
  whatsapp: string | null
  nif: string | null
  line: string | null
  target_insurer_id: string | null
  estimated_premium: number
  proposal_number: string | null
  stage: LeadStage
  follow_up_date: string | null // YYYY-MM-DD
  notes: string | null
  created_at: string
}

export interface TimesheetConfirmation {
  id: string
  client_id: string
  period: string // YYYY-MM
  status: TimesheetStatus
  confirmed_at: string | null
  confirmed_by: string | null
}

export const LEAD_STAGES: { id: LeadStage; label: string; tone: string }[] = [
  { id: 'novo', label: 'Novo', tone: 'bg-slate-100 text-graphite' },
  { id: 'fechado_aguardando', label: 'Fechado (Aguardando Lista)', tone: 'bg-amber-50 text-warn' },
  { id: 'confirmado', label: 'Confirmado na Seguradora', tone: 'bg-emerald-50 text-ok' },
  { id: 'perdido', label: 'Perdido', tone: 'bg-red-50 text-danger' },
]

export const TIMESHEET_STATUS: Record<TimesheetStatus, { label: string; tone: string; next: TimesheetStatus }> = {
  pendente: { label: 'Pendente', tone: 'bg-amber-50 text-warn', next: 'em_andamento' },
  em_andamento: { label: 'Em Andamento', tone: 'bg-soft-2 text-accent', next: 'realizada' },
  realizada: { label: 'Realizada', tone: 'bg-emerald-50 text-ok', next: 'pendente' },
}

/** Etapas antigas (Em Cotação, Proposta Enviada) passam a Novo. */
export const normalizeStage = (s: string): LeadStage => (LEAD_STAGES.some((x) => x.id === s) ? (s as LeadStage) : 'novo')

/** Comissões: parte do promotor por omissão e desconto aplicado à comissão bruta. */
export const DEFAULT_COMMISSION_RATE = 0.5
export const COMMISSION_DEDUCTION = 0.02

export const LINES = ['Automóvel', 'Saúde', 'Acidentes de Trabalho', 'Multirriscos Habitação', 'Multirriscos Empresa', 'Vida', 'Responsabilidade Civil']

export type ClaimStatus = 'aberto' | 'em_curso' | 'encerrado'

export interface Claim {
  id: string
  client_id: string
  policy_id: string | null
  insurer_id: string | null
  /** Opcional: a seguradora pode ainda não ter dado o número. */
  process_number: string | null
  description: string | null
  status: ClaimStatus
  opened_at: string // YYYY-MM-DD
  last_update_at: string
  next_check_date: string | null // aviso de 3 em 3 dias (só Direção)
  closed_at: string | null
}

export interface ClaimNote {
  id: string
  claim_id: string
  author_id: string | null
  body: string
  created_at: string
}

export const CLAIM_STATUS: Record<ClaimStatus, { label: string; tone: string }> = {
  aberto: { label: 'Aberto', tone: 'bg-amber-50 text-warn' },
  em_curso: { label: 'Em curso', tone: 'bg-soft-2 text-accent' },
  encerrado: { label: 'Encerrado', tone: 'bg-emerald-50 text-ok' },
}

/** Intervalo do aviso de acompanhamento de sinistros (dias). */
export const CLAIM_CHECK_DAYS = 3

export interface PendingMember {
  id: string
  email: string
  full_name: string
  phone: string | null
  role: Role
  created_at: string
}

// ---------------- Batimento de listas das seguradoras ----------------
/** Campos que a app precisa de ler da lista da seguradora. */
export type BatField = 'policy_number' | 'premium' | 'commission' | 'nif' | 'holder_name' | 'line' | 'phone' | 'email' | 'insured_object' | 'renewal'
/** Mapa campo → título da coluna no ficheiro da seguradora (guardado por seguradora). */
export type ColumnMap = Partial<Record<BatField, string>>

export interface InsurerColumnMap {
  insurer_id: string
  mapping: ColumnMap
  updated_at: string
}

export interface BatSummary {
  coincide: number
  em_falta: number
  nova: number
  agravamentos: number
  leads_confirmadas: number
  clientes_criados: number
  apolices_criadas: number
  /** Comissão total da lista (€). */
  comissao: number
}

export interface InsurerUpload {
  id: string
  insurer_id: string
  period: string // YYYY-MM
  file_name: string | null
  row_count: number
  total_premium: number
  previous_total: number | null
  summary: Partial<BatSummary>
  validated_at: string
  validated_by: string | null
}

export interface InsurerUploadRow {
  policy_number: string
  nif: string | null
  holder_name: string | null
  line: string | null
  premium: number
  policy_id: string | null
  /** em_falta = apólice ativa da carteira que não veio nesta lista. */
  status: 'coincide' | 'nova' | 'em_falta'
  /** Comissão da linha no relatório da seguradora (€). */
  commission?: number | null
  phone?: string | null
  email?: string | null
  insured_object?: string | null
  /** Mês de renovação lido da lista (1..12). */
  renewal_month?: number | null
}

/** Comissão de uma linha de uma lista validada (para as comissões dos promotores). */
export interface CommissionLine {
  upload_id: string
  policy_id: string | null
  commission: number
}

/** Total de uma lista validada num ramo (Visão geral). */
export interface UploadLineTotal {
  upload_id: string
  line: string
  total: number
}
