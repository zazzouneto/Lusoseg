# CLAUDE.md — Lusoseg (CRM & Gestão para Mediadoras de Seguros)

> Ficheiro de contexto mestre para desenvolvimento assistido por IA (Claude / Claude Code) e gestão do repositório Git da aplicação **Lusoseg**, desenvolvida pela **Impact Force**.

---

## 1. Identidade do Projeto

* **Nome da Aplicação:** Lusoseg
* **Empresa Desenvolvedora:** Impact Force (Viseu, Portugal — www.impactforce.pt)
* **Primeiro Cliente (Piloto / White-Label):** More Segurgal — Sociedade Mediação de Seguros
* **Objetivo:** Plataforma SaaS / White-Label (Desktop Web + App Móvel PWA sincronizados em tempo real) para mediadoras de seguros em Portugal, substituindo folhas de Excel dispersas por um CRM operacional focado em clientes, apólices, leads, lembretes, folhas de ponto e gestão de equipa de promotores.

---

## 2. Arquitetura Alvo (Produção)

* **Frontend:** React + TypeScript + Vite + Tailwind CSS (configurado como **PWA** instalável em Android, iOS e Desktop).
* **Backend & Base de Dados:** **Supabase** (PostgreSQL + Auth + Realtime + Row Level Security / RLS).
* **Alojamento:** Vercel ou Netlify (CI/CD automático via GitHub).
* **Suporte Integrado:** Botão flutuante/fixo de **WhatsApp Comercial da Impact Force** (`+351 967 941 784`) presente na versão Desktop e na App Móvel.

---

## 3. Papéis de Utilizador & Permissões (RBAC)

A aplicação suporta multi-tenant (várias mediadoras no futuro) e até **30 promotores ativos** por mediadora:

1. **Direção Geral (`admin`):**
   * Acesso total à carteira da mediadora (todos os clientes, apólices, leads, lembretes e folhas de ponto).
   * Gestão de promotores (ativar/desativar até ao limite contratado).
   * Dashboards consolidados e comparação de desempenho por promotor.
2. **Promotor (`promoter`):**
   * Portal isolado (aplicado via RLS na base de dados).
   * Só visualiza, cria e edita os **seus próprios leads, contas de clientes, apólices e confirmações de folha de ponto**.
   * Não vê a carteira nem os leads de outros promotores.

---

## 4. Módulos Funcionais (MVP — Fase 1)

### 4.1. Dashboard Executivo

* **KPIs:** Volume de faturação anual da carteira (€), percentagem de folhas de ponto confirmadas no mês, valor em pipeline de leads (€), quantidade de lembretes urgentes e vendas fechadas vs. confirmadas.
* **Gráficos:**
  * Distribuição por **Seguradora e Ramo/Produto** (barras empilhadas).
  * Desempenho / Volume de Carteira por **Promotor (€)**.
* **Bloco de Ação Rápida:** Lista de lembretes atrasados e para hoje com botão direto para abrir WhatsApp.

### 4.2. CRM — Contas de Clientes & Apólices (Motor de Busca Inteligente)

* Ficha de cliente (Nome/Razão Social, NIF/NIPC, Telemóvel, Email, Promotor Responsável).
* Lista expansível das apólices associadas (Nº Apólice, Seguradora, Ramo, Objeto/Matrícula, Mês de Renovação `01..12`, Prémio Anual Base).
* **Motor de Busca Combinado:** Filtro simultâneo em tempo real por texto livre (nome, NIF, nº apólice, matrícula), Promotor, Seguradora e Mês de Vencimento, com recálculo instantâneo do volume filtrado (€).

### 4.3. Leads & Central de Lembretes

