import { MessageCircle } from 'lucide-react'
import { SUPPORT_WHATSAPP } from '@/lib/supabase'
import { whatsappLink } from '@/lib/format'

/** Botão flutuante de suporte — WhatsApp Comercial Impact Force (Desktop e App Móvel). */
export function SupportWhatsAppButton() {
  return (
    <a
      href={whatsappLink(SUPPORT_WHATSAPP, 'Olá Impact Force, preciso de ajuda com o Lusoseg.')}
      target="_blank"
      rel="noreferrer"
      aria-label="Suporte Impact Force via WhatsApp"
      title="Suporte Impact Force"
      className="fixed bottom-[92px] right-5 z-40 grid size-12 place-items-center rounded-full bg-white shadow-[0_8px_26px_rgba(0,0,0,.2)] transition hover:scale-105 sm:right-7"
    >
      <span className="grid size-10 place-items-center rounded-full bg-ok text-white">
        <MessageCircle className="size-5" />
      </span>
    </a>
  )
}

/** Botão para abrir conversa com um cliente/lead. `round` = círculo só com ícone. */
export function WhatsAppAction({ phone, text, label = 'WhatsApp', round = false }: { phone: string | null; text?: string; label?: string; round?: boolean }) {
  if (!phone) return null
  if (round) {
    return (
      <a href={whatsappLink(phone, text)} target="_blank" rel="noreferrer" aria-label="Abrir WhatsApp" title="WhatsApp" className="circle-btn border-emerald-200 text-ok hover:border-ok hover:text-ok">
        <MessageCircle className="size-4" />
      </a>
    )
  }
  return (
    <a href={whatsappLink(phone, text)} target="_blank" rel="noreferrer" className="btn bg-emerald-50 px-3 py-1.5 text-ok hover:bg-emerald-100">
      <MessageCircle className="size-4" />
      {label}
    </a>
  )
}
