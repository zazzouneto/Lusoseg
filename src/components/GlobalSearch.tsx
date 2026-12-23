import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText, Search, X } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { normalize } from '@/lib/format'
import { isActiveClient } from '@/lib/types'
import { Avatar } from './ui'

/** Busca fixa de clientes e apólices, disponível em todos os ecrãs (atalho: tecla "/"). */
export function GlobalSearch() {
  const { clients, policies } = useData()
  const { client, insurerName } = useLookups()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select')
      if (e.key === '/' && !typing) {
        e.preventDefault()
        setMobile(window.innerWidth < 768)
        input.current?.focus()
        setOpen(true)
      }
      if (e.key === 'Escape') {
        setOpen(false)
        setMobile(false)
      }
    }
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [])

  const results = useMemo(() => {
    const t = normalize(q.trim())
    if (t.length < 2) return { clients: [], policies: [] }
    return {
      clients: clients.filter((c) => normalize(c.name).includes(t) || (c.nif ?? '').includes(t) || (c.phone ?? '').replace(/\D/g, '').includes(t)).slice(0, 6),
      policies: policies.filter((p) => normalize(p.policy_number).includes(t) || normalize(p.insured_object ?? '').includes(t)).slice(0, 6),
    }
  }, [q, clients, policies])

  function go(clientId: string) {
    navigate(`/clientes?open=${clientId}&q=${encodeURIComponent(q.trim())}`)
    setOpen(false)
    setMobile(false)
    setQ('')
  }

  const total = results.clients.length + results.policies.length
  const panel = open && q.trim().length >= 2 && (
    <div className="absolute inset-x-0 top-full z-50 mt-2 max-h-[70dvh] overflow-y-auto rounded-2xl bg-white p-2 shadow-[0_18px_50px_rgba(0,0,0,.18)]">
      {total === 0 && <p className="p-3 text-sm text-graphite">Sem resultados para "{q}".</p>}
      {results.clients.length > 0 && <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-graphite">Clientes</p>}
      {results.clients.map((c) => (
        <button key={c.id} onClick={() => go(c.id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-soft-2">
          <Avatar name={c.name} size="size-8" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{c.name}</span>
            <span className="block text-xs text-graphite">NIF {c.nif ?? '—'}{isActiveClient(c) ? '' : ' · anulado'}</span>
          </span>
        </button>
      ))}
      {results.policies.length > 0 && <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-graphite">Apólices</p>}
      {results.policies.map((p) => (
        <button key={p.id} onClick={() => go(p.client_id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-soft-2">
          <span className="grid size-8 place-items-center rounded-full bg-soft-2 text-accent"><FileText className="size-4" /></span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{p.policy_number} · {p.line}{p.active ? '' : ' · anulada'}</span>
            <span className="block truncate text-xs text-graphite">{client(p.client_id)?.name ?? '—'} · {insurerName(p.insurer_id)}{p.insured_object ? ` · ${p.insured_object}` : ''}</span>
          </span>
        </button>
      ))}
    </div>
  )

  return (
    <>
      <button className="circle-btn md:hidden" aria-label="Procurar" onClick={() => { setMobile(true); setOpen(true); setTimeout(() => input.current?.focus(), 0) }}>
        <Search className="size-4" />
      </button>
      <div
        ref={box}
        className={mobile ? 'fixed inset-x-0 top-0 z-50 bg-soft p-3 shadow-lg md:static md:bg-transparent md:p-0 md:shadow-none' : 'relative hidden w-72 md:block'}
      >
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-graphite" />
          <input
            ref={input}
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            placeholder="Procurar cliente, NIF, apólice, matrícula…"
            className="w-full rounded-full border border-line bg-white py-2 pl-10 pr-10 text-sm shadow-card outline-none focus:border-accent"
            aria-label="Procurar clientes e apólices"
          />
          {mobile ? (
            <button className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-graphite" onClick={() => { setMobile(false); setOpen(false) }} aria-label="Fechar"><X className="size-4" /></button>
          ) : (
            <kbd className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[10px] text-graphite lg:block">/</kbd>
          )}
          {panel}
        </div>
      </div>
    </>
  )
}
