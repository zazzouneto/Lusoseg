# Funções comuns a backup.sh e restaurar.sh (não se executa sozinho).
# Os registos do GitHub Actions deste repositório são públicos: nunca imprimir dados, contagens nem segredos.

falhar() { echo "ERRO: $*" >&2; exit 1; }

exigir() {
  local nome
  for nome in "$@"; do
    [ -n "${!nome:-}" ] || falhar "falta o segredo ou a variável $nome."
  done
}

# Lê a ligação "Session pooler" tal como o Supabase a mostra. A palavra-passe vem à parte, em SUPABASE_DB_PASSWORD,
# para não ser preciso codificar símbolos dentro do endereço.
ligar_supabase() {
  exigir SUPABASE_DB_URL SUPABASE_DB_PASSWORD
  local padrao='^postgres(ql)?://([^:/@]+):.*@([^:/@]+):([0-9]+)/([^?[:space:]]+)'
  [[ "$SUPABASE_DB_URL" =~ $padrao ]] || falhar "SUPABASE_DB_URL não tem o formato esperado (copie o endereço 'Session pooler')."
  export PGUSER="${BASH_REMATCH[2]}" PGHOST="${BASH_REMATCH[3]}" PGPORT="${BASH_REMATCH[4]}" PGDATABASE="${BASH_REMATCH[5]}"
  export PGPASSWORD="$SUPABASE_DB_PASSWORD" PGSSLMODE="${PGSSLMODE:-require}" PGCONNECT_TIMEOUT=30
  [[ "$PGHOST" != db.*.supabase.co ]] || falhar "SUPABASE_DB_URL é a ligação direta (só IPv6). Copie o endereço 'Session pooler'."
  # 6543 é o "Transaction pooler" do mesmo servidor, que não serve para o pg_dump.
  [ "$PGPORT" != 6543 ] || export PGPORT=5432
}

# VERBOSITY=sqlstate: em caso de erro o psql mostra só o código, nunca o conteúdo das linhas.
sql() { psql -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate -v SHOW_CONTEXT=never "$@"; }

decifrar() { # ficheiro.gpg pasta_de_destino
  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$1" 3<<<"$BACKUP_PASSPHRASE" | tar -xzf - -C "$2"
}

# Carrega uma cópia já decifrada na base indicada pelas variáveis PG*. Tudo ou nada.
carregar() { # pasta
  sql --single-transaction -o /dev/null -f "$1/00_preparar.sql" -f "$1/01_contas.sql" -f "$1/02_dados.sql" -f "$1/03_tempo_real.sql"
}
