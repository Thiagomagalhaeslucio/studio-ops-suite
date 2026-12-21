#!/usr/bin/env bash
# Rotinas diárias em produção (rodar na VPS, na pasta do projeto): limpezas de prazo vencido e resumo de atrasos.
# cron: 5 3 * * * cd /caminho/do/projeto && ./deploy/rotinas.sh >> rotinas.log 2>&1
set -u
falhou=0
for comando in limpar_auditoria limpar_clientes_excluidos limpar_notificacoes limpar_fila_edicao limpar_captacoes gerar_notificacoes_atrasos; do
  echo "[$(date '+%F %T')] $comando"
  docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T backend python manage.py "$comando" || { echo "ERRO em $comando" >&2; falhou=1; }
done
exit "$falhou"
