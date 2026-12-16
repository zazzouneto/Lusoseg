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

Sem `.env.local` a app abre em **modo demo** (dados fictícios em memória) com um seletor para ver a app como Direção ou como cada promotor.

## Ligar ao Supabase

1. Criar projeto em [supabase.com](https://supabase.com) (região UE, ex.: Frankfurt).
2. SQL Editor → executar [`supabase/schema.sql`](./supabase/schema.sql). Cria tabelas, triggers, RLS, Realtime e o tenant `segurgal` com as seguradoras.
3. Authentication → Users → criar o utilizador da Direção. Depois, no SQL Editor:
   ```sql
   insert into public.profiles (id, tenant_id, role, full_name)
   select '<UUID do utilizador>', id, 'admin', 'Direção Geral' from public.tenants where slug = 'segurgal';
   ```
4. Repetir para cada promotor com `role = 'promoter'` (o limite de promotores ativos é validado pela BD).
5. Copiar `.env.example` para `.env.local` e preencher `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Project Settings → API). **Nunca** usar a `service_role` no frontend.

## Testar as regras de acesso (RLS)

Num PostgreSQL 15+ local (sem Supabase):

```bash
createdb lusotest
psql -d lusotest -f supabase/tests/00_supabase_stub.sql   # simula auth.uid() e o papel authenticated
psql -d lusotest -f supabase/schema.sql
psql -d lusotest -f supabase/tests/01_rls_test.sql        # deve terminar só com NOTICE "OK ..."
```

Cobre: isolamento entre promotores e entre mediadoras, sinistros (aviso de 3 dias, notas só da Direção), `promoter_id` forçado, apólices em clientes alheios, auto-promoção a admin, limite de promotores, carimbo da folha de ponto, etapas finais das leads e promotor desativado.

## Deploy

**GitHub Pages (demo):** cada push para `main` publica a app em modo demo via `.github/workflows/deploy-pages.yml` (caminho base `/<repo>/` através de `VITE_BASE`).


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
