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
      className="fixed bottom-20 right-4 z-40 flex size-14 items-center justify-center rounded-full bg-ok text-white shadow-lg transition hover:scale-105 lg:bottom-6 lg:right-6"
    >
      <MessageCircle className="size-7" />
    </a>
  )
}

/** Botão inline para abrir conversa com um cliente/lead. */
export function WhatsAppAction({ phone, text, label = 'WhatsApp' }: { phone: string | null; text?: string; label?: string }) {
  if (!phone) return null
  return (
    <a href={whatsappLink(phone, text)} target="_blank" rel="noreferrer" className="btn bg-emerald-50 px-3 py-1.5 text-ok hover:bg-emerald-100">
      <MessageCircle className="size-4" />
      {label}
    </a>
  )
}
