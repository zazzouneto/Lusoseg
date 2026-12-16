import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { formatEUR } from './format'

const KEY = 'lusoseg:privado'
const PrivacyContext = createContext<{ hidden: boolean; toggle: () => void }>({ hidden: false, toggle: () => {} })

/** Modo privado: esconde os valores em € (útil ao mostrar o ecrã a um cliente). */
export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(KEY) === '1')
  useEffect(() => {
    document.documentElement.classList.toggle('privado', hidden)
    localStorage.setItem(KEY, hidden ? '1' : '0')
  }, [hidden])
  return <PrivacyContext.Provider value={{ hidden, toggle: () => setHidden((h) => !h) }}>{children}</PrivacyContext.Provider>
}

export const usePrivacy = () => useContext(PrivacyContext)

export function Money({ v, className = '' }: { v: number; className?: string }) {
  return <span className={`money ${className}`}>{formatEUR(v)}</span>
}
