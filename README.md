# EnsinaMath

**Pratique matemática, um desafio por dia.**

EnsinaMath é uma plataforma gratuita de prática de matemática voltada para estudantes do ensino médio e vestibulandos brasileiros. O projeto incentiva a constância nos estudos com desafios curtos, uma interface minimalista e uma experiência sem distrações.

> **Status:** em desenvolvimento (Sprint 04 — banco de questões). A interface ainda usa questões autorais fixas em memória. O banco de questões já tem schema, segurança e camada de acesso prontos e testados, mas a integração com a tela do desafio ainda não foi feita. Veja o [roadmap](docs/product/roadmap.md).

## Sumário

- [Funcionalidades](#funcionalidades)
- [Tecnologias](#tecnologias)
- [Requisitos](#requisitos)
- [Início rápido](#início-rápido)
- [Scripts](#scripts)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Banco de dados](#banco-de-dados)
- [Testes](#testes)
- [Documentação](#documentação)
- [Contribuindo](#contribuindo)

## Funcionalidades

- Três questões por dia, organizadas por dificuldade: fácil, média e difícil.
- Correção imediata com resolução comentada.
- Lousa digital interativa para rascunhos, com caneta, borracha, desfazer e refazer.
- Renderização de fórmulas com KaTeX, tabelas e figuras.
- Interface responsiva com temas claro e escuro.
- Acesso sem cadastro.

## Tecnologias

| Camada | Ferramentas |
|---|---|
| Interface | [Next.js 16](https://nextjs.org/) (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui, lucide-react |
| Matemática | [KaTeX](https://katex.org/) |
| Banco de dados | PostgreSQL 17 (imagem Supabase), [`pg`](https://node-postgres.com/), Supabase CLI para migrações |
| Testes | `node:test`, [pgTAP](https://pgtap.org/), scripts E2E em Node |

## Requisitos

| Para | Você precisa de |
|---|---|
| Rodar a interface | Node.js **26.x** (definido em `engines` no `package.json`) e npm |
| Rodar o banco local e os testes de integração | Windows com **Docker Desktop** (Docker Engine Linux 28 ou superior) no contexto `desktop-linux` e as portas `54322` (banco local) e `54323` (testes) livres. Os scripts de banco validam a plataforma e recusam outros ambientes. |

Os scripts nunca baixam imagens (`--pull never`). Antes do primeiro uso, baixe a imagem fixada por digest:

```bash
docker pull public.ecr.aws/supabase/postgres:17.12.0.002@sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92
```

## Início rápido

A interface funciona sem banco de dados, porque o protótipo usa as questões de `src/features/daily-challenge/sample-questions.ts`.

```bash
git clone https://github.com/Kuhora/Ensinamath.git
cd Ensinamath
npm ci
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000). Para escolher a dificuldade, use `?difficulty=easy`, `medium` ou `hard`.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento do Next.js |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm run lint` | ESLint |
| `npm test` | Testes unitários (`node --test`, pasta `tests/`) |
| `npm run db:start` | Sobe o PostgreSQL local em `127.0.0.1:54322` via Docker Compose e gera a credencial em `supabase/.env.postgres.local` |
| `npm run db:status` | Verifica contêiner, rede e porta do banco local |
| `npm run db:stop` | Para o banco local |
| `npm run test:db` | Suíte de integração completa em um PostgreSQL descartável (porta `54323`): migrações, pgTAP, privilégios, driver, concorrência e acesso operacional. Remove tudo ao final. |

## Estrutura do projeto

```text
.
├── docs/
│   ├── architecture/question-bank.md   # Arquitetura e decisões do banco de questões
│   └── product/                        # Especificação e roadmap
├── public/content/figures/             # Figuras usadas nas questões
├── scripts/
│   ├── check-local-db-network.mjs      # db:start / db:status / db:stop
│   ├── db-integration/                 # Suíte de integração (npm run test:db)
│   ├── daily-challenge-e2e.mjs         # E2E do fluxo do desafio
│   └── whiteboard-e2e.mjs              # E2E da lousa
├── src/
│   ├── app/                            # Rotas do Next.js (App Router)
│   ├── components/                     # Conteúdo, matemática e shell da aplicação
│   ├── features/
│   │   ├── daily-challenge/            # Desafio diário, correção e acesso aos dados
│   │   └── whiteboard/                 # Lousa interativa
│   └── lib/database/                   # Configuração, pools e transações PostgreSQL
├── supabase/
│   ├── migrations/                     # Migrações versionadas (aplicadas em ordem)
│   ├── tests/                          # Suítes pgTAP
│   └── provision-question-bank-roles.sql
├── tests/                              # Testes unitários
└── compose.postgres.json               # PostgreSQL local para desenvolvimento
```

## Banco de dados

A arquitetura completa está em [docs/architecture/question-bank.md](docs/architecture/question-bank.md). Esta seção é um resumo para quem vai mexer no banco.

### Modelo

Dez tabelas, separadas em schemas por responsabilidade:

| Schema | Conteúdo |
|---|---|
| `question_catalog` | Questões, versões e alternativas |
| `question_editorial` | Procedência, textos de apoio, figuras e triagem de duplicatas |
| `question_grading` | Gabaritos e resoluções (privados) |
| `challenge_admin` | Calendário oficial e itens de cada dia |
| `challenge_access` | Funções públicas da aplicação: `read_today()` e `grade_item()` |

Os conteúdos (enunciado, alternativas, resolução) ficam em arrays ordenados de blocos `jsonb` (`text`, `math`, `table`, `image`). Os vínculos (versões, gabaritos, calendário) são relacionais, com chaves estrangeiras. O dia oficial segue o fuso `America/Sao_Paulo`.

### Integridade e segurança

- Versões e desafios seguem o ciclo `draft → approved/published → withdrawn`. Depois de aprovados, ficam congelados, e triggers bloqueiam alterações, exclusões e `TRUNCATE`.
- Toda escrita editorial passa por uma trava consultiva comum (`pg_advisory_xact_lock`) e exige `READ COMMITTED`.
- A Data API do Supabase fica desabilitada. `PUBLIC`, `anon`, `authenticated` e `service_role` não têm acesso aos schemas.
- Cada finalidade usa um papel dedicado sem herança de privilégios:

| Papel | Uso |
|---|---|
| `ensinamath_migrator` | Aplica migrações, assumindo `ensinamath_owner` via `SET ROLE` |
| `ensinamath_editor` | Operações editoriais pelas funções autorizadas |
| `ensinamath_read` | Runtime: só executa `challenge_access.read_today()` |
| `ensinamath_grading` | Runtime: só executa `challenge_access.grade_item()` |
| `ensinamath_owner`, `*_exec` | Papéis `NOLOGIN` donos dos objetos e das funções `SECURITY DEFINER` |

### Variáveis de ambiente

A aplicação só lê as duas URLs de runtime. Coloque-as em `.env.local` (veja `.env.example`). **Nunca versione credenciais**: o `.gitignore` ignora todos os arquivos `.env*` exceto o exemplo.

| Variável | Quem usa |
|---|---|
| `DATABASE_READ_URL` | Aplicação (leitura). Formato: `postgresql://ensinamath_read:<senha>@127.0.0.1:54322/postgres` |
| `DATABASE_GRADING_URL` | Aplicação (correção). Mesmo formato, com `ensinamath_grading` e **senha diferente** da leitura |
| `DATABASE_MIGRATION_URL` | Só quem aplica migrações manualmente com a Supabase CLI (`--db-url`). Nenhum script npm a lê. Não deixe no ambiente da aplicação. |
| `TEST_DATABASE_*` | Reservadas. `npm run test:db` remove todas as variáveis `DATABASE_*`, `TEST_DATABASE_*`, `PG*` e `SUPABASE_*` e gera credenciais descartáveis próprias. |

A aplicação recusa URLs com parâmetros (`?sslmode=...`), destino diferente de `127.0.0.1:54322/postgres` ou papel diferente do esperado. Codifique caracteres reservados da senha com `encodeURIComponent`.

### Fluxo para criar uma migração

1. Crie um arquivo novo em `supabase/migrations/` com o padrão `AAAAMMDDHHMMSS_nome_em_snake_case.sql`. **Nunca edite uma migração já aplicada.**
2. Migrações posteriores à de ownership rodam como `ensinamath_migrator`. Comece com `SET LOCAL ROLE ensinamath_owner;` e termine com `RESET ROLE;`.
3. Revogue `EXECUTE` de funções novas para `PUBLIC` e conceda só aos papéis necessários.
4. Atualize as suítes pgTAP (`supabase/tests/`) e as verificações de inventário em `scripts/db-integration/`, que comparam objetos, definições e privilégios de forma exata.
5. Rode `npm run test:db`.

Provisionamento de um banco novo: execute `supabase/provision-question-bank-roles.sql` como administrador, defina as senhas dos logins e aplique as migrações. A migração de ownership deve ser aplicada pelo administrador. Os detalhes estão na [seção de acesso operacional](docs/architecture/question-bank.md#acesso-operacional-44b2).

## Testes

```bash
npm test          # unitários, sem dependências externas
npm run lint
npm run test:db   # integração com PostgreSQL descartável (Windows + Docker Desktop)
```

`npm run test:db` cria um contêiner, uma rede e um volume isolados, confere a identidade do cluster antes de cada etapa e remove os recursos ao final, mesmo em caso de falha.

## Documentação

- [Especificação do produto](docs/product/specification.md)
- [Roadmap](docs/product/roadmap.md)
- [Arquitetura do banco de questões](docs/architecture/question-bank.md)

## Contribuindo

1. Crie uma branch a partir de `main`.
2. Mantenha os testes passando (`npm test`, `npm run lint` e, se mexer no banco, `npm run test:db`).
3. Abra um pull request descrevendo a mudança e como ela foi verificada.
