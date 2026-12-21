import type { BatField, Client, ColumnMap, Lead, Policy } from './types'

/**
 * Batimento de listas das seguradoras: leitura do ficheiro, mapa de colunas e
 * cruzamento com a carteira. Tudo corre no browser; só o resultado validado é gravado.
 */

export const BAT_FIELDS: { id: BatField; label: string; required: boolean; hint: string }[] = [
  { id: 'policy_number', label: 'Nº de apólice', required: true, hint: 'Chave principal do cruzamento' },
  { id: 'premium', label: 'Prémio (€)', required: true, hint: 'Prémio anual da apólice' },
  { id: 'commission', label: 'Comissão (€)', required: false, hint: 'Base das comissões dos promotores' },
  { id: 'nif', label: 'NIF / NIPC', required: false, hint: 'Associa a apólice ao cliente com o mesmo NIF' },
  { id: 'holder_name', label: 'Tomador / Segurado', required: false, hint: 'Para identificar apólices novas' },
  { id: 'line', label: 'Ramo / Produto', required: false, hint: 'Ajuda no cruzamento por NIF' },
  { id: 'insured_object', label: 'Objeto / Matrícula', required: false, hint: 'Guardado na apólice' },
  { id: 'renewal', label: 'Vencimento / Renovação', required: false, hint: 'Data ou mês; guarda o mês de renovação' },
  { id: 'phone', label: 'Telemóvel', required: false, hint: 'Contacto do cliente novo' },
  { id: 'email', label: 'Email', required: false, hint: 'Contacto do cliente novo' },
]

/** Sinónimos usados pelas seguradoras portuguesas nos títulos das colunas. */
const SYNONYMS: Record<BatField, string[]> = {
  policy_number: ['apolice', 'n apolice', 'numero apolice', 'n.o apolice', 'no apolice', 'contrato', 'n contrato', 'numero contrato', 'policy', 'policy number', 'apol'],
  premium: ['premio', 'premio total', 'premio anual', 'premio comercial', 'premio bruto', 'valor', 'premio liquido', 'premium', 'total'],
  nif: ['nif', 'nipc', 'contribuinte', 'n contribuinte', 'nif tomador', 'nif nipc', 'vat'],
  holder_name: ['tomador', 'nome', 'segurado', 'cliente', 'nome tomador', 'tomador do seguro', 'nome do cliente'],
  commission: ['comissao', 'comissoes', 'valor comissao', 'comissao mediador', 'comissao total', 'comissao bruta', 'commission', 'remuneracao'],
  line: ['ramo', 'produto', 'modalidade', 'linha', 'ramo produto', 'tipo'],
  insured_object: ['matricula', 'objeto', 'objecto', 'objeto seguro', 'objeto matricula', 'local de risco', 'risco seguro', 'viatura'],
  renewal: ['vencimento', 'data vencimento', 'renovacao', 'data renovacao', 'mes vencimento', 'mes renovacao', 'data de vencimento', 'aniversario', 'data aniversario'],
  phone: ['telemovel', 'telefone', 'tlm', 'contacto', 'contacto telefonico', 'n telemovel', 'phone', 'mobile'],
  email: ['email', 'e mail', 'mail', 'correio eletronico', 'correio electronico'],
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[º°ª]/g, 'o')
    .replace(/\(.*?\)|€/g, ' ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/\bn\.?o\b|\bnr\b|\bnum\b/g, 'n')
    .replace(/\s+/g, ' ')
    .trim()

/** Nº de apólice comparável: só letras e dígitos, sem zeros à esquerda. "0AT 77.120" ≡ "AT-77120". */
export const normPolicy = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '')
export const normNif = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '').replace(/^(PT)?/, '').slice(-9)

/** "1.234,56 €" | "1234.56" | 1234.56 → 1234.56 */
export function parseMoney(v: unknown): number {
  if (typeof v === 'number') return Math.round(v * 100) / 100
  let s = String(v ?? '').replace(/[€\s]/g, '').replace(/eur/i, '')
  if (!s) return 0
  const neg = /^-|\(.*\)$/.test(s)
  s = s.replace(/[()-]/g, '')
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.')
  else if (lastDot > lastComma && lastComma >= 0) s = s.replace(/,/g, '')
  else if (lastComma === -1 && (s.match(/\./g) ?? []).length > 1) s = s.replace(/\./g, '')
  const n = Number(s)
  return Number.isFinite(n) ? Math.round((neg ? -n : n) * 100) / 100 : 0
}

export type Sheet = string[][]

