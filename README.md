# EnsinaMath

**Pratique matemática, um desafio por dia.**

EnsinaMath é uma plataforma gratuita de prática de matemática voltada para estudantes do ensino médio e vestibulandos brasileiros. O projeto incentiva a constância nos estudos com desafios curtos, uma interface minimalista e uma experiência sem distrações.

> **Status:** em desenvolvimento (Sprint 04, banco de questões). A interface ainda usa questões autorais fixas em memória. O banco de questões já tem schema, segurança e camada de acesso prontos e testados, mas a integração com a tela do desafio ainda não foi feita. Veja o [roadmap](docs/product/roadmap.md).

## Sumário

1. [Visão geral](#visão-geral)
2. [Funcionalidades](#funcionalidades)
3. [Tecnologias](#tecnologias)
4. [Requisitos](#requisitos)
5. [Início rápido](#início-rápido)
6. [Scripts](#scripts)
7. [Estrutura do projeto](#estrutura-do-projeto)
8. [Banco de dados](#banco-de-dados)
9. [Testes](#testes)
10. [Documentação](#documentação)
11. [Contribuindo](#contribuindo)

## Visão geral

```mermaid
mindmap
  root((EnsinaMath))
    Produto
      Três questões por desafio
        Fácil
        Média
        Difícil
      Correção com resolução comentada
      Acesso sem cadastro
      Temas claro e escuro
    Interface
      Next.js 16 e React 19
      Tailwind CSS 4 e shadcn/ui
      KaTeX para fórmulas
      Lousa interativa
        Caneta e borracha
        Desfazer e refazer
    Banco de dados
      PostgreSQL 17
      Cinco schemas
        question_catalog
        question_editorial
        question_grading
        challenge_admin
        challenge_access
      Ciclo editorial
        Rascunho
        Aprovado ou publicado
        Retirado
      Segurança
        Papéis dedicados
        Funções SECURITY DEFINER
        Data API desabilitada
    Qualidade
      Testes unitários com node test
      pgTAP
      Integração em PostgreSQL descartável
      E2E do desafio e da lousa
    Documentação
      Especificação do produto
      Roadmap
      Arquitetura do banco
```

## Funcionalidades

- Três questões por desafio, organizadas por dificuldade: fácil, média e difícil. No protótipo atual elas são fixas. A renovação diária pelo calendário oficial está planejada para a integração com o banco.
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
| Rodar o banco local e os testes de integração | Windows com **Docker Desktop** (Docker Engine Linux 28 ou superior) no contexto `desktop-linux`, com as portas `54322` (banco local) e `54323` (testes) livres. Os scripts de banco validam a plataforma e recusam outros ambientes. |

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

Esta seção resume o que é preciso para trabalhar no banco. As decisões e os contratos completos estão em [docs/architecture/question-bank.md](docs/architecture/question-bank.md).

### 1. Princípios

| Princípio | Como é aplicado |
|---|---|
| Modelo híbrido | Vínculos (versões, gabaritos, calendário) são relacionais, com chaves estrangeiras. Conteúdos (enunciado, alternativas, resolução, apoio) são arrays ordenados de blocos `jsonb`. |
| Integridade no banco | `CHECK`, FKs compostas e triggers garantem as regras editoriais, inclusive em escritas diretas com credencial administrativa. |
| Imutabilidade após revisão | Versões aprovadas e desafios publicados ficam congelados. Correções geram uma nova versão. |
| Menor privilégio | A aplicação nunca lê tabelas diretamente. Ela só chama duas funções, cada uma com um login próprio. |
| Data oficial única | O dia do desafio segue o fuso `America/Sao_Paulo` e é igual para todos. |

### 2. Schemas

| Schema | Responsabilidade | Tabelas |
|---|---|---|
| `question_catalog` | Identidade e conteúdo das questões | `questions`, `question_versions`, `question_alternatives` |
| `question_editorial` | Procedência, apoio, figuras e duplicatas | `question_sources`, `supporting_texts`, `content_assets`, `question_duplicate_candidates` |
| `question_grading` | Gabarito e resolução (privados) | `question_answers` |
| `challenge_admin` | Calendário oficial | `daily_challenges`, `daily_challenge_items` |
| `challenge_access` | Entrada da aplicação, sem tabelas | Funções `read_today()` e `grade_item()` |

### 3. Modelo de dados

```mermaid
erDiagram
    questions |o--o{ questions : "canonical_question_id"
    questions ||--o{ question_versions : "possui"
    questions ||--o{ question_duplicate_candidates : "par de triagem"
    question_versions ||--o{ question_alternatives : "apresenta"
    question_versions ||--o| question_answers : "tem gabarito"
    question_versions ||--o| question_sources : "documenta"
    supporting_texts |o--o{ question_versions : "apoia"
    daily_challenges ||--o{ daily_challenge_items : "inclui"
    question_versions ||--o{ daily_challenge_items : "fixa a versão"

    questions {
        text id PK
        text canonical_question_id FK "nulo na raiz do grupo"
        text ingest_key UK
        timestamptz created_at
    }
    question_versions {
        uuid id PK
        text question_id FK
        integer version_no "único por questão"
        text difficulty "easy, medium ou hard"
        text subject
        text subtopic
        jsonb statement "blocos de conteúdo"
        uuid supporting_text_id FK
        text status "draft, approved ou withdrawn"
    }
    question_alternatives {
        uuid version_id PK, FK
        text id PK
        smallint position "contígua, de 1 a N"
        jsonb content
    }
    question_answers {
        uuid version_id PK, FK
        text correct_alternative_id FK "alternativa da mesma versão"
        jsonb solution
    }
    question_sources {
        uuid version_id PK, FK
        text kind "authorial ou external"
        text permission_status "unverified, permitted ou denied"
    }
    supporting_texts {
        uuid id PK
        jsonb content
        text permission_status
        timestamptz withdrawn_at
    }
    content_assets {
        uuid id PK
        text visibility "presentation ou solution_only"
        text object_key "imutável"
        bytea sha256
        text permission_status
    }
    question_duplicate_candidates {
        text question_low_id PK, FK
        text question_high_id PK, FK
        text status "pending, same ou distinct"
    }
    daily_challenges {
        uuid id PK
        date challenge_date UK
        text status "draft, published ou withdrawn"
    }
    daily_challenge_items {
        uuid id PK
        uuid challenge_id FK
        uuid version_id FK
        text question_id FK
        text difficulty "uma por dificuldade"
    }
```

`content_assets` não tem FK: as figuras são referenciadas pelo `assetId` dentro dos blocos `jsonb`, e as rotinas de aprovação conferem essa referência.

### 4. Blocos de conteúdo

Todo corpo de conteúdo é um array `jsonb` não vazio. A ordem do array é a ordem de renderização.

| `kind` | Campos | Regra validada na aprovação |
|---|---|---|
| `text` | `text` | Texto não vazio |
| `math` | `latex` | LaTeX não vazio |
| `table` | `headers`, `rows` | Cabeçalho não vazio, todas as células são texto e cada linha tem a largura do cabeçalho |
| `image` | `assetId`, `alt`, `caption?` | Figura existente, não retirada, com permissão verificada e visível no contexto (`solution_only` só na resolução) |

A função `challenge_access.project_content` copia apenas esses campos tipados para a resposta pública e descarta qualquer chave extra. Em imagens, ela acrescenta o objeto `resource` com tipo MIME, dimensões e fonte da figura, lidos de `content_assets`.

### 5. Ciclo de vida

```mermaid
stateDiagram-v2
    direction LR
    state "Versão da questão" as V {
        [*] --> draft
        draft --> approved: approve_version
        draft --> withdrawn: withdraw_version
        approved --> withdrawn: withdraw_version ou revoke_source
        withdrawn --> [*]
    }
    state "Desafio diário" as D {
        [*] --> rascunho
        rascunho --> publicado: publish_challenge
        rascunho --> retirado: withdraw_challenge
        publicado --> retirado: withdraw_challenge ou retirada em cascata
        retirado --> [*]
    }
```

Regras principais:

- **Aprovar** exige revisão matemática registrada, de 2 a 5 alternativas contíguas, gabarito e resolução, procedência com permissão verificada e nenhuma triagem de duplicata pendente no grupo.
- **Publicar** exige exatamente três itens (um por dificuldade), três identidades canônicas distintas e nenhuma repetição da mesma questão canônica num intervalo de 100 dias.
- **Retirar** uma versão, um texto de apoio ou uma figura retira em cascata os desafios publicados que dependem deles.
- Toda escrita editorial adquire a mesma trava (`pg_advisory_xact_lock`) e exige isolamento `READ COMMITTED`.

### 6. Fluxo da aplicação

```mermaid
sequenceDiagram
    participant UI as Next.js (servidor)
    participant R as login ensinamath_read
    participant G as login ensinamath_grading
    participant DB as PostgreSQL

    UI->>R: SELECT challenge_access.read_today()
    R->>DB: eligible_items(data em São Paulo)
    DB-->>UI: JSON com 3 itens, sem gabarito
    UI->>G: SELECT challenge_access.grade_item(item, alternativa)
    G->>DB: confere item elegível e gabarito
    DB-->>UI: correct, correctAlternativeId e resolução
```

Se o desafio do dia não tiver três itens elegíveis, `read_today()` retorna `NULL` em vez de um desafio incompleto.

### 7. Papéis e privilégios

| Papel | Login | Pode |
|---|---|---|
| `ensinamath_read` | sim | Executar somente `challenge_access.read_today()` |
| `ensinamath_grading` | sim | Executar somente `challenge_access.grade_item()` |
| `ensinamath_editor` | sim | Ler o acervo e executar as operações editoriais (aprovar, publicar, retirar, consolidar) |
| `ensinamath_migrator` | sim | Aplicar migrações assumindo `ensinamath_owner` via `SET ROLE` |
| `ensinamath_owner` | não | Dono de schemas, tabelas e rotinas |
| `ensinamath_*_exec` | não | Donos das funções `SECURITY DEFINER`, com grants por coluna |

`PUBLIC`, `anon`, `authenticated` e `service_role` não têm acesso aos schemas, e a Data API do Supabase fica desabilitada. Nenhum papel do produto herda privilégios (`NOINHERIT`) ou ignora RLS. Os logins de runtime e o editor não podem desativar triggers nem alterar `session_replication_role`. Já `ensinamath_owner`, como dono das tabelas, pode desativar triggers, e por isso o migrador só o assume dentro de migrações revisadas.

### 8. Migrações

| Arquivo | Conteúdo |
|---|---|
| `20261130150000_question_catalog` | Schemas de catálogo e editorial, tabelas e constraints |
| `20261130150100_question_grading_and_calendar` | Gabarito e calendário, FKs compostas |
| `20261130150200_editorial_integrity` | Trava comum, validadores e operações editoriais |
| `20261130150300_editorial_calendar` | Publicação, consolidação de duplicatas e triggers de proteção |
| `20261130150400_question_bank_audit` | Datas finitas, chave de figura imutável e janela de repetição corrigida |
| `20261130150500_question_bank_ownership` | Transfere a propriedade para `ensinamath_owner` (aplicada pelo administrador) |
| `20261130150600_question_bank_operational_access` | Grants, funções `SECURITY DEFINER` e `challenge_access` |
| `20261130150700_question_bank_table_projection` | Projeção pública de tabelas compatível com o renderizador |
| `20261201120000_question_bank_pending_duplicate_index` | Índice parcial para triagens pendentes |
| `20261201120100_question_bank_table_validation` | Validação editorial de tabelas alinhada à projeção |

**Como criar uma migração**

1. Crie um arquivo novo em `supabase/migrations/` no padrão `AAAAMMDDHHMMSS_nome_em_snake_case.sql`. Nunca edite uma migração já aplicada.
2. Depois da migração de ownership, as migrações rodam como `ensinamath_migrator`. Comece com `SET LOCAL ROLE ensinamath_owner;` e termine com `RESET ROLE;`.
3. Revogue `EXECUTE` de funções novas para `PUBLIC` e conceda só aos papéis necessários.
4. Atualize as suítes pgTAP (`supabase/tests/`) e as verificações de inventário em `scripts/db-integration/`, que comparam objetos, definições e privilégios de forma exata.
5. Rode `npm run test:db`.

**Provisionar um banco novo**

1. Use um banco dedicado e feche os privilégios padrão de `PUBLIC` antes de tudo. O script de provisionamento recusa um banco em que `PUBLIC` ainda tem `TEMP` ou `CREATE`:

   ```sql
   REVOKE ALL ON DATABASE <banco> FROM PUBLIC;
   REVOKE ALL ON SCHEMA public FROM PUBLIC;
   ```

2. Como administrador, execute `supabase/provision-question-bank-roles.sql`. Ele cria os papéis e concede `CONNECT` só aos quatro logins.
3. Defina as senhas dos quatro logins.
4. Aplique as migrações até a de ownership com o administrador.
5. Aplique as demais com `ensinamath_migrator`.

A suíte `npm run test:db` executa exatamente essa sequência.

Os detalhes estão na [seção de acesso operacional](docs/architecture/question-bank.md#acesso-operacional-44b2).

### 9. Variáveis de ambiente

A aplicação só lê as duas URLs de runtime. Coloque-as em `.env.local` (veja `.env.example`). Nunca versione credenciais: o `.gitignore` ignora todos os arquivos `.env*` exceto o exemplo.

| Variável | Quem usa |
|---|---|
| `DATABASE_READ_URL` | Aplicação (leitura). Formato: `postgresql://ensinamath_read:<senha>@127.0.0.1:54322/postgres` |
| `DATABASE_GRADING_URL` | Aplicação (correção). Mesmo formato, com `ensinamath_grading` e senha diferente da leitura |
| `DATABASE_MIGRATION_URL` | Só quem aplica migrações manualmente com a Supabase CLI (`supabase db push --remote=<url>`). Nenhum script npm a lê. Não deixe no ambiente da aplicação. |
| `TEST_DATABASE_*` | Reservadas. `npm run test:db` remove as variáveis `DATABASE_*`, `TEST_DATABASE_*`, `PG*` e `SUPABASE_*` e gera credenciais descartáveis próprias. |

A aplicação recusa URLs com parâmetros (`?sslmode=...`), com destino diferente de `127.0.0.1:54322/postgres` ou com papel diferente do esperado. Codifique caracteres reservados da senha com `encodeURIComponent`.

## Testes

```bash
npm test          # unitários, sem dependências externas
npm run lint
npm run test:db   # integração com PostgreSQL descartável (Windows + Docker Desktop)
```

| Camada | Onde | O que cobre |
|---|---|---|
| Unitários | `tests/` | Correção, contratos, conteúdo, matemática, lousa, configuração do banco |
| pgTAP | `supabase/tests/` | Estrutura, constraints, índices, regras editoriais e auditoria |
| Integração | `scripts/db-integration/` | Migrações limpas e de upgrade, privilégios efetivos, driver, concorrência editorial e acesso operacional |
| E2E | `scripts/*-e2e.mjs` | Fluxo do desafio e da lousa no navegador |

`npm run test:db` cria um contêiner, uma rede e um volume isolados, confere a identidade do cluster antes de cada etapa e remove os recursos ao final, mesmo em caso de falha.

## Documentação

- [Especificação do produto](docs/product/specification.md)
- [Roadmap](docs/product/roadmap.md)
- [Arquitetura do banco de questões](docs/architecture/question-bank.md)

## Contribuindo

1. Crie uma branch a partir de `main`.
2. Mantenha os testes passando: `npm test`, `npm run lint` e, se mexer no banco, `npm run test:db`.
3. Abra um pull request descrevendo a mudança e como ela foi verificada.
