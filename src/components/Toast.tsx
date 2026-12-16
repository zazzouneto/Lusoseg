import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react'

// Regra de UX: nunca usar alert()/confirm() nativos — usar sempre toasts e modais.
type Tone = 'ok' | 'warn' | 'error'
interface ToastItem { id: number; tone: Tone; text: string }

const ToastContext = createContext<(text: string, tone?: Tone) => void>(() => {})

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((text: string, tone: Tone = 'ok') => {
    const id = Date.now() + Math.random()
    setItems((xs) => [...xs, { id, tone, text }])
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 3500)
  }, [])

  const icon = { ok: <CheckCircle2 className="size-5 text-emerald-300" />, warn: <AlertTriangle className="size-5 text-amber-300" />, error: <XCircle className="size-5 text-red-300" /> }

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto flex max-w-full items-center gap-2.5 rounded-3xl bg-navy px-5 py-2.5 text-sm font-medium text-white shadow-[0_8px_24px_rgba(0,0,0,.25)]">
            {icon[t.tone]}
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export const useToast = () => useContext(ToastContext)
