/**
 * Mensagem legível de qualquer erro (Error, erro do Supabase/PostgREST ou de Auth),
 * em português quando o erro é conhecido.
 */
const KNOWN: [RegExp, string][] = [
  [/user already registered/i, 'Já existe uma conta com este email. Use "Entrar".'],
  [/invalid login credentials/i, 'Email ou palavra-passe inválidos.'],
  [/email not confirmed/i, 'Confirme o email (link que recebeu) antes de entrar.'],
  [/different from the old password/i, 'A palavra-passe nova tem de ser diferente da atual.'],
  [/password is known to be weak|weak.?password/i, 'Esta palavra-passe é fácil de adivinhar. Escolha outra.'],
  [/email address.*(not authorized|cannot be used)/i, 'Ainda não é possível enviar emails para este endereço. Fale com o suporte.'],
  [/error sending.*email/i, 'Não foi possível enviar o email. Fale com o suporte.'],
  [/auth session missing/i, 'A sessão terminou. Peça um novo link.'],
  [/password should be at least/i, 'A palavra-passe deve ter pelo menos 8 caracteres.'],
  [/permission denied/i, 'Sem permissão para esta operação. Confirme que executou o schema.sql mais recente no Supabase.'],
  [/could not find the function/i, 'Função em falta na base de dados. Execute o schema.sql mais recente no SQL Editor do Supabase.'],
  [/duplicate key value.*policies_/i, 'Já existe uma apólice com este número nesta seguradora.'],
  [/could not find the .*column|relation .* does not exist|could not find the table|bucket not found/i, 'A base de dados ainda não foi atualizada para esta função. Fale com o suporte.'],
  [/exceeded the maximum allowed size/i, 'O ficheiro é demasiado grande.'],
  [/mime type .* is not supported/i, 'Este tipo de ficheiro não é aceite.'],
  [/duplicate key value.*tenants_slug/i, 'Já existe uma mediadora com este identificador.'],
  [/failed to fetch|networkerror/i, 'Sem ligação ao servidor. Verifique a internet.'],
  [/rate limit|for security purposes/i, 'Demasiadas tentativas. Aguarde um minuto e tente de novo.'],
]

export function errMsg(e: unknown, fallback = 'Ocorreu um erro.'): string {
  let msg = ''
  if (e instanceof Error) msg = e.message
  else if (typeof e === 'string') msg = e
  else if (e && typeof e === 'object') {
    const o = e as { message?: unknown; error_description?: unknown; details?: unknown; hint?: unknown }
    msg = String(o.message ?? o.error_description ?? o.details ?? '')
  }
  if (!msg) return fallback
  for (const [re, pt] of KNOWN) if (re.test(msg)) return pt
  return msg
}
