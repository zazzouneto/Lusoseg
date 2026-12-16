# Especificação Funcional — Lusoseg (Fase 1 / MVP)

Estado: rascunho técnico gerado a partir do `CLAUDE.md`. A validar com a More Segurgal.

## 1. Atores

| Papel | Código | Âmbito |
|---|---|---|
| Direção Geral | `admin` | Toda a carteira da mediadora; gere promotores; dashboards consolidados. |
| Promotor | `promoter` | Apenas os seus leads, clientes, apólices e folhas de ponto. |

Multi-tenant: cada mediadora é um `tenant`; nenhum utilizador vê dados de outra mediadora. Limite contratado de promotores ativos (`tenants.max_promoters`, por defeito 30), validado na base de dados.

## 2. Modelo de dados

| Tabela | Descrição | Chaves de acesso |
|---|---|---|
| `tenants` | Mediadoras | — |
| `profiles` | Utilizadores (1:1 com `auth.users`) | `tenant_id`, `role`, `active` |
| `insurers` | Seguradoras por mediadora | `tenant_id` |
| `clients` | Contas de clientes (Nome/Razão Social, NIF/NIPC, telemóvel, email, promotor, exige folha de ponto) | `tenant_id`, `promoter_id` |
| `policies` | Apólices (nº, seguradora, ramo, objeto/matrícula, mês de renovação 1–12, prémio anual) | herdado do cliente |
| `leads` | Funil comercial + follow-up | `tenant_id`, `promoter_id` |
| `timesheet_confirmations` | Estado mensal (`YYYY-MM`) por cliente | herdado do cliente |

## 3. Módulos

### 3.1 Dashboard Executivo
- **KPIs:** faturação anual (soma dos prémios das apólices ativas), % folhas de ponto confirmadas no mês corrente, pipeline (€) das leads em Novo/Em Cotação/Proposta Enviada, nº de lembretes urgentes (atrasados + hoje), vendas fechadas (aguardando lista) vs. confirmadas.
- **Gráficos:** barras empilhadas Seguradora × Ramo; volume de carteira por promotor (só Direção).
- **Ação rápida:** até 6 lembretes atrasados/hoje com botão WhatsApp.

### 3.2 Clientes & Apólices
- Lista de clientes expansível com as apólices.
- **Busca combinada em tempo real:** texto livre (nome, NIF, nº apólice, matrícula, sem acentos/maiúsculas), promotor (Direção), seguradora e mês de renovação. O volume (€) é recalculado sobre as apólices filtradas.
- Criação de cliente e de apólice em modal.

### 3.3 Leads
- Campos: Nome, WhatsApp, NIF/NIPC, Promotor, Ramo, Seguradora Alvo, Prémio Estimado, Nº Proposta/Apólice, Etapa, Data de Follow-up, Notas.
- Funil: Novo → Em Cotação → Proposta Enviada → Fechado (Aguardando Lista) → Confirmado na Seguradora / Perdido.
- Vistas Quadro (drag & drop no desktop, seletor de etapa no telemóvel) e Lista.
- Regras automáticas (BD): `closed_at` ao fechar, `confirmed_at` ao confirmar, follow-up limpo nas etapas finais.

### 3.4 Central de Lembretes
- Origem: `leads.follow_up_date` das leads não finais.
- Grupos: **Atrasados**, **Para Hoje**, **Próximos 7 Dias**.
- Ações: WhatsApp, Reagendar (+3 dias a partir de hoje se atrasado, senão a partir da data marcada), Concluir (remove o follow-up).

### 3.5 Folha de Ponto
- Lista dos clientes com `requires_timesheet = true`, por mês (`YYYY-MM`).
- Barra de progresso "X de Y clientes confirmados".
- 1 clique avança Pendente → Em Andamento → Realizada (→ Pendente). Ao ficar Realizada a BD grava `confirmed_at` e `confirmed_by`.

### 3.6 Equipa (Direção)
- Lista de promotores com nº de clientes, leads e volume de carteira; ativar/desativar respeitando o limite.
- Promotor desativado perde imediatamente o acesso (RLS).

### 3.7 Transversal
- PWA instalável (Android, iOS, Desktop); sem cache de dados do Supabase no service worker.
- Sincronização em tempo real (Supabase Realtime).
- Botão flutuante de suporte WhatsApp Impact Force (+351 967 941 784).
- Sem `alert()`/`confirm()` nativos.

## 4. Questões em aberto
- Criação de contas de promotores: convite por email pela Direção (Edge Function) vs. criação manual pela Impact Force.
- Importação inicial da carteira a partir dos Excel atuais (formato a receber).
- Lembretes também para renovações de apólices (mês de renovação) além das leads?
- Lista de ramos/produtos fechada ou configurável por mediadora?