/** CSV com ; ou , (deteta), aspas e quebras de linha dentro de aspas. */
export function parseCsv(text: string): Sheet {
  const clean = text.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delim = [';', '\t', ','].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0]
  const rows: Sheet = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === delim) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

/** Lê CSV ou Excel (.xlsx). O leitor de Excel só é descarregado quando preciso. */
export async function readSheetFile(file: File): Promise<Sheet> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser')
    const data = await readSheet(file)
    return data.map((r) => r.map((c) => (c === null || c === undefined ? '' : c instanceof Date ? c.toISOString().slice(0, 10) : String(c))))
  }
  if (name.endsWith('.xls')) throw new Error('Formato .xls antigo: abra no Excel e guarde como .xlsx ou .csv.')
  const buf = await file.arrayBuffer()
  // Muitas seguradoras exportam CSV em Windows-1252; se UTF-8 falhar, tenta latin1.
  let text = new TextDecoder('utf-8').decode(buf)
  if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf)
  return parseCsv(text)
}

/** Encontra a linha de títulos (há ficheiros com linhas de cabeçalho da seguradora por cima). */
export function findHeaderRow(sheet: Sheet): number {
  let best = 0
  let bestScore = -1
  sheet.slice(0, 15).forEach((row, i) => {
    const score = Object.keys(guessMapping(row)).length
    if (score > bestScore) {
      best = i
      bestScore = score
    }
  })
  return best
}

/** Sugere o mapa de colunas a partir dos títulos. */
export function guessMapping(headers: string[]): ColumnMap {
  const map: ColumnMap = {}
  const used = new Set<string>()
  // Primeiro correspondências exatas, depois por "contém".
  // A comissão vem primeiro: "Valor Comissão" não pode ser lido como prémio.
  const order = [...BAT_FIELDS].sort((a, b) => Number(b.id === 'commission') - Number(a.id === 'commission'))
  for (const pass of ['exact', 'contains'] as const) {
    for (const f of order) {
      if (map[f.id]) continue
      const h = headers.find((h) => {
        if (!h || used.has(h)) return false
        const n = norm(h)
        return SYNONYMS[f.id].some((s) => (pass === 'exact' ? n === s : n.includes(s)))
      })
      if (h) {
        map[f.id] = h
        used.add(h)
      }
    }
  }
  return map
}

export interface ListRow {
  policy_number: string
  premium: number
  commission: number | null
  nif: string | null
  holder_name: string | null
  line: string | null
  insured_object: string | null
  renewal_month: number | null
  phone: string | null
  email: string | null
}

const MONTH_NAMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "15/03/2027" | "2027-03-15" | "03" | "Março" | nº de série do Excel → 3. Sem leitura possível → null. */
export function parseRenewalMonth(v: string): number | null {
  const s = v.trim()
  if (!s) return null
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.]\d{1,2})?/))) return month(Number(m[2]))
  if ((m = s.match(/^\d{1,2}[-/.](\d{1,2})[-/.]\d{2,4}/))) return month(Number(m[1]))
  if ((m = s.match(/^(\d{1,2})[-/.]\d{4}$/))) return month(Number(m[1]))
  if (/^\d+(\.0+)?$/.test(s)) {
    const n = Number(s)
    if (n >= 1 && n <= 12) return n
    // Data guardada como número de série do Excel (dias desde 30/12/1899).
    if (n > 20000 && n < 80000) return new Date(Date.UTC(1899, 11, 30) + n * 86400000).getUTCMonth() + 1
    return null
  }
  const i = MONTH_NAMES.indexOf(norm(s).slice(0, 3))
  return i >= 0 ? i + 1 : null

  function month(n: number) {
    return n >= 1 && n <= 12 ? n : null
  }
}

/** NIF/NIPC aceite pela base de dados (9 dígitos) ou null. */
export const validNif = (s: string | null | undefined) => {
  const n = normNif(s)
  return n.length === 9 ? n : null
}

export function extractRows(sheet: Sheet, headerRow: number, map: ColumnMap): ListRow[] {
  const headers = sheet[headerRow] ?? []
  const idx = (f: BatField) => (map[f] ? headers.indexOf(map[f]!) : -1)
  const ix = {
    policy_number: idx('policy_number'), premium: idx('premium'), commission: idx('commission'), nif: idx('nif'), holder_name: idx('holder_name'), line: idx('line'),
    insured_object: idx('insured_object'), renewal: idx('renewal'), phone: idx('phone'), email: idx('email'),
  }
  const val = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  return sheet
    .slice(headerRow + 1)
    .map((r) => ({
      policy_number: val(r, ix.policy_number),
      premium: parseMoney(val(r, ix.premium)),
      commission: ix.commission >= 0 ? parseMoney(val(r, ix.commission)) : null,
      nif: val(r, ix.nif) || null,
      holder_name: val(r, ix.holder_name) || null,
      line: val(r, ix.line) || null,
      insured_object: val(r, ix.insured_object) || null,
      renewal_month: parseRenewalMonth(val(r, ix.renewal)),
      phone: val(r, ix.phone) || null,
      email: /@/.test(val(r, ix.email)) ? val(r, ix.email).toLowerCase() : null,
    }))
    .filter((r) => r.policy_number && !/^total/i.test(r.policy_number))
}

