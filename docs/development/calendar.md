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

1. Na Sprint 07, confirme a identidade do destino e consulte a disponibilidade com o login editorial. Após o proprietário escolher a data inicial, gere o plano datado, confira a cobertura das 300 versões e registre o SHA-256 exibido pelo CLI.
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

## Ensaio de integração na etapa 4.9

O plano privado registra as posições ordinais de 1 a 100, com as versões na ordem fácil, média e difícil. Para o ensaio, restaure o catálogo e os recursos autorizados em ambiente descartável e associe a posição 1 à data oficial lida nesse ambiente. Some um dia civil por posição. Reserve o plano e publique apenas as datas que o ensaio precisa exercitar.

Reaproveite a verificação de destino descartável da suíte PostgreSQL. A conexão de teste do frontend deve usar o destino autenticado do ensaio, na porta 54323, e as credenciais efêmeras dos papéis de leitura e correção. O fluxo atual de runtime aponta para o persistente na porta 54322. Na integração, exercite pelo navegador a indisponibilidade antes da publicação, a apresentação das três dificuldades após publicar, a correção de uma resposta e os recursos visuais autorizados. Remova o ambiente ao terminar. A materialização oficial fica para a Sprint 07.
