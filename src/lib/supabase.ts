import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** Aceita o URL do projeto mesmo que venha com /rest/v1, espaços ou barra no fim. */
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)
  ?.trim()
  .replace(/\/(rest|auth|storage|realtime)\/v1\/?.*$/i, '')
  .replace(/\/+$/, '')
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()
/** VITE_FORCE_DEMO=1 gera a cópia de demonstração mesmo com o Supabase configurado. */
const forceDemo = import.meta.env.VITE_FORCE_DEMO === '1'

/** null = modo demo (sem backend configurado). */
export const supabase: SupabaseClient | null = url && key && !forceDemo ? createClient(url, key) : null
export const isDemo = supabase === null

export const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined) ?? '351967941784'

/** Endereço público da app (para convites por WhatsApp). */
export const APP_URL = `${location.origin}${import.meta.env.BASE_URL}`