// ---------------------------------------------------------------------------
// Cruzamento com a carteira
// ---------------------------------------------------------------------------

export interface MatchedRow {
  row: ListRow
  policy: Policy
  client: Client | undefined
  /** 'numero' = nº de apólice igual; 'nif' = mesmo NIF e o nº da lista prolonga o da carteira (ex.: FR-20201/01). */
  via: 'numero' | 'nif'
  /** Prémio de referência: lista do mesmo mês do ano anterior ou, se não houver, a carteira. */
  previous: number
  previousSource: 'ano_anterior' | 'carteira'
  /** Variação em % face à referência (null se a referência for 0). */
  change: number | null
}

export interface NewRow {
  row: ListRow
  /** Cliente já existente na carteira (pelo NIF, pela lead ou pelo nome): só se regista a apólice. */
  client: Client | undefined
  lead: Lead | undefined
}

export interface MissingRow {
  policy: Policy
  client: Client | undefined
  /** Estava na lista do ano anterior? (risco maior de anulação) */
  inLastYear: boolean
}

export interface BatResult {
  matched: MatchedRow[]
  missing: MissingRow[]
  fresh: NewRow[]
  total: number
  previousTotal: number | null
  previousSource: 'ano_anterior' | 'carteira'
  duplicates: number
}

export interface BatInput {
  rows: ListRow[]
  insurerId: string
  policies: Policy[]
  clients: Client[]
  leads: Lead[]
  /** Linhas validadas do mesmo mês do ano anterior (se existirem). */
  lastYear: { policy_number: string; premium: number }[] | null
  lastYearTotal: number | null
}

