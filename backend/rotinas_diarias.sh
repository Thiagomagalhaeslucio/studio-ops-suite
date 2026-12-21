#!/usr/bin/env bash
# Rotinas diárias do backend: limpezas de prazo vencido e resumo de atrasos.
# Rodar 1x por dia (ver exemplo de cron no fim deste arquivo).
#
# Usa o Python do ambiente virtual do projeto (.venv, na raiz). Para usar outro,
# defina PYTHON antes de rodar: PYTHON=/caminho/python ./rotinas_diarias.sh
# Se um comando falhar, os outros ainda rodam e o script termina com código 1.

set -u
cd "$(dirname "$0")" || exit 1

if [ -z "${PYTHON:-}" ]; then
    if [ -x ../.venv/bin/python ]; then
        PYTHON=../.venv/bin/python
    elif [ -x ../.venv/Scripts/python.exe ]; then
        PYTHON=../.venv/Scripts/python.exe
    else
        PYTHON=python3
    fi
fi

falhou=0
for comando in limpar_auditoria limpar_clientes_excluidos limpar_notificacoes gerar_notificacoes_atrasos; do
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $comando"
    if ! "$PYTHON" manage.py "$comando"; then
        echo "[$(date '+%Y-%m-%d %H:%M:%S')] ERRO em $comando" >&2
        falhou=1
    fi
done
exit "$falhou"

# Exemplo de cron (servidor Linux), todo dia às 03:00, com log:
#   0 3 * * * /caminho/do/projeto/backend/rotinas_diarias.sh >> /var/log/lumen-rotinas.log 2>&1
# O script precisa de permissão de execução (chmod +x rotinas_diarias.sh) e o
# backend/.env de produção precisa estar preenchido (banco e SMTP).
