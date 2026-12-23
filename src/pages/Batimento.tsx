import { errMsg } from '@/lib/errors'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Download, FileSpreadsheet, RefreshCw, Settings2, TrendingDown, TrendingUp, Upload, UserPlus } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { Badge, Empty, Kpi, PageHeader, Panel } from '@/components/ui'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { WhatsAppAction } from '@/components/WhatsAppButton'
import { Money } from '@/lib/privacy'
import { MONTHS, currentPeriod, formatDate } from '@/lib/format'
import {
  BAT_FIELDS, countNewRecords, extractRows, findHeaderRow, guessMapping, listCommission, newClientName, normPolicy, previousPeriod, previousYearPeriod, readSheetFile, reconcile, stillMissing,
  type BatResult, type ListRow, type Sheet,
} from '@/lib/batimento'
import type { ColumnMap, InsurerUpload, InsurerUploadRow } from '@/lib/types'

const shift = (period: string, delta: number) => {
  const [y, m] = period.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const periodLabel = (p: string) => `${MONTHS[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`
const pct = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`

type Group = 'coincide' | 'falta' | 'nova' | 'agravamento'
type Threshold = '0' | '5' | '10' | '15'

const EXAMPLES = [
  { insurer: 'Fidelidade', file: 'fidelidade_lista_exemplo.csv', label: 'Fidelidade (CSV)' },
  { insurer: 'Zurich', file: 'zurich_lista_exemplo.xlsx', label: 'Zurich (Excel)' },
]

/**
 * Relatórios de Comissão (Direção): carregar a lista mensal da seguradora, mapear colunas,
 * cruzar com a carteira, com o mês anterior (apólices em falta) e com o mesmo mês do ano anterior, e validar.
 */
export function Batimento() {
  const { insurers, policies, clients, leads, columnMaps, uploads, profiles, saveColumnMap, getUploadRows, validateUpload } = useData()
  const { insurerName, promoterName } = useLookups()
  const toast = useToast()

  const [insurerId, setInsurerId] = useState('')
  const [period, setPeriod] = useState(currentPeriod())
  const [file, setFile] = useState<{ name: string; sheet: Sheet; headerRow: number } | null>(null)
  const [mapping, setMapping] = useState<ColumnMap>({})
  const [editingMap, setEditingMap] = useState(false)
  const [mapConfirmed, setMapConfirmed] = useState(false)
  const [lastYear, setLastYear] = useState<{ rows: InsurerUploadRow[]; total: number } | null>(null)
  const [group, setGroup] = useState<Group>('agravamento')
  const [threshold, setThreshold] = useState<Threshold>('0')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [createNew, setCreateNew] = useState(true)
  const [dragging, setDragging] = useState(false)
  const [prevMissing, setPrevMissing] = useState<InsurerUploadRow[] | null>(null)
  /** Promotor indicado pela Direção para cada apólice nova (nº de apólice → id). */
  const [assign, setAssign] = useState<Record<string, string>>({})
  const [showAll, setShowAll] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!insurerId && insurers.length) setInsurerId(insurers[0].id)
  }, [insurers, insurerId])

  const savedMap = columnMaps.find((m) => m.insurer_id === insurerId)?.mapping
  const lyPeriod = previousYearPeriod(period)
  const lyUpload = uploads.find((u) => u.insurer_id === insurerId && u.period === lyPeriod)
  const existing = uploads.find((u) => u.insurer_id === insurerId && u.period === period)
  const prevPeriod = previousPeriod(period)
  const prevUpload = uploads.find((u) => u.insurer_id === insurerId && u.period === prevPeriod)

  // Apólices em falta na lista do mês anterior (para ver se voltaram nesta).
  useEffect(() => {
    let alive = true
    if (!prevUpload) {
      setPrevMissing(null)
      return
    }
    void getUploadRows(prevUpload.id).then((rows) => alive && setPrevMissing(rows.filter((r) => r.status === 'em_falta')))
    return () => {
      alive = false
    }
  }, [prevUpload, getUploadRows])

  // Linhas do mesmo mês do ano anterior (base da comparação).
  useEffect(() => {
    let alive = true
    if (!lyUpload) {
      setLastYear(null)
      return
    }
    void getUploadRows(lyUpload.id).then((rows) => alive && setLastYear({ rows, total: lyUpload.total_premium }))
    return () => {
      alive = false
    }
  }, [lyUpload, getUploadRows])

  function reset() {
    setFile(null)
    setMapping({})
    setMapConfirmed(false)
    setEditingMap(false)
    if (inputRef.current) inputRef.current.value = ''
  }

  async function onFile(f: File | undefined) {
    if (!f) return
    try {
      const sheet = await readSheetFile(f)
      if (sheet.length < 2) throw new Error('O ficheiro não tem linhas.')
      const headerRow = findHeaderRow(sheet)
      const headers = sheet[headerRow]
      // Mapa guardado da seguradora, se todas as colunas existirem; senão, sugestão automática.
      const fits = savedMap && Object.values(savedMap).every((h) => !h || headers.includes(h))
      const m = fits ? savedMap! : guessMapping(headers)
      setFile({ name: f.name, sheet, headerRow })
      setMapping(m)
      const complete = !!m.policy_number && !!m.premium
      setMapConfirmed(!!fits && complete)
      setEditingMap(!(fits && complete))
      if (fits && complete) toast(`Mapa de colunas da ${insurerName(insurerId)} aplicado.`)
    } catch (e) {
      toast(errMsg(e, 'Não foi possível ler o ficheiro.'), 'error')
      reset()
    }
  }

  async function confirmMap() {
    try {
      await saveColumnMap(insurerId, mapping)
      setMapConfirmed(true)
      setEditingMap(false)
      toast(`Mapa guardado: nos próximos meses a ${insurerName(insurerId)} é lida sozinha.`)
    } catch (e) {
      toast(errMsg(e, 'Erro ao guardar o mapa.'), 'error')
    }
  }

  const rows = useMemo(() => (file && mapping.policy_number && mapping.premium ? extractRows(file.sheet, file.headerRow, mapping) : []), [file, mapping])

  const result: BatResult | null = useMemo(() => {
    if (!mapConfirmed || !rows.length) return null
    return reconcile({ rows, insurerId, policies, clients, leads, lastYear: lastYear?.rows ?? null, lastYearTotal: lastYear?.total ?? null })
  }, [mapConfirmed, rows, insurerId, policies, clients, leads, lastYear])

  const increases = useMemo(() => (result ? result.matched.filter((m) => m.change !== null && m.change > Number(threshold) + (threshold === '0' ? 0.05 : 0)) : []), [result, threshold])
  const premiumUpdates = result ? result.matched.filter((m) => Math.abs(m.row.premium - m.policy.annual_premium) >= 0.01) : []
  const leadsToConfirm = result ? result.fresh.filter((f) => f.lead) : []
  const toCreate = result ? countNewRecords(result.fresh) : { clients: 0, policies: 0 }
  const willCreate = createNew && toCreate.policies > 0
  const commission = useMemo(() => listCommission(rows), [rows])
  const followUp = useMemo(() => (result && prevMissing ? stillMissing(prevMissing, rows.map((r) => r.policy_number)) : null), [result, prevMissing, rows])
  const promoters = profiles.filter((p) => p.role === 'promoter' && p.active)
  // Uma apólice que volta a aparecer continua com quem recebia a comissão dela.
  const known = (n: string) => policies.find((p) => p.insurer_id === insurerId && p.policy_number === n)
  const returning = (n: string) => known(n)?.promoter_id
  const promoterFor = (f: NonNullable<typeof result>['fresh'][number]) => assign[f.row.policy_number] ?? returning(f.row.policy_number) ?? f.client?.promoter_id ?? f.lead?.promoter_id ?? ''
  const unassigned = result ? result.fresh.filter((f) => !promoterFor(f)).length : 0

  function openValidation() {
    setAssign({})
    setConfirming(true)
  }

  async function validate() {
    if (!result) return
    setBusy(true)
    try {
      await validateUpload({
        insurer_id: insurerId,
        period,
        file_name: file?.name ?? '',
        total_premium: result.total,
        previous_total: result.previousSource === 'ano_anterior' ? result.previousTotal : null,
        summary: {
          coincide: result.matched.length,
          em_falta: result.missing.length,
          nova: result.fresh.length,
          agravamentos: result.matched.filter((m) => (m.change ?? 0) > 0.05).length,
          leads_confirmadas: leadsToConfirm.length,
          clientes_criados: createNew ? toCreate.clients : 0,
          apolices_criadas: createNew ? toCreate.policies : 0,
          ...(commission !== null ? { comissao: commission } : {}),
        },
        rows: [
          ...result.matched.map((m) => ({ ...m.row, policy_id: m.policy.id, status: 'coincide' as const })),
          ...result.fresh.map((f) => ({
            ...f.row, holder_name: f.client ? f.row.holder_name : newClientName(f),
            policy_id: null, status: 'nova' as const, client_id: f.client?.id ?? null, lead_id: f.lead?.id ?? null,
            promoter_id: promoterFor(f) || null,
          })),
          // As em falta ficam registadas para o seguimento do mês seguinte.
          ...result.missing.map((m) => ({
            policy_number: m.policy.policy_number, policy_id: m.policy.id, premium: m.policy.annual_premium, commission: null,
            nif: m.client?.nif ?? null, holder_name: m.client?.name ?? null, line: m.policy.line, status: 'em_falta' as const,
          })),
        ],
        createNew,
        premiums: premiumUpdates.map((m) => ({ policy_id: m.policy.id, annual_premium: m.row.premium })),
        leadIds: leadsToConfirm.map((f) => f.lead!.id),
      })
      toast(
        willCreate
          ? `Relatório de ${periodLabel(period)} validado: ${plural(toCreate.policies, 'apólice registada', 'apólices registadas')}${toCreate.clients ? ` e ${plural(toCreate.clients, 'cliente novo', 'clientes novos')}` : ''}.`
          : `Relatório de ${periodLabel(period)} validado.`,
      )
      setConfirming(false)
      setAssign({})
      reset()
    } catch (e) {
      toast(errMsg(e, 'Erro ao validar.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  const headers = file ? file.sheet[file.headerRow] : []
  const previewFields = BAT_FIELDS.filter((f) => f.required || mapping[f.id])
  const delta = result && result.previousTotal ? ((result.total - result.previousTotal) / result.previousTotal) * 100 : null
  const base = import.meta.env.BASE_URL

  return (
    <>
      <PageHeader title="Relatórios de Comissão" subtitle="Lista mensal da seguradora vs. carteira, vs. o mês anterior e vs. o mesmo mês do ano anterior" />

      {/* 1. Carregar */}
      <Panel title={<Step n={1}>Carregar a lista</Step>} hint="CSV ou Excel (.xlsx)">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-[180px] flex-1 sm:flex-none">
            <span className="label">Seguradora</span>
            <select className="input" value={insurerId} onChange={(e) => { setInsurerId(e.target.value); reset() }}>
              {insurers.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
          <div>
            <span className="label">Mês da lista</span>
            <div className="flex items-center gap-1">
              <button type="button" className="circle-btn size-10 rounded-2xl" onClick={() => setPeriod(shift(period, -1))} aria-label="Mês anterior"><ChevronLeft className="size-5" /></button>
              <span className="min-w-[92px] text-center font-bold">{periodLabel(period)}</span>
              <button type="button" className="circle-btn size-10 rounded-2xl" onClick={() => setPeriod(shift(period, 1))} aria-label="Mês seguinte"><ChevronRight className="size-5" /></button>
            </div>
          </div>
          <p className="w-full text-xs text-graphite sm:w-auto sm:flex-1">
            Compara com <strong>{periodLabel(lyPeriod)}</strong>:{' '}
            {lyUpload ? <>lista validada (<Money v={lyUpload.total_premium} />)</> : 'sem lista desse mês, usa os prémios da carteira'}.
            {savedMap && <> Mapa de colunas da {insurerName(insurerId)} guardado.</>}
          </p>
        </div>

        {existing && !file && (
          <p className="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-warn">
            {periodLabel(period)} da {insurerName(insurerId)} já foi validado em {formatDate(existing.validated_at.slice(0, 10))}. Carregar de novo substitui essa carga.
          </p>
        )}

        {!file && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); void onFile(e.dataTransfer.files[0]) }}
            className={`mt-3 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed p-6 text-center transition ${dragging ? 'border-accent bg-soft-2' : 'border-line hover:border-accent'}`}
          >
            <Upload className="size-7 text-accent" />
            <span className="font-semibold">Escolher ou largar o ficheiro da {insurerName(insurerId)}</span>
            <span className="text-xs text-graphite">.csv ou .xlsx · o ficheiro é lido neste aparelho e só o resultado validado é guardado</span>
          </button>
        )}
        <input ref={inputRef} type="file" accept=".csv,.txt,.xlsx" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />

        {file && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <FileSpreadsheet className="size-4 text-accent" />
            <span className="font-semibold">{file.name}</span>
            <span className="text-graphite">· {rows.length || file.sheet.length - file.headerRow - 1} linhas</span>
            <button type="button" className="ml-auto inline-flex items-center gap-1 font-semibold text-accent" onClick={reset}><RefreshCw className="size-3.5" /> Outro ficheiro</button>
          </div>
        )}

        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-graphite">
          <span>Planilhas de exemplo:</span>
          {EXAMPLES.map((x) => (
            <a key={x.file} href={`${base}exemplos/${x.file}`} download className="inline-flex items-center gap-1 font-semibold text-accent">
              <Download className="size-3" /> {x.label}
            </a>
          ))}
        </p>
      </Panel>

      {/* 2. Mapa de colunas */}
      {file && (
        <Panel
          className="mt-4"
          title={<Step n={2}>Mapear as colunas</Step>}
          hint={mapConfirmed && !editingMap ? (
            <button type="button" className="inline-flex items-center gap-1 font-semibold text-accent" onClick={() => setEditingMap(true)}><Settings2 className="size-3.5" /> Alterar</button>
          ) : 'feito uma vez por seguradora'}
        >
          {editingMap ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {BAT_FIELDS.map((f) => (
                  <label key={f.id} className="block">
                    <span className="label">{f.label}{f.required && <span className="text-danger"> *</span>}</span>
                    <select className="input" value={mapping[f.id] ?? ''} onChange={(e) => setMapping({ ...mapping, [f.id]: e.target.value || undefined })}>
                      <option value="">{f.required ? 'Escolher coluna…' : '— não existe —'}</option>
                      {headers.filter(Boolean).map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                    <span className="mt-0.5 block text-[11px] text-graphite">{f.hint}</span>
                  </label>
                ))}
              </div>
              {rows.length > 0 && (
                <div className="mt-4 overflow-x-auto rounded-2xl bg-soft-2 p-3 text-xs">
                  <p className="mb-2 font-semibold text-graphite">Pré-visualização</p>
                  <table className="w-full min-w-[480px]">
                    <thead><tr className="text-left text-graphite">{previewFields.map((f) => <th key={f.id} className="pb-1 pr-3 font-semibold">{f.label}</th>)}</tr></thead>
                    <tbody>
                      {rows.slice(0, 3).map((r, i) => (
                        <tr key={i}>
                          {previewFields.map((f) => <td key={f.id} className={`pr-3 ${f.id === 'policy_number' ? 'font-mono' : ''}`}>{previewCell(r, f.id)}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-4 flex justify-end">
                <button type="button" className="btn-primary" disabled={!mapping.policy_number || !mapping.premium || !rows.length} onClick={() => void confirmMap()}>
                  Guardar mapa e cruzar <ArrowRight className="size-4" />
                </button>
              </div>
            </>
          ) : (
            <p className="flex flex-wrap gap-2 text-xs">
              {BAT_FIELDS.filter((f) => mapping[f.id]).map((f) => (
                <span key={f.id} className="rounded-full bg-soft-2 px-2.5 py-1"><strong>{f.label}</strong> ← {mapping[f.id]}</span>
              ))}
            </p>
          )}
        </Panel>
      )}

      {/* 3. Resultado */}
      {result && !editingMap && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Kpi
              label={`Faturação ${periodLabel(period)}`}
              value={<Money v={result.total} />}
              hint={result.previousTotal !== null ? (
                <span className={delta !== null && delta < 0 ? 'font-semibold text-danger' : 'font-semibold text-ok'}>
                  {delta !== null && (delta < 0 ? <TrendingDown className="mr-1 inline size-3.5" /> : <TrendingUp className="mr-1 inline size-3.5" />)}
                  {delta !== null ? pct(delta) : ''} vs. <Money v={result.previousTotal} /> {result.previousSource === 'ano_anterior' ? `(${periodLabel(lyPeriod)})` : '(carteira)'}
                </span>
              ) : 'sem base de comparação'}
            />
            <Kpi label="Comissão da lista" value={commission !== null ? <Money v={commission} /> : '—'} hint={commission !== null ? 'base das comissões dos promotores' : 'mapeie a coluna da comissão'} tone="text-accent" />
            <Kpi label="Coincidentes" value={result.matched.length} hint={`${result.matched.filter((m) => m.via === 'nif').length} pelo NIF`} tone="text-ok" />
            <Kpi label="Em falta na lista" value={result.missing.length} hint="risco de anulação" tone={result.missing.length ? 'text-danger' : 'text-navy'} />
            <Kpi label="Novas na lista" value={result.fresh.length} hint={`${leadsToConfirm.length} lead(s) a confirmar`} tone="text-accent" />
          </div>

          {followUp && (prevMissing?.length ?? 0) > 0 && (
            <Panel className="mt-4" title={`Em falta em ${periodLabel(prevPeriod)}`} hint={`${followUp.back.length} voltaram · ${followUp.still.length} continuam em falta`}>
              {followUp.still.length === 0 ? (
                <Empty>Todas as apólices em falta em {periodLabel(prevPeriod)} voltaram a aparecer nesta lista.</Empty>
              ) : (
                <>
                  <p className="mb-2 text-sm text-graphite">Faltaram em {periodLabel(prevPeriod)} e também não aparecem em {periodLabel(period)} (nem como coincidentes nem como novas):</p>
                  <ul className="divide-y divide-line">
                    {followUp.still.map((r) => {
                      const pol = policies.find((p) => p.id === r.policy_id)
                      const cl = clients.find((c) => c.id === pol?.client_id)
                      return (
                        <Row
                          key={r.policy_number}
                          title={cl?.name ?? r.holder_name ?? '—'}
                          sub={<>{r.policy_number} · {pol?.line ?? r.line ?? '—'} · {promoterName(cl?.promoter_id ?? null)}</>}
                          right={<Badge className="bg-red-50 text-danger"><AlertTriangle className="mr-1 size-3" />2 meses em falta</Badge>}
                          action={<WhatsAppAction round phone={cl?.phone ?? null} text={`Olá! A sua apólice ${r.policy_number} da ${insurerName(insurerId)} não aparece nas listas dos últimos meses. Podemos confirmar se está tudo em ordem?`} />}
                        />
                      )
                    })}
                  </ul>
                </>
              )}
              {followUp.back.length > 0 && (
                <p className="mt-2 text-xs text-graphite">Voltaram: {followUp.back.map((r) => r.policy_number).join(', ')}.</p>
              )}
            </Panel>
          )}

          <Panel
            className="mt-4"
            title={<Step n={3}>Rever as diferenças</Step>}
            hint={result.duplicates ? `${result.duplicates} linha(s) repetida(s) somadas` : undefined}
          >
            <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-soft-2 p-1 sm:inline-grid sm:grid-cols-4">
              {([
                { id: 'agravamento', label: 'Agravamentos', n: result.matched.filter((m) => (m.change ?? 0) > 0.05).length, tone: 'bg-amber-100 text-warn' },
                { id: 'falta', label: 'Em falta', n: result.missing.length, tone: 'bg-red-100 text-danger' },
                { id: 'nova', label: 'Novas', n: result.fresh.length, tone: 'bg-blue-100 text-accent' },
                { id: 'coincide', label: 'Coincide', n: result.matched.length, tone: 'bg-emerald-100 text-ok' },
              ] as { id: Group; label: string; n: number; tone: string }[]).map((o) => (
                <button
                  type="button"
                  key={o.id}
                  onClick={() => setGroup(o.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-semibold transition ${group === o.id ? 'bg-white text-navy shadow-sm' : 'text-graphite'}`}
                >
                  {o.label} <Count n={o.n} tone={o.tone} />
                </button>
              ))}
            </div>

            {group === 'agravamento' && (
              <>
                <div className="mb-3 flex flex-wrap gap-2">
                  {(['0', '5', '10', '15'] as Threshold[]).map((t) => (
                    <button
                      type="button"
                      key={t}
                      onClick={() => setThreshold(t)}
                      className={`rounded-full px-3 py-1 text-xs font-bold transition ${threshold === t ? (t === '15' ? 'bg-danger text-white' : t === '0' ? 'bg-navy text-white' : 'bg-warn text-white') : 'bg-soft-2 text-graphite'}`}
                    >
                      {t === '0' ? 'Todos' : `> ${t}%`}
                    </button>
                  ))}
                </div>
                {increases.length === 0 ? <Empty>Sem agravamentos {threshold === '0' ? '' : `acima de ${threshold}%`} nesta lista.</Empty> : (
                  <ul className="divide-y divide-line">
                    {[...increases].sort((a, b) => (b.change ?? 0) - (a.change ?? 0)).map((m) => (
                      <Row
                        key={m.policy.id}
                        title={m.client?.name ?? m.row.holder_name ?? '—'}
                        sub={<>{m.policy.policy_number} · {m.policy.line} · {promoterName(m.client?.promoter_id ?? null)}</>}
                        right={
                          <div className="text-right">
                            <p className="text-sm"><Money v={m.previous} className="text-graphite" /> → <Money v={m.row.premium} className="font-bold" /></p>
                            <Badge className={(m.change ?? 0) > 15 ? 'bg-red-50 text-danger' : (m.change ?? 0) > 5 ? 'bg-amber-50 text-warn' : 'bg-soft-2 text-graphite'}>{pct(m.change ?? 0)}</Badge>
                          </div>
                        }
                        action={<WhatsAppAction round phone={m.client?.phone ?? null} text={`Olá! A ${insurerName(insurerId)} atualizou o prémio da sua apólice ${m.policy.policy_number}. Podemos rever juntos?`} />}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}

            {group === 'falta' && (result.missing.length === 0 ? <Empty>Todas as apólices ativas da {insurerName(insurerId)} vieram na lista.</Empty> : (
              <ul className="divide-y divide-line">
                {result.missing.map((m) => (
                  <Row
                    key={m.policy.id}
                    title={m.client?.name ?? '—'}
                    sub={<>{m.policy.policy_number} · {m.policy.line} · {promoterName(m.client?.promoter_id ?? null)}</>}
                    right={
                      <div className="text-right">
                        <Money v={m.policy.annual_premium} className="text-sm font-bold" />
                        <p>{m.inLastYear ? <Badge className="bg-red-50 text-danger"><AlertTriangle className="mr-1 size-3" />Vinha no ano anterior</Badge> : <Badge className="bg-soft-2 text-graphite">Só na carteira</Badge>}</p>
                      </div>
                    }
                    action={<WhatsAppAction round phone={m.client?.phone ?? null} text={`Olá! Estamos a rever a sua apólice ${m.policy.policy_number} da ${insurerName(insurerId)}. Está tudo em ordem com o seu seguro?`} />}
                  />
                ))}
              </ul>
            ))}

            {group === 'nova' && (result.fresh.length === 0 ? <Empty>Nenhuma apólice nova nesta lista.</Empty> : (
              <ul className="divide-y divide-line">
                {result.fresh.map((f) => (
                  <Row
                    key={f.row.policy_number}
                    title={f.row.holder_name ?? f.client?.name ?? '—'}
                    sub={<>{f.row.policy_number}{f.row.line ? ` · ${f.row.line}` : ''}{f.row.insured_object ? ` · ${f.row.insured_object}` : ''}{f.row.nif ? ` · NIF ${f.row.nif}` : ''}</>}
                    right={
                      <div className="text-right">
                        <Money v={f.row.premium} className="text-sm font-bold" />
                        <p>
                          {f.client ? <Badge className="bg-blue-50 text-accent">Cliente existente · {f.client.name}</Badge>
                            : <Badge className="bg-amber-50 text-warn"><UserPlus className="mr-1 size-3" />Cliente novo</Badge>}
                        </p>
                        <p>
                          {f.lead && <Badge className="bg-emerald-50 text-ok"><CheckCircle2 className="mr-1 size-3" />Lead {f.lead.name} → Confirmado</Badge>}
                        </p>
                      </div>
                    }
                  />
                ))}
              </ul>
            ))}

            {group === 'coincide' && (result.matched.length === 0 ? <Empty>Nenhuma apólice coincide com a carteira.</Empty> : (
              <ul className="divide-y divide-line">
                {result.matched.map((m) => (
                  <Row
                    key={m.policy.id}
                    title={m.client?.name ?? '—'}
                    sub={<>{m.policy.policy_number}{m.via === 'nif' ? ` · na lista: ${m.row.policy_number}` : ''} · {m.policy.line}</>}
                    right={
                      <div className="text-right">
                        <Money v={m.row.premium} className="text-sm font-bold" />
                        <p>{m.via === 'nif' ? <Badge className="bg-amber-50 text-warn">Pelo NIF</Badge> : <Badge className="bg-emerald-50 text-ok">Nº de apólice</Badge>}</p>
                      </div>
                    }
                  />
                ))}
              </ul>
            ))}
          </Panel>

          {/* 4. Validar */}
          <Panel className="mt-4" title={<Step n={4}>Validar</Step>} hint="só a Direção">
            <ul className="space-y-1.5 text-sm">
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /><span>Atualizar <strong>{premiumUpdates.length}</strong> prémio(s) na carteira com os valores da lista</span></li>
              {toCreate.policies > 0 && (
                <li>
                  <label className="flex cursor-pointer gap-2">
                    <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#232B54]" checked={createNew} onChange={(e) => setCreateNew(e.target.checked)} />
                    <span>
                      Registar <strong>{toCreate.policies}</strong> apólice(s) nova(s) na carteira
                      {toCreate.clients > 0 && <> e criar <strong>{toCreate.clients}</strong> cliente(s) novo(s)</>}
                      <span className="block text-xs text-graphite">Associadas pelo NIF ao cliente que já existe (um contribuinte pode ter várias apólices). O promotor de cada uma é indicado no passo seguinte.</span>
                    </span>
                  </label>
                </li>
              )}
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /><span>Passar <strong>{leadsToConfirm.length}</strong> lead(s) de "Fechado (Aguardando Lista)" a "Confirmado na Seguradora"</span></li>
              {result.fresh.length > 0 && <li className="flex gap-2"><UserPlus className="mt-0.5 size-4 shrink-0 text-accent" /><span>Indicar o promotor de <strong>{result.fresh.length}</strong> apólice(s) nova(s) no passo seguinte</span></li>}
              <li className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /><span>Guardar a lista como base para {periodLabel(shift(period, 1))} (em falta) e {periodLabel(shift(period, 12))} (ano a ano)</span></li>
              {result.missing.length > 0 && <li className="flex gap-2 text-graphite"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" /><span>{result.missing.length === 1 ? 'A apólice em falta fica ativa' : `As ${result.missing.length} apólices em falta ficam ativas`}: confirme com o cliente antes de anular.</span></li>}
            </ul>
            <div className="mt-4 flex justify-end">
              <button type="button" className="btn-primary" onClick={openValidation}><CheckCircle2 className="size-4" /> Validar relatório</button>
            </div>
          </Panel>
        </>
      )}

      {/* Histórico */}
      <MissingFollowUp uploads={uploads} insurerId={insurerId} />

      <Panel className="mt-4" title="Listas validadas" hint={`${uploads.length} carga(s)`}>
        {uploads.length === 0 ? <Empty>Ainda não há listas validadas. A primeira passa a ser a base do ano seguinte.</Empty> : (
          <>
          <ul className="divide-y divide-line">
            {[...uploads].sort((a, b) => b.period.localeCompare(a.period) || insurerName(a.insurer_id).localeCompare(insurerName(b.insurer_id))).slice(0, showAll ? undefined : 12).map((u) => {
              const d = u.previous_total ? ((u.total_premium - u.previous_total) / u.previous_total) * 100 : null
              return (
                <li key={u.id} className="flex items-center gap-3 py-2.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-soft-2 text-center text-[11px] font-bold leading-tight text-navy">
                    {MONTHS[Number(u.period.slice(5)) - 1]}<br />{u.period.slice(0, 4)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{insurerName(u.insurer_id)}</p>
                    <p className="truncate text-xs text-graphite">
                      {u.summary.comissao ? <>comissão <Money v={u.summary.comissao} /> · </> : null}{plural(u.row_count, 'apólice', 'apólices')}{u.summary.em_falta ? ` · ${u.summary.em_falta} em falta` : ''}{u.summary.agravamentos ? ` · ${u.summary.agravamentos} agravamentos` : ''}{u.summary.clientes_criados ? ` · ${plural(u.summary.clientes_criados, 'cliente novo', 'clientes novos')}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <Money v={u.total_premium} className="text-sm font-bold" />
                    {d !== null && <p className={`text-xs font-semibold ${d < 0 ? 'text-danger' : 'text-ok'}`}>{pct(d)} YoY</p>}
                  </div>
                </li>
              )
            })}
          </ul>
          {uploads.length > 12 && (
            <button type="button" className="mt-2 text-sm font-semibold text-accent" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'Mostrar só as últimas 12' : `Ver as ${uploads.length} listas`}
            </button>
          )}
          </>
        )}
      </Panel>

      {confirming && result && (
        <Modal
          open
          title={`Validar ${insurerName(insurerId)} · ${periodLabel(period)}`}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <button type="button" className="btn-ghost" onClick={() => setConfirming(false)}>Cancelar</button>
              <button type="button" className="btn-primary" disabled={busy} onClick={() => void validate()}>{busy ? 'A validar…' : 'Confirmar'}</button>
            </>
          }
        >
          {result.fresh.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Apólices novas: indique o promotor de cada uma</p>
              <ul className="max-h-[45vh] divide-y divide-line overflow-y-auto rounded-2xl bg-soft-2 px-3">
                {result.fresh.map((f) => (
                  <li key={f.row.policy_number} className="grid gap-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_190px] sm:items-center">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{f.client?.name ?? newClientName(f)}</p>
                      <p className="truncate text-xs text-graphite">
                        {f.row.policy_number}{f.row.line ? ` · ${f.row.line}` : ''}{f.row.nif ? ` · NIF ${f.row.nif}` : ''} · <Money v={f.row.premium} />
                        {f.client ? ' · cliente existente' : ' · cliente novo'}
                      </p>
                      {createNew && known(f.row.policy_number)?.active === false && <p className="text-xs font-semibold text-warn">Estava anulada: volta a ficar ativa.</p>}
                    </div>
                    <select
                      className="input py-1.5 text-sm"
                      aria-label={`Promotor da apólice ${f.row.policy_number}`}
                      value={promoterFor(f)}
                      onChange={(e) => setAssign((a) => ({ ...a, [f.row.policy_number]: e.target.value }))}
                    >
                      {!f.client?.promoter_id && <option value="">— Sem promotor (Direção) —</option>}
                      {promoters.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                    </select>
                  </li>
                ))}
              </ul>
              {unassigned > 0 && <p className="text-xs text-warn">{plural(unassigned, 'apólice fica', 'apólices ficam')} sem promotor (com a Direção).</p>}
              <p className="text-xs text-graphite">Num cliente que já existe, o promotor indicado fica só com a apólice nova e o cliente continua com quem está. Um cliente novo fica com o promotor indicado.</p>
            </div>
          )}
          <p className="text-sm">
            Vão ser atualizados <strong>{premiumUpdates.length}</strong> prémio(s) e confirmadas <strong>{leadsToConfirm.length}</strong> lead(s).
            {willCreate && <> Ficam registadas <strong>{toCreate.policies}</strong> apólice(s) nova(s){toCreate.clients > 0 && <> e <strong>{toCreate.clients}</strong> cliente(s) novo(s)</>}.</>}
            {existing && ' A carga anterior deste mês é substituída.'} A operação fica registada com a sua conta.
          </p>
        </Modal>
      )}
    </>
  )
}

/**
 * Seguimento das apólices em falta: as que faltaram num mês e que também não aparecem no
 * relatório do mês seguinte (Janeiro → Fevereiro, Fevereiro → Março, …).
 */
function MissingFollowUp({ uploads, insurerId }: { uploads: InsurerUpload[]; insurerId: string }) {
  const { getUploadRows, policies, clients } = useData()
  const { insurerName, promoterName } = useLookups()
  const [data, setData] = useState<{ from: string; to: string; missing: number; still: InsurerUploadRow[] }[] | null>(null)
  const current = insurerId

  useEffect(() => {
    let alive = true
    const mine = uploads.filter((u) => u.insurer_id === current).sort((a, b) => b.period.localeCompare(a.period)).slice(0, 7)
    void Promise.all(mine.map((u) => getUploadRows(u.id).then((rows) => [u.period, rows] as const))).then((all) => {
      if (!alive) return
      const byPeriod = new Map(all)
      const out = []
      for (const [p, rows] of all) {
        const prev = byPeriod.get(previousPeriod(p))
        if (!prev) continue
        const missing = prev.filter((r) => r.status === 'em_falta')
        const listed = rows.filter((r) => r.status !== 'em_falta').map((r) => r.policy_number)
        out.push({ from: previousPeriod(p), to: p, missing: missing.length, still: stillMissing(missing, listed).still })
      }
      setData(out)
    })
    return () => {
      alive = false
    }
  }, [uploads, current])

  if (!current) return null
  const withMissing = data?.filter((d) => d.missing > 0) ?? []
  return (
    <Panel className="mt-4" title={`Seguimento das apólices em falta · ${insurerName(current)}`} hint="em falta num mês vs. relatório do mês seguinte">
      {!data ? <Empty>A carregar…</Empty> : data.length === 0 ? (
        <Empty>São precisos dois meses seguidos validados da {insurerName(current)} para comparar.</Empty>
      ) : withMissing.length === 0 ? (
        <Empty>Nos últimos {data.length} meses validados da {insurerName(current)} não faltou nenhuma apólice.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {withMissing.map((d) => (
            <li key={d.to} className="py-2.5">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-semibold">{periodLabel(d.from)} → {periodLabel(d.to)}</span>
                <span className="text-graphite">{plural(d.missing, 'em falta', 'em falta')} em {periodLabel(d.from)}</span>
                {(d.still.length
                  ? <Badge className="bg-red-50 text-danger">{d.still.length} não apareceram em {periodLabel(d.to)}</Badge>
                  : <Badge className="bg-emerald-50 text-ok">todas voltaram</Badge>)}
              </p>
              {d.still.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs text-graphite">
                  {d.still.map((r) => {
                    const pol = policies.find((p) => p.id === r.policy_id) ?? policies.find((p) => normPolicy(p.policy_number) === normPolicy(r.policy_number))
                    const cl = clients.find((c) => c.id === pol?.client_id)
                    return (
                      <li key={r.policy_number}>
                        <span className="font-mono">{r.policy_number}</span> · {cl?.name ?? r.holder_name ?? '—'} · {pol?.line ?? r.line ?? '—'} · {promoterName(cl?.promoter_id ?? null)} · <Money v={r.premium} />
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function previewCell(r: ListRow, id: (typeof BAT_FIELDS)[number]['id']): ReactNode {
  switch (id) {
    case 'premium': return <Money v={r.premium} />
    case 'renewal': return r.renewal_month ? MONTHS[r.renewal_month - 1] : '—'
    default: return r[id] ?? '—'
  }
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="grid size-6 place-items-center rounded-full bg-navy text-xs font-bold text-white">{n}</span>
      {children}
    </span>
  )
}

function Count({ n, tone }: { n: number; tone: string }) {
  return <span className={`rounded-full px-1.5 text-[11px] font-bold ${tone}`}>{n}</span>
}

function Row({ title, sub, right, action }: { title: ReactNode; sub: ReactNode; right: ReactNode; action?: ReactNode }) {
  return (
    <li className={`grid items-center gap-x-3 py-2.5 ${action ? 'grid-cols-[minmax(0,1fr)_auto_auto]' : 'grid-cols-[minmax(0,1fr)_auto]'}`}>
      <div className="min-w-0">
        <p className="truncate font-semibold">{title}</p>
        <p className="truncate text-xs text-graphite">{sub}</p>
      </div>
      {right}
      {action}
    </li>
  )
}
