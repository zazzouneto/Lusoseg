import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { APP_URL, isDemo, recoveryLink, supabase } from './supabase'
import type { Profile } from './types'
import { activateDemo, loadDb, setMode, type DemoMode } from '@/data/local'

interface AuthApi {
  session: Session | null
  profile: Profile | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  /** Envia o email com o link para definir uma palavra-passe nova. */
  requestPasswordReset: (email: string) => Promise<void>
  /** Muda a palavra-passe de quem tem sessão, depois de confirmar a atual. */
  changePassword: (current: string, next: string) => Promise<void>
  /** Entrou pelo link do email: tem de definir a palavra-passe nova antes de continuar. */
  recovering: boolean
  finishRecovery: (next: string) => Promise<void>
  /** Criar conta (Supabase). Devolve true se já ficou com sessão (sem confirmação de email). */
  signUp: (email: string, password: string) => Promise<boolean>
  /** Conta autenticada mas sem mediadora: falta ativar um código ou ter convite. */
  needsSetup: boolean
  /** Dono da plataforma (Impact Force): vê o painel de códigos. Nunca na demonstração. */
  isPlatformAdmin: boolean
  /** Administrador do sistema com uma mediadora aberta: vê e faz o mesmo que a Direção, sem perfil na equipa. */
  viewingTenant: boolean
  /** Administrador do sistema: abre uma mediadora; null fecha-a e volta ao painel. */
  openTenant: (tenantId: string | null) => Promise<void>
  /** Ativa a mediadora com o código comprado; quem ativa fica como Direção. */
  activate: (code: string, fullName: string) => Promise<void>
  /** Modo demo: entrar como um perfil da base local (exemplo ou zerada). */
  demoSignIn: (mode: DemoMode, profileId: string) => void
  /** Modo demo: ativar uma mediadora nova com um código de demonstração. */
  demoActivate: (code: string, fullName: string) => void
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
  const [needsSetup, setNeedsSetup] = useState(false)
  const [platformAdmin, setPlatformAdmin] = useState(false)
  const [viewingTenant, setViewingTenant] = useState(false)
  const [recovering, setRecovering] = useState(!isDemo && recoveryLink === 'valid')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!supabase) return
    const sb = supabase
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase) return
    const sb = supabase
    if (!session) {
      setProfile(null)
      setNeedsSetup(false)
      setPlatformAdmin(false)
      setViewingTenant(false)
      return
    }
    let cancelled = false
    setLoading(true)
    ;(async () => {
      const owner = await sb.rpc('is_platform_admin')
      const read = () => sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle()
      let { data } = await read()
      if (!data) {
        // Primeiro acesso de um membro convidado: aceita o convite do seu email.
        const { error } = await sb.rpc('accept_invite')
        if (!error) data = (await read()).data
      }
      const isOwner = !owner.error && owner.data === true
      // Administrador do sistema sem perfil: a base de dados diz que mediadora tem aberta (se alguma).
      const opened = !data && isOwner ? ((await sb.rpc('current_tenant_id')).data as string | null) : null
      if (cancelled) return
      setPlatformAdmin(isOwner)
      setViewingTenant(!!opened)
      if (opened) {
        setProfile({ id: session.user.id, tenant_id: opened, role: 'admin', full_name: 'Administrador', phone: null, active: true })
        setNeedsSetup(false)
        setLoading(false)
        return
      }
      // Perfil desativado → sem acesso.
      setProfile(data && data.active ? (data as Profile) : null)
      setNeedsSetup(!data)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
    // Só quando muda a pessoa: renovar o token ou confirmar a palavra-passe não recarrega a app.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, version])

  // A mediadora aberta é a mesma em todos os separadores e aparelhos do administrador. Se mudou
  // noutro lado, recarrega ao voltar a este, para nunca gravar dados na mediadora errada.
  const openedId = viewingTenant ? profile?.tenant_id : undefined
  useEffect(() => {
    if (!supabase || !openedId) return
    const sb = supabase
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      const { data, error } = await sb.rpc('current_tenant_id')
      if (!error && data !== openedId) setVersion((v) => v + 1)
    }
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [openedId])

  const api: AuthApi = {
    session,
    profile,
    loading,
    needsSetup,
    // O painel de licenças nunca aparece na demonstração.
    isPlatformAdmin: isDemo ? false : platformAdmin,
    viewingTenant: !isDemo && viewingTenant,
    async openTenant(tenantId) {
      if (!supabase) return
      const { error } = await supabase.rpc('platform_open_tenant', { p_tenant: tenantId })
      if (error) throw error
      setVersion((v) => v + 1)
    },
    async signUp(email, password) {
      if (!supabase) return false
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + import.meta.env.BASE_URL } })
      if (error) throw error
      return !!data.session
    },
    async activate(code, fullName) {
      if (!supabase) return
      const { error } = await supabase.rpc('redeem_activation_code', { p_code: code.trim().toUpperCase(), p_full_name: fullName })
      if (error) throw error
      setVersion((v) => v + 1)
    },
    demoActivate(code, fullName) {
      const id = activateDemo(code, fullName)
      const p = loadDb('zero').profiles.find((x) => x.id === id)!
      sessionStorage.setItem(SESSION_KEY, p.id)
      setProfile(p)
    },
    async signIn(email, password) {
      if (!supabase) return
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    },
    recovering,
    async requestPasswordReset(email) {
      if (!supabase) return
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: APP_URL })
      if (error) throw error
    },
    async changePassword(current, next) {
      if (!supabase || !session?.user.email) return
      const check = await supabase.auth.signInWithPassword({ email: session.user.email, password: current })
      if (check.error) throw /invalid login credentials/i.test(check.error.message) ? new Error('A palavra-passe atual não está certa.') : check.error
      const { error } = await supabase.auth.updateUser({ password: next, current_password: current })
      if (error) throw error
    },
    async finishRecovery(next) {
      if (!supabase) return
      const { error } = await supabase.auth.updateUser({ password: next })
      if (error) throw error
      setRecovering(false)
    },
    async signOut() {
      // Ao sair fecha a mediadora: o próximo login do administrador começa no painel.
      if (supabase && viewingTenant) await supabase.rpc('platform_open_tenant', { p_tenant: null })
      if (supabase) await supabase.auth.signOut()
      setRecovering(false)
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
