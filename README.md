# EnsinaMath

EnsinaMath é uma plataforma gratuita de desafios diários de matemática para estudantes do ensino médio e vestibulandos. O protótipo oferece três questões autorais fixas, navegação livre entre dificuldades, correção no servidor e uma lousa responsiva.

- A [especificação de produto](docs/product/specification.md) reúne as decisões vigentes de escopo e direção visual, incluindo a retirada do compartilhamento do MVP e o cabeçalho horizontal planejado.
- O [roadmap](docs/product/roadmap.md) registra as Sprints 01 a 03 concluídas e as entregas planejadas até a publicação.
- A [arquitetura do banco de questões](docs/architecture/question-bank.md) registra a modelagem aprovada na revisão 4.1B da Sprint 04.

## Desenvolvimento local

- Use Node.js 26 LTS (`26.x`). O ambiente de desenvolvimento foi validado com
  Node.js `26.13.1` e npm `11.20.0`.
- O protótipo atual roda sem Docker. Para o banco local, use Docker Engine
  28 ou superior com contêineres Linux. No Windows, use Docker Desktop com WSL 2.

Na raiz do projeto, instale as dependências do `package-lock.json` e inicie o
servidor de desenvolvimento:

```bash
npm ci
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000) no navegador.

A Supabase CLI `3.4.0` é uma dependência de desenvolvimento do projeto. Após
`npm ci`, consulte a versão com `npm exec --no -- supabase --version` e os
comandos com `npm exec --no -- supabase --help`. O driver PostgreSQL `pg` está
instalado.

You can start editing the page by modifying `src/app/(daily-challenge)/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## PostgreSQL local

O Docker Compose administra apenas o PostgreSQL 17 de desenvolvimento no
projeto `ensinamath-pg-dev`, publicado em `127.0.0.1:54322`. Use o Docker
Desktop no Windows com WSL 2 e o contexto local `desktop-linux`. A imagem
Supabase `17.12.0.002` é fixada por digest em `compose.postgres.json`. Se a
imagem faltar, obtenha a referência fixada antes de iniciar.

```bash
npm run db:start
npm run db:status
npm run db:stop
```

`db:start` valida o Compose, cria o contêiner parado e inspeciona a imagem,
a rede, o volume e a publicação antes da partida. A confirmação inclui
escuta no Windows, healthcheck e conexão autenticada. `db:status` verifica
a instância em execução. `db:stop` encerra o contêiner identificado com
até 30 segundos de tolerância e preserva os dados em `ensinamath-pg-dev-data`.
O volume anterior da CLI, `supabase_db_ensinamath-local`, fica separado.

Na primeira partida, o script gera `supabase/.env.postgres.local`, excluído
do Git. Preserve esse arquivo junto ao volume correspondente. Use a
credencial administrativa somente para verificações de infraestrutura e
mantenha-a fora dos logs e da configuração do Next.js.

A Supabase CLI fica reservada às ferramentas de migração e teste compatíveis.
Os comandos `supabase start` e `supabase db start` são proibidos neste
ambiente porque omitem o endereço de publicação e podem abrir a porta na
rede. A aplicação segue com questões autorais fixas. Os serviços de API,
Auth, Storage, Realtime, Studio, Edge Functions, Analytics, e-mail e pooler
ficam desabilitados. A integração com PostgreSQL usa a instância descartável
descrita abaixo.

### Integração PostgreSQL (4.2E)

```bash
npm run test:db
```

Use Windows x64 com o contexto Docker Desktop `desktop-linux`, Docker Engine
Linux 28 ou superior, a imagem por digest já presente localmente e a
Supabase CLI 3.4.0 instalada pelo projeto. O banco de desenvolvimento usa
`127.0.0.1:54322` e volume persistente. Os testes usam
`127.0.0.1:54323` com projeto, rede, volume, banco e senhas gerados por
execução. Se a porta estiver ocupada, o comando falha sem parar o ocupante.
`npm test` continua independente de Docker e credenciais.

