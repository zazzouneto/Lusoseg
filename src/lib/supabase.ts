import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** Aceita o URL do projeto mesmo que venha com /rest/v1, espaços ou barra no fim. */
const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)
  ?.trim()
  .replace(/\/(rest|auth|storage|realtime)\/v1\/?.*$/i, '')
  .replace(/\/+$/, '')
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim()
/** VITE_FORCE_DEMO=1 gera a cópia de demonstração mesmo com o Supabase configurado. */
const forceDemo = import.meta.env.VITE_FORCE_DEMO === '1'

/**
 * Link do email "Esqueci-me da palavra-passe". Lido antes de criar o cliente, que limpa o
 * endereço ao arrancar. 'invalid' = link expirado ou já usado.
 */
const hash = new URLSearchParams(location.hash.slice(1))
export const recoveryLink: 'valid' | 'invalid' | null =
  hash.get('type') === 'recovery' && hash.has('access_token') ? 'valid' : hash.has('error_code') || hash.has('error') ? 'invalid' : null

/** null = modo demo (sem backend configurado). */
export const supabase: SupabaseClient | null = url && key && !forceDemo ? createClient(url, key) : null
export const isDemo = supabase === null

export const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined) ?? '351967941784'

/** Endereço público da app (para convites por WhatsApp). */
export const APP_URL = `${location.origin}${import.meta.env.BASE_URL}`
