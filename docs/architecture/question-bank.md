# Banco de questões do EnsinaMath

**Status · Sprint 04.** A arquitetura foi aprovada na revisão 4.1B. O schema e a integridade transacional foram auditados na 4.3C. A tarefa 4.4 foi concluída com a aprovação da auditoria integrada 4.4B.3. A tarefa 4.5 foi concluída com a aprovação da auditoria integrada 4.5E da camada de acesso a dados. As migrações e os testes SQL ficam em `supabase/`. O protótipo usa dados em memória e questões autorais. O escopo vigente e as etapas de entrega estão na [especificação de produto](../product/specification.md) e no [roadmap](../product/roadmap.md).

## Requisitos e decisão

O MVP tem como meta 300 questões elegíveis, 100 de cada dificuldade, e 100 dias sem repetir questões equivalentes, condicionados ao acervo. Cada data em `America/Sao_Paulo` recebe uma questão fácil, uma média e uma difícil, iguais para todos. O acervo inicial exige 2 a 5 alternativas, exatamente um gabarito, resolução didática, revisão matemática, procedência e permissão verificadas. ENEM e vestibulares tradicionais orientam a seleção, com ITA, IME e olimpíadas fora do acervo inicial. A classificação de dificuldade considera o raciocínio exigido. O catálogo preserva conteúdo rico e textos de apoio compartilhados.

O calendário mantém o histórico das composições oficiais. O histórico de participação e a persistência local das respostas do estudante entram na Sprint 05. Um arquivo público para revisitar desafios e um modo de treino ficam fora do MVP. O desafio diário dispensa cadastro, e a decisão sobre quando disponibilizar contas opcionais segue pendente.

