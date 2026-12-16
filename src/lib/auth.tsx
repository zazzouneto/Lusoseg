import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isDemo, supabase } from './supabase'
import type { Profile } from './types'
import { loadDb, setMode, type DemoMode } from '@/data/local'

interface AuthApi {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Modo demo: entrar como um perfil da base local (exemplo ou zerada). */
  demoSignIn: (mode: DemoMode, profileId: string) => void
}

const AuthContext = createContext<AuthApi | null>(null)
const SESSION_KEY = 'lusoseg:sessao'

function restoreDemoProfile(): Profile | null {
  if (!isDemo) return null
  const id = sessionStorage.getItem(SESSION_KEY)
  return id ? (loadDb().profiles.find((p) => p.id === id && p.active) ?? null) : null
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(restoreDemoProfile)
  const [loading, setLoading] = useState(!isDemo)

  useEffect(() => {
    if (!supabase) return
    const sb = supabase
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data: sub } = sb.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase) return
    if (!session) {
      setProfile(null)
      return
    }
    setLoading(true)
    supabase
      .from('profiles')
      .select('*')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => {
        // Perfil inexistente ou desativado → sem acesso.
        setProfile(data && data.active ? (data as Profile) : null)
        setLoading(false)
      })
  }, [session])

  const api: AuthApi = {
    session,
    profile,
    loading,
    async signIn(email, password) {
      if (!supabase) return
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    async signOut() {
      if (supabase) await supabase.auth.signOut()
      sessionStorage.removeItem(SESSION_KEY)
      setProfile(null)
    },
    demoSignIn(mode, profileId) {
      if (!isDemo) return
      setMode(mode)
      const p = loadDb(mode).profiles.find((x) => x.id === profileId && x.active)
      if (!p) return
      sessionStorage.setItem(SESSION_KEY, p.id)
      setProfile(p)
    },
  }

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fora de AuthProvider')
  return ctx
}