* Registo otimizado para telemóvel: Nome, WhatsApp, NIF/NIPC, Promotor, Ramo, Seguradora Alvo, Prémio Estimado (€), Nº Proposta/Apólice, Etapa do Funil, Data de Follow-up e Notas.
* **Funil:** `Novo` → `Em Cotação` → `Proposta Enviada` → `Fechado (Aguardando Lista)` → `Confirmado na Seguradora` / `Perdido`.
* **Vistas:** Lista e Quadro Kanban.
* **Central de Lembretes:** Separação automática em *Atrasados*, *Para Hoje* e *Próximos 7 Dias*, com ações de **WhatsApp**, **Reagendar (+3 dias)** e **Concluir**.

### 4.4. Controlo Mensal de Folha de Ponto

* Lista fixa de clientes que exigem confirmação mensal de folha de ponto, filtrável por `YYYY-MM`.
* Barra de progresso mensal (`X de Y clientes confirmados`).
* Alteração em 1 clique: `Pendente` → `Em Andamento` → `Realizada` (gravando automaticamente timestamp `confirmed_at` e `confirmed_by`).

---

## 5. Roadmap — Fase 2 (Fora da Entrega Inicial, Em Avaliação)

### Batimento de Listas das Seguradoras & Análise Ano-contra-Ano (YoY)

* Upload de ficheiros CSV/Excel mensais das seguradoras (ex.: Fidelidade, Zurich, Tranquilidade, Allianz, Ageas, Mapfre, Prévoir).
* **Comparação Mês contra Mês do Ano Anterior** (ex.: upload de `01/2028` comparado com a carteira existente de `01/2027`):
  * Apuramento automático do **Volume de Faturação** da carga vs. ano anterior.
  * Deteção de apólices que **não coincidem / em falta** (risco de churn/anulação).
  * Alertas visuais e filtros rápidos para agravamentos de prémio **> 5%**, **> 10%** e **> 15%**.
  * Conciliação automática de leads em estado `Fechado (Aguardando Lista)` para `Confirmado na Seguradora`.

---

## 6. Identidade Visual & White-Label

* **Paleta Corporativa (Tema Claro — More Segurgal / Lusoseg):**
  * Azul Marinho Principal: `#232B54`
  * Azul Marinho Hover: `#1A2142`
  * Azul Destaque: `#3B5199`
  * Fundo Suave: `#F3F5F9` / `#EEF2FA`
  * Cinzento Grafite: `#525C6E`
  * Semânticas: Esmeralda (`#059669`) para confirmações/WhatsApp, Âmbar (`#D97706`) para alertas/pendentes, Vermelho (`#DC2626`) para atrasos/falhas.
* **Tipografia:** `Plus Jakarta Sans` (interface) e `Quicksand` (wordmark).
* **Regras de UX:** Nunca usar `alert()` ou `confirm()` nativos do navegador; utilizar sempre toasts e modais personalizados.

---

## 7. Estrutura de Pastas do Repositório (`CRM/`)

```text
CRM/
├── .gitignore
├── CLAUDE.md
├── README.md
├── package.json
├── docs/
│   ├── ESPECIFICACAO_FUNCIONAL.md
│   ├── PROPOSTA_COMERCIAL_SEGURGAL.md
│   └── ROADMAP_FASE2_BATIMENTO.md
├── supabase/
│   └── schema.sql
└── prototypes/
    ├── README.md
    ├── lusoseg_app.html               (colocar aqui o protótipo segurgal_hub.html)
    └── proposta_interativa.html       (colocar aqui a proposta_interativa_impactforce_segurgal.html)
```

---

## 8. Comandos Rápidos para Iniciar no Git + Claude

```bash
cd CRM
git init
git add .
git commit -m "chore: estrutura inicial do CRM Lusoseg"
```

### Primeiro Prompt Sugerido para o Claude Code:

