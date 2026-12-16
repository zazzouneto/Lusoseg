import { errMsg } from '@/lib/errors'
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Eye, EyeOff, KeyRound, LogIn, RotateCcw, UserPlus } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { isDemo } from '@/lib/supabase'
import { useToast } from '@/components/Toast'
import { Wordmark } from '@/components/Layout'
import { LincoAvatar } from '@/components/Linco'
import { Segmented } from '@/components/ui'
import { SupportWhatsAppButton } from '@/components/WhatsAppButton'
import { DEMO_PILOT_CODE, getMode, loadDb, resetDb, type DemoMode } from '@/data/local'

type Tab = 'entrar' | 'ativar' | 'convite'
const CODE_KEY = 'lusoseg:codigo-pendente'
const NAME_KEY = 'lusoseg:nome-pendente'

/** Formata enquanto se escreve: LSG-XXXX-XXXX-XXXX */
function formatCode(v: string) {
  let raw = v.toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (raw.startsWith('LSG')) raw = raw.slice(3)
  // Colar o código completo por cima do "LSG-" já escrito.
  if (raw.length > 12 && raw.startsWith('LSG')) raw = raw.slice(3)
  raw = raw.slice(0, 12)
  return ['LSG', ...(raw.match(/.{1,4}/g) ?? [])].join('-')
}
const codeOk = (c: string) => /^LSG-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)

/**
 * Ecrã de login.
 * - Entrar: email + palavra-passe (demo: escolher utilizador).
 * - Ativar código: o cliente ativa a mediadora com o código da compra e fica como Direção.
 * - Fui convidado: promotor cria conta com o email do convite e entra direto na mediadora.
 */
