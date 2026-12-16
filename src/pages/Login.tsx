import { useMemo, useState, type FormEvent } from 'react'
import { Eye, EyeOff, LogIn, RotateCcw } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isDemo } from '@/lib/supabase'
import { useToast } from '@/components/Toast'
import { Wordmark } from '@/components/Layout'
import { LincoAvatar } from '@/components/Linco'
import { Segmented } from '@/components/ui'
import { SupportWhatsAppButton } from '@/components/WhatsAppButton'
import { getMode, loadDb, resetDb, type DemoMode } from '@/data/local'

/** Ecrã de login. Em modo demo escolhe-se o utilizador e se a base começa com exemplo ou do zero. */
export function Login() {
  const { signIn, demoSignIn, session, profile, loading } = useAuth()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [mode, setModeState] = useState<DemoMode>(getMode())
  const [version, setVersion] = useState(0)
  const users = useMemo(() => loadDb(mode).profiles.filter((p) => p.active), [mode, version])
  const [userId, setUserId] = useState(users[0]?.id ?? '')
  const selected = users.find((u) => u.id === userId) ?? users[0]

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (isDemo) {
      if (selected) demoSignIn(mode, selected.id)
      return
    }
    setBusy(true)
    try {
      await signIn(email, password)
    } catch {
      toast('Email ou palavra-passe inválidos.', 'error')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    resetDb(mode)
    setVersion((v) => v + 1)
    toast(mode === 'zero' ? 'Base zerada de novo.' : 'Dados de exemplo repostos.')
  }

  const blocked = !isDemo && session && !profile && !loading

  return (
    <div className="flex min-h-full flex-col bg-soft sm:items-center sm:justify-center sm:p-6">
      <div className="flex flex-1 flex-col bg-white px-6 pb-8 pt-10 sm:w-full sm:max-w-[400px] sm:flex-none sm:rounded-[28px] sm:shadow-card">
        <div className="flex flex-col items-center text-center">
          <LincoAvatar size="size-24" />
          <Wordmark className="mt-4 text-3xl" />
          <p className="mt-1 text-sm text-graphite">Entre na sua conta</p>
        </div>

        <form onSubmit={submit} className="mt-7 space-y-4">
          {isDemo ? (
            <>
              <div className="flex justify-center">
                <Segmented<DemoMode>
                  value={mode}
                  onChange={(m) => {
                    setModeState(m)
                    setUserId('')
                  }}
                  options={[
                    { id: 'exemplo', label: 'Com dados de exemplo' },
                    { id: 'zero', label: 'Começar do zero' },
                  ]}
                />
              </div>
              <label className="block">
                <span className="label">Utilizador</span>
                <select className="input py-3" value={selected?.id ?? ''} onChange={(e) => setUserId(e.target.value)}>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} · {u.role === 'admin' ? 'Direção' : 'Promotor'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="label">Palavra-passe</span>
                <input className="input py-3" type="password" placeholder="Na demonstração não é preciso" disabled />
              </label>
            </>
          ) : (
            <>
              {blocked && <p className="rounded-xl bg-red-50 p-3 text-sm text-danger">A sua conta não está ativa. Contacte a Direção.</p>}
              <label className="block">
                <span className="label">Email</span>
                <input className="input py-3" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label className="block">
                <span className="label">Palavra-passe</span>
                <span className="relative block">
                  <input className="input py-3 pr-11" type={show ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                  <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-graphite" onClick={() => setShow(!show)} aria-label={show ? 'Esconder palavra-passe' : 'Mostrar palavra-passe'}>
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </span>
              </label>
            </>
          )}

          <button className="btn-primary w-full py-3 text-base" disabled={busy || (isDemo && !selected)}>
            <LogIn className="size-5" /> {busy ? 'A entrar…' : 'Entrar'}
          </button>
        </form>

        {isDemo && (
          <div className="mt-5 space-y-2 text-center text-xs text-graphite">
            <p>
              {mode === 'zero'
                ? 'Base vazia: só existe a Direção. Crie a equipa, os clientes e as apólices e veja os dados a nascer.'
                : 'Carteira fictícia para conhecer a app. Entre como Direção ou como um promotor.'}{' '}
              Os dados ficam guardados só neste aparelho.
            </p>
            <button type="button" onClick={reset} className="inline-flex items-center gap-1 font-semibold text-accent">
              <RotateCcw className="size-3" /> {mode === 'zero' ? 'Apagar tudo e começar de novo' : 'Repor dados de exemplo'}
            </button>
          </div>
        )}

        <p className="mt-auto pt-8 text-center text-xs text-graphite sm:mt-8 sm:pt-0">Lusoseg · desenvolvido por Impact Force</p>
      </div>
      <SupportWhatsAppButton />
    </div>
  )
}