> "Lê o ficheiro `CLAUDE.md`, `supabase/schema.sql` e os protótipos na pasta `prototypes/`. Vamos estruturar o projeto **Lusoseg** em React + Vite + TypeScript + Tailwind + Supabase PWA, mantendo exatamente a identidade visual clara (`#232B54`), os módulos da Fase 1 (Dashboard, CRM com busca inteligente, Leads & Lembretes, Folha de Ponto, RBAC para Direção + até 30 Promotores e botão WhatsApp integrado) e deixando o módulo de Batimento sinalizado como Roadmap Fase 2."
---

## 9. Estado Atual & Convenções de Desenvolvimento

> Secção mantida pelo Claude Code. Atualizar sempre que a arquitetura mudar.

### Stack instalada
* Vite 8 · React 19 · TypeScript 5.9 · Tailwind CSS 4 (`@tailwindcss/vite`, tema em `src/index.css` via `@theme`) · `vite-plugin-pwa` 2 · Supabase JS 2 · React Router 7 · Recharts 3 · lucide-react.

### Estrutura de código
```text
src/
├── main.tsx / App.tsx      # providers e rotas
├── index.css               # paleta, fontes, sombras e classes .card .btn-* .input .pill-select .circle-btn
├── lib/                    # supabase client, auth, tipos, formatação, lembretes
├── data/store.tsx          # camada de dados única (Supabase + Realtime ou MODO DEMO)
├── data/demo.ts            # dados fictícios do modo demo
├── components/             # Layout (topo + faixa de destaque), Modal, Toast, WhatsApp, ui (Panel, Kpi, Avatar, DateChip, ProgressBar, Segmented)
└── pages/                  # Dashboard, Comissoes, FaturacaoMensal, Clientes, Leads, Lembretes, FolhaPonto (Folhas de Férias), Sinistros, Equipa, Batimento (Relatórios de Comissão)
```

### Linguagem visual (família Impact Force: Vitapulse / Zazzou's Finance)
* Sem barra lateral: **topo** com logótipo + wordmark bicolor, etiqueta do papel e **separadores em pílula** (deslizam na horizontal no telemóvel); ação principal `+ Cliente` à direita.
* **Faixa de destaque** em gradiente `navy → accent` com os números-chave (carteira, pipeline, lembretes), **botão do olho** (modo privado) e ação `+ Lead`.
* Cartões brancos de 18px com sombra suave (`Panel` = título à esquerda + nota discreta à direita).
* Listas: **avatar com iniciais**, **chip de data** (dia + mês), valores com sublinhado tracejado e **botões circulares** (WhatsApp, concluir).
* Folha de Ponto com navegação por mês `‹ Mês Ano › Hoje`; Leads com controlo segmentado Quadro | Lista.
* Valores em € sempre com `<Money v={…} />` (respeita o modo privado). Toasts em pílula escura no topo.
* **Dicas dos gráficos** (`components/ChartTooltip.tsx`): só o dado sob o rato, nunca a lista de todas as séries. Barras: `<Tooltip {...sliceTooltip} content={<SliceTip labelKey=… stack=… />} />` dentro de um contentor `.grafico-fatias` (esbate as outras fatias); linhas: `NearestLineTip` + `NearestDot`.
* Topo fixo e compacto com **busca global** de clientes e apólices (`components/GlobalSearch.tsx`, atalho `/`), que abre o cliente em `/clientes?open=<id>`.
* Etiqueta "Demo" no topo quando em modo demo.
* **Linco** (lince-ibérico) é a mascote: `public/linco.webp` (corpo inteiro) e `public/linco-avatar.webp`; componentes em `components/Linco.tsx`. **Linco flutuante** no canto inferior direito (`LincoAdvisor`): alertas e conselhos do dia com atalhos, dica do dia e ligação ao suporte; abre sozinho uma vez por sessão se houver alertas. O WhatsApp de suporte fica logo acima. Também no ecrã de login.

