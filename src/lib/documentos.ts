import { supabase } from './supabase'
import type { ClientDocument } from './types'

/**
 * Ficheiros dos documentos.
 * - Supabase: bucket privado 'documentos'; abre-se por um link temporário (o RLS decide quem o pode pedir).
 * - Demo: IndexedDB do aparelho (o localStorage é pequeno demais para ficheiros).
 */
const BUCKET = 'documentos'
export const MAX_DOC_MB = 10

const TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}
export const DOC_ACCEPT = Object.keys(TYPES).map((x) => `.${x}`).join(',')

const extOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''
/** O tipo vem da extensão: alguns aparelhos não o indicam (ex.: HEIC). */
export const docType = (name: string) => TYPES[extOf(name)]

/** Motivo para recusar o ficheiro, ou null se pode ser anexado. */
export function docProblem(file: File): string | null {
  if (!docType(file.name)) return `"${file.name}": só são aceites PDF, imagens, Word e Excel.`
  if (file.size > MAX_DOC_MB * 1024 * 1024) return `"${file.name}" tem mais de ${MAX_DOC_MB} MB.`
  if (file.size === 0) return `"${file.name}" está vazio.`
  return null
}

export const newDocPath = (tenantId: string, clientId: string, fileName: string) =>
  `${tenantId}/${clientId}/${crypto.randomUUID()}.${extOf(fileName)}`

export const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

export async function putFile(path: string, file: File) {
  const type = docType(file.name)
  if (!supabase) {
    await idb('readwrite', (s) => s.put(new Blob([file], { type }), path))
    return
  }
  // O tipo do Blob é o que o Storage valida e guarda.
  const { error } = await supabase.storage.from(BUCKET).upload(path, new Blob([file], { type }), { contentType: type })
  if (error) throw error
}

export async function removeFile(path: string) {
  if (!supabase) {
    await idb('readwrite', (s) => s.delete(path))
    return
  }
  const { data, error } = await supabase.storage.from(BUCKET).remove([path])
  if (error) throw error
  // Sem permissão, o Storage não dá erro: devolve a lista vazia.
  if (!data?.length) {
    const { data: still } = await supabase.storage.from(BUCKET).exists(path)
    if (still) throw new Error('Sem permissão para apagar este documento.')
  }
}

/** Abre o documento noutro separador. Chamar diretamente no clique (senão o navegador bloqueia-o). */
export async function openDocument(doc: ClientDocument) {
  const tab = window.open('', '_blank')
  try {
    const url = await urlOf(doc)
    if (tab) {
      tab.opener = null
      tab.location.href = url
    } else {
      window.location.href = url
    }
  } catch (e) {
    tab?.close()
    throw e
  }
}

async function urlOf(doc: ClientDocument): Promise<string> {
  if (supabase) {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(doc.path, 60)
    if (error) throw error
    return data.signedUrl
  }
  // Documentos de exemplo: ficheiros públicos da própria app.
  if (doc.path.startsWith('exemplos/')) return `${import.meta.env.BASE_URL}${doc.path}`
  const blob = await idb<Blob | undefined>('readonly', (s) => s.get(doc.path))
  if (!blob) throw new Error('Este ficheiro já não está neste aparelho.')
  const url = URL.createObjectURL(blob)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return url
}

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('lusoseg-documentos', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('ficheiros')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('ficheiros', mode)
      const req = run(tx.objectStore('ficheiros'))
      tx.oncomplete = () => {
        db.close()
        resolve(req.result as T)
      }
      tx.onabort = tx.onerror = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}
