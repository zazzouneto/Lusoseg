// Edge Function: a Direção convida um novo membro da equipa.
// Deploy: supabase functions deploy invite-member
// Usa a SERVICE ROLE apenas no servidor; o frontend só envia o JWT do utilizador.
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  // Cliente com o JWT de quem chama, para validar que é Direção ativa.
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })

  const { data: me } = await caller.auth.getUser()
  if (!me.user) return json({ error: 'Sessão inválida.' }, 401)
  const { data: profile } = await admin.from('profiles').select('tenant_id, role, active').eq('id', me.user.id).single()
  if (!profile || profile.role !== 'admin' || !profile.active) return json({ error: 'Apenas a Direção pode convidar.' }, 403)

  const { full_name, email, phone, role } = await req.json()
  if (!full_name || !email || !['admin', 'promoter'].includes(role)) return json({ error: 'Dados em falta.' }, 400)

  const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name } })
  if (error) return json({ error: error.message }, 400)

  // O trigger guard_profiles valida o limite de promotores ativos.
  const { error: pErr } = await admin.from('profiles').insert({
    id: invited.user.id, tenant_id: profile.tenant_id, role, full_name, phone: phone ?? null,
  })
  if (pErr) {
    await admin.auth.admin.deleteUser(invited.user.id)
    return json({ error: pErr.message }, 400)
  }
  return json({ ok: true })
})