### Regras de dez/2026 (patch `supabase/patches/2026-12-21_regras_comissoes_ferias.sql`)
* **Funil de leads:** `Novo` → `Fechado (Aguardando Lista)` → `Confirmado` / `Perdido`. "Em Cotação" e "Proposta Enviada" saíram (`normalizeStage` passa leads antigas a Novo; o enum mantém os valores).
* **Folhas de Férias** (antes "Folha de Ponto", rota `/folhas-ferias`): `clients.timesheet_date` = data de entrega, repete todos os meses nesse dia (`lib/ferias.ts`). Alertas atrasada / hoje / 7 dias na página, na Visão geral, nos Lembretes e no Linco.
* **Associação por NIF:** um contribuinte = um cliente com várias apólices. Não se cria cliente com NIF repetido (o formulário oferece juntar a apólice ao existente); a lead com NIF de um cliente fica ligada a ele. No relatório, uma apólice só coincide com outra pelo nº (ou, com o mesmo NIF, quando um nº prolonga o outro, ex. `FR-20201/01`); nº diferente = apólice nova associada ao cliente do NIF.
* **Seguradoras:** + Lusitania, Victoria, MGEN.
* **Sinistros:** nº do processo opcional (pode ser acrescentado depois); só a Direção abre/edita (RLS); o promotor só acompanha. Ficha do sinistro tem "Informar promotor" (WhatsApp).
* **Relatórios de Comissão** (antes "Batimento", rota `/relatorios-comissao`): coluna opcional **Comissão** por linha; ao validar, ecrã para a Direção indicar o promotor de cada apólice nova (`promoter_id` nas linhas); as apólices em falta ficam gravadas (`status = 'em_falta'`) e o mês seguinte mostra as que faltaram e também não vieram ("Seguimento das apólices em falta").
* **Comissões dos promotores** (Visão geral, `pages/Comissoes.tsx`, `lib/comissoes.ts`): gerada = comissão das apólices dos clientes do promotor; bruta = gerada × `profiles.commission_rate` (50% por omissão, 40% para quem for definido na Equipa; só a Direção altera); líquida = bruta − 2%. Tabela do mês + evolução. **Comissionistas sem acesso à app:** ver abaixo.
* **Faturação periódica:** modo "Ano vs. ano" (mês/trimestre/semestre). **Volume da carteira por período** de renovação, por promotor.

### Comissionistas sem acesso à app (patch `supabase/patches/2026-12-21_comissionistas.sql`)
* `profiles.app_access = false`: tem carteira, % e comissões, mas não tem conta. O `id` já não é FK de `auth.users`; a coluna gerada `account_id` mantém essa obrigação para quem tem acesso. O `app_access` e o `id` não mudam depois de criados. Conta para o limite de promotores. Cria-se em Equipa → "Sem acesso à app".
* `policies.promoter_id`: quem recebe a comissão da apólice quando não é o promotor do cliente (clientes partilhados com a Direção). Só a Direção o altera (trigger) e **não dá acesso** à apólice. Usar sempre `policyOwners` / `portfolios` (`lib/comissoes.ts`) para saber de quem é uma apólice, nunca só `clients.promoter_id`.
* Relatórios de Comissão: o promotor indicado numa apólice nova de um cliente que já existe grava-se só em `policies.promoter_id`; o cliente não muda (exceto se não tiver promotor nem apólices). Patch: `supabase/patches/2026-12-21_apolices_novas_clientes_partilhados.sql`.
* Visão geral → "Promotores e comissionistas": carteira, bruta e líquida de cada um, por mês ou nos últimos 12 meses, e evolução.

### Sinistros
* `claims` (nº do processo opcional, único por mediadora quando existe, cliente, apólice, seguradora, estado `aberto`/`em_curso`/`encerrado`) + `claim_notes`.
* **Aviso de 3 em 3 dias só para a Direção** (`next_check_date`): definido ao abrir (abertura + 3), reposto a hoje + 3 a cada nota ou "Sem novidades", limpo ao encerrar. Os promotores não veem o aviso.
* Notas: só a Direção escreve (RLS); o promotor do cliente lê-as como "Observações da Direção". Só a Direção abre sinistros.

