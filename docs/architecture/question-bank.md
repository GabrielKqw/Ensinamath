# Banco de questões do EnsinaMath

**Status · arquitetura aprovada na revisão 4.1B — Sprint 04.** A implementação do banco, das regras operacionais e da integração com o calendário está planejada. O protótipo usa dados em memória e questões autorais. O escopo vigente e as etapas de entrega estão na [especificação de produto](../product/specification.md) e no [roadmap](../product/roadmap.md).

## Requisitos e decisão

O MVP tem como meta 300 questões elegíveis, 100 de cada dificuldade, e 100 dias sem repetir questões equivalentes, condicionados ao acervo. Cada data em `America/Sao_Paulo` recebe uma questão fácil, uma média e uma difícil, iguais para todos. O acervo inicial exige 2 a 5 alternativas, exatamente um gabarito, resolução didática, revisão matemática, procedência e permissão verificadas. ENEM e vestibulares tradicionais orientam a seleção, com ITA, IME e olimpíadas fora do acervo inicial. A classificação de dificuldade considera o raciocínio exigido. O catálogo preserva conteúdo rico e textos de apoio compartilhados.

O calendário mantém o histórico das composições oficiais. O histórico de participação e a persistência local das respostas do estudante entram na Sprint 05. Um arquivo público para revisitar desafios e um modo de treino ficam fora do MVP. O desafio diário dispensa cadastro, e a decisão sobre quando disponibilizar contas opcionais segue pendente.

O **modelo híbrido aprovado** mantém as dez entidades do dicionário de dados. Questões, versões, alternativas, gabaritos e itens do calendário têm identidades e vínculos relacionais. Cada corpo de conteúdo guarda um array ordenado de blocos em `jsonb`. O calendário explícito fixa as versões que compõem cada dia.

## Compatibilidade com o código atual

| Código atual | Mapeamento proposto |
|---|---|
| `Question.id` e `difficulty` | Preservar os IDs de texto das três questões autorais. A dificuldade pertence à versão e aceita `easy`, `medium` ou `hard`. |
| `subject`, `subtopic` e `statement` | Tema e subtema obrigatórios na versão. A Sprint 04 deve definir o vocabulário controlado e os identificadores estáveis. Enunciado em JSONB. |
| `supportingTextId?` e `SupportingText.content` | FK opcional para a revisão de um texto compartilhado. Hoje o tipo prevê essa referência, e `ChallengeQuestion` renderiza apenas o enunciado e as alternativas. A composição do texto de apoio será uma integração futura. |
| `QuestionAlternative.id` e `content` | ID textual no escopo da versão e corpo em JSONB. A posição explícita reconstrói o array que a UI usa para gerar as letras. O protótipo tem cinco alternativas por questão. A UI já percorre um array e a regra editorial de 2 a 5 será validada na aprovação. |
| `QuestionAnswer.correctAlternativeId` e `solution` | Registro privado por versão. Uma FK composta garante que o gabarito aponte para uma alternativa da própria versão. A resolução usa os mesmos tipos de bloco. |
| `QuestionOrigin` e `UsagePermission` | Procedência privada por versão. O adaptador mapeia a origem externa para `entrance-exam` quando for o caso. O atual `originalNumber` numérico é um caso de referência textual. Identificadores alfanuméricos exigirão extensão futura do tipo. A aplicação seleciona apenas os metadados autorizados para exibição. |
| `possibleDuplicateIds?` | Pares entre IDs estáveis para triagem editorial. O calendário usa a identidade canônica após a revisão. O adaptador pode reconstruir a lista para uso interno. |
| `ContentRenderer`, `MathText` e `MathExpression` | Um adaptador no servidor valida e entrega `ContentBlock[]`, preservando texto e LaTeX inline, LaTeX em destaque, figuras e tabelas. |
| `confirmAnswer` e `gradeAnswer` | Hoje recebem questão e alternativa, conferem pertencimento e devolvem a correção e a resolução daquela questão. Futuramente a ação recebe a identidade do item diário e carrega a versão fixada nele. |
| `QuestionSelectionProvider` e `DailyScratchpadProvider` | Hoje os mapas separados são indexados por questão e vivem no layout do desafio. A troca de data exigirá escopo por desafio, com chaves por item e proteção contra retornos pendentes. |

