#!/usr/bin/env bash
# Backup diário do banco (rodar na VPS, na pasta do projeto). Guarda os 14 últimos.
# cron: 0 3 * * * cd /caminho/do/projeto && ./deploy/backup.sh
set -euo pipefail
mkdir -p backups
docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T db \
  sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > "backups/banco-$(date +%F).sql.gz"
chmod 600 backups/*.gz
ls -1t backups/banco-*.sql.gz | tail -n +15 | xargs -r rm --