### Editar, anular e documentos (patch `supabase/patches/2026-12-23_anular_e_documentos.sql`)
* **Editar** cliente e apólice em Clientes (`updateClient` / `updatePolicy`): a Direção e o promotor do cliente. Só a Direção escolhe o promotor e "Comissão para" (`policies.promoter_id`).
* **Anular** (nunca apagar): `active = false` em `clients`/`policies`, com `cancelled_at` (gravado pela BD) e `cancel_reason`. Só a Direção (trigger `guard_cancellation`). Anular o cliente anula as apólices ativas; uma apólice ativa reativa o cliente (também quando volta numa lista de comissão, com aviso no ecrã). Listas e totais usam `isActiveClient(c)` e `p.active`; a busca por texto encontra também os anulados.
* **Documentos:** tabela `documents` + bucket privado `documentos` do Supabase Storage, caminho `<tenant>/<client>/<uuid>.<ext>` validado por `can_access_document_path` (na tabela e no Storage). Vê quem vê o cliente; anexa quem vê o cliente (num sinistro, só a Direção); apaga a Direção ou quem anexou. PDF, imagens, Word e Excel até 10 MB (limite no bucket e em `lib/documentos.ts`). Abre-se por link temporário de 60 s. Na demo os ficheiros ficam no IndexedDB.
* Sem o patch, a app funciona e esconde os documentos (`documents === null`).
* Os ficheiros do Storage **não** estão incluídos na cópia da base de dados: têm de ter cópia própria.
* Testes: `supabase/tests/02_anular_documentos_test.sql` (base vazia, depois do stub e do schema).

### Batimento de listas (implementado, só Direção)
* `lib/batimento.ts`: leitura de CSV (`;`/`,`, UTF-8 ou Windows-1252) e `.xlsx` (`read-excel-file`, carregado só quando preciso), deteção da linha de títulos, sugestão do mapa de colunas por sinónimos e `reconcile()`.
* Cruzamento: nº de apólice normalizado (só letras/dígitos, sem zeros à esquerda) e, em fallback, NIF do cliente (+ ramo). Grupos: coincide, em falta, nova (com lead `fechado_aguardando` por nº de proposta ou NIF), agravamento (filtros > 5/10/15%).
* Referência do prémio e da faturação: lista validada do mesmo mês do ano anterior; sem ela, os prémios da carteira.
* Mapa de colunas guardado por seguradora (`insurer_column_maps`). Campos: nº apólice e prémio (obrigatórios), NIF, tomador, ramo, objeto/matrícula, vencimento (→ mês de renovação), telemóvel e email. Validar chama `validate_insurer_upload` (transação): grava `insurer_uploads` + `insurer_upload_rows`, atualiza prémios, completa as coincidentes (objeto, renovação, contactos em falta do cliente) e confirma leads. Apólices em falta não são anuladas automaticamente.
* **Linhas novas ficam registadas na carteira** (opção "Registar apólices novas", ligada por omissão; `create_new` no `p_upload`): cria a apólice (ou reativa a do mesmo nº na seguradora) e, se o tomador não existe, o cliente — agrupado por NIF ou, sem NIF, pelo nome. O promotor do cliente novo é o da lead confirmada (sem lead fica por atribuir); a lead fica ligada ao cliente (`client_id`). O cliente indicado pelo frontend só é usado se o RLS o deixar ver. O modo demo replica a função em `applyUploadLocally` (`data/store.tsx`). Patch para bases já criadas: `supabase/patches/2026-12-21_batimento_cria_clientes.sql`.
* **Visão geral → Faturação mensal das listas** (`pages/FaturacaoMensal.tsx`, só Direção): barras empilhadas dos últimos 12 meses com o `total_premium` de cada lista validada, **por seguradora** ou **por ramo** (filtro de seguradora). Os ramos vêm da vista `insurer_upload_lines` (`security_invoker`; ramo da apólice ligada, senão o da lista). Mostra o último mês com lista, a variação vs. mês anterior e vs. ano anterior, e a repartição desse mês. O demo tem 5 meses de histórico (Fidelidade, Zurich, Tranquilidade). Patch: `supabase/patches/2026-12-21_faturacao_mensal.sql`.
* Planilhas de exemplo em `public/exemplos/` (Fidelidade CSV, Zurich XLSX) batem com os dados de exemplo; o demo tem as listas de Dez do ano anterior como base.

