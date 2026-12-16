import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isDemo, supabase } from './supabase'
import type { Profile } from './types'
import { demoProfiles } from '@/data/demo'

interface AuthApi {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Apenas modo demo: alternar entre Direção e promotores para testar o RBAC. */
  demoSwitch: (profileId: string) => void
}

const AuthContext = createContext<AuthApi | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(isDemo ? demoProfiles[0] : null)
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
    if (!supabase || !session) {
      if (!isDemo) setProfile(null)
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
    },
    demoSwitch(id) {
      const p = demoProfiles.find((x) => x.id === id)
      if (isDemo && p) setProfile(p)
    },
  }

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fora de AuthProvider')
  return ctx
}