O **modelo híbrido aprovado** reúne as dez entidades iniciais do dicionário de dados e as três tabelas privadas da [taxonomia ativa](#taxonomia-matemática-46a32-e-46a33). Questões, versões, alternativas, gabaritos e itens do calendário têm identidades e vínculos relacionais. Cada corpo de conteúdo guarda um array ordenado de blocos em `jsonb`. O calendário explícito fixa as versões que compõem cada dia.

## Compatibilidade com o código atual

| Código atual | Mapeamento proposto |
|---|---|
| `Question.id` e `difficulty` | Preservar os IDs de texto das três questões autorais. A dificuldade pertence à versão e aceita `easy`, `medium` ou `hard`. |
| `subject`, `subtopic` e `statement` | Tema e subtema obrigatórios na versão, vinculados à classificação principal da taxonomia ativa. Enunciado em JSONB. |
| `supportingTextId?` e `SupportingText.content` | FK opcional para a revisão de um texto compartilhado. Hoje o tipo prevê essa referência, e `ChallengeQuestion` renderiza apenas o enunciado e as alternativas. A composição do texto de apoio será uma integração futura. |
| `QuestionAlternative.id` e `content` | ID textual no escopo da versão e corpo em JSONB. A posição explícita reconstrói o array que a UI usa para gerar as letras. O protótipo tem cinco alternativas por questão. A UI já percorre um array e a regra editorial de 2 a 5 será validada na aprovação. |
| `QuestionAnswer.correctAlternativeId` e `solution` | Registro privado por versão. Uma FK composta garante que o gabarito aponte para uma alternativa da própria versão. A resolução usa os mesmos tipos de bloco. |
| `QuestionOrigin` e `UsagePermission` | Procedência privada por versão. O modelo diário usa atribuição pública própria, com `external` e `originalReference` textual, inclusive referências alfanuméricas. |
| `possibleDuplicateIds?` | Pares entre IDs estáveis para triagem editorial. O calendário usa a identidade canônica após a revisão. O adaptador pode reconstruir a lista para uso interno. |
| `ContentRenderer`, `MathText` e `MathExpression` | O modelo diário reutiliza os blocos de texto, matemática e tabela. Imagens ficam como referências opacas até a etapa de entrega autorizada e integração com a renderização. |
| `confirmAnswer` e `gradeAnswer` | Hoje recebem questão e alternativa, conferem pertencimento e devolvem a correção e a resolução daquela questão. Futuramente a ação recebe a identidade do item diário e carrega a versão fixada nele. |
| `QuestionSelectionProvider` e `DailyScratchpadProvider` | Hoje os mapas separados são indexados por questão e vivem no layout do desafio. A troca de data exigirá escopo por desafio, com chaves por item e proteção contra retornos pendentes. |

[Tipos atuais](../../src/features/daily-challenge/question.ts) · [Amostras autorais](../../src/features/daily-challenge/sample-questions.ts) · [Renderizador](../../src/components/content/content-renderer.tsx) · [Correção atual](../../src/features/daily-challenge/confirm-answer.tsx) · [Layout atual](<../../src/app/(daily-challenge)/layout.tsx>).

## Entidades e cardinalidades

```mermaid
erDiagram
    QUESTIONS |o..o{ QUESTIONS : agrupa_duplicatas
    QUESTIONS ||..o{ QUESTION_VERSIONS : possui
    QUESTIONS ||--o{ QUESTION_DUPLICATE_CANDIDATES : lado_menor
    QUESTIONS ||--o{ QUESTION_DUPLICATE_CANDIDATES : lado_maior
    QUESTION_VERSIONS ||--o{ QUESTION_ALTERNATIVES : apresenta
    QUESTION_VERSIONS ||--o| QUESTION_ANSWERS : tem
    QUESTION_ALTERNATIVES ||..o| QUESTION_ANSWERS : assinala
    QUESTION_VERSIONS ||--o| QUESTION_SOURCES : documenta
    SUPPORTING_TEXTS |o..o{ QUESTION_VERSIONS : apoia
    DAILY_CHALLENGES ||..o{ DAILY_CHALLENGE_ITEMS : inclui
    QUESTION_VERSIONS ||..o{ DAILY_CHALLENGE_ITEMS : fixa
    CONTENT_ASSETS }o..o{ QUESTION_VERSIONS : "referência nos blocos JSONB"
    CONTENT_ASSETS }o..o{ QUESTION_ALTERNATIVES : "referência nos blocos JSONB"
    CONTENT_ASSETS }o..o{ QUESTION_ANSWERS : "referência nos blocos JSONB"
    CONTENT_ASSETS }o..o{ SUPPORTING_TEXTS : "referência nos blocos JSONB"
```

Cardinalidade indica quantas linhas podem participar de um vínculo. Por exemplo, uma questão pode ter várias versões, mas cada versão pertence a uma questão. Uma **chave primária (PK)** identifica uma linha. Uma **chave estrangeira (FK)** exige que a linha referenciada exista, garantindo integridade referencial. Uma chave composta usa mais de uma coluna. No diagrama, rascunhos podem ter zero itens ou alternativas. A aprovação e a publicação exigem contagens específicas. As rotinas SQL verificam os vínculos pontilhados com recursos na aprovação e no calendário. A aplicação valida a representação completa e controla a entrega.

### Dicionário de dados

Campos obrigatórios por padrão. **?** indica nulável. Campos terminados em `_at` são `timestamptz`. Estados e dificuldade podem começar como `text` com `CHECK` de conjunto fechado.

| Entidade e responsabilidade | Campos e vínculos | Restrições e índices |
|---|---|---|
| `questions` · identidade editorial | `id text` PK, `canonical_question_id text?` FK para `questions.id`, `ingest_key text?`, `created_at`. | ID estável e não vazio. FK canônica nula na raiz e diferente do próprio ID nos demais registros. Índice em `canonical_question_id` para expandir o grupo. `UNIQUE(ingest_key)` permite reexecutar uma importação por registros de origem. |
| `question_versions` · conteúdo revisável | `id uuid` PK, `question_id text` FK, `version_no integer`, `difficulty text`, `subject text`, `subtopic text`, `statement jsonb`, `content_format smallint`, `supporting_text_id uuid?` FK, `status text`, `created_at`, `math_reviewer_ref text?`, `math_reviewed_at?`, `math_review_evidence text?`, `math_review_methods text[]?`, `withdrawn_at?`, `withdrawal_reason text?`. | Estados `draft`, `approved` e `withdrawn`. Aprovação exige evidência e os campos compatíveis com a modalidade da validação matemática. A retirada exige data e motivo. `UNIQUE(question_id, version_no)`, versão positiva e campos textuais obrigatórios não vazios. `UNIQUE(id, question_id, difficulty)` serve de alvo à FK do item diário. B-tree em `supporting_text_id` para localizar dependentes em retirada. Índice parcial por dificuldade em versões aprovadas apenas se a consulta editorial justificar. |
| `question_alternatives` · opções ordenadas | `version_id uuid` FK, `id text`, `position smallint`, `content jsonb`. PK `(version_id, id)`. | `position >= 1`, ID não vazio e `UNIQUE(version_id, position)`. O índice de unicidade atende a leitura ordenada por versão. |
| `question_answers` · correção privada | `version_id uuid` PK e FK, `correct_alternative_id text`, `solution jsonb`. | FK `(version_id, correct_alternative_id)` para `question_alternatives(version_id, id)`. A PK permite até uma resposta e cobre a busca por versão. |
| `question_sources` · atribuição e evidência da revisão | `version_id uuid` PK e FK, `kind text`, `author text?`, `source_name text?`, `institution text?`, `exam_name text?`, `exam_year integer?`, `phase text?`, `original_reference text?`, `official_url text?`, `document_reference text?`, `document_pages integer[]?`, `document_sha256 bytea?`, `import_batch_ref text?`, `permission_status text`, `permission_evidence text?`, `provenance_reviewer_ref text?`, `provenance_reviewed_at?`. | `kind` autoral ou externo, campos de exame ausentes em registros autorais. `permitted` exige evidência não vazia, inclusive comprovação interna de autoria quando aplicável. Demais estados `unverified` e `denied`. A PK atende a busca por versão. Sem unicidade na referência original, que pode reaparecer em várias revisões ou adaptações. |
| `supporting_texts` · revisão compartilhável de texto de apoio | `id uuid` PK, `content jsonb`, `content_format smallint`, `source_label text`, `source_url text?`, `permission_status text`, `permission_evidence text?`, `provenance_reviewer_ref text?`, `provenance_reviewed_at?`, `withdrawn_at?`, `withdrawal_reason text?`. | Conteúdo obrigatório. Corpo congelado ao concluir a verificação com permissão. Correções geram outro ID. A PK atende o carregamento pelo vínculo opcional. |
| `content_assets` · catálogo de figuras | `id uuid` PK, `visibility text`, `storage_kind text`, `object_key text`, `mime_type text`, `width integer`, `height integer`, `sha256 bytea`, `source_label text`, `source_url text?`, `permission_status text`, `permission_evidence text?`, `provenance_reviewer_ref text?`, `provenance_reviewed_at?`, `withdrawn_at?`, `withdrawal_reason text?`. | Visibilidade `presentation` ou `solution_only`; armazenamento `local` protegido ou `object` privado, dimensões positivas, hash com 32 bytes e `UNIQUE(storage_kind, object_key)`. Chave de arquivo escrita uma vez, validada em ingestão. O hash verifica integridade dos bytes. Alt e legenda pertencem ao uso da figura no bloco. |
| `question_duplicate_candidates` · triagem de pares | `question_low_id text` FK, `question_high_id text` FK, `reason text`, `status text`, `created_at`, `reviewer_ref text?`, `reviewed_at?`. PK `(question_low_id, question_high_id)`. | Ordem dos IDs sob comparação determinística e `low < high`, impedindo pares invertidos ou reflexivos. Estados `pending`, `same` e `distinct`. Os dois estados finais exigem responsável, data e justificativa em `reason`. Índice em `question_high_id` para buscar por qualquer lado. [Índice parcial](../../supabase/migrations/20261201120000_question_bank_pending_duplicate_index.sql) `WHERE status = 'pending'` para a verificação de triagem aberta na leitura diária, na correção, na aprovação e no agendamento. |
| `daily_challenges` · calendário oficial | `id uuid` PK, `challenge_date date`, `status text`, `created_at`, `published_at?`, `withdrawn_at?`, `withdrawal_reason text?`. | `UNIQUE(challenge_date)` atende a leitura diária e do histórico. Estados `draft`, `published` e `withdrawn`. `CHECK` local exige timestamp de publicação em `published` e motivo não vazio e timestamp de retirada em `withdrawn`. |
| `daily_challenge_items` · cada questão do dia | `id uuid` PK, `challenge_id uuid` FK, `version_id uuid`, `question_id text`, `difficulty text`. | FK `(version_id, question_id, difficulty)` para `question_versions(id, question_id, difficulty)`. `UNIQUE(challenge_id, difficulty)` garante até um item por dificuldade, `UNIQUE(challenge_id, question_id)` evita repetir o mesmo ID no dia. A transação de publicação também verifica a identidade canônica. Índices em `version_id` para impacto de retirada e `(question_id, challenge_id)` para consultar usos recentes. |

`content_format` da versão rege enunciado, alternativas e resolução. O texto de apoio tem formato próprio. Em todas as tabelas que registram permissão, `permitted` exige evidência preenchida. Usar `NOT NULL` e condições explícitas com `IS NOT NULL` onde a presença é obrigatória. Restringir exclusões de registros com referências publicadas. As tabelas de procedência registram a evidência na granularidade em que a permissão foi concedida, mesmo quando várias questões vierem da mesma prova. Uma tabela de instituições fica para quando houver necessidade de administrar essa relação. [Constraints e índices no PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html).

### Migrações iniciais (4.3A)

1. [Catálogo e evidências](../../supabase/migrations/20261130150000_question_catalog.sql) cria `question_catalog` para identidades, versões e alternativas, e `question_editorial` para procedência, textos de apoio, catálogo de figuras e triagem de duplicatas. Apoios precedem as versões que os referenciam. A futura leitura de apoios e figuras precisará de projeções que preservem a evidência editorial.
2. [Correção e calendário](../../supabase/migrations/20261130150100_question_grading_and_calendar.sql) cria `question_grading` para gabaritos e resoluções, e `challenge_admin` para desafios e itens. As FKs compostas usam chaves que a primeira migração já criou.

As migrações iniciais revogam o acesso de `PUBLIC`, `anon`, `authenticated` e `service_role` a seus schemas e tabelas. A Data API local fica desabilitada. A 4.4B.1 introduz o proprietário dedicado e a identidade restrita de migração.

Os campos, tipos e a nulabilidade seguem o dicionário. A origem usa os valores `authorial` e `external`. Para autoria própria, os campos de exame (`institution`, `exam_name`, `exam_year`, `phase`, `original_reference` e `official_url`) ficam ausentes. O banco aceita `content_format = 1` e valida os quatro corpos JSONB com `CASE`, que só mede o comprimento depois de confirmar que o valor é um array. As FKs bloqueiam a exclusão do registro referenciado, inclusive em rascunhos. Apoios e figuras registram momento e motivo da retirada juntos. A ordenação dos pares de duplicatas usa a collation `C`. Os índices de PK e unicidade atendem às consultas com as mesmas chaves.

A [suíte pgTAP](../../supabase/tests/question-bank.sql) comprova a estrutura e os índices, os vínculos compostos, os domínios fechados, a unicidade, as evidências locais, os hashes, as exclusões protegidas e a ausência de privilégios para os papéis públicos. A FK canônica garante a existência da referência, e um `CHECK` veda a autorreferência.

### Operações transacionais (4.3B)

A [migração de integridade editorial](../../supabase/migrations/20261130150200_editorial_integrity.sql) define a trava comum, os validadores e as operações de versão, fonte, apoio e recurso. A [migração do calendário](../../supabase/migrations/20261130150300_editorial_calendar.sql) acrescenta as operações de publicação, retirada e consolidação e instala as proteções nas dez tabelas existentes.

| Operação privada | Contrato |
|---|---|
| `question_editorial.approve_version(version_id)` | Promove um rascunho com evidência matemática, 2 a 5 alternativas contíguas, gabarito e resolução, procedência e permissão verificadas, sem triagem pendente no grupo. Valida os blocos e os recursos de todas as partes, incluindo o apoio. |
| `question_editorial.consolidate_questions(low_id, high_id, chosen_root, reviewer)` | Confirma o par pendente e redireciona em uma escrita todos os membros do grupo absorvido. A raiz escolhida é uma das duas raízes. Se o grupo absorvido contém versão aprovada, a nova raiz precisa ter uma versão aprovada própria. Uma verificação adiada até o fim da transação vincula a confirmação `same` ao grupo consolidado. |
| Escrita de itens em `challenge_admin.daily_challenge_items` | Reserva versões aprovadas da raiz, com autorização e sem bloqueio no grupo. O banco verifica os usos canônicos na janela de 100 dias em ambas as direções. Remover o item ou retirar o rascunho libera a reserva. |
| `challenge_admin.publish_challenge(challenge_id)` | Revalida cada item e exige exatamente três dificuldades e três identidades canônicas. Marca a composição como publicada, inclusive quando programada para uma data futura. |
| `question_editorial.withdraw_version`, `withdraw_support`, `withdraw_asset` e `revoke_source` | Recebem o ID e o motivo. Explicitam a retirada, preservam campos revisados e tornam indisponíveis desafios publicados que usam as versões atingidas. A revogação de fonte é por versão, conforme a granularidade da tabela. Para uma autorização compartilhada entre vários registros, a operação editorial deve identificar os registros afetados e revogá-los na mesma transação. |
| `challenge_admin.withdraw_challenge(challenge_id, reason)` | Retira uma composição em rascunho ou publicada, preservando seus itens, data e eventual instante de publicação. |

Escritas diretas sob a credencial administrativa passam pelas mesmas verificações. Triggers também protegem exclusões, mudanças de referência pelos dois lados e `TRUNCATE`. A alteração de uma raiz exige mover o grupo inteiro, com confirmação revisada da duplicidade. Ciclos, cadeias, desmembramentos e confirmações parciais falham. Se uma consolidação revelar conflito em um desafio ativo ou futuro publicado, o desafio passa a `withdrawn`. A reavaliação dessas publicações compara usos confirmados. Rascunhos são reavaliados ao publicar e podem ser refeitos se perderem elegibilidade. Composições encerradas mantêm estado, itens e IDs em operações de consolidação.

**Concorrência.** Execute escritas em `READ COMMITTED`. As funções de operação adquirem `pg_advisory_xact_lock(194831772, 43)` antes de ler o estado. Um trigger `BEFORE STATEMENT` usa a mesma trava para DML em todas as tabelas, incluindo os filhos. A trava dura até o fim da transação. Consultas separadas dentro das funções `VOLATILE` observam o estado confirmado depois da espera. O snapshot da instrução externa continua válido para a própria seleção de linhas. Quando uma escrita depende de leituras anteriores ou de localizar um conjunto completo de registros, adquira a trava com `question_editorial.lock_writes()` antes dessas leituras e execute a escrita em uma instrução posterior. Obtenha a trava comum antes de bloqueios de linha ou outras travas administrativas. Isolamentos diferentes falham nas escritas com SQLSTATE `0A000`. [Isolamento](https://www.postgresql.org/docs/17/transaction-iso.html) · [Travas](https://www.postgresql.org/docs/17/explicit-locking.html) · [Volatilidade](https://www.postgresql.org/docs/17/xfunc-volatility.html).

**Repetição.** A verificação abrange versões distintas do mesmo ID e todos os IDs do grupo. A própria composição fica fora da comparação. A janela atual é de 0 a 99 dias de distância, em ambas as direções. Durante o agendamento e a publicação, itens de rascunho reservam a identidade até a edição ou retirada do rascunho. Ao reavaliar publicações após uma consolidação, o banco compara usos confirmados e ignora esses rascunhos. Uma composição publicada conta mesmo quando futura. Uma composição retirada conta a partir da sua data lógica se teve publicação registrada, inclusive se foi cancelada antecipadamente. Rascunhos retirados sem publicação ficam fora da contagem. A regra usa o relógio em `America/Sao_Paulo`, consultado pelas validações depois da trava. O tratamento de cancelamentos antecipados na contagem histórica, o prazo das reservas, a reutilização, a distribuição temática e o horizonte operacional seguem para revisão na 4.8.

**Privilégios.** Na 4.3B, as operações editoriais executavam como `SECURITY INVOKER`. Desde a 4.4B.2, as oito entradas editoriais e as duas entradas de leitura e correção executam como `SECURITY DEFINER`, sob papéis executores `NOLOGIN`. Os auxiliares e os triggers continuam como `SECURITY INVOKER`. As rotinas usam `search_path` fixo e referências qualificadas aos objetos do produto. As migrações revogam explicitamente `EXECUTE` de `PUBLIC`, `anon`, `authenticated` e `service_role`. A administração e o proprietário retêm as capacidades inerentes a seus papéis. Os logins operacionais não podem desativar triggers ou administrar replicação. [Matriz e entradas autorizadas](#acesso-operacional-44b2).

### Auditoria integrada (4.3C)

A [migração corretiva](../../supabase/migrations/20261130150400_question_bank_audit.sql) mantém as dez tabelas e as quatro migrações anteriores. Restringe datas e instantes a valores finitos e calcula a distância entre datas sem extrapolar o domínio do PostgreSQL. Congela `storage_kind` e `object_key` desde a inserção do recurso. Rejeita uma decisão `distinct` dentro de um grupo e uma consolidação que contradiga uma decisão registrada. Alterar uma decisão editorial final exige um procedimento de revisão a definir.

A rotina interna que retira publicações por versão adquire a trava antes de iniciar o `UPDATE`. A [suíte concorrente](../../scripts/db-integration/editorial.mjs) reproduz a omissão de uma publicação confirmada durante a espera e comprova que ambas as composições são retiradas após a correção. Também demonstra que um `DELETE` direto pode retornar zero usando o snapshot da instrução original. Para escritas administrativas cujo conjunto de linhas dependa do estado concorrente, o contrato é adquirir a trava em uma instrução anterior. Os logins de runtime ficam sem DML direto. O editor opera pelas funções autorizadas.

A [suíte SQL da auditoria](../../supabase/tests/question-audit.sql) cobre escritas em lote, `MERGE`, `ON CONFLICT`, integridade das decisões, retirada de composição ativa, recursos retirados, limites da janela e a conversão imediatamente antes e depois da meia-noite em São Paulo. A 4.5 concluiu a camada de acesso a dados. A 4.7 prepara a importação e a aplicação dos controles editoriais. A publicação no banco fecha a composição. A disponibilização ao estudante depende da integração com a data oficial.

## Conteúdo e recursos

| Alternativa | Avaliação |
|---|---|
| Questão inteira em JSONB | Ingestão inicial simples. Alternativas, gabarito e calendário perderiam vínculos verificáveis por FK. Separar campos privados dependeria de projeções de um documento que contém as respostas. |
| Uma linha para cada tipo de bloco e célula | Dá controle relacional fino. Para arrays pequenos, exige mais joins e conversão para os mesmos blocos que o renderer já usa. |
| **Híbrido** | Normaliza vínculos consultados e reutilizados, reduzindo duplicação nesses relacionamentos. Mantém os blocos juntos e na ordem em que serão renderizados. |

JSONB é a representação de JSON armazenada pelo PostgreSQL. A ordem dos elementos de um array preserva a sequência dos blocos. A ordem das chaves de um objeto não faz parte do contrato. A primeira versão do formato mantém os quatro discriminantes existentes. Texto usa `text` com delimitadores inline, matemática usa `latex`, tabela usa `headers` e `rows`, e imagem guarda `assetId` mais `alt` e `caption?`. No servidor, o adaptador resolve `assetId` para um `src` autorizado e fornece as dimensões ao resolvedor de imagens. O resolvedor atual aceita apenas o catálogo local, portanto a integração futura de objetos exigirá ampliar essa fronteira. [Tipos e operadores JSONB](https://www.postgresql.org/docs/current/datatype-json.html).

- **Banco** — verificar que o corpo é um array JSONB não vazio, o formato e os campos locais. Na aprovação e na validação do calendário, conferir discriminantes e tipos básicos dos blocos, UUID no `assetId`, metadados de autorização, retirada e visibilidade. Um bloco de imagem passa pelo catálogo e contém `assetId`, texto alternativo e legenda opcional.
- **Aplicação** — validar cada bloco em tempo de execução na ingestão e antes de aprovar, pois os tipos TypeScript não validam dados recebidos. Verificar limites de tamanho, LaTeX compatível com as regras atuais e sem modo confiável, tabelas retangulares de strings, texto alternativo significativo em figuras informativas e IDs de recursos existentes. Ao ler, falhar de forma controlada diante de formatos desconhecidos ou dados inválidos. Só adicionar um novo `content_format` quando o formato mudar de modo incompatível.
- **Referências em JSONB** — uma FK comum não protege valores aninhados. A rotina de publicação resolve todos os IDs usados no enunciado, apoio, opções e resolução, inclusive suas permissões. As regras de escrita impedem apagar ou substituir arquivos associados a publicações. No volume inicial, a análise de impacto pode percorrer esses JSONBs sob demanda. Uma tabela de vínculos de recursos passa a fazer sentido quando a busca inversa ou a exclusão granular precisar de garantia declarativa.

**Figuras.** As chaves de armazenamento são imutáveis. Preferir objetos privados para o catálogo. Arquivos locais catalogados ficam fora de `public/` do Next.js e de outros diretórios servidos diretamente. A figura estática atual faz parte do protótipo e precisará passar pelo adaptador antes de entrar no catálogo com retirada controlada. URLs oficiais servem de referência, pois carregar de terceiros introduz risco de troca de bytes, indisponibilidade e rastreamento. Validar bytes, tamanho e dimensões. Preferir PNG, JPEG ou WebP e submeter SVG a revisão ou sanitização específica.

- **`presentation`** — pode compor enunciado, apoio ou alternativas. Nesses usos, a entrega exige que o recurso autorizado esteja vinculado à apresentação do desafio atual. Pode também aparecer na resolução.
- **`solution_only`** — a validação rejeita seu uso nos blocos de apresentação. Para os recursos entregues pela resolução, a correção emite acesso de curta duração, vinculado ao item confirmado e às figuras que compõem a resolução. O servidor verifica essa autorização e o estado do desafio, do item e do recurso a cada entrega. Uma confirmação admitida antes da virada pode autorizar os próprios recursos da resolução por tempo curto, enquanto o desafio continuar publicado e o item e os recursos permanecerem elegíveis quanto a retirada e permissão. Isso não admite nova correção após a virada.
- **Entrega e retirada** — a classificação orienta o fluxo, e a autorização depende das verificações do servidor. Para manter a retirada efetiva, preferir um endereço temporário que passe pelo servidor a entregar diretamente uma URL assinada do armazenamento, que poderia funcionar até expirar. Revalidar a retirada mesmo com um endereço ainda válido e impedir cache compartilhado de respostas sensíveis e de recursos sujeitos a retirada. Bytes já recebidos podem ter sido copiados.

## Integridade, procedência e publicação

**Constraints** são regras que o banco aplica a cada escrita. `NOT NULL` e `CHECK` validam a própria linha. `UNIQUE` impede repetições. FKs garantem existência e pertencimento. A FK da alternativa correta e a do item diário são compostas para validar o vínculo completo. Com as dificuldades restritas ao conjunto de três, linhas únicas por dificuldade garantem o máximo de três itens. A existência dos três exige verificar o conjunto inteiro.

Aprovar uma versão exige enunciado válido, 2 a 5 alternativas em posições contíguas a partir de 1, exatamente um gabarito da versão e resolução comentada. Exige também revisão matemática, procedência verificada, permissão comprovada e apoios e recursos elegíveis. A [política de procedência e autorização](../editorial/question-provenance.md) define a verificação editorial da evidência, a correspondência com os estados técnicos e os casos que permanecem fora do catálogo.

A unicidade do gabarito no banco diz respeito ao registro vinculado à versão. A [política de resolução e revisão editorial](../editorial/question-review.md) exige checar se exatamente uma alternativa é matematicamente correta e define o registro das evidências, o bloqueio por pendências e a revisão de versões corrigidas.

**Rastreabilidade.** A versão registra os métodos de validação matemática e a referência privada à ficha que confere enunciado, dificuldade, opções, gabarito e resolução. A revisão humana efetiva usa `math_reviewer_ref` e `math_reviewed_at`. Registros humanos legados preservam seus campos e deixam `math_review_methods` nulo. A decisão de aprovar e a liberação para publicação permanecem sob responsabilidade humana. A fonte, os textos de apoio e os recursos registram `provenance_reviewer_ref`, `provenance_reviewed_at` e evidência da permissão. As referências identificam responsáveis em um registro editorial controlado e ficam restritas à operação editorial. O fluxo pode usar referências internas estáveis sem criar contas ou tabelas de revisores. A evidência deve poder ser recuperada durante a revisão. A aprovação captura o conjunto conferido e guarda apenas os dados pessoais indispensáveis.

**Publicação atômica.** A transação preserva o estado anterior se qualquer validação falhar. A publicação congela a composição e os vínculos com as versões originais. Um desafio publicado só pode transitar para `withdrawn`, e um rascunho pode ser publicado ou retirado. O estado de retirada é terminal.

### Imutabilidade editorial

- **`draft`** — estado obrigatório na criação. Permite editar enunciado, alternativas, gabarito, resolução e procedência. Pode passar para `approved` ou `withdrawn`. A aplicação editorial deve vincular a revisão ao conteúdo exato submetido, inclusive depois de uma edição no rascunho.
- **`approved`** — congela conteúdo e metadados revisados, inclusive antes do agendamento. Correções exigem nova versão e revisão. Apoios e recursos com verificação concluída e permissão passam a ter corpo, bytes e metadados aprovados congelados, incluindo a visibilidade. Uma correção gera um novo ID de apoio ou recurso. Versões aprovadas continuam ligadas às revisões usadas originalmente.
- **`withdrawn`** — estado terminal com motivo e momento registrados. O banco congela o conteúdo e as evidências, bloqueia novos agendamentos e retira os desafios publicados dependentes, preservando os vínculos históricos. A retirada de apoio ou recurso alcança também dependências indiretas em JSONB. A atualização de permissão de fonte para `denied` exige a retirada da versão e mantém a evidência e o motivo original já registrados.
- **Remoção excepcional** — retirar primeiro a composição do serviço. A operação administrativa restrita remove bytes e metadados que não possam ser retidos, inclusive cópias sob controle do serviço. Manter apenas o registro mínimo da indisponibilidade e as referências permitidas. Se for obrigatório apagar uma versão e seus vínculos, tratar as dependências na mesma operação e preservar, quando permitido, o desafio retirado com registro da lacuna, sem inventar uma versão substituta.

### Duplicatas e identidade canônica

A [política de duplicidade e equivalência matemática](../editorial/question-deduplication.md) define os critérios para consolidar duplicatas e preservar equivalentes com valor pedagógico. As equivalências entre identidades próprias exigem conferência editorial da janela de 100 dias e do próprio desafio, pois as verificações atuais operam pela identidade canônica.

`question_duplicate_candidates` guarda a análise editorial do par. Enquanto `pending`, os dois grupos envolvidos ficam fora de novos agendamentos e publicações até decisão humana. `distinct` libera a avaliação individual. Ao confirmar `same`, escolher uma raiz editorial que represente o grupo e apontar todas as demais `questions` diretamente para ela. O `question_id` original continua identificando a questão e suas versões. Cada fonte e sua permissão permanecem ligadas à versão correspondente. A permissão de uma fonte não autoriza o conteúdo de outra.

A consolidação passa pela mesma trava transacional usada na publicação. A FK autorreferente garante que a raiz exista. A operação editorial garante que a raiz tenha FK canônica nula e que o grupo fique sem cadeias ou ciclos. Se dois grupos forem unidos, todos os membros passam a apontar à mesma raiz. O calendário agenda apenas versões elegíveis da raiz e consulta ocorrências passadas por todos os IDs do grupo. Reavaliar composições agendadas após cada consolidação. Rascunhos podem ser refeitos antes de publicar. Se a consolidação revelar uma violação em uma composição ativa ou futura já publicada, retirá-la de maneira explícita. Desafios encerrados mantêm IDs e versões originais. A análise de repetições passa a reconhecer a equivalência, preservando o que de fato foi servido.

## Calendário, identidade e integração

**Calendário explícito.** Preparar e aprovar datas com antecedência. `published` indica composição fechada, e a página diária só libera a composição da data corrente. O PostgreSQL captura seu horário efetivo no início da operação autorizada e determina a data oficial em `America/Sao_Paulo`. A operação usa essa data em conjunto com a elegibilidade e os vínculos lidos em um snapshot coerente. Usar `date` para a data do desafio e `timestamptz` para instantes de publicação e retirada. Apresentação e correção exigem a data oficial e o estado `published`. Um desafio futuro, em rascunho ou retirado fica indisponível. [Conversões de data e fuso no PostgreSQL](https://www.postgresql.org/docs/17/functions-datetime.html).

Uma seleção determinística por data reduziria trabalho editorial, mas, sem congelar o catálogo usado na escolha, a entrada ou retirada de uma questão poderia mudar composições já vistas. Um gerador futuro pode sugerir itens e gravar um calendário antes da publicação. Para a meta de 100 dias sem repetição, combinar a verificação da **identidade canônica** no banco com a [conferência editorial por par equivalente](../editorial/question-deduplication.md#janela-de-publicação). Considerar versões históricas e datas futuras conforme a regra da janela. A dificuldade com menos opções elegíveis limita a sequência, mesmo se o catálogo bruto tiver 300 registros. Em caso de escassez, ausência de versão válida ou retirada, exibir indisponibilidade comum a todos. Não publicar composição parcial, repetir silenciosamente ou trocar o item sob o mesmo ID. Uma política de edição substitutiva posterior exigiria decisão própria.

**Distribuição temática.** Ao compor o calendário, priorizar três assuntos diferentes no dia e buscar equilíbrio ao longo das datas, conforme relevância pedagógica e oferta elegível. Essa preferência admite dias com assuntos repetidos e dispensa cotas iguais. A composição completa, a integridade, a autorização e as regras de repetição continuam sendo requisitos de publicação.

| Identidade | Uso |
|---|---|
| `question_id` | A questão editorial ao longo de revisões. Referência para catálogo, fontes e histórico original. |
| Identidade canônica | A raiz do grupo consolidado. Referência para as verificações de repetição do banco. |
| `version_id` | O conteúdo, a classificação temática, a dificuldade, as opções e a correção que valem juntos. As posições das alternativas podem mudar entre versões. O gabarito referencia o ID da opção no escopo da versão. |
| `challenge_id` e `challenge_date` | O desafio oficial e a data de Brasília que o identifica no calendário. |
| `item_id` | O uso de uma versão em um desafio. Chave recomendada para rascunhos e respostas dentro do desafio e entrada da futura Server Action junto com o ID da alternativa. |

**Desempenho histórico.** O vínculo entre item e versão é a referência arquitetural para preservar a dificuldade e o assunto apresentados ao estudante. As estatísticas devem manter a associação histórica com a classificação principal da versão respondida, inclusive se o catálogo ganhar nova versão, o rótulo temático mudar ou uma duplicata for consolidada. Em caso de retirada, aplica-se a política de retenção autorizada. A taxonomia ativa define a identidade temática estável. A Sprint 05 deve definir como obter e guardar essa associação no progresso local. A modelagem de contas e tentativas sincronizadas pertence ao planejamento da Sprint 06.

O layout compartilhado atual mantém os provedores ao mudar a dificuldade. A integração futura deve entregar o ID do desafio a um limite de estado controlado pelos dados carregados no servidor e montá-lo com uma chave por desafio. Os mapas são indexados por item e sobrevivem à troca de dificuldade no mesmo dia. Quando a aplicação observar novo desafio, troca-se o escopo dos dois provedores juntos. A requisição de confirmação captura `item_id`, a alternativa e o escopo do desafio. A correção usa a data oficial capturada no início da operação no PostgreSQL e valida a versão fixada, o estado publicado e a elegibilidade. Após a virada, o PostgreSQL retorna indisponibilidade para um item do dia anterior, mesmo se o Next.js recebeu o pedido antes da virada. A interface poderá identificar a expiração ao revalidar o escopo do desafio. Uma resposta tardia só atualiza o escopo original se ele ainda estiver montado.

**Caches e navegação.** Consultar a data vigente no servidor também ao navegar entre dificuldades e pelo histórico do navegador. No MVP, excluir dados diários do cache compartilhado e impedir que prefetch ou cache de navegação reaproveitem uma resposta de outra data como desafio atual. Revalidar a aba na virada quando ativa, ao voltar ao primeiro plano e ao restaurar pelo histórico do navegador. O cliente pode solicitar a revalidação, e o servidor decide a data. A confirmação continua protegida se a tela ainda exibir dados antigos. Caso se adote cache depois, condicionar a leitura à data oficial e à elegibilidade atual, com expiração na virada e invalidação por retirada.

## Segurança e acesso

O navegador fala com o **Next.js** e o MVP mantém acesso sem autenticação obrigatória para estudantes. A Data API fica desabilitada e as tabelas privadas ficam sem RLS. A fronteira do banco usa schemas privados, privilégios de objetos e papéis restritos. As credenciais ficam somente no servidor, em configuração privada, com rotação e sem exposição a bundles, payloads ou logs. [Segurança da Data API](https://supabase.com/docs/guides/api/securing-your-api).

### Provisionamento e ownership (4.4B.1)

| Identidade | Login | Responsabilidade |
|---|---|---|
| Administrador inicial | Conforme a infraestrutura | Provisionar papéis e credenciais, aplicar as cinco migrações legadas e executar a transferência inicial de propriedade. |
| `ensinamath_migrator` | Sim | Aplicar mudanças futuras e manter o histórico de migrações. |
| `ensinamath_owner` | Não | Possuir os cinco schemas, as tabelas, seus objetos dependentes e as rotinas auxiliares. |
| `ensinamath_editor` | Sim | Consultar o acervo completo e executar operações editoriais autorizadas. |
| `ensinamath_read` e `ensinamath_grading` | Sim | Executar as operações privadas de leitura e correção. |
| `ensinamath_editor_exec`, `ensinamath_read_exec` e `ensinamath_grading_exec` | Não | Possuir as funções de entrada e usar os grants por finalidade. |

Os oito papéis têm `NOINHERIT`, `NOSUPERUSER`, `NOBYPASSRLS`,
`NOCREATEROLE`, `NOCREATEDB` e `NOREPLICATION`. As únicas associações
do grafo EnsinaMath ligam o migrador ao proprietário e aos três
executores, com `SET TRUE, INHERIT FALSE, ADMIN FALSE`. Os quatro
logins recebem `CONNECT`. Os logins operacionais seguem sem
associações a outros papéis. `PUBLIC`, `anon`, `authenticated` e
`service_role` ficam sem grants nos schemas, tabelas e funções do
produto. O `BYPASSRLS` já existente de
`service_role` permanece sob controle da plataforma.

O [provisionamento administrativo](../../supabase/provision-question-bank-roles.sql)
valida atributos, configurações de papel, associações, capacidade de criação
e ownership antes de conceder acesso. O destino precisa ter `CREATE` e
`TEMP` de banco e `CREATE` nos schemas compartilhados fechados aos papéis
EnsinaMath. No banco descartável, o executor revoga os grants de
`PUBLIC` no banco e no schema `public` recém-criados antes do provisionamento.
O administrador aplica a [transição de ownership](../../supabase/migrations/20261130150500_question_bank_ownership.sql).
Os índices, tipos derivados de tabela e TOAST acompanham as tabelas. Os
triggers e as constraints mantêm seus vínculos. O histórico da CLI e os
objetos da plataforma continuam com seus donos.

O migrador usa `USAGE` em `supabase_migrations`, `SELECT (version)`
e `INSERT (version, name, statements)` em `schema_migrations`, sem
privilégios de alteração, exclusão ou criação nesse schema. A CLI 3.4.0
dispensa o DDL do histórico quando encontra essas colunas previamente
provisionadas. O arquivo de migração futuro usa `SET LOCAL ROLE` no
lote transacional da CLI e `RESET ROLE` antes do registro no histórico.
O teste cobre `db push --skip-vault`, dry-run, reexecução e rollback.
Operações da CLI que reparam o histórico, aplicam seeds ou exigem novo
DDL administrativo extrapolam esses grants. O destino hospedado e
outras versões da CLI exigem validação própria. [Histórico na CLI 3.4.0](https://github.com/supabase/cli/blob/v3.4.0/apps/cli/src/command-internal/migration-history.ts).

Os defaults globais **neste banco**, para o proprietário, os três
executores e o migrador, removem `EXECUTE` em rotinas e `USAGE` em
tipos de `PUBLIC`. Uma revogação restrita ao schema não remove os
grants globais do criador. Tabelas, views, sequências e schemas já
nascem sem grants a terceiros no padrão nativo. A migração rejeita
defaults adicionais a terceiros para esses criadores. Os defaults
dos criadores da plataforma ficam intactos. Os tipos de linha e
arrays gerados pelas tabelas legadas mantêm a ACL implícita de tipo.
A resolução desses nomes exige `USAGE` no schema privado correspondente.
Os privilégios dos objetos existentes são tratados separadamente.
[Privilégios padrão no PostgreSQL 17](https://www.postgresql.org/docs/17/sql-alterdefaultprivileges.html).

### Acesso operacional (4.4B.2)

| Papel | `USAGE` | Dados e execução |
|---|---|---|
| `ensinamath_migrator` | `supabase_migrations` | `SELECT (version)` e `INSERT (version, name, statements)` no histórico. Pode assumir explicitamente o proprietário e os três executores. |
| `ensinamath_owner` | Cinco schemas do produto | Propriedade dos schemas, tabelas e auxiliares. `EXECUTE` nas oito entradas editoriais. |
| `ensinamath_editor` | Quatro schemas de dados | `SELECT` nas dez tabelas iniciais e nas três da taxonomia. `EXECUTE` nas oito operações. |
| `ensinamath_read` | `challenge_access` | Somente `EXECUTE` em `read_today()`. |
| `ensinamath_grading` | `challenge_access` | Somente `EXECUTE` em `grade_item(uuid, text)`. |
| `ensinamath_editor_exec` | Quatro schemas de dados | Leitura necessária às rotinas e triggers editoriais. Atualização restrita às colunas abaixo. |
| `ensinamath_read_exec` | `challenge_access`, `challenge_admin`, `question_catalog`, `question_editorial` | Leitura por coluna do calendário, elegibilidade, conteúdo de apresentação e atribuição. Nenhum grant em `question_grading`. |
| `ensinamath_grading_exec` | Cinco schemas do produto | Leitura por coluna do calendário, elegibilidade, IDs das alternativas, resposta da versão e metadados de recursos da resolução. |

O executor editorial atualiza `questions.canonical_question_id`,
`question_duplicate_candidates.(status, reviewer_ref, reviewed_at)`,
`question_sources.permission_status`, `question_versions` (`status` e
campos de retirada), `supporting_texts` e `content_assets` (campos de
retirada), e `daily_challenges` (`status`, `published_at` e campos de
retirada). A leitura de linhas completas desse executor se limita a
`question_versions` e `daily_challenge_items`, que alimentam validadores
de tipos compostos. O executor de leitura e o de correção usam três
auxiliares invocadores, `logical_date_at(timestamptz)`,
`eligible_items(date)` e `project_content(jsonb, boolean)`. A migração
lista todas as colunas e assinaturas, e o teste compara a matriz com as
ACLs do catálogo e os privilégios efetivos. [Migração operacional](../../supabase/migrations/20261130150600_question_bank_operational_access.sql) · [Verificações de privilégios](../../scripts/db-integration/privileges.mjs).

As oito entradas são `question_editorial.approve_version(uuid)`,
`consolidate_questions(text, text, text, text)`, `withdraw_version(uuid, text)`,
`withdraw_support(uuid, text)`, `withdraw_asset(uuid, text)`,
`revoke_source(uuid, text)`, `challenge_admin.publish_challenge(uuid)` e
`withdraw_challenge(uuid, text)`. Elas retornam `void` e preservam as
regras, diagnósticos editoriais e a trava transacional. O proprietário
administrativo também pode executá-las para manter a operação de manutenção.
O editor fica sem DML direto, DDL e delegação. Seus demais fluxos de
preparação editorial serão implementados em etapas futuras.

As dez entradas usam `SECURITY DEFINER`, propriedade nos respectivos
executores `NOLOGIN`, SQL estático, objetos do produto qualificados e
`search_path` fixado em `pg_catalog, pg_temp`. O migrador cria as rotinas
diretamente sob seus executores usando `SET LOCAL ROLE`. Na mesma
transação, a migração fecha `EXECUTE` aos papéis não autorizados e revoga
o `CREATE` temporário nos schemas. Os grants externos são concedidos sem
opção de delegação. As rotinas auxiliares seguem como `SECURITY INVOKER`.
O trigger `check_duplicate_confirmation()` também permanece invocador.
Ao executar no `COMMIT` ou em `SET CONSTRAINTS … IMMEDIATE` após a
consolidação, ele lê a raiz diretamente de `question_catalog.questions`,
usando o `SELECT` que o editor já possui. Assim, a verificação sobrevive
ao retorno da função privilegiada e a assinatura do trigger fica privada.
[SECURITY DEFINER no PostgreSQL 17](https://www.postgresql.org/docs/17/sql-createfunction.html) · [Privilégios no PostgreSQL 17](https://www.postgresql.org/docs/17/ddl-priv.html).

#### Contratos para a integração 4.5

| Chamada | Retorno SQL `jsonb` |
|---|---|
| `challenge_access.read_today()` | `{ challengeId, date, items }`, ou `NULL` se a composição estiver indisponível. `date` é `YYYY-MM-DD` em Brasília. `items` contém três itens ordenados em `easy`, `medium`, `hard`. |
| `challenge_access.grade_item(item_id uuid, alternative_id text)` | `{ correct, correctAlternativeId, solution }` para item e opção válidos. `correct` é booleano, `correctAlternativeId` é texto e `solution` é um array de blocos. Item, data, versão, dependência ou alternativa inelegíveis resultam no mesmo `NULL` SQL. |

Cada item de leitura traz `itemId`, `difficulty`, `subject`, `subtopic`,
`statement`, `attribution`, `alternatives` e `support`.
`alternatives` contém objetos `{ id, content }` em ordem de posição.
`support` é `null` ou `{ id, content, sourceLabel, sourceUrl }`, com
`sourceUrl` anulável. `attribution` traz `kind` (`authorial` ou
`external`) e, quando preenchidos, `author`, `sourceName`, `institution`,
`examName`, `examYear`, `phase`, `originalReference` e `officialUrl`.
Os identificadores de desafio, item, apoio e recursos são UUIDs. O
identificador da alternativa é texto no escopo da versão fixada.

**Validação em runtime (4.5B).** Os contratos de apresentação e correção
são independentes dos tipos editoriais. Os validadores puros recebem
`unknown`, rejeitam chaves inesperadas em qualquer nível e reconstroem
apenas os campos previstos. Um corpo inválido invalida todo o retorno.
Os resultados distinguem dados válidos, indisponibilidade (`NULL` SQL)
e dados inválidos. As falhas devolvem apenas uma categoria, sem valores
recebidos. A data civil é validada sem recalcular a data oficial. UUIDs
usam o formato hifenizado `8-4-4-4-12`, com qualquer versão.

IDs de alternativa devem ter Unicode bem formado e até **256 bytes em
UTF-8**, com pelo menos um caractere que não seja espaço em branco e sem
NUL. A mesma regra vale para alternativas da apresentação, parâmetros de
correção e `correctAlternativeId`. O identificador aceito é preservado
na íntegra, incluindo caixa, espaços e composição Unicode. A ingestão
futura deve aplicar esse teto antes de gravar, pois o SQL não o impõe.
Na criação editorial, prefira IDs ASCII simples. A validação aceita
identificadores Unicode que atendam ao contrato.
[Contratos e validadores](../../src/features/daily-challenge/challenge-contracts.ts).

Os blocos usam `{ kind: "text", text }`, `{ kind: "math", latex }`,
`{ kind: "table", headers, rows }` ou
`{ kind: "image", assetId, alt, caption?, resource }`. Cabeçalhos e células
são reconstruídos como strings, e objetos internos inesperados invalidam
o bloco. `resource` contém `mimeType`, `width`, `height`, `sourceLabel`
e, quando preenchida, `sourceUrl`. O identificador de recurso é opaco. A
apresentação só admite recursos `presentation`. A solução pode incluir
`solution_only` e retorna apenas depois de validar o item e a alternativa.
Chaves de armazenamento, dados de importação, evidências e campos extras
ficam fora da projeção. A aprovação valida as dependências e congela
os registros verificados. Retiradas de recursos, apoios, fontes e versões
propagam a indisponibilidade por versionamento e calendário. A consulta
revalida a data, a versão aprovada, a fonte, o apoio, a raiz canônica e
candidatos pendentes. A projeção também confere a elegibilidade das imagens
usadas em sua resposta.

Cada chamada `VOLATILE` captura uma vez `clock_timestamp()` na entrada.
`logical_date_at` converte esse instante em `America/Sao_Paulo`. Uma
transação aberta antes da virada usa a data da chamada, sem carência.
Em `READ COMMITTED`, a consulta de dados da função recebe um snapshot
novo. A elegibilidade e a projeção usam esse mesmo snapshot, inclusive
nas auxiliares `STABLE`. Se a retirada tiver sido confirmada antes dele,
o conteúdo fica indisponível. Uma chamada já admitida conserva a data e
o snapshot da sua operação e pode terminar após uma retirada ou virada.
Uma chamada posterior reavalia ambos. Os demais isolamentos retornam
SQLSTATE `0A000`, mensagem `challenge_requires_read_committed`.
[Relógio e fuso no PostgreSQL 17](https://www.postgresql.org/docs/17/functions-datetime.html) · [Volatilidade e snapshots](https://www.postgresql.org/docs/17/xfunc-volatility.html) · [READ COMMITTED](https://www.postgresql.org/docs/17/transaction-iso.html).

A camada de acesso valida formato e tamanho dos parâmetros antes de
enviar `uuid` e `text` pelo driver, mapeia `NULL` para indisponibilidade
e sanitiza erros do driver, inclusive falhas de conversão anteriores à
entrada da função. A revalidação no cliente e a entrega HTTP de recursos
ficam para a integração. O Next.js ainda usa os dados em memória.
[Parâmetros no PostgreSQL](https://www.postgresql.org/docs/17/libpq-exec.html).

**Acesso PostgreSQL (4.5C).** `readToday()` usa o pool `read`, e
`gradeItem()` valida os parâmetros antes de usar o pool `grading`. Cada
operação executa uma única consulta estática com a assinatura autorizada.
A correção passa UUID e texto como parâmetros separados. O módulo é
`server-only` e aceita uma única linha com a coluna `payload`. `NULL`
resulta em `unavailable`. Estrutura inválida resulta em `invalid_payload`,
entrada inválida em `invalid_input` e falha da camada de banco em
`database_error`. As falhas retornam somente sua categoria. As operações
entregam no servidor os modelos da 4.5D.

A conferência de `correct` compara o identificador submetido com
`correctAlternativeId` exatamente como recebido. As colunas de ID usam
a collation padrão do banco. O contrato exige comparação determinística,
em que diferenças de caixa, espaços e composição Unicode distinguem
identificadores. Verifique essa propriedade antes de habilitar outro
ambiente. [Acesso da feature](../../src/features/daily-challenge/challenge-access.ts) · [Collations no PostgreSQL 17](https://www.postgresql.org/docs/17/collation.html#COLLATION-NONDETERMINISTIC).

Na integração, o executor registra os mesmos pools com as credenciais
efêmeras dos dois logins restritos, somente no processo Node de teste.
O banco e as identidades são conferidos antes das chamadas da feature.
A suíte roda nos destinos descartáveis da instalação limpa e da
atualização com dados sintéticos. Cada importação do teste usa os pools
da sua própria rota, sem reaproveitar o módulo associado à outra.
A configuração de runtime continua limitada ao destino de desenvolvimento.
[Testes PostgreSQL da camada](../../scripts/db-integration/operational.mjs).

**Modelos do desafio diário (4.5D).** `DailyChallengePresentation` e
`DailyChallengeItem` preservam os identificadores, a data oficial, a ordem
dos itens e alternativas, a atribuição pública e o apoio embutido com seu
ID compartilhado. `DailyItemGrade` expõe o resultado e a solução do item
corrigido. Como a projeção SQL já tem a estrutura necessária, os parsers
da 4.5B constroem esses modelos durante a validação. A camada de acesso
entrega o valor validado diretamente, sem uma segunda reconstrução.

O modelo reutiliza a dificuldade e os blocos de texto, matemática e
tabela do protótipo. A imagem usa `assetId`, texto alternativo, legenda
opcional e metadados públicos. `sourceUrl` serve para atribuição. O
endereço de entrega pertence à integração futura de recursos.

Leitura, validação e correção usam o mesmo tipo de resultado, com as
categorias possíveis em cada operação. As falhas carregam apenas a
categoria e `unavailable` mantém a semântica de `NULL` SQL. A futura
interface apresentará as mensagens e revalidará após virada ou retirada.
[Modelos e tipo de resultado](../../src/features/daily-challenge/challenge-models.ts).

**Auditoria da DAL (4.5E).** Os validadores rejeitam strings vazias ou
compostas apenas por espaços ASCII nos campos que têm restrição SQL de
texto não vazio. Isso vale para assunto, subassunto, rótulos de fonte e
tipo MIME. Campos opcionais de atribuição mantêm a semântica do SQL.

As duas rotas exercitam a mesma DAL com leitura publicada, gabarito
Unicode de 256 bytes, rejeição de entrada de 257 bytes, apoio
compartilhado, referência externa alfanumérica, indisponibilidade e
retirada entre operações. Os testes conferem a collation efetiva das
duas colunas de ID e a igualdade exata com os dados retornados. A
concorrência editorial usa uma cópia descartável da instalação limpa
para isolar suas escritas das fixtures da DAL. A configuração hospedada
e a integração com a interface seguem pendentes.
[Regressões de contrato](../../tests/challenge-contracts.test.mjs) · [Regressão do carregador](../../tests/challenge-access.test.mjs).

**Proteção contra abuso.** A trava atual evita repetir pela interface da mesma aba. Segurança dos dados impede acesso indevido a gabaritos e recursos, mesmo para quem repete chamadas. Disponibilidade mede se o serviço continua respondendo sob carga. Antes de publicar, avaliar limitação de taxa e carga nas rotas de leitura e correção, com resposta previsível ao atingir o limite. Limitação de taxa protege capacidade e não garante uma tentativa por estudante anônimo. Avaliar falsos positivos em redes compartilhadas, retenção e minimização dos dados técnicos. Nenhum mecanismo de identificação integra esta proposta.

### Auditoria integrada de segurança (4.4B.3)

A instalação limpa e a atualização com dados sintéticos conferem as ACLs
por banco, schema, relação, coluna e assinatura. Os quatro logins têm
`CONNECT` no destino descartável. `TEMP`, `CREATE` e a delegação de
`CONNECT` ficam fechados. O caso com `TEMP` concedido apenas durante o
teste diferencia DDL temporário de DDL permanente. Os oito papéis ficam
sem permissão para alterar `session_replication_role`. Configurações de
sessão como `TimeZone` permanecem disponíveis e a data oficial usa fuso
fixo no servidor.

A migração de auditoria corrige uma falha de integridade na saída do
projetor. O teste usa cabeçalho com duas colunas e linha com uma célula,
além de um cabeçalho vazio. Esses blocos agora invalidam o corpo. Uma
tabela com cabeçalho válido e sem linhas continua disponível. A projeção
é compartilhada por apresentação e resolução e preserva as ACLs e os
dados existentes. A ingestão e a aprovação editorial ainda precisam
validar o conteúdo submetido. O SQL não identifica uma resposta escrita
por engano no enunciado ou em outro campo público.
[Migração de projeção](../../supabase/migrations/20261130150700_question_bank_table_projection.sql) · [Regressão pgTAP](../../supabase/tests/question-audit.sql).

A [validação editorial de tabelas](../../supabase/migrations/20261201120100_question_bank_table_validation.sql)
usa as mesmas regras da projeção para cabeçalhos, largura e células de texto.
Versões legadas aprovadas continuam intactas, mas uma tabela inválida bloqueia
um novo agendamento.

Em teste com os logins reais, uma triagem pendente pode tornar a leitura
indisponível enquanto outro item do mesmo desafio segue elegível para
correção. A retirada confirmada do desafio bloqueia ambas as operações
em snapshots posteriores. O teste da virada exercita o conversor com
instantes explícitos imediatamente antes e depois da meia-noite. Os
testes das entradas usam o relógio real, transações antigas, fusos de
sessão divergentes e retiradas confirmadas. A disponibilidade continua
sujeita à carga e à duração das transações. O MVP permite chamadas de
correção repetidas.

Para a 4.5, validar parâmetros e respostas em tempo de execução, usar
uma credencial por finalidade, mapear `NULL` para indisponibilidade e
preservar a sanitização de erros. Revalidar o desafio após a virada ou
retirada e manter a entrega de recursos privados fora dos caminhos
públicos. Antes de liberar um destino hospedado, verificar os grants
efetivos e o papel observado em cada conexão, o provisionamento e a
aplicação restrita com histórico, o isolamento e snapshots com o pooler
escolhido, TLS com verificação de cadeia e nome, e a configuração da Data
API. Confirmar as permissões dos schemas compartilhados sem alterar em
bloco os objetos administrados pela plataforma.

## Taxonomia matemática (4.6A.3.2 e 4.6A.3.3)

A migração de estrutura (`20261201120200`) cria três tabelas privadas e a FK de classificação principal. A migração de ativação (`20261201120300`) carrega o vocabulário editorial inicial de 17 assuntos e 111 subassuntos, torna a FK obrigatória e exige rótulos vigentes em novas aprovações. O procedimento excepcional usa um mapa revisado por UUID e conserva conteúdo, rótulos aprovados e calendário. A leitura e a correção preservam seus contratos. Permanecem cinco schemas privados, oito papéis e as dez entradas autorizadas. [Taxonomia matemática e procedimento de transição](../editorial/mathematical-taxonomy.md)

## Desempenho, riscos e implementação

A leitura diária usa a data única do calendário, os itens vinculados ao desafio e as alternativas ordenadas por versão. A correção restringe o item ao conjunto elegível da data e vincula a opção e a resposta à versão. A entrega de recursos, os índices adicionais e a busca textual devem acompanhar as consultas das próximas etapas.

### Pipeline de importação

A fundação 4.7A oferece uma CLI privada e a entrada restrita `question_editorial.import_draft(jsonb, text)`. A entrada insere exclusivamente a versão inicial em `draft`, devolve os IDs existentes em reexecuções idênticas e rejeita divergências. O planejamento abaixo descreve também a preparação e revisão posteriores. [Contratos, permissões e operação local](../development/ingestion.md)

Os materiais de referência informados são **Foco na Questão**, do Professor Ferretto, com 100 questões anunciadas, e **Matemática Online**, de Alisson Marques, com 1.000 anunciadas. As contagens não são estimativa de questões elegíveis. A compilação e o exame original são referências distintas, e cada permissão deve cobrir o uso pretendido.

1. **Identificar.** Atribuir uma `ingest_key` estável por documento lógico, edição e identificador de registro na origem. Quando não houver identificador, manter uma chave editorial persistente ligada à localização, preservando o mapeamento entre reexecuções. Registrar documento, páginas, referência original do exame, lote de origem e SHA-256 do arquivo quando disponível. Mudança de hash sinaliza revisão do material. O hash não compõe a identidade de reexecução por si só nem comprova equivalência ou autorização.
2. **Preparar candidatos.** Confirmar a base para o armazenamento integral antes de gravar `draft`. Isolar os demais casos em [triagem privada de metadados](../editorial/question-provenance.md#triagem-e-aprovação). Se o armazenamento estiver permitido mas a publicação ainda depender de verificação, manter a permissão `unverified`. Processar cada registro gravável em uma transação que grava a questão, a versão e suas relações juntas. A chave única permite retomar um lote com segurança. Para a mesma chave e conteúdo correspondente, o importador reutiliza a identidade persistida e devolve os IDs existentes da questão e da versão. Conteúdo divergente sob a mesma chave retorna `import_conflict`, inclusive quando a versão existente está em `draft`. Alterações de conteúdo seguem o [fluxo editorial de revisão](../editorial/question-review.md). Materiais distintos que remetem ao mesmo item original preservam suas fontes e entram na triagem de duplicatas.
3. **Tratar falhas e promover.** Registrar resultado por chave e lote, com falhas reenviáveis sem repetir os sucessos. Revalidar conteúdo, permissão, procedência, revisão matemática e triagem antes de promover. Em falhas parciais, os registros já gravados continuam candidatos. Nenhum lote publica automaticamente uma questão ou desafio.

### Pendências e plano futuro

**Infraestrutura local.** No Windows, o Compose administra o PostgreSQL
de desenvolvimento em `127.0.0.1:54322` e o ambiente descartável de
integração em `127.0.0.1:54323`. O executor de integração comprova
o vínculo entre contêiner, rede, volume, publicação e identidade do
cluster antes de aplicar migrações ou remover recursos.
A CLI 3.4.0 opera em diretório isolado com destino explícito e
`db push --skip-vault`, precedido de `--dry-run`. O executor verifica a
ordem, o histórico e a reexecução das migrações. O pgTAP roda dentro
do contêiner e valida o schema definitivo e o sintético. Os testes de driver
usam papéis e dados sintéticos para exercitar leitura e correção. Uma suíte
separada conecta os quatro logins definitivos e confirma o fechamento do
produto na instalação limpa e na atualização com dados.
Consulte o [guia de testes de integração](../development/testing.md#integração-postgresql).

O vocabulário temático inicial e os papéis do banco estão definidos. A 4.7 encerrou a importação e a aprovação do acervo inicial no catálogo local. O [guia editorial](../editorial/README.md) consolida as políticas e os critérios aplicados. Permanecem em aberto a operação de retenção em produção, a entrega controlada de recursos ao frontend e a proteção contra abuso. A edição do calendário precisa confirmar a distribuição após considerar duplicatas e equivalências e delimitar o horizonte de agendamento.

1. Operacionalizar a revisão e a retirada, verificar os direitos de uso dos materiais candidatos e tratar a proteção contra abuso antes da integração pública.
2. A 4.4B.2 define os grants, as oito operações editoriais e as funções de leitura e correção. A suíte cobre instalação limpa e atualização com dados sintéticos, além de testar chamadas em sessões autenticadas com os papéis definitivos. [Invariantes editoriais](../../supabase/tests/question-editorial.sql) · [Concorrência](../../scripts/db-integration/editorial.mjs) · [Acesso operacional](../../scripts/db-integration/operational.mjs).
3. A 4.7 concluiu o piloto, ensaiou a ingestão reexecutável e aprovou as 300 versões autorais do acervo inicial. [Encerramento técnico](../development/ingestion.md#encerramento-da-47)
4. Na 4.8, planejar a distribuição no calendário oficial e validar a composição e a janela de 100 dias, incluindo pares de equivalência entre raízes distintas. Na 4.9, integrar o desafio e a disponibilização controlada de recursos. Validar retiradas, horário oficial, cache, prefetch e concorrência.
5. Vincular os provedores ao desafio diário e testar virada, navegação e respostas pendentes. Preparar o catálogo ampliado em lotes revisados e autorizados.
