# Operação editorial do calendário

O calendário guarda uma data civil de Brasília e três versões aprovadas e elegíveis, uma fácil, uma média e uma difícil. A data oficial vem do PostgreSQL em `America/Sao_Paulo`. O planejamento trabalha com datas civis fornecidas pelo editor. O site libera apenas a composição publicada e elegível da data oficial.

## Planejar e conferir

Use a [migração incremental 20261202120600](../../supabase/migrations/20261202120600_daily_calendar_planning.sql) e o login privado `ensinamath_editor` no PostgreSQL local. Forneça a credencial pelo ambiente `ENSINAMATH_EDITOR_PASSWORD` usando o mecanismo de segredos local. O CLI aponta para `127.0.0.1:54322/postgres`. Mantenha o arquivo de plano, as saídas de validação e os registros da autorização fora da pasta do projeto, em armazenamento privado.

```powershell
node scripts/calendar/cli.mjs availability
node scripts/calendar/cli.mjs plan <data-inicial-AAAA-MM-DD> 100 <arquivo-privado.json>
node scripts/calendar/cli.mjs validate <arquivo-privado.json>
```

`availability` lista versões aprovadas com dificuldade, taxonomia principal e eventual motivo de inelegibilidade, além das reservas, usos existentes e pares confirmados. `plan` usa um snapshot somente leitura, propõe até 100 dias consecutivos e grava o JSON apenas no arquivo indicado. A variante `plan-offline <inventário-privado.json> <data> <dias> <arquivo-privado.json>` trabalha com uma cópia do inventário. O plano fixa a versão e a dificuldade pela ordem fácil, média e difícil. A mesma entrada gera a mesma distribuição. O planejador mantém composições completas e elegíveis de datas já ocupadas. Uma data retirada ou com composição parcial exige tratamento editorial antes de integrar o plano. A validação devolve o ID e o estado de cada reserva idêntica, inclusive após a publicação.

O planejador busca uma atribuição de raízes únicas por dificuldade e data. Quando sobra um conflito direto entre as escolhas, procura uma atribuição sem um dos lados do par. Prefere três assuntos principais no dia, reduz repetições em dias adjacentes para a mesma dificuldade e distribui assuntos de maior presença ao longo do intervalo. O equilíbrio depende do acervo elegível e dispensa cotas. Uma atribuição impossível informa a dificuldade e a data em que faltam opções ou identifica um primeiro par que exigiu investigar alternativas.