[Tipos atuais](../../src/features/daily-challenge/question.ts) · [Amostras autorais](../../src/features/daily-challenge/sample-questions.ts) · [Renderizador](../../src/components/content/content-renderer.tsx) · [Correção atual](../../src/features/daily-challenge/confirm-answer.tsx) · [Layout atual](<../../src/app/(daily-challenge)/layout.tsx>).

## Entidades e cardinalidades

```mermaid
erDiagram
    QUESTIONS |o..o{ QUESTIONS : agrupa_equivalentes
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

Cardinalidade indica quantas linhas podem participar de um vínculo. Por exemplo, uma questão pode ter várias versões, mas cada versão pertence a uma questão. Uma **chave primária (PK)** identifica uma linha. Uma **chave estrangeira (FK)** exige que a linha referenciada exista, garantindo integridade referencial. Uma chave composta usa mais de uma coluna. No diagrama, rascunhos podem ter zero itens ou alternativas. A aprovação e a publicação exigem contagens específicas. Os vínculos pontilhados com recursos são verificados na aplicação durante a publicação.

### Dicionário de dados

Campos obrigatórios por padrão. **?** indica nulável. Campos terminados em `_at` são `timestamptz`. Estados e dificuldade podem começar como `text` com `CHECK` de conjunto fechado.

| Entidade e responsabilidade | Campos e vínculos | Restrições e índices |
|---|---|---|
| `questions` · identidade editorial | `id text` PK, `canonical_question_id text?` FK para `questions.id`, `ingest_key text?`, `created_at`. | ID estável e não vazio. FK canônica nula na raiz e diferente do próprio ID nos demais registros. Índice em `canonical_question_id` para expandir o grupo. `UNIQUE(ingest_key)` permite reexecutar uma importação por registros de origem. |
| `question_versions` · conteúdo revisável | `id uuid` PK, `question_id text` FK, `version_no integer`, `difficulty text`, `subject text`, `subtopic text`, `statement jsonb`, `content_format smallint`, `supporting_text_id uuid?` FK, `status text`, `created_at`, `math_reviewer_ref text?`, `math_reviewed_at?`, `math_review_evidence text?`, `withdrawn_at?`, `withdrawal_reason text?`. | Estados `draft`, `approved` e `withdrawn`. Aprovação exige os três campos da revisão matemática. A retirada exige data e motivo. `UNIQUE(question_id, version_no)`, versão positiva e campos textuais obrigatórios não vazios. `UNIQUE(id, question_id, difficulty)` serve de alvo à FK do item diário. B-tree em `supporting_text_id` para localizar dependentes em retirada. Índice parcial por dificuldade em versões aprovadas apenas se a consulta editorial justificar. |
| `question_alternatives` · opções ordenadas | `version_id uuid` FK, `id text`, `position smallint`, `content jsonb`. PK `(version_id, id)`. | `position >= 1`, ID não vazio e `UNIQUE(version_id, position)`. O índice de unicidade atende a leitura ordenada por versão. |
| `question_answers` · correção privada | `version_id uuid` PK e FK, `correct_alternative_id text`, `solution jsonb`. | FK `(version_id, correct_alternative_id)` para `question_alternatives(version_id, id)`. A PK permite até uma resposta e cobre a busca por versão. |
| `question_sources` · atribuição e evidência da revisão | `version_id uuid` PK e FK, `kind text`, `author text?`, `source_name text?`, `institution text?`, `exam_name text?`, `exam_year integer?`, `phase text?`, `original_reference text?`, `official_url text?`, `document_reference text?`, `document_pages integer[]?`, `document_sha256 bytea?`, `import_batch_ref text?`, `permission_status text`, `permission_evidence text?`, `provenance_reviewer_ref text?`, `provenance_reviewed_at?`. | `kind` autoral ou externo, campos de exame ausentes em registros autorais. `permitted` exige evidência não vazia, inclusive comprovação interna de autoria quando aplicável. Demais estados `unverified` e `denied`. A PK atende a busca por versão. Sem unicidade na referência original, que pode reaparecer em várias revisões ou adaptações. |
| `supporting_texts` · revisão compartilhável de texto de apoio | `id uuid` PK, `content jsonb`, `content_format smallint`, `source_label text`, `source_url text?`, `permission_status text`, `permission_evidence text?`, `provenance_reviewer_ref text?`, `provenance_reviewed_at?`, `withdrawn_at?`, `withdrawal_reason text?`. | Conteúdo obrigatório. Corpo congelado ao concluir a verificação com permissão. Correções geram outro ID. A PK atende o carregamento pelo vínculo opcional. |
| `content_assets` · catálogo de figuras | `id uuid` PK, `visibility text`, `storage_kind text`, `object_key text`, `mime_type text`, `width integer`, `height integer`, `sha256 bytea`, `source_label text`, `source_url text?`, `permission_status text`, `permission_evidence text?`, `provenance_reviewer_ref text?`, `provenance_reviewed_at?`, `withdrawn_at?`, `withdrawal_reason text?`. | Visibilidade `presentation` ou `solution_only`; armazenamento `local` protegido ou `object` privado, dimensões positivas, hash com 32 bytes e `UNIQUE(storage_kind, object_key)`. Chave de arquivo escrita uma vez, validada em ingestão. O hash verifica integridade dos bytes. Alt e legenda pertencem ao uso da figura no bloco. |
| `question_duplicate_candidates` · triagem de pares | `question_low_id text` FK, `question_high_id text` FK, `reason text`, `status text`, `created_at`, `reviewer_ref text?`, `reviewed_at?`. PK `(question_low_id, question_high_id)`. | Ordem dos IDs sob comparação determinística e `low < high`, impedindo pares invertidos ou reflexivos. Estados `pending`, `same` e `distinct`. Os dois estados finais exigem responsável, data e justificativa em `reason`. Índice em `question_high_id` para buscar por qualquer lado. |
| `daily_challenges` · calendário oficial | `id uuid` PK, `challenge_date date`, `status text`, `created_at`, `published_at?`, `withdrawn_at?`, `withdrawal_reason text?`. | `UNIQUE(challenge_date)` atende a leitura diária e do histórico. Estados `draft`, `published` e `withdrawn`. `CHECK` local exige timestamp de publicação em `published` e motivo não vazio e timestamp de retirada em `withdrawn`. |
| `daily_challenge_items` · cada questão do dia | `id uuid` PK, `challenge_id uuid` FK, `version_id uuid`, `question_id text`, `difficulty text`. | FK `(version_id, question_id, difficulty)` para `question_versions(id, question_id, difficulty)`. `UNIQUE(challenge_id, difficulty)` garante até um item por dificuldade, `UNIQUE(challenge_id, question_id)` evita repetir o mesmo ID no dia. A transação de publicação também verifica a identidade canônica. Índices em `version_id` para impacto de retirada e `(question_id, challenge_id)` para consultar usos recentes. |

`content_format` da versão rege enunciado, alternativas e resolução. O texto de apoio tem formato próprio. Em todas as tabelas que registram permissão, `permitted` exige evidência preenchida. Usar `NOT NULL` e condições explícitas com `IS NOT NULL` onde a presença é obrigatória. Restringir exclusões de registros com referências publicadas. As tabelas de procedência registram a evidência na granularidade em que a permissão foi concedida, mesmo quando várias questões vierem da mesma prova. Uma tabela de instituições fica para quando houver necessidade de administrar essa relação. [Constraints e índices no PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html).

## Conteúdo e recursos

| Alternativa | Avaliação |
|---|---|
| Questão inteira em JSONB | Ingestão inicial simples. Alternativas, gabarito e calendário perderiam vínculos verificáveis por FK. Separar campos privados dependeria de projeções de um documento que contém as respostas. |
| Uma linha para cada tipo de bloco e célula | Dá controle relacional fino. Para arrays pequenos, exige mais joins e conversão para os mesmos blocos que o renderer já usa. |
| **Híbrido** | Normaliza vínculos consultados e reutilizados, reduzindo duplicação nesses relacionamentos. Mantém os blocos juntos e na ordem em que serão renderizados. |

JSONB é a representação de JSON armazenada pelo PostgreSQL. A ordem dos elementos de um array preserva a sequência dos blocos. A ordem das chaves de um objeto não faz parte do contrato. A primeira versão do formato mantém os quatro discriminantes existentes. Texto usa `text` com delimitadores inline, matemática usa `latex`, tabela usa `headers` e `rows`, e imagem guarda `assetId` mais `alt` e `caption?`. No servidor, o adaptador resolve `assetId` para um `src` autorizado e fornece as dimensões ao resolvedor de imagens. O resolvedor atual aceita apenas o catálogo local, portanto a integração futura de objetos exigirá ampliar essa fronteira. [Tipos e operadores JSONB](https://www.postgresql.org/docs/current/datatype-json.html).

- **Banco** — verificar que o corpo é um array JSONB não vazio, com teste de tipo antes de medir o comprimento. Validar o número de versão do formato e os campos relacionais básicos.
- **Aplicação** — validar cada bloco em tempo de execução na ingestão e antes de aprovar, pois os tipos TypeScript não validam dados recebidos. Verificar limites de tamanho, LaTeX compatível com as regras atuais e sem modo confiável, tabelas retangulares de strings, texto alternativo significativo em figuras informativas e IDs de recursos existentes. Ao ler, falhar de forma controlada diante de formatos desconhecidos ou dados inválidos. Só adicionar um novo `content_format` quando o formato mudar de modo incompatível.
- **Referências em JSONB** — uma FK comum não protege valores aninhados. A rotina de publicação resolve todos os IDs usados no enunciado, apoio, opções e resolução, inclusive suas permissões. As regras de escrita impedem apagar ou substituir arquivos associados a publicações. No volume inicial, a análise de impacto pode percorrer esses JSONBs sob demanda. Uma tabela de vínculos de recursos passa a fazer sentido quando a busca inversa ou a exclusão granular precisar de garantia declarativa.

**Figuras.** As chaves de armazenamento são imutáveis. Preferir objetos privados para o catálogo. Arquivos locais catalogados ficam fora de `public/` do Next.js e de outros diretórios servidos diretamente. A figura estática atual faz parte do protótipo e precisará passar pelo adaptador antes de entrar no catálogo com retirada controlada. URLs oficiais servem de referência, pois carregar de terceiros introduz risco de troca de bytes, indisponibilidade e rastreamento. Validar bytes, tamanho e dimensões. Preferir PNG, JPEG ou WebP e submeter SVG a revisão ou sanitização específica.

- **`presentation`** — pode compor enunciado, apoio ou alternativas. Nesses usos, a entrega exige que o recurso autorizado esteja vinculado à apresentação do desafio atual. Pode também aparecer na resolução.
- **`solution_only`** — a validação rejeita seu uso nos blocos de apresentação. Para os recursos entregues pela resolução, a correção emite acesso de curta duração, vinculado ao item confirmado e às figuras que compõem a resolução. O servidor verifica essa autorização e o estado do desafio, do item e do recurso a cada entrega. Uma confirmação admitida antes da virada pode autorizar os próprios recursos da resolução por tempo curto, enquanto o desafio continuar publicado e o item e os recursos permanecerem elegíveis quanto a retirada e permissão. Isso não admite nova correção após a virada.
- **Entrega e retirada** — a classificação orienta o fluxo, e a autorização depende das verificações do servidor. Para manter a retirada efetiva, preferir um endereço temporário que passe pelo servidor a entregar diretamente uma URL assinada do armazenamento, que poderia funcionar até expirar. Revalidar a retirada mesmo com um endereço ainda válido e impedir cache compartilhado de respostas sensíveis e de recursos sujeitos a retirada. Bytes já recebidos podem ter sido copiados.

## Integridade, procedência e publicação

**Constraints** são regras que o banco aplica a cada escrita. `NOT NULL` e `CHECK` validam a própria linha. `UNIQUE` impede repetições. FKs garantem existência e pertencimento. A FK da alternativa correta e a do item diário são compostas para validar o vínculo completo. Com as dificuldades restritas ao conjunto de três, linhas únicas por dificuldade garantem o máximo de três itens. A existência dos três exige verificar o conjunto inteiro.

Aprovar uma versão exige enunciado válido, 2 a 5 alternativas em posições contíguas a partir de 1, exatamente um gabarito da versão e resolução comentada. Exige também revisão matemática, procedência verificada, permissão comprovada e apoios e recursos elegíveis. A procedência externa deve localizar o original conforme a fonte. Uma URL pública identifica a origem. A autorização depende da evidência. Questões autorais registram autoria, quando conhecida, e a base interna da permissão. Em caso duvidoso, o material permanece `unverified` e inelegível.

**Rastreabilidade.** A versão registra `math_reviewer_ref`, `math_reviewed_at` e evidência da revisão matemática, como uma referência privada à ficha que confere enunciado, dificuldade, opções, gabarito e resolução. A fonte, os textos de apoio e os recursos registram `provenance_reviewer_ref`, `provenance_reviewed_at` e evidência da permissão. As referências identificam responsáveis em um registro editorial controlado e ficam restritas à operação editorial. O fluxo pode usar referências internas estáveis sem criar contas ou tabelas de revisores. A evidência deve poder ser recuperada durante a revisão. A aprovação captura o conjunto conferido e guarda apenas os dados pessoais indispensáveis.

**Publicação atômica.** Uma transação agrupa escritas para que todas apareçam juntas ou nenhuma apareça. A operação futura valida a data, o conjunto das três dificuldades, as versões aprovadas, a procedência, os recursos, a identidade canônica e as regras de repetição. Só então marca o desafio como publicado. Para o MVP, é suficiente uma trava transacional comum para as operações editoriais que alteram publicação, elegibilidade ou recursos. As operações concorrentes aguardam a trava, leem o estado atualizado e revalidam na mesma transação. Se a validação falhar, nada é publicado. O acesso comum de escrita passa por esse fluxo. Nas migrações futuras, proteger contra atualização dos itens já publicados e dos corpos congelados, inclusive alternativas, gabaritos e fontes. Cada `CHECK` se restringe à própria linha.

### Imutabilidade editorial

- **`draft`** — permite editar enunciado, alternativas, gabarito, resolução e procedência. A revisão deve corresponder ao conteúdo exato que passa para `approved`.
- **`approved`** — congela conteúdo e metadados revisados, inclusive antes do agendamento. Correções exigem nova versão e revisão. Apoios e recursos com verificação concluída e permissão passam a ter corpo, bytes e metadados aprovados congelados, incluindo a visibilidade. Uma correção gera um novo ID de apoio ou recurso. Versões aprovadas continuam ligadas às revisões usadas originalmente.
- **`withdrawn`** — impede novos agendamentos e novas entregas dos desafios afetados. Alterações de elegibilidade registram motivo e momento sem reescrever conteúdo ou evidência. Se a permissão de uma fonte for revogada, retirar as versões que dependem dela. Aplicar a mesma regra à retirada de apoios ou figuras usados na apresentação ou na resolução. O histórico mantém o vínculo original enquanto a retenção for autorizada.
- **Remoção excepcional** — retirar primeiro a composição do serviço. A operação administrativa restrita remove bytes e metadados que não possam ser retidos, inclusive cópias sob controle do serviço. Manter apenas o registro mínimo da indisponibilidade e as referências permitidas. Se for obrigatório apagar uma versão e seus vínculos, tratar as dependências na mesma operação e preservar, quando permitido, o desafio retirado com registro da lacuna, sem inventar uma versão substituta.

### Duplicatas e identidade canônica

`question_duplicate_candidates` guarda a análise editorial do par. Enquanto `pending`, os dois grupos envolvidos ficam fora de novos agendamentos e publicações até decisão humana. `distinct` libera a avaliação individual. Ao confirmar `same`, escolher uma raiz editorial que represente o grupo e apontar todas as demais `questions` diretamente para ela. O `question_id` original continua identificando a questão e suas versões. Cada fonte e sua permissão permanecem ligadas à versão correspondente. A permissão de uma fonte não autoriza o conteúdo de outra.

A consolidação passa pela mesma trava transacional usada na publicação. A FK autorreferente garante que a raiz exista. A operação editorial garante que a raiz tenha FK canônica nula e que o grupo fique sem cadeias ou ciclos. Se dois grupos forem unidos, todos os membros passam a apontar à mesma raiz. O calendário agenda apenas versões elegíveis da raiz e consulta ocorrências passadas por todos os IDs do grupo. Reavaliar composições agendadas após cada consolidação. Rascunhos podem ser refeitos antes de publicar. Se a consolidação revelar uma violação em uma composição ativa ou futura já publicada, retirá-la de maneira explícita. Desafios encerrados mantêm IDs e versões originais. A análise de repetições passa a reconhecer a equivalência, preservando o que de fato foi servido.

## Calendário, identidade e integração

**Calendário explícito.** Preparar e aprovar datas com antecedência. `published` indica composição fechada, e a página diária só libera a composição da data corrente. O servidor captura o instante de recebimento antes de operações assíncronas e calcula a data lógica em `America/Sao_Paulo` uma vez por requisição. Usar `date` para a data do desafio e `timestamptz` para instantes de publicação e retirada. Ler a data juntamente com os vínculos e sua elegibilidade em um snapshot coerente. Consultas de apresentação e correção exigem a data de recebimento e o estado `published`. Um desafio futuro, em rascunho ou retirado fica indisponível. [Conversões de data e fuso no PostgreSQL](https://www.postgresql.org/docs/current/functions-datetime.html).

Uma seleção determinística por data reduziria trabalho editorial, mas, sem congelar o catálogo usado na escolha, a entrada ou retirada de uma questão poderia mudar composições já vistas. Um gerador futuro pode sugerir itens e gravar um calendário antes da publicação. Para a meta de 100 dias sem repetição, consultar usos pela **identidade canônica**, incluindo versões antigas, equivalentes registrados e datas futuras já programadas. Medir os 100 dias sobre o conjunto elegível. A dificuldade com menos raízes elegíveis limita a sequência, mesmo se o catálogo bruto tiver 300 registros. Em caso de escassez, ausência de versão válida ou retirada, exibir indisponibilidade comum a todos. Não publicar composição parcial, repetir silenciosamente ou trocar o item sob o mesmo ID. Uma política de edição substitutiva posterior exigiria decisão própria.

**Distribuição temática.** Ao compor o calendário, priorizar três assuntos diferentes no dia e buscar equilíbrio ao longo das datas, conforme relevância pedagógica e oferta elegível. Essa preferência admite dias com assuntos repetidos e dispensa cotas iguais. A composição completa, a integridade, a autorização e as regras de repetição continuam sendo requisitos de publicação.

| Identidade | Uso |
|---|---|
| `question_id` | A questão editorial ao longo de revisões. Referência para catálogo, fontes e histórico original. |
| Identidade canônica | A raiz do grupo de equivalentes. Referência para agenda e controle de repetição. |
| `version_id` | O conteúdo, a classificação temática, a dificuldade, as opções e a correção que valem juntos. As posições das alternativas podem mudar entre versões. O gabarito referencia o ID da opção no escopo da versão. |
| `challenge_id` e `challenge_date` | O desafio oficial e a data de Brasília que o identifica no calendário. |
| `item_id` | O uso de uma versão em um desafio. Chave recomendada para rascunhos e respostas dentro do desafio e entrada da futura Server Action junto com o ID da alternativa. |

**Desempenho histórico.** O vínculo entre item e versão é a referência arquitetural para preservar a dificuldade e o assunto apresentados ao estudante. As estatísticas devem manter a associação histórica com a classificação vigente na versão respondida, inclusive se o catálogo ganhar nova versão, o rótulo temático mudar ou uma questão for consolidada como equivalente. Em caso de retirada, aplica-se a política de retenção autorizada. A Sprint 04 deve definir a identidade temática estável e a Sprint 05, como guardar essa associação no progresso local. A modelagem de contas e tentativas sincronizadas pertence ao planejamento da Sprint 06.

O layout compartilhado atual mantém os provedores ao mudar a dificuldade. A integração futura deve entregar o ID do desafio a um limite de estado controlado pelos dados carregados no servidor e montá-lo com uma chave por desafio. Os mapas são indexados por item e sobrevivem à troca de dificuldade no mesmo dia. Quando a aplicação observar novo desafio, troca-se o escopo dos dois provedores juntos. A requisição de confirmação captura `item_id`, a alternativa e o escopo do desafio. Se o servidor recebeu a requisição antes da virada, ela pode concluir depois e corrige somente a versão fixada, desde que o desafio continue publicado e o item elegível no momento da leitura. Uma requisição nova para o desafio anterior recebe estado expirado. O MVP não tem tolerância adicional. Uma resposta tardia só atualiza o escopo original se ele ainda estiver montado.

**Caches e navegação.** Consultar a data vigente no servidor também ao navegar entre dificuldades e pelo histórico do navegador. No MVP, excluir dados diários do cache compartilhado e impedir que prefetch ou cache de navegação reaproveitem uma resposta de outra data como desafio atual. Revalidar a aba na virada quando ativa, ao voltar ao primeiro plano e ao restaurar pelo histórico do navegador. O cliente pode solicitar a revalidação, e o servidor decide a data. A confirmação continua protegida se a tela ainda exibir dados antigos. Caso se adote cache depois, condicionar a leitura à data oficial e à elegibilidade atual, com expiração na virada e invalidação por retirada.

## Segurança e acesso

O navegador fala com o **Next.js**. O servidor consulta PostgreSQL com papéis restritos. O catálogo e as respostas ficam em schemas fora da Data API, com separação de privilégios. Se nenhuma integração exigir Data API, a proposta é mantê-la desabilitada. Conceder explicitamente apenas o acesso necessário aos schemas, tabelas, projeções e funções de cada papel. Revisar permissões efetivas, herdadas e padrão para objetos novos e existentes, incluindo `PUBLIC`, `anon` e `authenticated`. RLS é uma camada que filtra linhas onde há acesso autorizado. Ela complementa os grants e não opera como limite para papéis que têm `BYPASSRLS` ou, em geral, para o dono da tabela. A aplicação cotidiana usa papéis próprios sem esses privilégios. As credenciais ficam somente no servidor, em configuração privada, com rotação e sem exposição a bundles, payloads ou logs. [Segurança da Data API](https://supabase.com/docs/guides/api/securing-your-api) · [RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security).

| Ator | Dados de apresentação | Gabarito, resolução e evidências | Operações editoriais |
|---|---|---|---|
| Estudante anônimo no navegador | Desafio ativo e recursos autorizados, via Next.js. | Via ação, recebe apenas o resultado e a resolução do item confirmado. Sem leitura direta do banco. | Nenhuma. |
| Papel de leitura do Next.js | Projeção explícita da composição elegível, com apoio e figuras usados na apresentação. | Sem acesso à resposta, à evidência de permissão e a recursos exclusivos da resolução. | Nenhuma. |
| Papel de correção do Next.js | Identidade do desafio, item, versão e alternativa para validar a entrada. | Acesso mínimo pela operação de correção a um item por chamada. Sem acesso a evidências editoriais. | Nenhuma. |
| Operação editorial autorizada | Catálogo de trabalho conforme função. | Gabaritos e evidências conforme a tarefa editorial. | Revisar, publicar ou retirar por operações controladas. |
| Administração e migrações | Acesso operacional separado do tráfego cotidiano. | Conforme responsabilidade operacional. | Gerenciar esquema e permissões. |

**Operações.** Consultas parametrizadas enviam os valores separadamente do comando. Aplicar também validação de formato e limites, elegibilidade do desafio e do item e pertencimento da opção à versão. Correção retorna somente o resultado e a resolução do item solicitado. A separação de papéis limita o acesso a tabelas ou projeções. A consulta e a validação de cada chamada limitam a resposta a um item. Evitar repassar registros privados completos ao cliente. Aplicar RLS onde houver necessidade de restringir linhas além das permissões e verificar o contexto em que a regra roda. [Parâmetros no PostgreSQL](https://www.postgresql.org/docs/current/libpq-exec.html).

**Funções.** Preferir operações com os privilégios do chamador, o padrão `SECURITY INVOKER`, e consultas parametrizadas no servidor. Avaliar `SECURITY DEFINER` apenas se houver uma operação estreita que justifique acesso indireto. A função passa a usar os privilégios do proprietário. Nesse caso, usar proprietário dedicado sem login, com o mínimo de grants e sem `BYPASSRLS`, evitar que seja dono das tabelas protegidas e testar as permissões efetivas. Qualificar schemas dos objetos, fixar `search_path` com schemas confiáveis e `pg_temp` por último, excluir schemas graváveis por papéis não confiáveis e evitar SQL dinâmico. Restringir `EXECUTE`, inclusive revogando `PUBLIC` e concedendo aos papéis certos na mesma transação de criação. Revisar privilégios padrão de funções para evitar exposição em mudanças futuras. [Privilégios no PostgreSQL](https://www.postgresql.org/docs/current/ddl-priv.html) · [Funções no PostgreSQL](https://www.postgresql.org/docs/current/sql-createfunction.html).

**Testes negativos futuros.** Usar as conexões dos papéis reais. Verificar que leitura não vê gabaritos, evidências, objetos privados ou drafts e não escreve. Correção não edita nem lê evidências e rejeita item futuro, retirado, expirado ou opção de outra versão. Edição comum não altera conteúdo congelado, não contorna a publicação e não amplia grants. Verificar que chamadas diretas de papéis do navegador e execução de funções fora do papel autorizado sejam negadas. Testar também a entrega de imagens antes da confirmação, após retirada e com autorização de outro item.

**Proteção contra abuso.** A trava atual evita repetir pela interface da mesma aba. Segurança dos dados impede acesso indevido a gabaritos e recursos, mesmo para quem repete chamadas. Disponibilidade mede se o serviço continua respondendo sob carga. Antes de publicar, avaliar limitação de taxa e carga nas rotas de leitura e correção, com resposta previsível ao atingir o limite. Limitação de taxa protege capacidade e não garante uma tentativa por estudante anônimo. Avaliar falsos positivos em redes compartilhadas, retenção e minimização dos dados técnicos. Nenhum mecanismo de identificação integra esta proposta.

## Desempenho, riscos e implementação

A leitura diária usa o índice único da data, os itens indexados por desafio e as alternativas ordenadas por versão. Pode carregar as três questões em uma consulta delimitada ou em um pequeno conjunto de consultas sob o mesmo snapshot, sem percorrer o catálogo. Resolver os IDs de recursos em lote. A correção começa pela PK de `item_id`, usa o vínculo composto da opção e busca a resposta pela PK da versão. Índices sobre JSONB, busca textual e taxonomia separada devem acompanhar consultas reais. Manter importação e revisão separadas da leitura diária.

### Pipeline de importação

Os materiais de referência informados são **Foco na Questão**, do Professor Ferretto, com 100 questões anunciadas, e **Matemática Online**, de Alisson Marques, com 1.000 anunciadas. As contagens não são estimativa de questões elegíveis. A compilação e o exame original são referências distintas, e cada permissão deve cobrir o uso pretendido.

1. **Identificar.** Atribuir uma `ingest_key` estável por documento lógico, edição e identificador de registro na origem. Quando não houver identificador, manter uma chave editorial persistente ligada à localização, preservando o mapeamento entre reexecuções. Registrar documento, páginas, referência original do exame, lote de origem e SHA-256 do arquivo quando disponível. Mudança de hash sinaliza revisão do material. O hash não compõe a identidade de reexecução por si só nem comprova equivalência ou autorização.
2. **Preparar candidatos.** Validar antes de gravar `draft` e manter permissões `unverified` até verificação. Processar cada registro em uma transação que grava a questão, a versão e suas relações juntas. A chave única permite retomar um lote com segurança. Comparar o conteúdo normalizado com as versões já gravadas para a chave antes de criar linhas ou recursos. Registro idêntico é reaproveitado. Registro alterado conserva o mesmo ID, atualiza somente um rascunho válido para esse fluxo ou propõe nova versão em revisão. Conflito com aprovação ou outra edição vai para triagem e não sobrescreve conteúdo. Materiais distintos que remetem ao mesmo item original preservam suas fontes e entram na triagem de duplicatas.
3. **Tratar falhas e promover.** Registrar resultado por chave e lote, com falhas reenviáveis sem repetir os sucessos. Revalidar conteúdo, permissão, procedência, revisão matemática e triagem antes de promover. Em falhas parciais, os registros já gravados continuam candidatos. Nenhum lote publica automaticamente uma questão ou desafio.

### Pendências e plano futuro

**Infraestrutura local.** No Windows, o Compose administra o PostgreSQL
de desenvolvimento em `127.0.0.1:54322` e o ambiente descartável de
integração em `127.0.0.1:54323`. O executor de integração comprova
o vínculo entre contêiner, rede, volume, publicação e identidade do
cluster antes de aplicar migrações sintéticas ou remover recursos.
A CLI 3.4.0 opera em diretório isolado com destino explícito e
`db push --skip-vault`, precedido de `--dry-run`. O pgTAP roda dentro
do contêiner e valida o esquema sintético. Os testes de driver verificam,
em sessões autenticadas, que leitura consulta a apresentação e correção
consulta também o gabarito, com a administração restrita ao papel de teste.
Consulte o [fluxo de integração no README](../../README.md#integração-postgresql-42e).

Permanecem em aberto o vocabulário temático inicial e seus identificadores estáveis, os critérios de evidência por fonte, a retenção dos registros e o desenho operacional dos papéis, do armazenamento privado e da proteção contra abuso. A edição do calendário precisa confirmar a oferta de raízes elegíveis por dificuldade e o horizonte de agendamento.

1. Definir os procedimentos de revisão, retirada e proteção contra abuso e validar as referências permitidas dos materiais.
2. Projetar migrações e transações em tarefa própria, com testes negativos de integridade e privilégios usando papéis reais.
3. Testar o adaptador e a importação reexecutável com as questões autorais, incluindo conflito, falha parcial e duplicatas entre fontes.
4. Implementar calendário, confirmação por item e acesso a recursos. Validar composição incompleta, retiradas, horário oficial, cache, prefetch e concorrência.
5. Vincular os provedores ao desafio diário e testar virada, navegação e respostas pendentes. Preparar o catálogo ampliado em lotes revisados e autorizados.
