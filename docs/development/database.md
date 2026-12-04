# PostgreSQL local e migrações

Este guia cobre a operação do banco. Para o modelo, os estados editoriais e
os papéis, consulte a [arquitetura do banco de questões](../architecture/question-bank.md).

## Preparar o Docker

Use Windows com Docker Desktop, Engine Linux 28 ou superior e o contexto local
`desktop-linux`. O Docker Compose sobe apenas o PostgreSQL 17. Os scripts usam
`--pull never`. Antes da primeira execução, baixe a imagem fixada por digest
em [`compose.postgres.json`](../../compose.postgres.json):

```bash
docker pull public.ecr.aws/supabase/postgres:17.12.0.002@sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92
```

A Supabase CLI 3.4.0 é instalada por `npm ci` e fica reservada aos fluxos
compatíveis de migração e teste.

## Iniciar, verificar e parar

```bash
npm run db:start
npm run db:status
npm run db:stop
```

O banco de desenvolvimento é publicado somente em `127.0.0.1:54322`. A porta
`54323` é reservada ao [banco descartável dos testes](testing.md#integração-postgresql),
também em loopback. Não altere a publicação para `0.0.0.0` ou outro endereço
acessível pela rede.

**Neste projeto, é proibido executar `supabase start` e `supabase db start`.**
Esses comandos omitem o endereço de publicação e podem expor o PostgreSQL
na rede. Use os comandos npm acima para o banco de desenvolvimento.
Para testar o Auth e o progresso remoto, use o
[ensaio dedicado de contas](accounts.md#ensaio-local).

O `db:start` confere a imagem, a rede, o volume e o endereço publicado antes de
iniciar o contêiner. Depois verifica a escuta no Windows, o healthcheck e a
conexão autenticada. O `db:status` inspeciona a instância em execução.
O `db:stop` para o contêiner e preserva o volume `ensinamath-pg-dev-data`.
O volume antigo da CLI, `supabase_db_ensinamath-local`, permanece separado.

Na primeira partida, o script gera `supabase/.env.postgres.local` com
`ENSINAMATH_POSTGRES_PASSWORD`. Preserve esse arquivo junto ao volume
correspondente em cópias de segurança e restaurações. Parar o banco não
exige apagar nem recriar a credencial. Mantenha o arquivo fora do Git e
a senha administrativa fora dos logs e da configuração do Next.js.

## Configuração privada

O [`.env.example`](../../.env.example) documenta as variáveis sem incluir senhas.
Configure as URLs em `.env.local` para executar o desafio diário com os papéis
provisionados. Com configuração incompleta, a página informa indisponibilidade
temporária. Se o banco responder que não há publicação elegível na data de
Brasília, a página informa que não há desafio disponível para hoje.

| Variável | Uso |
|---|---|
| `DATABASE_READ_URL` | Leitura no servidor, com o login `ensinamath_read`. |
| `DATABASE_GRADING_URL` | Correção no servidor, com o login `ensinamath_grading` e senha distinta da leitura. |
| `DATABASE_MIGRATION_URL` | Referência para quem aplica migrações manualmente. Mantenha a credencial só no processo de migração. |

No modo local, as URLs de leitura e correção aceitam `postgres` ou `postgresql`, com usuário e
senha explícitos e destino exato `127.0.0.1:54322/postgres`, sem parâmetros ou
fragmentos. Codifique caracteres reservados da senha com `encodeURIComponent`.
O executor do [ensaio do frontend](calendar.md#ensaio-do-frontend)
injeta as duas credenciais e o identificador efêmero do banco em `54323` apenas
no processo Next.js do teste. A configuração exige o destino descartável exato
para ambas as URLs quando esse identificador é informado.
O destino local usa `ssl: false` em loopback. Para um destino hospedado,
consulte o [procedimento de publicação](release.md) e os
[requisitos de conexão e auditoria](../architecture/question-bank.md#auditoria-integrada-de-segurança-44b3).

## Provisionamento e migrações

Use um banco dedicado e siga o [provisionamento e ownership](../architecture/question-bank.md#provisionamento-e-ownership-44b1).
O fluxo fecha os privilégios padrão de `PUBLIC` no banco e no schema `public`,
cria os papéis com [`provision-question-bank-roles.sql`](../../supabase/provision-question-bank-roles.sql)
e atribui as senhas dos quatro logins. O administrador aplica as seis
migrações até a transferência de propriedade. Aplique as migrações de
catálogo seguintes até `20261202120700` como `ensinamath_migrator`.

No ambiente descartável, o [provisionamento da ingestão](../../supabase/provision-question-ingestion-roles.sql)
cria os dois papéis dedicados antes de `20261201120400`. O executor de testes
é responsável por atribuir a senha efêmera ao login de importação.
[Infraestrutura de ingestão](ingestion.md)

Leia o plano antes de aplicar migrações, usando um destino explícito e conferido.
Para adicionar uma migração, crie um arquivo novo em
[`supabase/migrations/`](../../supabase/migrations/) no padrão
`AAAAMMDDHHMMSS_nome_em_snake_case.sql`. Preserve migrações já aplicadas.
No fluxo após ownership, assuma `ensinamath_owner` com `SET LOCAL ROLE` e
encerre com `RESET ROLE` antes do registro no histórico. Para rotinas novas,
confira a ausência de `EXECUTE` para `PUBLIC` e conceda só o acesso necessário.
Atualize as verificações de catálogo, privilégios e [testes](testing.md)
atingidos pela mudança.

Para um banco com versões sem classificação principal, faça o
[preenchimento excepcional por UUID](../editorial/mathematical-taxonomy.md#transição-excepcional)
entre a estrutura e a ativação da taxonomia.

### Ordem das migrações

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
| `20261201120200_question_taxonomy_structure` | Catálogo e vínculos da taxonomia |
| `20261201120300_activate_question_taxonomy` | Carga do vocabulário e classificação principal obrigatória |
| `20261201120400_question_ingestion` | Escrita restrita e idempotente de rascunhos pela operação de ingestão |
| `20261202120500_question_math_review_methods` | Modalidades de revisão matemática na validação, aprovação e ingestão de versões |
| `20261202120600_daily_calendar_planning` | Inventário, planejamento e reservas editoriais |
| `20261202120700_challenge_subject_projection` | ID curricular estável na projeção diária |
| `20261203120000_study_answers` | Progresso por conta e item, com RLS e vínculo a `auth.users` |
| `20261204120000_question_taxonomy_v11` | Doze subassuntos adicionais e preservação do vocabulário histórico |
| `20261204120100_item_editorial_rectifications` | Revisões de classificação e resolução com histórico e vigência por item |
| `20261204120200_project_item_rectifications` | Projeção das retificações na leitura, na correção e no assunto registrado |

A migração `20261203120000_study_answers` exige o administrador do banco
integrado ao Supabase Auth. As posteriores seguem o fluxo de `ensinamath_migrator`.
O ambiente local persistente usa apenas o catálogo. O
[ensaio de contas](accounts.md#ensaio-local) aplica a sequência completa em um
ambiente descartável com Auth.
