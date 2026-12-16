import { FileSpreadsheet, TrendingUp, AlertTriangle, GitMerge } from 'lucide-react'
import { PageHeader } from '@/components/ui'

/** Roadmap Fase 2 — fora da entrega inicial (ver docs/ROADMAP_FASE2_BATIMENTO.md). */
export function Batimento() {
  const items = [
    { icon: FileSpreadsheet, title: 'Upload mensal das seguradoras', text: 'CSV/Excel da Fidelidade, Zurich, Tranquilidade, Allianz, Ageas, Mapfre e Prévoir.' },
    { icon: TrendingUp, title: 'Comparação ano contra ano', text: 'Volume de faturação da carga vs. o mesmo mês do ano anterior.' },
    { icon: AlertTriangle, title: 'Alertas de risco', text: 'Apólices em falta (churn/anulação) e agravamentos de prémio > 5%, > 10% e > 15%.' },
    { icon: GitMerge, title: 'Conciliação automática', text: 'Leads "Fechado (Aguardando Lista)" passam a "Confirmado na Seguradora".' },
  ]
  return (
    <>
      <PageHeader title="Batimento de Listas" subtitle="Roadmap · Fase 2 — em avaliação, fora da entrega inicial" />
      <div className="grid gap-4 md:grid-cols-2">
        {items.map(({ icon: Icon, title, text }) => (
          <div key={title} className="card flex gap-4 p-5 opacity-90">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-soft-2 text-accent"><Icon className="size-5" /></div>
            <div>
              <p className="font-bold">{title}</p>
              <p className="mt-1 text-sm text-graphite">{text}</p>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