`validate` confere a estrutura, a elegibilidade atual, a agenda e os pares dentro do próprio plano. A operação é somente leitura. Cada ocorrência em `issues` identifica o motivo e, conforme o caso, a data e a versão afetadas. A matriz editorial distingue identidade canônica, equivalência matemática confirmada e semelhança temática. [Política de duplicidade e equivalência](../editorial/question-deduplication.md#janela-de-publicação)

## Autorizar, reservar e publicar

### Gate obrigatório de reutilização

Antes de reservar uma nova composição e novamente antes de publicar, o operador deve confrontar as versões do plano com o inventário privado autorizado de correções editoriais. A regra vale também para correções decididas em itens históricos e para rascunhos preparados antes da decisão. Uma retificação por item cobre apenas a composição à qual o item pertence.

- Para cada raiz afetada, exija uma nova versão aprovada da mesma questão, com número superior, mesma raiz, dificuldade, enunciado, apoio, alternativas e gabarito. Aplique nela os vínculos corrigidos e, quando houver, o texto corrigido da resolução. Revalide fontes, permissões e evidências pelo fluxo normal de aprovação. A ingestão de uma nova raiz não substitui esse processo. [Política de revisão de versões](../editorial/question-review.md)
- Antes de reservar ou publicar, fixe o SHA-256 do plano e guarde a conferência privada da versão corrigida, dos vínculos, da resolução e dos hashes do material protegido. Aprovação do lote e conferência da reutilização precisam se referir às mesmas versões. Divergência ou falta de nova versão bloqueia a operação. O gate é obrigatório no procedimento editorial. Os comandos normais de calendário, executados isoladamente, não consultam o inventário privado.
- Execute também a validação habitual de elegibilidade e antirrepetição. Uma versão nova continua consumindo o uso da mesma raiz na janela de 100 dias. Para rascunhos, use as operações editoriais de reserva. Para publicações, preserve IDs e versões históricas.

1. Confirme a identidade do destino e consulte a disponibilidade com o login editorial. Após o proprietário escolher a data inicial, gere o plano datado, confira a cobertura das 300 versões e registre o SHA-256 exibido pelo CLI. Para um destino hospedado, consulte o [procedimento de publicação](release.md).
2. Execute `validate` no destino e obtenha autorização editorial para reservar o arquivo identificado pelo seu SHA-256. Execute `node scripts/calendar/cli.mjs reserve <arquivo-privado.json> <sha256-autorizado>`. Dentro de uma única transação em `READ COMMITTED`, o banco adquire a trava editorial, valida o lote novamente, grava as datas livres como `draft` e reconcilia as datas, versões e IDs gravados. A mesma invocação recupera reservas idênticas, mantendo os IDs.
3. Execute `validate` de novo e confira 100 entradas em `reservations` e `issues: []`. Guarde a saída privadamente. Para reagendar ou cancelar um rascunho, chame `challenge_admin.revise_reservation(uuid, data_esperada, nova_data)` em sessão editorial. Use `NULL` como nova data para cancelar. O reagendamento mantém IDs e revalida os itens. Para trocar versões, cancele e reserve a composição autorizada em uma mesma transação se precisar evitar um intervalo sem reserva.
4. Com autorização de publicação, use `challenge_admin.publish_challenge(uuid)` com os IDs reconciliados. A função existente exige `draft` e valida a composição sob a mesma trava. Publique vários IDs em uma transação quando a autorização for indivisível. Consulte a reconciliação após o commit, especialmente se a confirmação da transação se perder. Uma publicação já efetivada aparece como `published`. Para retirar uma publicação, use `challenge_admin.withdraw_challenge(uuid, motivo)`.

## Recuperação e limites

- Um conflito de data, elegibilidade ou repetição aborta a reserva inteira. Em caso de perda de conexão, inspecione antes de repetir com o mesmo arquivo e a mesma autorização. Para uma composição incompatível com a intenção autorizada, trate o rascunho em conflito e valide o novo plano.
- Rascunhos ocupam data e reservam os usos até o cancelamento ou alteração. Versões retiradas ou raízes consolidadas podem exigir recomposição dos rascunhos afetados. A publicação repete a validação. A retirada de publicação preserva o histórico e o bloqueio de ocupação da data, conforme a política vigente.
- Uma publicação retirada antecipadamente entra no histórico quando chega sua data oficial. A reserva olha o histórico vigente. A publicação também verifica o histórico que valerá na data de exibição. Uma nova equivalência ou consolidação canônica também pode ser recusada se criar conflito com uma publicação futura.
- O planejador trabalha com blocos de 1 a 100 dias, com anos entre 0001 e 9999. Intervalos maiores podem ser tratados em blocos, usando o inventário atualizado após cada reserva. A busca é exata para as restrições obrigatórias de cada bloco e pode exigir mais tentativas em catálogos com muitos pares incompatíveis. O equilíbrio temático é heurístico.
- A migração falha sem esperar quando as tabelas que precisam de DDL estão ocupadas. Se isso ocorrer, execute novamente em uma janela sem sessões editoriais concorrentes.
- A operação padrão de testes PostgreSQL cria e remove seus próprios recursos Docker. A opção `npm run test:db -- --calendar-rehearsal <cópia-privada.json>` recebe JSON com `tables` e `plan`. A cópia contém linhas do catálogo e gabaritos e exige armazenamento privado. O teste restaura as linhas em um banco recém-criado, valida as versões, executa as rotinas com o login editorial e remove o banco junto com o volume descartável. [Suíte do ensaio](../../scripts/db-integration/calendar.mjs)

## Ensaio do frontend

Prepare uma cópia autorizada do catálogo em JSON fora do repositório, com o
objeto `tables` usado pelo [ensaio do calendário](../../scripts/db-integration/calendar.mjs).
As chaves são os nomes qualificados das tabelas da restauração e os valores
são arrays de linhas completas, incluindo as tabelas sem registros como `[]`.
Se a origem for o PostgreSQL persistente, confira o cluster e exporte em
sessão somente leitura. O JSON inclui gabaritos e metadados editoriais. Guarde-o
em armazenamento privado, junto da cópia autorizada da figura de E101.

Indique em `DAILY_CHALLENGE_ASSET_DIR` o caminho absoluto do diretório privado
que contém o PNG de E101, nomeado pelo UUID do recurso. O executor extrai o hash
esperado da cópia do catálogo. Se a cópia incluir outras figuras PNG de
apresentação, informe também o UUID de E101 em `E2E_E101_ASSET_ID`.
Use os comandos abaixo com [Playwright configurado](testing.md#testes-no-navegador).

```bash
npm run build
npm run test:db -- --frontend-rehearsal <copia-privada.json>
```

O executor restaura a cópia no cluster autenticado em `127.0.0.1:54323`. O
planejador monta um dia na data oficial lida nesse cluster, com uma questão
por dificuldade e exemplos de figura, tabela e fórmula. O papel editorial
reserva e publica só esse desafio. O Next.js recebe os logins efêmeros de
leitura e correção. O teste verifica indisponibilidade, correção, retirada,
virada simulada, figura e lousa. O executor encerra o frontend e remove o
ambiente descartável ao terminar. As capturas contêm questões e resoluções e
devem permanecer privadas. A autorização do calendário oficial é independente
do ensaio.
