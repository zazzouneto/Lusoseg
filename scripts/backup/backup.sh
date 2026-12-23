#!/usr/bin/env bash
# Cópia de segurança do Lusoseg: contas de acesso (auth) + todas as mediadoras (public).
# Extrai, encripta, envia para o Cloudflare R2, volta a descarregar e restaura numa base temporária para provar que serve.
# Guia: docs/BACKUP.md
set -euo pipefail
umask 077
aqui="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$aqui/comum.sh"

exigir BACKUP_PASSPHRASE R2_ENDPOINT R2_BUCKET AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
[ "${#BACKUP_PASSPHRASE}" -ge 16 ] || falhar "BACKUP_PASSPHRASE tem de ter pelo menos 16 caracteres."
export AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
# O bucket está na jurisdição da UE, que tem um endereço próprio; a Cloudflare nem sempre mostra esse.
R2_ENDPOINT="$(sed -E 's#^(https://[0-9a-f]{32})\.(eu\.)?(r2\.cloudflarestorage\.com).*$#\1.eu.\3#' <<<"$R2_ENDPOINT")"
ligar_supabase

trabalho="$(mktemp -d)"
base_temporaria=""
limpar() {
  [ -z "$base_temporaria" ] || "$PG_BIN/pg_ctl" -D "$base_temporaria" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$trabalho"
}
trap limpar EXIT

echo "1/5 Ligar à base de dados"
versao="$(sql -At -c 'show server_version_num')" || falhar "não foi possível ligar ao Supabase. Confirme o endereço e a palavra-passe da base de dados."
PG_BIN="/usr/lib/postgresql/$((versao / 10000))/bin"
if [ ! -x "$PG_BIN/initdb" ]; then
  [ -n "${CI:-}" ] || falhar "instale o PostgreSQL $((versao / 10000))."
  sudo apt-get -qq update >/dev/null
  sudo apt-get -qq install -y postgresql-common >/dev/null
  sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y >/dev/null
  sudo apt-get -qq install -y "postgresql-$((versao / 10000))" >/dev/null
fi
export PATH="$PG_BIN:$PATH"

echo "2/5 Extrair os dados"
copia="$trabalho/copia"
mkdir "$copia"
cp "$aqui/00_preparar.sql" "$copia/"
# Sessões abertas não são copiadas: depois de um restauro cada pessoa volta a entrar com a mesma palavra-passe.
pg_dump --data-only --no-owner --no-privileges --table=auth.users --table=auth.identities > "$copia/01_contas.sql"
# O esquema public já existe em qualquer projeto, e só o Supabase pode mexer nas permissões do supabase_admin.
pg_dump --schema=public --no-owner \
  | sed -E -e 's/^CREATE SCHEMA public;/CREATE SCHEMA IF NOT EXISTS public;/' \
           -e '/^ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin /d' > "$copia/02_dados.sql"
sql -At > "$copia/03_tempo_real.sql" <<'SQL'
select format('alter publication supabase_realtime add table %I.%I;', schemaname, tablename)
  from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1;
SQL
# Só para o teste de restauro: as tabelas de contas, que num projeto Supabase já existem.
sql -At > "$copia/teste_auth.sql" <<'SQL'
select format('create table auth.%I (%s, primary key (id));', c.relname,
              string_agg(format('%I %s', a.attname, format_type(a.atttypid, a.atttypmod)), ', ' order by a.attnum))
  from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
 where c.oid in ('auth.users'::regclass, 'auth.identities'::regclass) group by c.relname;
SQL

echo "3/5 Encriptar e enviar"
data="$(date -u +%Y-%m-%d_%H%M)"
ficheiro="$trabalho/lusoseg_$data.tar.gz.gpg"
tar -czf - -C "$copia" . | gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --symmetric \
  --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 --output "$ficheiro" 3<<<"$BACKUP_PASSPHRASE"
rm -rf "$copia"
s3() { aws --endpoint-url "$R2_ENDPOINT" "$@"; }
s3 s3 cp --only-show-errors "$ficheiro" "s3://$R2_BUCKET/diario/$(basename "$ficheiro")"
s3 s3 cp --only-show-errors "s3://$R2_BUCKET/diario/$(basename "$ficheiro")" "$trabalho/descarregada.gpg"
cmp -s "$ficheiro" "$trabalho/descarregada.gpg" || falhar "a cópia guardada não é igual à enviada."

echo "4/5 Testar o restauro numa base temporária"
mkdir "$trabalho/teste" "$trabalho/socket"
decifrar "$trabalho/descarregada.gpg" "$trabalho/teste"
initdb -D "$trabalho/pg" -U postgres --auth=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
base_temporaria="$trabalho/pg"
pg_ctl -D "$base_temporaria" -w -l "$trabalho/pg.log" -o "-k $trabalho/socket -p 5432 -c listen_addresses='' -c wal_level=logical" start >/dev/null
(
  unset PGPASSWORD PGSSLMODE
  export PGHOST="$trabalho/socket" PGPORT=5432 PGUSER=postgres PGDATABASE=postgres
  sql -f "$aqui/teste_supabase.sql" -f "$trabalho/teste/teste_auth.sql"
  carregar "$trabalho/teste" || falhar "a cópia foi guardada mas não restaura. O código acima diz porquê."
  [ "$(sql -At -c 'select exists (select from public.tenants) and exists (select from auth.users)')" = t ] \
    || falhar "a cópia foi guardada mas está vazia."
)

echo "5/5 Cópia mensal"
mes="mensal/lusoseg_${data:0:7}.tar.gz.gpg"
if [ -z "$(s3 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "$mes" --query 'Contents[].Key' --output text | sed 's/^None$//')" ]; then
  s3 s3 cp --only-show-errors "$ficheiro" "s3://$R2_BUCKET/$mes"
fi

echo "Cópia de segurança concluída e testada: $(basename "$ficheiro")"
