# Preparação para publicação

O RoadMath usa Next.js e Node.js para entregar o desafio dinâmico. O lançamento depende da preparação abaixo e da autorização do proprietário. O PostgreSQL local permanece como fonte editorial privada.

## Dependências de infraestrutura

| Dependência | Condição para publicação |
|---|---|
| PostgreSQL hospedado | O [runtime](../../src/lib/database/config.ts) aceita o Supavisor compartilhado em modo transação com TLS e validação de cadeia e hostname. Faça o primeiro ensaio com os dois logins reais em uma prévia protegida. [Modos de conexão do Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Verificação TLS](https://supabase.com/docs/guides/database/psql) |
| Provisionamento | As 20 migrações foram ensaiadas no PostgreSQL 17 local com um provisionador sem superusuário. Confirme no projeto hospedado se o papel administrativo pode executar as concessões temporárias e se possui os acessos ao schema Auth. [Restrições do Supabase gerenciado](https://supabase.com/docs/guides/database/postgres/roles-superuser) |
| Figura E101 | O [resolvedor](../../src/components/content/content-image-assets.ts) usa um bucket privado, um token de leitura por objeto e o SHA-256 autorizado. O ensaio local usa o Storage real. Prepare o objeto e o token no destino antes de publicar a composição que inclui a figura. [Downloads privados no Storage](https://supabase.com/docs/guides/storage/serving/downloads) |
| Contas | Mantenha desabilitadas no lançamento. Uma eventual ativação exige configurar Auth, Data API e SMTP no ambiente definitivo e revisar o [aviso de privacidade](privacy.md). |

Para o runtime, use o host do **Transaction pooler** mostrado no painel de conexão do projeto, na porta `6543`. A aplicação usa consultas parametrizadas sem nomes de prepared statements e mantém um limite de uma conexão de leitura e uma de correção por processo no modo Supabase. Esse teto é por instância, então verifique a concorrência agregada na Vercel. Para migração, transferência e operação editorial, use uma sessão direta ou o pooler compartilhado em modo sessão, com credenciais separadas, TLS `verify-full` e a CA do projeto. Verifique a disponibilidade de IPv6 se escolher a conexão direta. [Modos de conexão do Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres)

O ensaio `npm run test:db -- --tls-rehearsal` usa PostgreSQL descartável e certificados locais gerados com OpenSSL. Ele verifica os dois logins e recusa CA desconhecida, hostname divergente e servidor sem TLS. O Supavisor hospedado e a Vercel ainda exigem teste no destino.

## Variáveis e ambientes

A origem pública de produção é [https://roadmath.vercel.app](https://roadmath.vercel.app/). Preserve os identificadores operacionais existentes, incluindo os papéis `ensinamath_*` e o bucket já configurado. O progresso salvo no navegador fica associado à origem em que foi registrado.

Configure a Vercel com o preset Next.js, o Node definido em `package.json` e `npm ci` para a instalação. Separe produção, prévias e testes, inclusive bancos e chaves. Uma prévia acessível por URL precisa de proteção de acesso quando usar dados privados. [Versões do Node.js](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Proteção de deploys](https://vercel.com/docs/deployment-protection)

| Variável | Uso |
|---|---|
| `DATABASE_RUNTIME`, `SUPABASE_DB_PROJECT_REF`, `DATABASE_TLS_CA_PEM` | Use `supabase` na Vercel, a referência de 20 caracteres do projeto e o conteúdo PEM da CA obtida nas configurações do banco. Preserve as quebras de linha do PEM. Para desenvolvimento use `local`. |
| `DATABASE_READ_URL`, `DATABASE_GRADING_URL` | Use `postgresql://ensinamath_read.<ref>:<senha-codificada>@<host-do-pooler>:6543/postgres` e a URL equivalente de `ensinamath_grading`. Use o mesmo host e senhas distintas. Codifique caracteres reservados e omita parâmetros e fragmentos. |
| `DAILY_CHALLENGE_ASSET_HASHES` | Mapa privado de UUID para SHA-256 em hexadecimal. O modo local continua usando `DAILY_CHALLENGE_ASSET_DIR` absoluto. |
| `DAILY_CHALLENGE_STORAGE_URL`, `DAILY_CHALLENGE_STORAGE_BUCKET`, `DAILY_CHALLENGE_STORAGE_TOKENS` | Origem HTTPS da API Supabase, nome do bucket privado e mapa JSON de UUID para o parâmetro `token` de uma URL de leitura assinada. Preencha o conjunto e deixe o diretório local vazio na Vercel. |
| `ACCOUNTS_ENABLED` | Use `0` enquanto o lançamento das contas não estiver autorizado. Use `1` para habilitar as rotas atendidas pelo aplicativo após configurar Auth e SMTP. |
| `ACCOUNT_SITE_URL`, `SUPABASE_AUTH_URL`, `SUPABASE_AUTH_KEY` | Se houver contas, use `https://roadmath.vercel.app` como `ACCOUNT_SITE_URL` em produção. Use a origem HTTPS da API Supabase sem barra final e a chave publicável do mesmo projeto do banco. |
| `SUPABASE_AUTH_ADMIN_KEY`, `ACCOUNT_PROGRESS_SECRET` | Só no servidor. A primeira autoriza a exclusão reautenticada da conta. A segunda assina a fila de correção e deve ter 32 bytes em hexadecimal. Planejar a rotação em função dos comprovantes ainda pendentes. |
| `SITE_INDEXABLE` | Manter desativada em testes, prévias e até a autorização de divulgação. Após a aprovação, usar `1` no ambiente Production e conferir o cabeçalho `X-Robots-Tag`. As rotas privadas e de autenticação continuam fora da indexação. |

Use [`.env.example`](../../.env.example) como referência. Mantenha `DATABASE_MIGRATION_URL`, credenciais editoriais e de ingestão e variáveis de teste fora do runtime público. Os segredos de banco e Auth ficam sem o prefixo `NEXT_PUBLIC_`. [Variáveis de ambiente do Next.js](https://nextjs.org/docs/app/guides/environment-variables) · [Variáveis da Vercel](https://vercel.com/docs/environment-variables)

## Preparar o banco

1. Confirme a referência do projeto, o destino e o backup. Use `psql -X -v ON_ERROR_STOP=1` com `PGSSLMODE=verify-full`, `PGSSLROOTCERT` apontando para a CA e credenciais em arquivo protegido de serviço/senhas ou injetadas pela operação. Confira `\conninfo` e `SELECT current_database(), current_user, session_user`. Preserve os papéis de plataforma e confira a [matriz de privilégios](../architecture/question-bank.md#provisionamento-e-ownership-44b1).
2. Ensaie primeiro com `node scripts/db-integration/managed.mjs`. No destino hospedado, confirme PostgreSQL 17, `CREATEROLE`, autoridade sobre o banco e o schema `public`, e a existência de `anon`, `authenticated`, `service_role`, `auth.users` e `auth.uid()`. As migrações usam `gen_random_uuid()` do PostgreSQL e não instalam extensões. Os scripts mantêm associação administrativa sem `SET` ou `INHERIT` do PostgreSQL 17 e rejeitam associações mais amplas.
3. No destino limpo, prepare o ledger `supabase_migrations.schema_migrations` com colunas `version text PRIMARY KEY, name text, statements text[]`. Execute [provisionamento do catálogo](../../supabase/provision-question-bank-roles.sql) e [provisionamento da ingestão](../../supabase/provision-question-ingestion-roles.sql) antes da transferência de propriedade. Configure senhas por papel com `\password`. O mesmo administrador que cria os schemas aplica as cinco primeiras migrações. Use uma transação por arquivo e registre a versão e o nome no ledger dentro da mesma transação. Em destino existente, reconcilie o ledger antes de aplicar só o que falta.
4. Para a sexta migração, use o administrador e siga a transação de transferência abaixo. A migração altera propriedade de schemas, tabelas e rotinas. Os grants temporários permitem a transferência e a troca de papel sem conceder superusuário.
5. Aplique as versões 7 a 16 em ordem com `ensinamath_migrator`. Preserve seus `SET ROLE` restritos aos executores. Para a versão 17, o administrador com autoridade sobre `public` precisa de `USAGE` em `auth` e `REFERENCES (id)` sobre `auth.users`. Se não forem nativos no projeto, peça ao proprietário do objeto ou ao provedor que os conceda. A política também precisa resolver `auth.uid()` para o papel `authenticated`. Na transação da 17, conceda temporariamente `ensinamath_owner` ao administrador com as mesmas opções de `SET` e `INHERIT` do exemplo e revogue essa associação antes do commit. Registre a versão no ledger. Revogue `REFERENCES` concedido especificamente para a operação após criar a FK.
6. Depois da migração de progresso, aplique as três migrações da revisão editorial v1.1 com `ensinamath_migrator`. As migrações carregam o vocabulário e instalam o mecanismo editorial. A aplicação dos lotes privados requer autorização própria.
7. Confira as 20 entradas e a matriz de acesso no ambiente hospedado antes de carregar o acervo. Pare se o administrador não puder fazer a transferência ou não tiver a permissão de referência ao Auth. O ensaio local não comprova os privilégios do projeto hospedado.

```sql
BEGIN;
GRANT ensinamath_owner, ensinamath_editor_exec, ensinamath_read_exec,
  ensinamath_grading_exec, ensinamath_migrator TO CURRENT_USER
  WITH SET TRUE, INHERIT TRUE, ADMIN FALSE;
SELECT format('GRANT CREATE ON DATABASE %I TO ensinamath_owner', current_database()) \gexec
\i supabase/migrations/20261130150500_question_bank_ownership.sql
INSERT INTO supabase_migrations.schema_migrations (version, name)
  VALUES ('20261130150500', 'question_bank_ownership');
SELECT format('REVOKE CREATE ON DATABASE %I FROM ensinamath_owner', current_database()) \gexec
REVOKE ensinamath_owner, ensinamath_editor_exec, ensinamath_read_exec,
  ensinamath_grading_exec, ensinamath_migrator FROM CURRENT_USER GRANTED BY CURRENT_USER;
COMMIT;
```

## Transferir e conferir o catálogo

1. Exporte somente as tabelas na ordem do [restaurador existente](../../scripts/db-integration/calendar.mjs#L141). Use `REPEATABLE READ READ ONLY`, JSON com o objeto `tables` e ordenação estável nas agregações. Inclua identidades, alternativas, gabaritos, fontes, permissões e dependências já aprovadas. O acervo inicial tem 300 versões aprovadas. Mantenha o arquivo e seu SHA-256 fora do repositório, com acesso restrito. Evite exportar banco físico, credenciais, contas, respostas ou agenda.
2. Ensaie com `npm run test:db -- --frontend-rehearsal <cópia-privada.json>` e com o ensaio Storage abaixo. No destino vazio e autorizado, reutilize `restoreCalendarCatalog(client, snapshot.tables)` em um processo privado conectado via TLS verificado com o administrador de operação e `SET ROLE ensinamath_owner` após concessão temporária. Passe um cliente PostgreSQL dedicado e já conectado ao importador. A rotina carrega as linhas em uma transação, reinsere as versões como rascunho, usa as funções normais de aprovação, exige 300 raízes elegíveis e compara as linhas tipadas de todas as tabelas com a cópia. Revogue a associação temporária ao concluir. O runner de ensaio continua limitado ao cluster descartável.
3. Compare os IDs, a contagem de 100 versões por dificuldade, as FKs e as 300 raízes canônicas. Compare hashes canônicos dos corpos, alternativas, gabaritos e vínculos com a cópia de origem. A comparação deve ocorrer em processo privado e publicar apenas contagens ou falhas, sem imprimir o conteúdo. Confirme que `challenge_admin.daily_challenges` segue vazio antes de reservar o calendário.

Para um catálogo que contém exclusivamente o acervo aprovado, este roteiro gera o JSON no formato do restaurador. Execute com `psql -X -qAt -v ON_ERROR_STOP=1 -f <exportação.sql> -o <arquivo-privado.json>`, num diretório protegido. Use o mesmo roteiro no destino para comparar os SHA-256 com `Get-FileHash -Algorithm SHA256` ou `sha256sum`. Verifique em separado o catálogo curricular aplicado pelas migrações e a ausência de agenda.

```sql
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SELECT format('SELECT jsonb_build_object(''tables'', jsonb_build_object(%s))',
  string_agg(format(
    '%L,(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text COLLATE "C"), ''[]''::jsonb) FROM %s t)',
    tabela, tabela
  ), ',' ORDER BY tabela))
FROM unnest(ARRAY[
  'question_catalog.questions', 'question_editorial.content_assets',
  'question_editorial.supporting_texts', 'question_catalog.question_versions',
  'question_catalog.question_alternatives', 'question_grading.question_answers',
  'question_editorial.question_sources', 'question_editorial.question_version_secondary_topics',
  'question_editorial.question_duplicate_candidates'
]) AS tabelas(tabela)
\gexec
COMMIT;
```

## Preparar a figura autorizada de E101

- Crie um bucket **privado**, com limite de 1 MiB e MIME autorizado. Com credencial de operação fora da Vercel, envie E101 como `<uuid-do-recurso>.png`. Compare SHA-256, MIME e dimensões com o registro editorial. Gere uma URL assinada de leitura daquele objeto, extraia apenas seu parâmetro `token` e configure o mapa privado do runtime. Registre a expiração e substitua o token antes que expire. Mantenha o original e seu hash em backup privado.
- Mantenha a proteção de acesso na projeção SQL. O servidor busca apenas as figuras liberadas pela leitura do dia ou pela correção, valida formato, tamanho e SHA-256 e devolve somente os bytes verificados. Mantenha tokens, URLs assinadas e chaves administrativas fora do navegador e dos logs. Valide o acesso direto negado, a abertura da figura, o erro quando o objeto falta e a rejeição de bytes adulterados. Para ensaiar com o Storage local, baixe a imagem pública `supabase/storage-api:v1.98.7`, configure `DAILY_CHALLENGE_ASSET_DIR` com o diretório privado de E101, faça o build e rode `node scripts/account-integration/run.mjs --storage-rehearsal <cópia-privada.json>`. Se houver outra figura com o mesmo tipo e visibilidade, configure `E2E_E101_ASSET_ID`. [Buckets privados do Supabase](https://supabase.com/docs/guides/storage/buckets/fundamentals)
- Guarde a figura, manifestos e cópias do catálogo fora de `public/`, do Git e dos artefatos de deploy. Confira as regras de `.vercelignore` e use um checkout limpo para preparar o pacote. Inclua na inspeção diretórios de ensaio `.account-test-*`, backups, credenciais, `.ingestion` e o conteúdo dos manifests de arquivos gerados.

## Configurar contas e e-mails

Se a liberação das contas for autorizada, habilite login por e-mail e senha com confirmação. Configure a Site URL com a origem HTTPS escolhida e limite os redirecionamentos às origens do ambiente. Use os modelos de confirmação e recuperação com `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` e `type=recovery`, conforme o [guia de contas](accounts.md#configuração). Configure SMTP transacional para destinatários públicos e valide remetente, entrega e recuperação. Avalie filtros de e-mail que visitam links automaticamente e podem consumir tokens de uso único. Omita a query string do callback nos logs. [SMTP do Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp) · [URLs de redirecionamento](https://supabase.com/docs/guides/auth/redirect-urls)

Com `ACCOUNTS_ENABLED=0`, a aplicação bloqueia cadastro, login, callbacks e sincronização. A flag controla o Next.js. Para desativar também o acesso direto a um projeto hospedado já utilizado, desabilite o cadastro e o provedor de login por e-mail no Auth, trate as sessões existentes e, se precisar fechar a leitura direta na Data API durante a validade residual dos tokens, revogue `SELECT` de `authenticated` em `public.study_answers`. Revalide os grants e o RLS antes de reabilitar.

Com contas habilitadas, expor na Data API apenas o necessário para `study_answers` e manter os schemas editoriais privados. Testar acesso com `anon`, dois usuários distintos, os papéis de runtime e os papéis de operação. Conferir `Secure`, `HttpOnly`, `SameSite=Lax`, no-store em respostas privadas, descarte de respostas atrasadas e remoção em cascata na exclusão.

## Autorizar o calendário e abrir a divulgação

1. Com o proprietário, defina o início em data civil de Brasília. Em sessão TLS do `ensinamath_editor` no destino verificado, exporte `SELECT challenge_admin.calendar_inventory()` com `psql -qAt` para um JSON privado. Use `node scripts/calendar/cli.mjs plan-offline <inventário-privado.json> <início> 100 <plano-privado.json>`. Confira o SHA-256 exibido pelo CLI e obtenha autorização antes de reservar.
2. Em sessão editorial no mesmo destino, use `challenge_admin.inspect_plan(jsonb)` e confira `issues: []`. Depois de reconferir o hash do arquivo aprovado, execute `challenge_admin.reserve_plan(jsonb)` em uma transação `READ COMMITTED`. Use novamente `inspect_plan` para reconciliar os IDs. Só após autorização distinta, chame `challenge_admin.publish_challenge(uuid)` com os IDs reconciliados. O CLI online segue restrito ao ambiente local. [Reserva e publicação](calendar.md#autorizar-reservar-e-publicar)
3. Em prévia protegida, verifique desafio sem conta, três dificuldades, gabarito entregue só após correção, virada de Brasília, lousa, resolução, figura, registros locais e indisponibilidade. Confirme conexões TLS dos dois logins, leitura sem acesso direto aos gabaritos, correção e permissões editoriais. Se houver contas, teste confirmação, recuperação, entrada, saída com fila, sincronização em duas sessões, isolamento e exclusão. Use exemplos autorizados em banco isolado. [Testes do projeto](testing.md)
4. Após validação e autorização, confira no destino definitivo a data, o estado editorial, os cabeçalhos de indexação e a inexistência de segredos e gabaritos nos bundles ou no HTML inicial. Libere indexação e divulgação só quando a composição oficial estiver pronta.

Em `psql` num shell POSIX, carregue o plano como literal SQL escapado. Rode a inspeção antes da reserva e confira o hash e a autorização entre as duas operações.

```sql
\set plano `cat /caminho-privado/plano.json`
SELECT challenge_admin.inspect_plan(:'plano'::jsonb);
```

```sql
BEGIN ISOLATION LEVEL READ COMMITTED;
SELECT challenge_admin.reserve_plan(:'plano'::jsonb);
COMMIT;
```

Se houver falha, pausar a divulgação e preservar o histórico. Para falha no aplicativo, voltar à versão compatível com o schema atual e verificar o resultado. Retirar uma composição publicada somente pelo fluxo editorial autorizado. Diante de migração incompleta ou conexão interrompida durante uma reserva, reconciliar o ledger ou a agenda antes de repetir. Ensaiar a restauração em destino isolado antes de depender do backup. Para exposição de segredo, revogar a credencial e rotacioná-la, inclusive nos ambientes de prévia que a receberam.

## Registro de publicação · 03/12/2026

- **Produção.** O proprietário confirmou a publicação de `1d5928c` em `roadmath.vercel.app`. O GitHub registrou o sucesso da Vercel para o commit e o domínio entregou o aviso atualizado. [Deploy na Vercel](https://vercel.com/kuhoras-projects/roadmath/ES2uBreyJzAkZQ5Fq9qyRC8XUA4Q)
- **CI.** A execução **CI #1** terminou com sucesso em 41 segundos para o mesmo commit. [Execução do GitHub Actions](https://github.com/Kuhora/RoadMath/actions/runs/47197692562)
- **Firewall.** Regra ativa conforme confirmação do proprietário: **Production AND POST**, **Fixed Window**, **30 requisições por IP em 60 segundos**, com **HTTP 429** ao exceder o limite. O limite não foi provocado durante a verificação pública.
- **Verificação por GET.** Página inicial, três dificuldades e `/privacidade` responderam com HTTP 200 e `X-Robots-Tag: noindex, nofollow`. O desafio apontou para a URL canônica de produção e não expôs o gabarito no HTML inicial. A consulta de progresso retornou `disabled` e o callback de autenticação respondeu com HTTP 503 e aviso de contas indisponíveis. A página de privacidade apresentou a redação aprovada e o e-mail de contato, sem identificação nominal do proprietário. [Aviso publicado](https://roadmath.vercel.app/privacidade)

## Limitar a correção pública no Firewall

No projeto RoadMath, abra **Firewall → Configure → New Rule** e nomeie a regra **Limitar correção pública**. Use as duas condições combinadas com **AND**:

| Campo | Operador | Valor |
|---|---|---|
| Environment | Equals | Production |
| Method | Equals | `POST` |

Em **Then**, escolha **Rate Limit**. Use **Fixed Window**, janela de **60 segundos**, limite de **30 requisições**, **IP** como única chave de contagem e **Too Many Requests (429)** como ação ao exceder o limite. Deixe o caminho sem filtro para cobrir tanto o `POST /` do desafio e suas variantes de dificuldade quanto o encaminhamento de ações entre páginas pelo App Router. As leituras por GET ficam fora da contagem. Revise a regra antes de habilitar contas ou adicionar outros fluxos públicos por POST.

Salve e use **Review Changes → Publish** para efetivar a regra no painel. Confirme que ela ocupa a única regra de rate limiting incluída no Hobby e valide com uma confirmação normal e com os eventos do Firewall. Acompanhe falsos positivos em redes compartilhadas antes de ajustar o limite. [Configuração de regras](https://vercel.com/docs/vercel-firewall/vercel-waf/rule-configuration) · [Rate limiting no Hobby](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)

## Liberar a indexação da página inicial

**Bloqueio vigente.** Mantenha `SITE_INDEXABLE=0` até resolver a pendência jurídica sobre a identificação formal do controlador. A liberação também exige autorização expressa do proprietário.

1. Antes de liberar, confirme na Vercel que o deploy marcado como **Current** em **Production** usa o commit aprovado de `main` e serve `roadmath.vercel.app`. Guarde a referência desse deploy com `SITE_INDEXABLE=0`. Confirme no domínio as três dificuldades, o aviso de privacidade, o bloqueio das contas e a ausência de gabaritos no HTML e no RSC inicial. Conclua as pendências da [Sprint 07](../product/roadmap.md#sprint-07--refinamento-visual-e-publicação).
2. Após a autorização de divulgação, abra **Settings → Environment Variables** no projeto. Defina `SITE_INDEXABLE=1` com escopo exclusivo **Production**. Mantenha o valor ausente ou em `0` em **Preview** e **Development** e mantenha `ACCOUNTS_ENABLED=0` em produção. O aplicativo requer que a Vercel disponibilize `VERCEL_ENV=production` no build. Em **Deployments**, use **Redeploy** no deploy aprovado, com destino **Production**. A mudança de variável só vale para novos deploys. [Variáveis da Vercel](https://vercel.com/docs/environment-variables) · [Gerenciamento de deploys](https://vercel.com/docs/deployments/managing-deployments)
3. No novo deploy, confira com GET que `/` e suas variantes de dificuldade respondem com `X-Robots-Tag: index, follow` e apontam para a mesma URL canônica, `https://roadmath.vercel.app`. Confirme `noindex, nofollow` nas prévias e em `/conta`, `/estatisticas`, `/privacidade` e nas rotas de autenticação e API. Em caso de divergência, volte `SITE_INDEXABLE` para `0`, faça o redeploy e confirme o retorno de `noindex, nofollow` antes de divulgar.

## Manutenção após a publicação

- **25/12/2026, horário de Brasília.** No desafio oficial, confira se a figura da E101 aparece com o crédito correto, inclusive no celular. Antes da data, verifique se o token de leitura permanecerá válido pelo dia oficial inteiro. Registre o resultado sem expor o token ou os dados editoriais privados.
- **Renovação do calendário.** Antes da última data publicada, planeje a próxima janela, valide as questões e as figuras e obtenha as autorizações editoriais de reserva e publicação. Use o [procedimento existente](calendar.md) e preserve o histórico dos desafios publicados.
- **Planos gratuitos.** Acompanhe uso, pausas e capacidade de recuperação. No Supabase Free, mantenha uma cópia recuperável do catálogo e da agenda fora do serviço e acompanhe alertas de inatividade. Na Vercel Hobby, acompanhe os limites de uso do projeto pessoal e não comercial. [Supabase Free](https://supabase.com/docs/guides/deployment/going-into-prod) · [Vercel Hobby](https://vercel.com/docs/plans/hobby)

## Decisões do proprietário

- Aprovar destino, região e orçamento para hospedagem, banco e armazenamento privado. O plano Hobby da Vercel destina-se ao uso pessoal não comercial. Considere recursos de rede, limites de conexões, tráfego e imagens, proteção das prévias, backups e eventual SMTP pago. [Política de uso da Vercel](https://vercel.com/docs/limits/fair-use-guidelines) · [Planos do Supabase](https://supabase.com/pricing)
- Autorizar a indexação e a divulgação após a resolução da pendência jurídica e a conferência da versão definitiva.
- Encaminhar a identificação formal do controlador e a forma de apresentá-la no aviso para avaliação jurídica, conforme o [inventário de privacidade](privacy.md). Contas públicas ficam desabilitadas no lançamento.
