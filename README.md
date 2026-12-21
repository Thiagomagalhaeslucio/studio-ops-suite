# Lumen Studio: gestão para agência de conteúdo

Sistema interno para uma agência de social media que atende restaurantes. Ele organiza **clientes**, **conteúdos** (kanban, tabela, calendário e agendamentos), a **fila de edição** de vídeo e as **captações** (as visitas de gravação), com notificações, tarefas e trilha de auditoria.

Este projeto foi desenvolvido para uma empresa real, uma agência de conteúdo para restaurantes. O nome "Lumen Studio" é fictício: troquei o nome e a marca da empresa para preservar a identidade dela, e todos os dados que aparecem aqui (clientes, pessoas, temas e datas) foram inventados para a demonstração. A arquitetura e as funcionalidades são as do sistema de verdade.

![Dashboard](docs/prints/dashboard.png)

## O que o sistema faz

| Área | Resumo |
|---|---|
| **Dashboard** | Contagem de conteúdos por status e veiculação, comparativo com o mês anterior, tempo médio de entrega, histórico de 12 meses e atividade recente |
| **Clientes** | Cadastro com redes, contrato, cor própria (aparece nos cards e na fila), informações importantes, regras recorrentes e lixeira com 60 dias para restaurar |
| **Conteúdos** | Kanban, tabela, calendário e agendamentos, com filtros por status, tipo, cliente, rede e responsável, e busca que ignora acento e maiúscula |
| **Fila de Edições** | Vídeos já gravados esperando edição, com etapa, prioridade, prazo e editor, em lista por cliente ou kanban. Itens prontos saem da fila depois de 60 dias |
| **Captações** | Checklist por vídeo com critérios editáveis, cronômetro da gravação, relatório e aprovação do admin. Aprovar cria os conteúdos e manda os vídeos para a fila de edição |
| **Desempenho** | Vídeos prontos por editor e por mês. O admin vê a equipe toda, cada funcionário vê só os próprios números |
| **Notificações e tarefas** | Avisos por pessoa (inclusive de conteúdo atrasado) e tarefas atribuídas pelo admin |
| **Auditoria** | Registro de quem fez o quê, visível só para o admin, guardado por 60 dias |
| **Conta** | Login por e-mail, papéis Admin e Funcionário, recuperação de senha e troca obrigatória no primeiro acesso |

## Telas

![Conteúdos em kanban](docs/prints/conteudos-kanban.png)

![Conteúdos no calendário](docs/prints/conteudos-calendario.png)

![Fila de edições em kanban](docs/prints/fila-kanban.png)

![Clientes](docs/prints/clientes.png)

![Login](docs/prints/login.png)

## Decisões que valem comentar

- **Permissão no servidor, não só na tela.** Admin e Funcionário são aplicados na API, e cada pessoa só enxerga os clientes liberados para ela. Esconder um botão no front nunca é a única barreira.
- **Login mais cuidadoso.** Limite de tentativas, bloqueio temporário de conta, JWT de vida curta com renovação rotativa e lista de bloqueio no logout. Contas novas nascem com senha temporária.
- **O fluxo de captação conecta as áreas.** Aprovar uma captação cria os conteúdos e alimenta a fila de edição, para ninguém precisar redigitar o mesmo tema em três lugares.
- **Rotinas de limpeza.** Comandos de manutenção (`limpar_*`) apagam o que passou do prazo de retenção: lixeira de clientes, fila, notificações, auditoria. Rodam por cron.
- **Auditoria com retenção.** Cada ação relevante gera um registro, e o próprio sistema apaga os antigos.
- **Testes.** São 208 testes no backend, incluindo um arquivo só de segurança (permissões, bloqueio de login, rotação de token).

## Tecnologias

- **Backend:** Django 5.2, Django REST Framework, JWT (simplejwt) e PostgreSQL 16, na pasta [`backend/`](backend)
- **Frontend:** React 18, Vite, React Router 6 e axios, na pasta [`frontend-react/`](frontend-react)
- **Produção:** Docker Compose com Caddy (HTTPS automático), mais scripts de backup e rotinas em [`deploy/`](deploy)

## Rodar com dados de demonstração

Precisa de Docker, Python 3 e Node.js.

```bash
# 1. Banco
docker compose up -d

# 2. Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env          # confira DB_PORT=5433 e DEBUG=True
python manage.py migrate
python manage.py popular_demo # cria a agência fictícia (só roda com DEBUG=True)
python manage.py runserver    # http://localhost:8000

# 3. Frontend (outro terminal)
cd frontend-react
npm install
npm run dev                   # http://localhost:5173
```

Login de demonstração: `marina@lumen.demo` / `demo-lumen-123` (administradora). Também existem `caio@`, `duda@` e `bruno@lumen.demo`, com a mesma senha, como funcionários.

Para uso de verdade, não rode `popular_demo`. Crie o primeiro administrador com `python manage.py criar_admin --email voce@exemplo.com`, que pede a senha no terminal.

### Testes e build

```bash
cd backend && python manage.py test       # cria um banco de teste
cd frontend-react && npm run build
```

## Estrutura

```
backend/            Django: config/ e um app por área
  usuarios/ clientes/ conteudos/ fila_edicao/ captacao/ notificacoes/ auditoria/
frontend-react/src/
  pages/            uma tela por arquivo
  components/       modais, menu, campos de data e hora
  layouts/          casca do site (menu lateral e barra do celular)
  api/client.js     chamadas HTTP (axios, token, paginação)
deploy/             backup e rotinas diárias para a VPS
```

As listas da API vêm paginadas (20 por página), e o front usa `buscarTodos()` quando precisa da lista inteira.

## Produção

Tudo sobe com Docker: banco, backend, site e HTTPS pelo Caddy.

```bash
cp .env.prod.example .env.prod   # domínio, SECRET_KEY, senha do banco e SMTP
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend \
  python manage.py criar_admin --email voce@exemplo.com --temporaria
```

Agende no cron o backup do banco (`deploy/backup.sh`) e as rotinas diárias (`deploy/rotinas.sh`). Em produção (`DEBUG=False`) o sistema exige HTTPS, usa cookies seguros e responde só JSON. Segredos ficam no `.env`, que não é versionado.
