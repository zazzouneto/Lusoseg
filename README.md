# Lusoseg — CRM & Gestão para Mediadoras de Seguros

Plataforma SaaS / white-label da **Impact Force** para mediadoras de seguros em Portugal. Cliente piloto: **More Segurgal**.
Desktop Web + App Móvel (PWA instalável) sincronizados em tempo real via Supabase.

> Contexto completo para desenvolvimento assistido por IA: [`CLAUDE.md`](./CLAUDE.md).

## Módulos (Fase 1 — MVP)

| Módulo | Rota | Quem |
|---|---|---|
| Dashboard Executivo (KPIs, gráficos, ação rápida) | `/` | Todos (consolidado para a Direção) |
| Clientes & Apólices com busca combinada | `/clientes` | Todos |
| Leads (Quadro Kanban e Lista) | `/leads` | Todos |
| Central de Lembretes | `/lembretes` | Todos |
| Folha de Ponto mensal | `/folha-ponto` | Todos |
| Equipa de Promotores (até 30 ativos) | `/equipa` | Direção |
| Batimento de Listas — **Roadmap Fase 2** | `/batimento` | Direção |

Cada promotor só vê os seus dados — garantido por **Row Level Security** no Postgres, não pelo frontend.

## Arrancar localmente

```bash
npm install
npm run dev          # http://localhost:5173
```

Sem `.env.local` a app abre em **modo demo** (dados guardados no aparelho): com dados de exemplo, do zero, ou ativando o código de demonstração do piloto `LSG-SEGU-RGAL-2026`.

## Ligar ao Supabase (sincronização entre aparelhos)

Em modo demo os dados vivem só no aparelho. Com o Supabase ligado, Direção e promotores partilham a mesma base em tempo real, cada um com o seu login; não é preciso mais nenhuma configuração por aparelho.

1. Criar projeto em [supabase.com](https://supabase.com) (região UE, ex.: Frankfurt) e guardar a palavra-passe da BD.
2. **SQL Editor** → colar e executar [`supabase/schema.sql`](./supabase/schema.sql) (tabelas, triggers, RLS, Realtime, códigos de ativação e convites).
3. **Authentication → Sign In / Providers → Email**: ativo. Para testar sem caixa de correio, desligar "Confirm email" (voltar a ligar em produção).
4. **Authentication → URL Configuration**: Site URL `https://zazzouneto.github.io/Lusoseg/` e, em Redirect URLs, `https://zazzouneto.github.io/Lusoseg/**` (e `http://localhost:5173/**` para desenvolvimento).
5. **Gerar o código de ativação** de cada mediadora (SQL Editor, só a Impact Force tem acesso):
   ```sql
   select public.generate_activation_code('{
     "tenant_name": "More Segurgal — Sociedade Mediação de Seguros",
     "slug": "segurgal",
     "max_promoters": 30,
     "members": [{ "full_name": "Luiz", "email": "luiz@exemplo.pt", "role": "promoter" }]
   }'::jsonb);
   ```
   Devolve `LSG-XXXX-XXXX-XXXX`, de uso único. Em `members` vai a configuração inicial comprada (pode ir vazio).
6. **GitHub → Settings → Secrets and variables → Actions**: criar `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Project Settings → API; a chave *anon/publishable*, **nunca** a `service_role`). O próximo push para `main` publica a versão ligada.
7. A Direção abre a app → **Ativar código** → código + nome + email + palavra-passe. Fica criada a mediadora, a conta da Direção, as seguradoras e os convites do plano.
8. Cada promotor convidado abre a app → **Fui convidado** → cria conta com o email do convite e entra direto na sua carteira. A Direção pode convidar mais membros em **Equipa** (até ao limite do plano).

9. **Painel Impact Force** (gerar códigos sem SQL): no SQL Editor, uma vez, com o email da conta da Impact Force:
   ```sql
   insert into public.platform_admins (user_id) select id from auth.users where email = 'o-teu-email' on conflict do nothing;
   ```
   Ao entrar na app aparece o separador **Impact Force**. O `schema.sql` pode ser executado de novo sempre que mudar (é idempotente).

Para desenvolvimento local: copiar `.env.example` para `.env.local` com as mesmas duas variáveis.

## Testar as regras de acesso (RLS)

Num PostgreSQL 15+ local (sem Supabase):

```bash
createdb lusotest
psql -d lusotest -f supabase/tests/00_supabase_stub.sql   # simula auth.uid() e o papel authenticated
psql -d lusotest -f supabase/schema.sql
psql -d lusotest -f supabase/tests/01_rls_test.sql        # deve terminar só com NOTICE "OK ..."
```

Cobre: códigos de ativação (uso único, invisíveis, só a Impact Force gera), convites (email certo, limite do plano, promotor não convida), isolamento entre promotores e entre mediadoras, sinistros (aviso de 3 dias, notas só da Direção), `promoter_id` forçado, apólices em clientes alheios, auto-promoção a admin, limite de promotores, carimbo da folha de ponto, etapas finais das leads e promotor desativado.

## Deploy

**GitHub Pages:** cada push para `main` publica via `.github/workflows/deploy-pages.yml`:
* `https://zazzouneto.github.io/Lusoseg/` — versão real (Supabase, se os secrets existirem; senão modo demo);
* `https://zazzouneto.github.io/Lusoseg/demo/` — demonstração sempre local (`VITE_FORCE_DEMO=1`).

### Mudar o endereço

O código não tem o endereço escrito: segue o dono e o nome do repositório (`https://<dono>.github.io/<repo>/`) ou o domínio próprio. A `<repo>` conta maiúsculas e minúsculas.

* **Organização no GitHub:** transferir o repositório para a organização, confirmar os secrets `VITE_SUPABASE_*` e Settings → Pages (branch `gh-pages`), e correr o workflow "Deploy GitHub Pages".
* **Domínio próprio:** criar a variável de Actions `PAGES_DOMAIN` (ex.: `app.exemplo.pt`), o registo DNS `CNAME` para `<dono>.github.io` e correr o workflow. A app fica em `/` e a demonstração em `/demo/`.

Nos dois casos, no Supabase → **Authentication → URL Configuration**: acrescentar `<novo endereço>/**` a Redirect URLs **antes** da mudança e trocar o Site URL **depois** de o novo endereço abrir. Quem já usa a app tem de entrar de novo e reinstalar o atalho; os dados da demonstração ficam no endereço antigo.


Vercel ou Netlify a partir do GitHub: build `npm run build`, pasta `dist`, variáveis `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPPORT_WHATSAPP`. Configurar rewrite de SPA (todas as rotas → `/index.html`).

## Estrutura

```text
CRM/
├── CLAUDE.md                 # contexto mestre para o Claude
├── docs/                     # especificação, proposta, roadmap Fase 2
├── supabase/schema.sql       # BD + RBAC + RLS
├── supabase/tests/           # testes de RLS
├── prototypes/               # protótipos HTML de referência
├── public/                   # ícones PWA
└── src/                      # app React
```

Suporte: WhatsApp Comercial Impact Force **+351 967 941 784** (botão flutuante na app).