### Regras
* **Permissões do promotor** (patch `supabase/patches/2026-12-23_permissoes_promotor.sql`): só a Direção apaga clientes e apólices (políticas `restrictive`); o promotor só lê a sua linha de `profiles` e recebe os nomes dos colegas por `team_names()`, sem telefone nem comissão. Não juntar campos privados a essa função.
* **Segurança = RLS.** Esconder rotas no frontend é só UX; qualquer regra de acesso nova tem de existir em `supabase/schema.sql` e ser coberta em `supabase/tests/01_rls_test.sql`.
* `tenant_id` e (para promotores) `promoter_id` são preenchidos por trigger — o frontend não deve confiar no valor que envia.
* `confirmed_at` / `confirmed_by` da folha de ponto são gravados pela base de dados.
* Lembretes = `leads.follow_up_date` (Concluir → `null`; Reagendar → +3 dias). Etapas `confirmado`/`perdido` limpam o follow-up.
* Sem `alert()`/`confirm()`: usar `useToast()` e `<Modal>`.
* Textos da interface em **português europeu**; valores com `formatEUR`, datas `dd/mm/aaaa`.
* NIF/NIPC: 9 dígitos (validado na BD e no formulário).
* Sem variáveis `VITE_SUPABASE_*` a app arranca em **modo demo**: ecrã de login com escolha **"Com dados de exemplo"** ou **"Começar do zero"** e do utilizador. Os dados ficam no `localStorage` do aparelho (`data/local.ts`), separados por modo, com opção de repor.
* **Ativação por código:** a Impact Force gera `LSG-XXXX-XXXX-XXXX` com `generate_activation_code(plano jsonb)` (só service role). O cliente usa-o em "Ativar código" (`redeem_activation_code`): cria a mediadora, a Direção (quem ativa), as seguradoras e os convites do plano (`members`). Uso único; `activation_codes` não tem políticas (invisível).
* **Convites:** `pending_members` (só Direção, conta para o limite `max_promoters`). O convidado cria conta com o mesmo email ("Fui convidado") e `accept_invite()` cria o perfil. Sem Edge Functions.
* **Painel Impact Force** (`/impact-force`, `pages/Plataforma.tsx`, `lib/platform.ts`): só para quem está em `platform_admins` (inserido à mão no SQL Editor; a app não consegue). Funções `platform_generate_code` (valida nome, identificador único, limite 1–500, emails), `platform_overview`, `platform_revoke_code`, `platform_set_max_promoters` — todas verificam `is_platform_admin()`. Sem mediadora aberta, o dono não lê carteiras. A conta da Impact Force (zazzouneto@gmail.com) **não pertence a nenhuma mediadora** e vê apenas o painel (`PlataformaStandalone`); cada mediadora, incluindo a More Segurgal, é ativada pela sua própria Direção com um código gerado no painel. O painel **nunca aparece na demonstração** (`isPlatformAdmin` é sempre falso em modo demo).
* **Administrador do sistema:** no painel, "Abrir" numa mediadora (`platform_open_tenant`, grava `platform_admins.active_tenant_id`) dá-lhe a visão e as ações da Direção nessa mediadora, uma de cada vez, sem perfil nem lugar na equipa; "Voltar ao painel" ou terminar sessão fecha-a. `current_tenant_id()` e `is_admin()` têm isto em conta, por isso as políticas usam sempre estas funções. Como não tem perfil, os campos de autor (FK para `profiles`) gravam `current_profile_id()` (null) e a app mostra "Administrador do sistema" (`authorName`); nunca gravar `auth.uid()` nesses campos. Patch: `supabase/patches/2026-12-21_administrador_sistema.sql`.
* **Ativação pelo administrador:** no painel, o visto verde de um código por usar chama `platform_activate_code`: cria a mediadora, as seguradoras e os convites sem dar perfil ao administrador, que a abre para carregar e conferir a carteira. A Direção e os promotores entram depois por convite (`accept_invite`), por isso não há nada a transferir na entrega. A criação é comum a `redeem_activation_code` (`provision_tenant`, interna). Uma mediadora pode, portanto, ter carteira e nenhum perfil: nenhum script pode tratar "sem perfis" como "vazia". Patch: `supabase/patches/2026-12-21_administrador_ativa_codigo.sql`.
* `redeem_activation_code` recusa ativar a Direção com o email de um membro do plano (fica reservado para o convite).
* **Palavras-passe** (`components/Password.tsx`): botão da chave no topo para cada pessoa mudar a sua (confirma a atual); "Esqueci-me da palavra-passe" no login envia o link do Supabase, que abre `NewPassword`. `recoveryLink` (`lib/supabase.ts`) lê o endereço antes de criar o cliente. Os emails só chegam a quem não é da equipa do projeto Supabase com SMTP próprio configurado (Authentication → Emails), e o Site URL / Redirect URLs têm de incluir `https://lusoseg.impactforce.pt/`. Não existe na demonstração.
* `VITE_SUPABASE_URL` é normalizado (tira `/rest/v1` e barras finais).
* **Demonstração para clientes:** `https://lusoseg.impactforce.pt/demo/` abre com botões de 1 clique "Entrar como Direção" / "Entrar como Promotor" (dados de exemplo; "Mais opções" mostra outros utilizadores e começar do zero). Links diretos `?perfil=direcao` e `?perfil=promotor`. O login real tem o botão "Ver demonstração".
* Demo: código do piloto `LSG-SEGU-RGAL-2026` (More Segurgal + promotor Luiz) em `data/local.ts`. `VITE_FORCE_DEMO=1` força demo; o Pages publica a versão real em `https://lusoseg.impactforce.pt/` e a demo em `/demo/` (domínio em `PAGES_DOMAIN`, no workflow).