export function Login() {
  const { signIn, signUp, activate, signOut, demoSignIn, demoActivate, session, needsSetup } = useAuth()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('entrar')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '')
  const [code, setCode] = useState(() => localStorage.getItem(CODE_KEY) ?? 'LSG-')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState('')

  // Demo
  const [mode, setModeState] = useState<DemoMode>(getMode())
  const [version, setVersion] = useState(0)
  const users = useMemo(() => loadDb(mode).profiles.filter((p) => p.active), [mode, version])
  const [userId, setUserId] = useState('')
  const selected = users.find((u) => u.id === userId) ?? users[0]

  const loggedWithoutTenant = !isDemo && !!session && needsSetup

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setInfo('')
    try {
      await fn()
    } catch (e) {
      toast(errMsg(e, 'Ocorreu um erro.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function doActivate() {
    try {
      await activate(code, name)
    } catch (e) {
      // Código apagado/usado/expirado: não voltar a sugeri-lo neste aparelho.
      if (/inválido|usado|expirou/i.test(errMsg(e))) {
        localStorage.removeItem(CODE_KEY)
        setCode('LSG-')
      }
      throw e
    }
    localStorage.removeItem(CODE_KEY)
    localStorage.removeItem(NAME_KEY)
    toast('Mediadora ativada. Bem-vindo à Lusoseg!')
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (isDemo) {
      if (tab === 'ativar') {
        void run(async () => {
          demoActivate(code, name)
          toast('Mediadora ativada. Bem-vindo à Lusoseg!')
        })
      } else if (selected) demoSignIn(mode, selected.id)
      return
    }
    if (loggedWithoutTenant) {
      void run(doActivate)
      return
    }
    if (tab === 'entrar') {
      void run(() => signIn(email, password))
      return
    }
    void run(async () => {
      if (tab === 'ativar') {
        // Guardado para o caso de ser preciso confirmar o email antes de ativar.
        localStorage.setItem(CODE_KEY, code)
        localStorage.setItem(NAME_KEY, name)
      }
      const hasSession = await signUp(email, password)
      if (!hasSession) {
        setInfo(
          'Enviámos um email de confirmação. Abra o link e depois entre aqui com o mesmo email e palavra-passe' +
            (tab === 'ativar' ? '; o código fica guardado neste aparelho.' : '.'),
        )
        setTab('entrar')
        return
      }
      if (tab === 'ativar') await doActivate()
    })
  }

  const emailField = (
    <Field label="Email">
      <input className="input py-3" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
    </Field>
  )
  const passwordField = (
    <Field label={tab === 'entrar' ? 'Palavra-passe' : 'Palavra-passe (mín. 8)'}>
      <span className="relative block">
        <input
          className="input py-3 pr-11"
          type={show ? 'text' : 'password'}
          autoComplete={tab === 'entrar' ? 'current-password' : 'new-password'}
          minLength={tab === 'entrar' ? undefined : 8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-graphite" onClick={() => setShow(!show)} aria-label={show ? 'Esconder palavra-passe' : 'Mostrar palavra-passe'}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </span>
    </Field>
  )
  const codeFields = (
    <>
      <Field label="Código de ativação">
        <input
          className="input py-3 text-center font-mono text-lg tracking-widest"
          value={code}
          onChange={(e) => setCode(formatCode(e.target.value))}
          placeholder="LSG-XXXX-XXXX-XXXX"
          autoCapitalize="characters"
          spellCheck={false}
        />
      </Field>
      {!isDemo && (
        <p className="-mt-2 text-xs text-graphite">A conta da Direção tem de usar um email diferente dos promotores incluídos no código.</p>
      )}
      <Field label="O seu nome (Direção)">
        <input className="input py-3" value={name} required onChange={(e) => setName(e.target.value)} />
      </Field>
    </>
  )

  const tabs: { id: Tab; label: string }[] = isDemo
    ? [
        { id: 'entrar', label: 'Entrar' },
        { id: 'ativar', label: 'Ativar código' },
      ]
    : [
        { id: 'entrar', label: 'Entrar' },
        { id: 'ativar', label: 'Ativar código' },
        { id: 'convite', label: 'Fui convidado' },
      ]

  const activateCta = { label: busy ? 'A ativar…' : 'Ativar mediadora', icon: <KeyRound className="size-5" />, disabled: busy || !codeOk(code) || !name.trim() }
  let body: ReactNode
  let cta: { label: string; icon: ReactNode; disabled: boolean }

  if (loggedWithoutTenant) {
    body = (
      <>
        <p className="rounded-2xl bg-soft-2 p-3 text-sm">
          A conta <strong>{session?.user.email}</strong> ainda não pertence a nenhuma mediadora. Introduza o código de ativação que recebeu na compra.
          Se foi convidado como promotor, confirme com a Direção o email usado no convite.
        </p>
        {codeFields}
      </>
    )
    cta = activateCta
  } else if (tab === 'ativar') {
    body = (
      <>
        <p className="text-center text-sm text-graphite">Introduza o código que recebeu na compra. Quem ativa fica como Direção da mediadora.</p>
        {codeFields}
        {!isDemo && (
          <>
            {emailField}
            {passwordField}
          </>
        )}
        {isDemo && (
          <p className="text-center text-xs text-graphite">
            Código de demonstração do piloto (More Segurgal, com o promotor Luiz):{' '}
            <button type="button" className="font-mono font-semibold text-accent" onClick={() => setCode(DEMO_PILOT_CODE)}>
              {DEMO_PILOT_CODE}
            </button>
          </p>
        )}
      </>
    )
    cta = activateCta
  } else if (tab === 'convite') {
    body = (
      <>
        <p className="text-center text-sm text-graphite">Use o email para onde a Direção fez o convite e escolha uma palavra-passe.</p>
        {emailField}
        {passwordField}
      </>
    )
    cta = { label: busy ? 'A criar…' : 'Criar conta', icon: <UserPlus className="size-5" />, disabled: busy }
  } else if (isDemo) {
    body = (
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
        <Field label="Utilizador">
          <select className="input py-3" value={selected?.id ?? ''} onChange={(e) => setUserId(e.target.value)}>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} · {u.role === 'admin' ? 'Direção' : 'Promotor'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Palavra-passe">
          <input className="input py-3" type="password" placeholder="Na demonstração não é preciso" disabled />
        </Field>
      </>
    )
    cta = { label: 'Entrar', icon: <LogIn className="size-5" />, disabled: !selected }
  } else {
    body = (
      <>
        {emailField}
        {passwordField}
      </>
    )
    cta = { label: busy ? 'A entrar…' : 'Entrar', icon: <LogIn className="size-5" />, disabled: busy }
  }

  const subtitle = loggedWithoutTenant || tab === 'ativar' ? 'Ativar a sua mediadora' : tab === 'convite' ? 'Aceitar convite' : 'Entre na sua conta'

  return (
    <div className="flex min-h-full flex-col bg-soft sm:items-center sm:justify-center sm:p-6">
      <div className="flex flex-1 flex-col bg-white px-6 pb-8 pt-10 sm:w-full sm:max-w-[420px] sm:flex-none sm:rounded-[28px] sm:shadow-card">
        <div className="flex flex-col items-center text-center">
          <LincoAvatar size="size-24" />
          <Wordmark className="mt-4 text-3xl" />
          <p className="mt-1 text-sm text-graphite">{subtitle}</p>
        </div>

        {!loggedWithoutTenant && (
          <div className="mt-6 flex justify-center">
            <Segmented<Tab>
              value={tab}
              onChange={(t) => {
                setTab(t)
                setInfo('')
              }}
              options={tabs}
            />
          </div>
        )}

        <form onSubmit={submit} className="mt-5 space-y-4">
          {info && <p className="rounded-2xl bg-emerald-50 p-3 text-sm text-ok">{info}</p>}
          {body}
          <button className="btn-primary w-full py-3 text-base" disabled={cta.disabled}>
            {cta.icon} {cta.label}
          </button>
        </form>

        {loggedWithoutTenant && (
          <button type="button" className="mt-4 text-center text-sm font-semibold text-graphite" onClick={() => void signOut()}>
            Usar outra conta
          </button>
        )}

        {isDemo && tab === 'entrar' && (
          <div className="mt-5 space-y-2 text-center text-xs text-graphite">
            <p>
              {mode === 'zero'
                ? 'Base vazia: só existe a Direção. Crie a equipa, os clientes e as apólices e veja os dados a nascer.'
                : 'Carteira fictícia para conhecer a app. Entre como Direção ou como um promotor.'}{' '}
              Os dados ficam guardados só neste aparelho.
            </p>
            <button
              type="button"
              onClick={() => {
                resetDb(mode)
                setVersion((v) => v + 1)
                toast(mode === 'zero' ? 'Base zerada de novo.' : 'Dados de exemplo repostos.')
              }}
              className="inline-flex items-center gap-1 font-semibold text-accent"
            >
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  )
}
