# Roadmap Fase 2 — Batimento de Listas & Análise Ano-contra-Ano

Estado: **em avaliação, fora da entrega inicial.** Na app existe apenas o ecrã informativo `/batimento` (Direção).

## Objetivo
Carregar as listas mensais das seguradoras (CSV/Excel) e compará-las com a carteira do mesmo mês do ano anterior.

## Funcionalidades
1. **Upload** de ficheiros por seguradora (Fidelidade, Zurich, Tranquilidade, Allianz, Ageas, Mapfre, Prévoir), com mapeamento de colunas guardado por seguradora.
2. **Comparação YoY** (ex.: carga `01/2028` vs. carteira `01/2027`): volume de faturação da carga vs. ano anterior.
3. **Apólices em falta / não coincidentes** → risco de churn ou anulação.
4. **Agravamentos de prémio** com filtros rápidos **> 5%**, **> 10%**, **> 15%**.
5. **Conciliação automática**: leads `fechado_aguardando` cujo nº de proposta/apólice aparece na lista passam a `confirmado`.

## Proposta técnica (a validar)
- Tabelas: `insurer_uploads` (tenant, seguradora, período, ficheiro, estado), `insurer_upload_rows` (linha normalizada: nº apólice, NIF, prémio, ramo), `policy_snapshots` (fotografia mensal da carteira para comparação histórica).
- Ficheiros no Supabase Storage (bucket privado por tenant, com RLS).
- Parsing no browser (SheetJS) ou numa Edge Function; normalização de nº de apólice (remover espaços/zeros à esquerda).
- Conciliação por `(insurer_id, policy_number)` e, em fallback, por NIF + ramo.
- Apenas `admin` acede ao módulo.

## Dependências
- Exemplos reais dos ficheiros de cada seguradora (formatos variam).
- Pelo menos 12 meses de carteira na Lusoseg (ou importação histórica) para a comparação YoY.
