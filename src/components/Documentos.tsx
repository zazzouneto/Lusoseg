import { useRef, useState } from 'react'
import { FileText, Image as ImageIcon, Paperclip, Trash2 } from 'lucide-react'
import { useData, useLookups } from '@/data/store'
import { useAuth } from '@/lib/auth'
import { DOC_ACCEPT, MAX_DOC_MB, docProblem, formatSize, openDocument } from '@/lib/documentos'
import { errMsg } from '@/lib/errors'
import type { ClientDocument } from '@/lib/types'
import { Modal } from './Modal'
import { useToast } from './Toast'

/**
 * Documentos de um cliente (todos, com a opção de os ligar a uma apólice) ou, com claimId,
 * só os de um sinistro. Num sinistro só a Direção anexa (RLS); o promotor lê.
 */
export function Documentos({ clientId, claimId }: { clientId: string; claimId?: string }) {
  const { profile } = useAuth()
  const { documents, policies, claims, addDocument, deleteDocument } = useData()
  const { authorName } = useLookups()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [policyId, setPolicyId] = useState('')
  const [busy, setBusy] = useState(false)
  const [removing, setRemoving] = useState<ClientDocument | null>(null)
  const isAdmin = profile?.role === 'admin'

  // Base de dados ainda sem o patch dos documentos.
  if (!documents) {
    return isAdmin ? <p className="text-xs text-graphite">Os documentos ficam disponíveis depois de atualizar a base de dados.</p> : null
  }

  const docs = documents.filter((d) => (claimId ? d.claim_id === claimId : d.client_id === clientId))
  const clientPolicies = policies.filter((p) => p.client_id === clientId)
  const canAdd = !claimId || isAdmin

  const about = (d: ClientDocument) => {
    if (claimId) return null
    if (d.claim_id) return `Sinistro ${claims.find((c) => c.id === d.claim_id)?.process_number ?? ''}`.trim()
    const p = policies.find((x) => x.id === d.policy_id)
    return p ? `Apólice ${p.policy_number}` : null
  }

  async function add(files: File[]) {
    const problem = files.map(docProblem).find(Boolean)
    if (problem) return toast(problem, 'error')
    setBusy(true)
    let done = 0
    try {
      for (const file of files) {
        await addDocument({ client_id: clientId, policy_id: policyId || null, claim_id: claimId ?? null, file })
        done++
      }
      toast(done === 1 ? 'Documento anexado.' : `${done} documentos anexados.`)
    } catch (e) {
      toast(`${done ? `${done} de ${files.length} anexados. ` : ''}${errMsg(e, 'Erro ao anexar o documento.')}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <p className="label mb-0 flex-1">Documentos{docs.length > 0 && ` (${docs.length})`}</p>
        {canAdd && (
          <>
            {!claimId && clientPolicies.length > 0 && (
              <select className="pill-select max-w-44 py-1.5 pr-8 text-xs" value={policyId} onChange={(e) => setPolicyId(e.target.value)} aria-label="Ligar o documento a">
                <option value="">Do cliente</option>
                {clientPolicies.map((p) => <option key={p.id} value={p.id}>Apólice {p.policy_number}</option>)}
              </select>
            )}
            <button type="button" className="btn-ghost px-3 py-1.5" disabled={busy} onClick={() => input.current?.click()}>
              <Paperclip className="size-4" /> {busy ? 'A anexar…' : 'Anexar'}
            </button>
            <input
              ref={input}
              type="file"
              multiple
              accept={DOC_ACCEPT}
              className="hidden"
              aria-label="Escolher documentos"
              onChange={(e) => {
                const files = [...(e.target.files ?? [])]
                e.target.value = ''
                if (files.length) void add(files)
              }}
            />
          </>
        )}
      </div>
      {docs.length === 0 ? (
        <p className="text-sm text-graphite">Sem documentos.{canAdd && ` PDF, imagens, Word ou Excel até ${MAX_DOC_MB} MB.`}</p>
      ) : (
        <ul className="divide-y divide-line rounded-2xl border border-line bg-white px-3">
          {docs.map((d) => {
            const Icon = d.mime_type?.startsWith('image/') ? ImageIcon : FileText
            return (
              <li key={d.id} className="flex items-center gap-3 py-2">
                <Icon className="size-5 shrink-0 text-accent" />
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => void openDocument(d).catch((e) => toast(errMsg(e, 'Não foi possível abrir o documento.'), 'error'))}>
                  <span className="block truncate text-sm font-semibold hover:underline">{d.name}</span>
                  <span className="block truncate text-xs text-graphite">
                    {[about(d), formatSize(d.size_bytes), new Date(d.created_at).toLocaleDateString('pt-PT'), authorName(d.uploaded_by)].filter(Boolean).join(' · ')}
                  </span>
                </button>
                {(isAdmin || d.uploaded_by === profile?.id) && (
                  <button type="button" className="circle-btn" aria-label={`Apagar ${d.name}`} onClick={() => setRemoving(d)}>
                    <Trash2 className="size-4" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <Modal
        open={!!removing}
        title="Apagar documento"
        onClose={() => setRemoving(null)}
        footer={
          <>
            <button className="btn-ghost" onClick={() => setRemoving(null)}>Cancelar</button>
            <button
              className="btn bg-danger text-white"
              onClick={async () => {
                try {
                  await deleteDocument(removing!)
                  toast('Documento apagado.')
                  setRemoving(null)
                } catch (e) {
                  toast(errMsg(e, 'Erro ao apagar o documento.'), 'error')
                }
              }}
            >
              Apagar
            </button>
          </>
        }
      >
        <p className="text-sm">O ficheiro <strong>{removing?.name}</strong> é apagado de vez e não pode ser recuperado.</p>
      </Modal>
    </div>
  )
}
