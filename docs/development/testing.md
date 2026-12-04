# Testes e verificações

## Lint e testes unitários

```bash
npm run lint
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm test
```

Os testes em [`tests/`](../../tests/) usam `node:test` e rodam sem Docker ou
credenciais de banco. Cobrem, entre outros fluxos, correção, renderização de
conteúdo, contratos de dados, taxonomia e lógica da lousa.

## Integração PostgreSQL

Prepare o [Docker e a imagem local](database.md#preparar-o-docker). Deixe livre
a porta `127.0.0.1:54323` e execute:

```bash
npm run test:db
```

O [executor](../../scripts/db-integration/run.mjs) cria contêiner, rede, volume,
bancos e credenciais descartáveis para a execução. Remove as variáveis
`DATABASE_*`, `TEST_DATABASE_*`, `PG*` e `SUPABASE_*` herdadas.
Se a porta estiver ocupada, falha sem parar o ocupante. Antes das operações,
confere a publicação em loopback e autentica o destino pelo identificador do cluster.
A suíte pode rodar com o banco de desenvolvimento parado.

O executor copia as migrações para um diretório temporário sem projeto
vinculado. Confere o plano com `migration list` e `db push --dry-run` e
aplica as migrações ao destino descartável explícito. Exercita a instalação
limpa, a atualização com dados sintéticos, o preenchimento legado da
taxonomia, a reexecução e a falha atômica. Verifica também os privilégios
efetivos, o driver, a concorrência editorial e os contratos de leitura e correção.

As suítes [pgTAP](../../supabase/tests/) cobrem schema, integridade editorial,
auditoria e taxonomia. O executor exige que o plano TAP corresponda às
asserções executadas e rejeita falhas, testes pulados ou adiados, erros SQL,
timeout e saída incompleta.

A credencial efêmera passada à CLI pode aparecer nos argumentos do processo.
A saída que possa contê-la fica fora dos logs. Em caso de falha, o executor
fecha as conexões e remove os recursos cuja identidade valida.
`npm run test:db -- --fail-after-provision` exercita essa limpeza com falha
deliberada. Se houver interrupção forçada, use a identidade mostrada no
terminal para inspecionar somente os recursos daquela execução.

## Testes no navegador

O [ensaio do frontend](calendar.md#ensaio-do-frontend) inicia o
Next.js conectado ao banco descartável, publica um desafio real e executa
os roteiros de desafio diário e lousa. Para rodar somente a lousa contra um
frontend que já tenha um desafio de teste publicado, use
`node scripts/whiteboard-e2e.mjs` com `E2E_EASY_CORRECT` e
`E2E_MEDIUM_INCORRECT` preenchidos com as letras de uma opção correta na
fácil e de uma opção incorreta na média.

Os roteiros usam uma instalação existente de Playwright. Se ela estiver
fora do projeto, indique em `PLAYWRIGHT_MODULE` o caminho absoluto para
`playwright/index.mjs`. Use `PLAYWRIGHT_BROWSER` para indicar o executável
do Edge ou Chromium se precisar substituir o navegador provisionado.
`E2E_BASE_URL` sobrescreve o endereço padrão `http://127.0.0.1:3000/`.
Os artefatos da execução ficam no diretório temporário informado no terminal.

O ensaio também verifica respostas e resoluções após recarregar, concorrência
entre abas, dois desafios reais em datas distintas, ID curricular, estatísticas,
cronômetro, falha de gravação e persistência dos rascunhos. As capturas privadas
cobrem desktop, mobile e Estatísticas em 320 px no tema escuro.

O [ensaio de contas](accounts.md#ensaio-local) usa Supabase Auth descartável
com identidades Google sintéticas para exercitar PKCE, correção, sincronização
entre abas, troca de conta e exclusão. O banco de desenvolvimento fica fora
do ensaio.