O executor valida a configuração do Compose, cria o contêiner parado
e inspeciona os recursos antes de iniciá-lo. Após o healthcheck, confere
a escuta no Windows e autentica o destino comparando o identificador
físico do cluster dentro do contêiner e pela conexão do Windows.
As migrações definitivas de `supabase/migrations/` são copiadas para um
diretório temporário, sem projeto vinculado. A migração sintética da
infraestrutura é criada ali com `migration new`. O fluxo usa
`migration list --remote=<DSN>`,
`db push --skip-vault --dry-run --remote=<DSN>` e
`db push --skip-vault --remote=<DSN>`. `migration up --remote=<DSN>`
verifica a reexecução com o histórico em dia. O executor confere banco
limpo, ordem, histórico e ausência de reaplicação. Para testar uma segunda
reconstrução, rode `npm run test:db` novamente após a verificação da limpeza.
O seletor `--remote=<DSN>` da CLI
3.4.0 recebe exclusivamente o destino local comprovado. A senha efêmera
fica no argumento do processo durante essa chamada e pode ser vista por
quem inspeciona processos locais. A saída dos subprocessos que podem
conter credenciais fica fora dos logs.

O pgTAP roda via `psql` dentro do contêiner identificado, com suítes para
o schema, a integridade editorial, a auditoria e a infraestrutura sintética. O
executor valida o plano TAP e rejeita asserções falhas, puladas ou adiadas,
erro SQL, timeout e saída incompleta.
A sondagem de
`supabase test db` confirmou que o executor depende de Docker no Windows.
A execução direta pela CLI com esse isolamento continua sem validação
ponta a ponta. Os testes de driver e privilégios abrem conexões separadas,
autenticadas com cada papel sintético. Os testes editoriais usam duas
sessões autenticadas e observam a espera pela trava antes de confirmar ou
reverter a primeira transação.

Em falhas, o executor fecha os clientes e remove os recursos cuja
identidade consegue comprovar. `npm run test:db -- --fail-after-provision`
deve retornar código 1 após confirmar a limpeza. Uma interrupção forçada
ou uma divergência de identidade pode reter recursos. Nesse caso, use a
identidade registrada no terminal para inspecionar somente os recursos
daquela execução e confirme sua propriedade antes de qualquer remoção.
O fluxo funciona sem configuração hospedada.

### Configuração privada do PostgreSQL (4.2D)

O [`.env.example`](.env.example) descreve o contrato sem credenciais. O
Next.js lê apenas as duas variáveis de runtime, que podem ficar em `.env.local`
quando os papéis restritos existirem. Por enquanto, deixe-as vazias. O desafio
atual, o build e os testes unitários funcionam sem credenciais e sem Docker.

| Variável | Uso previsto |
| --- | --- |
| `DATABASE_READ_URL` | Runtime do Next.js, papel restrito à leitura da apresentação. |
| `DATABASE_GRADING_URL` | Runtime do Next.js, papel restrito à operação de correção. |
| `DATABASE_MIGRATION_URL` | Processo de migração, com credencial própria. |

Forneça a variável de migração apenas ao processo previsto para ela.
`test:db` ignora as variáveis `TEST_DATABASE_*`, `DATABASE_*` e `PG*`
do ambiente e gera seus próprios destinos e credenciais.
`ENSINAMATH_POSTGRES_PASSWORD` pertence à infraestrutura Docker e fica
em `supabase/.env.postgres.local`. Preserve o arquivo ao parar o banco
e use os comandos `db:start`, `db:status` e `db:stop` descritos acima.

No primeiro uso de qualquer pool, a camada valida as duas URLs de runtime.
Ela aceita `postgres` e `postgresql` com destino exato
`127.0.0.1:54322/postgres`, usuário e senha explícitos, sem parâmetros ou
fragmentos. Use percent-encoding nos caracteres reservados das credenciais.
As identidades e senhas devem ser distintas. A validação recusa nomes
reservados conhecidos. A integração verifica esses privilégios no PostgreSQL
com papéis e objetos sintéticos.

O módulo `src/lib/database/server.ts` fornece consultas parametrizadas e
transações apenas no servidor Node.js. Ele cria um pool por finalidade sob
demanda e reutiliza os pools dentro do processo, inclusive durante hot reload.
Cada pool usa até 2 conexões, espera até 3 s para obter uma conexão e encerra
conexões ociosas após 10 s. Esses limites permitem concorrência básica com
até 4 conexões por processo e reduzem a retenção de sessões. Em testes ou no
encerramento de um processo que controla o próprio ciclo de vida, aguarde
`closeDatabasePools()` para drenar os pools. Em uma transação, aguarde todas
as consultas antes de retornar do callback.

