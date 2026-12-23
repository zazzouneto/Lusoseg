#!/usr/bin/env bash
# Restaura uma cópia num projeto Supabase NOVO e vazio: scripts/backup/restaurar.sh lusoseg_AAAA-MM-DD_HHMM.tar.gz.gpg
# Precisa de SUPABASE_DB_URL e SUPABASE_DB_PASSWORD (do projeto novo) e de BACKUP_PASSPHRASE. Guia: docs/BACKUP.md
set -euo pipefail
umask 077
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/comum.sh"

[ -f "${1:-}" ] || falhar "indique o ficheiro da cópia (.tar.gz.gpg)."
exigir BACKUP_PASSPHRASE
ligar_supabase

trabalho="$(mktemp -d)"
trap 'rm -rf "$trabalho"' EXIT
decifrar "$1" "$trabalho" || falhar "não foi possível abrir a cópia. Confirme a frase secreta."
carregar "$trabalho" || falhar "o restauro falhou e nada foi alterado (LS001 = o projeto já tem o Lusoseg)."
echo "Restauro concluído."
