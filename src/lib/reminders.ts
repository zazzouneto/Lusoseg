import type { Lead } from './types'
import { addDays, todayISO } from './format'

export interface ReminderBuckets {
  overdue: Lead[]
  today: Lead[]
  next7: Lead[]
}

/** Central de Lembretes: leads com follow-up em aberto, separados por urgência. */
export function bucketReminders(leads: Lead[], today = todayISO()): ReminderBuckets {
  const limit = addDays(today, 7)
  const open = leads
    .filter((l) => l.follow_up_date && l.stage !== 'confirmado' && l.stage !== 'perdido')
    .sort((a, b) => a.follow_up_date!.localeCompare(b.follow_up_date!))
  return {
    overdue: open.filter((l) => l.follow_up_date! < today),
    today: open.filter((l) => l.follow_up_date === today),
    next7: open.filter((l) => l.follow_up_date! > today && l.follow_up_date! <= limit),
  }
}
