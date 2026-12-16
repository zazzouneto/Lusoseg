# Roadmap Fase 2 — Batimento de Listas & Análise Ano-contra-Ano

Estado: **implementado (versão 1)** em `/batimento` (Direção). Falta validar com ficheiros reais das seguradoras.

## Como funciona (versão 1)
1. **Carregar** o CSV/Excel da seguradora para um mês.
2. **Mapear colunas** (nº apólice, prémio, NIF, tomador, ramo); fica guardado por seguradora.
3. **Cruzar** com a carteira: por nº de apólice e, se falhar, por NIF → coincide / em falta / nova / agravamento (> 5, 10, 15%).
4. **Comparar** a faturação com a lista do mesmo mês do ano anterior (ou com a carteira, se ainda não houver).
5. **Validar**: atualiza prémios, confirma leads "Fechado (Aguardando Lista)" e guarda a lista como base do ano seguinte.

Os ficheiros são lidos no browser; só o resultado validado vai para a BD (sem Storage).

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
