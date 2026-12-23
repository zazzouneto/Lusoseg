import { isActiveClient, type Client, type TimesheetConfirmation } from './types'
import { addDays, todayISO } from './format'

/**
 * Folhas de Férias: cada cliente tem uma data de entrega (definida ao entrar na lista)
 * que se repete todos os meses nesse dia. Os alertas seguem essa data.
 */

const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate()

/** Data de entrega da folha no mês `period` (YYYY-MM), ou null se o cliente não tem data ou ainda não tinha começado. */
export function feriasDueDate(client: Pick<Client, 'timesheet_date'>, period: string): string | null {
  const start = client.timesheet_date
  if (!start) return null
  if (period < start.slice(0, 7)) return null
  const [y, m] = period.split('-').map(Number)
  const day = Math.min(Number(start.slice(8, 10)), lastDay(y, m))
  return `${period}-${String(day).padStart(2, '0')}`
}

export interface FeriasAlert {
  client: Client
  period: string
  due: string
}

export interface FeriasBuckets {
  overdue: FeriasAlert[]
  today: FeriasAlert[]
  next7: FeriasAlert[]
}

const shiftPeriod = (period: string, delta: number) => {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Alertas das folhas de férias por realizar: atrasadas (mês atual e anterior), para hoje
 * e nos próximos 7 dias (pode já ser a do mês seguinte).
 */
export function feriasAlerts(clients: Client[], timesheets: TimesheetConfirmation[], today = todayISO()): FeriasBuckets {
  const period = today.slice(0, 7)
  const done = new Set(timesheets.filter((t) => t.status === 'realizada').map((t) => `${t.client_id}|${t.period}`))
  const limit = addDays(today, 7)
  const out: FeriasBuckets = { overdue: [], today: [], next7: [] }
  for (const c of clients.filter((x) => x.requires_timesheet && isActiveClient(x))) {
    for (const p of [shiftPeriod(period, -1), period, shiftPeriod(period, 1)]) {
      const due = feriasDueDate(c, p)
      if (!due || done.has(`${c.id}|${p}`)) continue
      const a = { client: c, period: p, due }
      if (due < today) out.overdue.push(a)
      else if (due === today) out.today.push(a)
      else if (due <= limit) out.next7.push(a)
    }
  }
  const byDue = (a: FeriasAlert, b: FeriasAlert) => a.due.localeCompare(b.due)
  out.overdue.sort(byDue)
  out.today.sort(byDue)
  out.next7.sort(byDue)
  return out
}
