# Cópias de segurança do Lusoseg

Todos os dias, às 03:17 UTC (03:17 em Portugal no inverno, 04:17 no verão), o GitHub Actions copia a base de dados do Supabase, encripta-a e guarda-a no Cloudflare R2, na União Europeia. O GitHub pode atrasar a hora quando está sobrecarregado.

| | |
|---|---|
| **O que é copiado** | Todas as mediadoras (esquema `public`: dados, tabelas, regras de acesso e funções) e as contas de acesso, com as palavras-passe já cifradas pelo Supabase |
| **O que não é copiado** | Sessões abertas (cada pessoa volta a entrar), verificação em dois passos e configurações do projeto Supabase (SMTP, Site URL, chaves) |
| **Quanto tempo fica** | `diario/`: 30 dias · `mensal/` (primeira cópia de cada mês): 1 ano. O R2 apaga sozinho o que passa do prazo |
| **Encriptação** | AES-256 com a frase secreta `BACKUP_PASSPHRASE`. **Sem a frase, as cópias não se abrem.** Guardá-la num gestor de palavras-passe, fora do GitHub |
| **Teste** | Cada cópia é descarregada do R2 e restaurada numa base temporária. A execução só fica verde se o restauro funcionar e tiver dados |

O repositório é público e os registos também: a cópia nunca é guardada como artefacto e os registos não mostram dados.

## Ativar

1. Ativar o R2 na Cloudflare e criar o bucket `lusoseg-backups` com jurisdição **EU**, com estas regras:
   * expiração: `diario/` 30 dias, `mensal/` 365 dias;
   * bloqueio contra eliminação: `diario/` 28 dias, `mensal/` 360 dias.
2. Em R2 → API Tokens, criar uma chave **Object Read & Write** só para esse bucket.
3. Em GitHub → Settings → Secrets and variables → Actions, criar:

| Segredo | Valor |
|---|---|
| `SUPABASE_DB_URL` | Supabase → Connect → **Session pooler**, tal como aparece (com `[YOUR-PASSWORD]`) |
| `SUPABASE_DB_PASSWORD` | Palavra-passe da base de dados |
| `BACKUP_PASSPHRASE` | Frase secreta com pelo menos 16 caracteres |
| `R2_ENDPOINT` | Endereço S3 mostrado ao criar a chave do R2 |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | As duas partes da chave do R2 |

4. Em Actions → **Backup diário** → *Run workflow*, fazer a primeira cópia.

## Confirmar que está a funcionar

Em Actions → **Backup diário**, a última execução deve ter menos de um dia e estar verde. Quando falha, o GitHub avisa por email quem alterou o agendamento pela última vez.

## Recuperar

O restauro faz-se sempre num projeto Supabase **novo**; o script recusa uma base que já tenha o Lusoseg, por isso nunca escreve por cima dos dados atuais.

1. Criar um projeto no Supabase (região UE).
2. Descarregar a cópia pretendida do R2.
3. Num computador com Linux ou macOS, `gpg` e o cliente do PostgreSQL da mesma versão do Supabase:

   ```bash
   export SUPABASE_DB_URL='…Session pooler do projeto novo…'
   read -rs SUPABASE_DB_PASSWORD && export SUPABASE_DB_PASSWORD
   read -rs BACKUP_PASSPHRASE && export BACKUP_PASSPHRASE
   scripts/backup/restaurar.sh lusoseg_AAAA-MM-DD_HHMM.tar.gz.gpg
   ```
4. Configurar no projeto novo o Site URL, os Redirect URLs e o SMTP, e atualizar `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no GitHub. O push seguinte para `main` (ou *Run workflow* em Deploy GitHub Pages) liga a app ao projeto novo.
5. Atualizar `SUPABASE_DB_URL` e `SUPABASE_DB_PASSWORD`, para as cópias passarem a ser do projeto novo.

Para recuperar só alguns registos, restaurar num projeto temporário e copiar de lá o que falta.
