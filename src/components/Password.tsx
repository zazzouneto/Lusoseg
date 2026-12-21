import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, KeyRound } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { errMsg } from '@/lib/errors'
import { Wordmark } from './Layout'
import { LincoAvatar } from './Linco'
import { Modal } from './Modal'
import { useToast } from './Toast'
import { SupportWhatsAppButton } from './WhatsAppButton'

const MIN = 8

function PasswordInput({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (v: string) => void; autoComplete: 'current-password' | 'new-password' }) {
  const [show, setShow] = useState(false)
  return (
    <label className="block">
      <span className="label">{label}</span>
      <span className="relative block">
        <input
          className="input py-3 pr-11"
          type={show ? 'text' : 'password'}
          autoComplete={autoComplete}
          minLength={autoComplete === 'new-password' ? MIN : undefined}
          required
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-graphite" onClick={() => setShow(!show)} aria-label={show ? 'Esconder palavra-passe' : 'Mostrar palavra-passe'}>
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </span>
    </label>
  )
}

/** Botão do topo: cada pessoa muda a sua própria palavra-passe. */
export function ChangePasswordButton({ className = '' }: { className?: string }) {
  const { changePassword } = useAuth()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)

  function close() {
    setOpen(false)
    setCurrent('')
    setNext('')
    setRepeat('')
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (next !== repeat) return toast('As duas palavras-passe novas não são iguais.', 'error')
    setBusy(true)
    try {
      await changePassword(current, next)
      toast('Palavra-passe alterada.')
      close()
    } catch (err) {
      toast(errMsg(err, 'Erro ao alterar a palavra-passe.'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={`circle-btn ${className}`} onClick={() => setOpen(true)} title="Alterar palavra-passe" aria-label="Alterar palavra-passe">
        <KeyRound className="size-4" />
      </button>
      <Modal
        open={open}
        title="Alterar palavra-passe"
        onClose={close}
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={close}>Cancelar</button>
            <button type="submit" form="alterar-palavra-passe" className="btn-primary" disabled={busy}>{busy ? 'A guardar…' : 'Guardar'}</button>
          </>
        }
      >
        <form id="alterar-palavra-passe" onSubmit={submit} className="space-y-4">
          <PasswordInput label="Palavra-passe atual" value={current} onChange={setCurrent} autoComplete="current-password" />
          <PasswordInput label={`Palavra-passe nova (mín. ${MIN})`} value={next} onChange={setNext} autoComplete="new-password" />
          <PasswordInput label="Repetir a palavra-passe nova" value={repeat} onChange={setRepeat} autoComplete="new-password" />
        </form>
      </Modal>
    </>
  )
}

/** Ecrã aberto pelo link do email "Esqueci-me da palavra-passe". */
export function NewPassword() {
  const { finishRecovery, signOut, session } = useAuth()
  const toast = useToast()
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (next !== repeat) return toast('As duas palavras-passe não são iguais.', 'error')
    setBusy(true)
    try {
      await finishRecovery(next)
      toast('Palavra-passe nova guardada.')
    } catch (err) {
      toast(errMsg(err, 'Erro ao guardar a palavra-passe.'), 'error')
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-soft sm:items-center sm:justify-center sm:p-6">
      <div className="flex flex-1 flex-col bg-white px-6 pb-8 pt-10 sm:w-full sm:max-w-[420px] sm:flex-none sm:rounded-[28px] sm:shadow-card">
        <div className="flex flex-col items-center text-center">
          <LincoAvatar size="size-24" />
          <Wordmark className="mt-4 text-3xl" />
          <p className="mt-1 text-sm text-graphite">Escolha uma palavra-passe nova</p>
          {session?.user.email && <p className="mt-1 text-sm font-semibold">{session.user.email}</p>}
        </div>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <PasswordInput label={`Palavra-passe nova (mín. ${MIN})`} value={next} onChange={setNext} autoComplete="new-password" />
          <PasswordInput label="Repetir a palavra-passe" value={repeat} onChange={setRepeat} autoComplete="new-password" />
          <button className="btn-primary w-full py-3 text-base" disabled={busy}>
            <KeyRound className="size-5" /> {busy ? 'A guardar…' : 'Guardar e entrar'}
          </button>
        </form>
        <button type="button" className="mt-4 text-center text-sm font-semibold text-graphite" onClick={() => void signOut()}>Cancelar</button>
      </div>
      <SupportWhatsAppButton />
    </div>
  )
}