export function reconcile({ rows, insurerId, policies, clients, leads, lastYear, lastYearTotal }: BatInput): BatResult {
  const clientById = new Map(clients.map((c) => [c.id, c]))
  const clientByNif = new Map(clients.filter((c) => c.nif).map((c) => [normNif(c.nif), c]))
  const clientByName = new Map(clients.filter((c) => !c.nif).map((c) => [norm(c.name), c]))
  const book = policies.filter((p) => p.insurer_id === insurerId && p.active)
  const byNumber = new Map(book.map((p) => [normPolicy(p.policy_number), p]))
  const lastYearMap = new Map((lastYear ?? []).map((r) => [normPolicy(r.policy_number), r.premium]))

  // Linhas repetidas (mesmo nº) somam-se: algumas seguradoras partem o prémio em frações.
  const merged = new Map<string, ListRow>()
  let duplicates = 0
  for (const r of rows) {
    const k = normPolicy(r.policy_number)
    const prev = merged.get(k)
    if (prev) {
      duplicates++
      prev.premium = Math.round((prev.premium + r.premium) * 100) / 100
      if (r.commission !== null) prev.commission = Math.round(((prev.commission ?? 0) + r.commission) * 100) / 100
    } else merged.set(k, { ...r })
  }

  const usedPolicies = new Set<string>()
  const matched: MatchedRow[] = []
  const pending: ListRow[] = []

  // 1) Nº de apólice
  for (const [k, row] of merged) {
    const p = byNumber.get(k)
    if (p && !usedPolicies.has(p.id)) {
      usedPolicies.add(p.id)
      matched.push(buildMatch(row, p, 'numero'))
    } else pending.push(row)
  }

  // 2) NIF: o mesmo contribuinte pode ter várias apólices, por isso cada apólice só coincide com outra
  //    apólice quando o nº da lista prolonga o da carteira (ex.: FR-20201 → FR-20201/01). Caso contrário
  //    é uma apólice nova, associada ao cliente com esse NIF.
  const fresh: NewRow[] = []
  for (const row of pending) {
    const client = row.nif ? clientByNif.get(normNif(row.nif)) : undefined
    const k = normPolicy(row.policy_number)
    const candidates = client ? book.filter((p) => p.client_id === client.id && !usedPolicies.has(p.id) && samePolicy(k, normPolicy(p.policy_number))) : []
    const p = candidates.length === 1 ? candidates[0] : undefined
    if (p) {
      usedPolicies.add(p.id)
      matched.push(buildMatch(row, p, 'nif'))
    } else {
      const lead = findLead(row)
      const owner =
        client ??
        (lead?.client_id ? clientById.get(lead.client_id) : undefined) ??
        (!validNif(row.nif) && row.holder_name ? clientByName.get(norm(row.holder_name)) : undefined)
      fresh.push({ row, client: owner, lead })
    }
  }

  const missing: MissingRow[] = book
    .filter((p) => !usedPolicies.has(p.id))
    .map((p) => ({ policy: p, client: clientById.get(p.client_id), inLastYear: lastYearMap.has(normPolicy(p.policy_number)) }))

  const total = round2([...merged.values()].reduce((s, r) => s + r.premium, 0))
  const fromBook = round2(book.reduce((s, p) => s + p.annual_premium, 0))
  return {
    matched,
    missing,
    fresh,
    total,
    previousTotal: lastYearTotal ?? (book.length ? fromBook : null),
    previousSource: lastYearTotal !== null ? 'ano_anterior' : 'carteira',
    duplicates,
  }

  function buildMatch(row: ListRow, policy: Policy, via: 'numero' | 'nif'): MatchedRow {
    const ly = lastYearMap.get(normPolicy(row.policy_number)) ?? lastYearMap.get(normPolicy(policy.policy_number))
    const previous = ly ?? policy.annual_premium
    return {
      row,
      policy,
      client: clientById.get(policy.client_id),
      via,
      previous,
      previousSource: ly !== undefined ? 'ano_anterior' : 'carteira',
      change: previous > 0 ? ((row.premium - previous) / previous) * 100 : null,
    }
  }

  function findLead(row: ListRow): Lead | undefined {
    const waiting = leads.filter((l) => l.stage === 'fechado_aguardando')
    const k = normPolicy(row.policy_number)
    return (
      waiting.find((l) => l.proposal_number && normPolicy(l.proposal_number) === k) ??
      (row.nif ? waiting.find((l) => l.nif && normNif(l.nif) === normNif(row.nif) && (!l.target_insurer_id || l.target_insurer_id === insurerId)) : undefined)
    )
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100

/** Dois nºs normalizados são a mesma apólice quando um prolonga o outro (sufixo de versão/fração). */
function samePolicy(a: string, b: string) {
  if (a.length < 4 || b.length < 4) return false
  return a.startsWith(b) || b.startsWith(a)
}

/**
 * Seguimento das apólices em falta: as que faltaram na lista do mês anterior e que
 * também não aparecem (nem como coincidentes nem como novas) na lista deste mês.
 */
export function stillMissing<T extends { policy_number: string }>(previousMissing: T[], currentNumbers: Iterable<string>) {
  const now = new Set([...currentNumbers].map(normPolicy))
  return {
    back: previousMissing.filter((r) => now.has(normPolicy(r.policy_number))),
    still: previousMissing.filter((r) => !now.has(normPolicy(r.policy_number))),
  }
}

/** Comissão total da lista (null quando a lista não tem coluna de comissão). */
export function listCommission(rows: ListRow[]) {
  if (!rows.some((r) => r.commission !== null)) return null
  return round2(rows.reduce((s, r) => s + (r.commission ?? 0), 0))
}

/**
 * Clientes a criar ao validar: linhas novas sem cliente na carteira, agrupadas pelo NIF
 * (ou pelo nome, sem NIF) — a mesma regra de validate_insurer_upload na base de dados.
 */
export const newClientKey = (f: NewRow) => validNif(f.row.nif) ?? `nome:${norm(f.row.holder_name ?? f.lead?.name ?? f.row.policy_number)}`

export function countNewRecords(fresh: NewRow[]) {
  const keys = new Set(fresh.filter((f) => !f.client).map(newClientKey))
  return { clients: keys.size, policies: fresh.length }
}

/** Nome do cliente novo: tomador da lista, nome da lead ou, em último caso, o nº da apólice. */
export const newClientName = (f: NewRow) => f.row.holder_name?.trim() || f.lead?.name || `Tomador da apólice ${f.row.policy_number}`

/** Mês anterior: "2027-02" → "2027-01". */
export const previousPeriod = (period: string) => {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Mesmo mês do ano anterior: "2027-01" → "2026-01". */
export const previousYearPeriod = (period: string) => `${Number(period.slice(0, 4)) - 1}${period.slice(4)}`
