export type Role = 'admin' | 'promoter'

export type LeadStage =
  | 'novo'
  | 'em_cotacao'
  | 'proposta_enviada'
  | 'fechado_aguardando'
  | 'confirmado'
  | 'perdido'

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
  notes: string | null
}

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
  { id: 'em_cotacao', label: 'Em Cotação', tone: 'bg-soft-2 text-accent' },
  { id: 'proposta_enviada', label: 'Proposta Enviada', tone: 'bg-indigo-50 text-indigo-700' },
  { id: 'fechado_aguardando', label: 'Fechado (Aguardando Lista)', tone: 'bg-amber-50 text-warn' },
  { id: 'confirmado', label: 'Confirmado na Seguradora', tone: 'bg-emerald-50 text-ok' },
  { id: 'perdido', label: 'Perdido', tone: 'bg-red-50 text-danger' },
]

export const TIMESHEET_STATUS: Record<TimesheetStatus, { label: string; tone: string; next: TimesheetStatus }> = {
  pendente: { label: 'Pendente', tone: 'bg-amber-50 text-warn', next: 'em_andamento' },
  em_andamento: { label: 'Em Andamento', tone: 'bg-soft-2 text-accent', next: 'realizada' },
  realizada: { label: 'Realizada', tone: 'bg-emerald-50 text-ok', next: 'pendente' },
}

export const LINES = ['Automóvel', 'Saúde', 'Acidentes de Trabalho', 'Multirriscos Habitação', 'Multirriscos Empresa', 'Vida', 'Responsabilidade Civil']