* **Leituras do Supabase com mais de 1000 linhas:** usar sempre `fetchAll` (`lib/fetchAll.ts`), com uma ordem que termine numa coluna única. O Supabase corta cada pedido nas 1000 linhas sem dar erro.
* **Clientes reservados:** `clients.reserved_email` guarda o email de um promotor convidado que ainda não tem conta; ao aceitar o convite, o trigger `profiles_reserved_clients` atribui-lhe esses clientes (nunca substitui um promotor já atribuído). Patch: `supabase/patches/2026-12-21_clientes_reservados.sql`.
* **Cargas iniciais de carteiras** (dados pessoais de clientes) nunca entram no repositório: ficam só nos ficheiros do projeto e correm no SQL Editor.

### Pendentes conhecidos (próximos passos)
* Validar o fluxo de ativação/convites num projeto Supabase real.
* Dar acesso à app a um comissionista já criado (passar a carteira para a conta nova).
* Branding white-label (cores/logótipo) a partir da BD.
* Cópia de segurança dos ficheiros do Storage (documentos).
* Ligação lead → cliente ao confirmar.
* Integrar os protótipos HTML de `prototypes/` quando forem adicionados (comparar UI).
* Code-splitting das páginas (bundle > 500 kB por causa do Recharts).
* Batimento: testar com ficheiros reais de cada seguradora.