O Compose local usa `ssl: false` explicitamente no loopback. Na futura
produção com Supabase hospedado, habilitar TLS com verificação da cadeia de
certificados e do nome DNS do servidor, equivalente a `verify-full`. Usar
opções explícitas do `pg`, com `rejectUnauthorized: true`, a CA de confiança
do endpoint quando necessária e a verificação padrão de identidade do Node.js.
Manter os parâmetros TLS fora das URLs. Antes de liberar um destino remoto,
testar a conexão real e a rejeição de certificado ou nome inválido. Para o
pooler em modo transação, usar consultas parametrizadas sem nome e dimensionar
os pools pelo total de instâncias serverless, conexões dos dois papéis e
capacidade reservada para outras operações. Limites e TLS ficam em código enquanto só houver o
destino local. [TLS no Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement) · [Conexões PostgreSQL no Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres).

O [schema inicial do banco de questões](docs/architecture/question-bank.md#migrações-iniciais-43a)
tem dez tabelas em schemas privados. A 4.3B adiciona aprovação, imutabilidade,
triagem e consolidação de equivalentes, validação de referências, publicação
e retirada em transações `READ COMMITTED`. A 4.3C corrigiu a seleção de
publicações após a espera pela trava, a consistência da triagem e as validações
de datas e de identidade de armazenamento. As operações permanecem
restritas à credencial administrativa de migração e teste. A 4.4 define
papéis e políticas de acesso. Consulte os contratos e as etapas restantes na
[arquitetura](docs/architecture/question-bank.md#operações-transacionais-43b).

## Validação do desafio diário e da lousa

Execute `npm test` para os testes unitários. Para o fluxo integrado, rode o
build com `npm run build` e inicie-o com `npm run start`. Em outro terminal,
execute `node scripts/daily-challenge-e2e.mjs` e `node scripts/whiteboard-e2e.mjs`.

Os roteiros usam uma instalação existente de Playwright. Se ela estiver fora
do projeto, defina `PLAYWRIGHT_MODULE` com o caminho absoluto para
`playwright/index.mjs`. Defina `PLAYWRIGHT_BROWSER` com o caminho do
executável do Edge ou Chromium se não estiver usando o Chromium provisionado
pelo Playwright. `E2E_BASE_URL` permite trocar o endereço padrão
`http://127.0.0.1:3000/`. As capturas e o relatório ficam em uma pasta
temporária, cujo caminho aparece ao final da execução.

## Rascunhos do desafio

Use **Rascunho** para abrir o painel lateral quando houver espaço ou o modal
em tela cheia em telas estreitas. A lousa oferece caneta com cores e
espessuras, borracha parcial e histórico por gesto. É possível desfazer,
refazer e desfazer uma limpeza. No modal, **Voltar à questão** ou **Escape**
fecha a lousa. Os controles aceitam teclado, e o desenho livre depende de
mouse, toque ou caneta digital.

Cada questão tem um rascunho criado ao abrir a lousa pela primeira vez.
Ao trocar de questão, a lousa fecha e conserva os desenhos, o histórico e as
ferramentas de cada questão. Volte à questão e reabra o rascunho para continuar.
Os dados ficam na memória desta aba enquanto o layout do desafio estiver
montado. Recarregar a página por completo ou sair desse layout reinicia os
rascunhos. O consumo de memória cresce com os pontos e operações guardados
durante a sessão. A lousa reconstrói a imagem quando é aberta.

A trava de resposta confirmada vale na aba durante a sessão. O servidor
valida cada envio e ainda não limita tentativas entre abas ou após recarregar.
Quando houver renovação diária, o ciclo de vida dos provedores de respostas e
rascunhos deverá acompanhar a identidade do desafio. A persistência local
das respostas e dos rascunhos do dia está planejada para a Sprint 05.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Publicação

A publicação está planejada para a Sprint 07, com Vercel para hospedagem e
Supabase para o banco. A configuração do banco integra a Sprint 04.
