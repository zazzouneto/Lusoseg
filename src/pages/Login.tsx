import { useState, type FormEvent } from 'react'
import { useAuth } from '@/lib/auth'
import { useToast } from '@/components/Toast'
import { Wordmark } from '@/components/Layout'
import { LincoFull } from '@/components/Linco'
import { SupportWhatsAppButton } from '@/components/WhatsAppButton'

export function Login() {
  const { signIn, session, profile, loading } = useAuth()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await signIn(email, password)
    } catch {
      toast('Email ou palavra-passe inválidos.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const blocked = session && !profile && !loading

  return (
    <div className="flex min-h-full items-center justify-center bg-soft p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4 rounded-[22px] p-8">
        <div className="flex flex-col items-center text-center">
          <LincoFull className="h-48 rounded-2xl" />
          <Wordmark className="mt-4 text-3xl" />
          <p className="mt-1 text-sm text-graphite">CRM para Mediadoras de Seguros</p>
        </div>
        {blocked && (
          <p className="rounded-xl bg-red-50 p-3 text-sm text-danger">A sua conta não está ativa. Contacte a Direção.</p>
        )}
        <label className="block">
          <span className="label">Email</span>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Palavra-passe</span>
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'A entrar…' : 'Entrar'}
        </button>
        <p className="text-center text-xs text-graphite">Desenvolvido por Impact Force</p>
      </form>
      <SupportWhatsAppButton />
    </div>
  )
}
