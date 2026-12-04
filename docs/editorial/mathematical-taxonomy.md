# Taxonomia matemática do RoadMath

O vocabulário v1.0 é a versão editorial inicial. A migração de ativação carrega o catálogo e torna obrigatória a classificação principal. A v1.1 acrescenta 12 subassuntos aos 17 assuntos e 111 subassuntos históricos. A cobertura curricular exaustiva permanece pendente. [Vocabulário editorial v1.0](mathematical-taxonomy-v1.0.json) · [Vocabulário editorial v1.1](mathematical-taxonomy-v1.1.json) · [Migração de ativação](../../supabase/migrations/20261201120300_activate_question_taxonomy.sql) · [Migração aditiva v1.1](../../supabase/migrations/20261204120000_question_taxonomy_v11.sql) · [Arquitetura do banco](../architecture/question-bank.md)

## Regras editoriais aprovadas

- A taxonomia tem dois níveis, assunto e subassunto. Cada versão tem exatamente uma classificação principal e de zero a três secundárias.
- IDs estáveis usam inglês em `snake_case`. Rótulos usam português brasileiro. IDs de subassuntos são únicos no catálogo inteiro.
- Uma versão pode usar subassuntos distintos do mesmo assunto. O conjunto de secundárias exclui duplicatas e a classificação principal.
- Estatísticas do MVP usam somente a classificação principal. As secundárias servem à organização editorial e a possíveis usos futuros.
- O editor confirma a classificação temática na aprovação editorial, conforme a [política de revisão](question-review.md#validação-matemática-e-aprovação). Uma sugestão de ingestão pode integrar um rascunho quando o armazenamento estiver permitido, conforme a [política de procedência e autorização](question-provenance.md#triagem-e-aprovação).
- O vocabulário evolui por revisão editorial e migrações versionadas. Preservar os IDs históricos e os rótulos das versões aprovadas. Uma categoria desativada continua consultável para referências históricas e fica indisponível para novas classificações.
- A transição de versões legadas é excepcional. Atribuir apenas o novo vínculo temático por meio de mapeamento humano aprovado e preservar conteúdo, evidências, identidade e rótulos.

## Evolução aditiva do vocabulário v1.1

- **Inequações trigonométricas** classifica a determinação de regiões em que uma desigualdade trigonométrica é válida, inclusive a interseção de intervalos. Equações trigonométricas continua a classificar a determinação dos ângulos em que ocorre igualdade.
- **Equações funcionais** classifica a determinação ou a caracterização de uma função desconhecida a partir de uma relação entre seus valores. Composição e inversão continua a abranger operações com funções dadas.
- Na classificação principal, preservar o objeto matemático pedido. Usar como secundário apenas o conceito que contribua de forma independente para a solução. Uma técnica de desenvolvimento algébrico ou uma representação auxiliar não é suficiente.
- A migração v1.1 usa a trava editorial de escrita existente e só acrescenta termos. Os IDs, pais, rótulos e significados da v1.0 continuam válidos e classificações históricas conservam seus vínculos.

## Validação do vocabulário v1.0

O JSON contém **17 assuntos e 111 subassuntos**, com rótulos não vazios, dois níveis e subassuntos com exatamente um pai. A validação encontrou 128 IDs distintos, todos no padrão `^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$`. O rótulo **Potenciação e radiciação** ocorre em Matemática básica e em Números complexos, com IDs e escopos distintos. A escolha editorial deve considerar o assunto ao exibir ou pesquisar esse rótulo.

### Fronteiras para revisão editorial

| Fronteira | Critério proposto para revisar |
|---|---|
| Frações e decimais × Dízimas periódicas | Usar a categoria específica quando a periodicidade for o objetivo. Uma conversão usada apenas como etapa de cálculo não precisa de classificação secundária. |
| Razões e proporções × Grandezas proporcionais × Regras de três | Distinguir relação entre grandezas, propriedades da proporção e problema cujo foco é a regra de três simples ou composta. Evitar atribuir várias categorias ao mesmo raciocínio. |
| Porcentagem × Descontos e acréscimos financeiros | Distinguir cálculo percentual geral de interpretação de uma operação financeira. Acrescentar a secundária apenas se houver um segundo conceito avaliado. |
| Comprimento, área e volume × Áreas e perímetros × sólidos | Distinguir medição e conversão de unidades, relações de geometria plana e cálculo dependente da forma de um sólido. |
| Equações do segundo grau × Função quadrática | Distinguir resolução de equações do estudo da função. Em questões sobre raízes, gráficos e parâmetros, classificar pelo objetivo do enunciado e pela justificativa da solução. |
| Circunferência em Geometria plana × Geometria analítica × Ciclo trigonométrico | Distinguir propriedades geométricas, uso de coordenadas e relações trigonométricas. |
| Princípios de contagem × métodos específicos × Probabilidade clássica | Classificar a técnica quando ela é o objeto da questão. Quando o objetivo é calcular probabilidade, a contagem só merece uma secundária se for um conceito independente relevante. |
| Poliedros × Prismas e Pirâmides | Usar a classe específica quando a forma determina o raciocínio. Usar Poliedros para propriedades gerais ou comparação entre classes. |

**Refinamentos incorporados à v1.0.** `plane_transformations` (Transformações geométricas), em `plane_geometry`, dá um lugar explícito a simetrias e outras transformações no plano. `absolute_value_equations_and_inequalities` (Equações e inequações modulares), em `functions`, cobre a resolução de condições com módulo, enquanto `absolute_value_functions` cobre o estudo da função. A relação de Euler permanece abrangida por `polyhedra`.

**Lacunas a conferir com o acervo.** A revisão deve verificar se o termo geral e a soma de PA e as relações entre raízes de uma quadrática precisam de granularidade própria. A cobertura curricular, de provas e de PDFs continua pendente. A revisão definitiva deve registrar as referências curriculares e as provas usadas como evidência de cobertura.

## Modelo relacional

Os objetos permanecem nos cinco schemas privados existentes. Um subassunto determina seu assunto por chave estrangeira. Os vínculos das versões armazenam apenas o ID do subassunto, mantendo uma fonte para a hierarquia.

| Objeto | Colunas e restrições |
|---|---|
| `question_catalog.subjects` | `id text` como chave primária, `label text NOT NULL` e `deactivated_at timestamptz` anulável. Conferir formato do ID, rótulo não branco e instante finito quando presente. Proteger atualização do ID. |
| `question_catalog.subtopics` | Mesmos campos e restrições, além de `subject_id text NOT NULL` com FK para `subjects.id`. A chave primária de `id` garante unicidade global. Proteger o ID e o vínculo com o assunto contra alteração. |
| `question_catalog.question_versions` | `primary_subtopic_id text NOT NULL` com FK para `subtopics.id`. `subject` e `subtopic` mantêm os rótulos gravados na versão. Na aprovação, os dois rótulos devem coincidir exatamente com os do termo principal e seu assunto pai. |
| `question_editorial.question_version_secondary_topics` | `version_id uuid` e `subtopic_id text` com FKs para as tabelas correspondentes. PK `(version_id, subtopic_id)`. `position smallint NOT NULL` com `CHECK` entre 1 e 3 e `UNIQUE (version_id, position)`. A posição é técnica e pode ter lacunas. Nenhum significado pedagógico depende dela. |

As FKs usam exclusão restrita. IDs publicados no catálogo ficam reservados. Mudança de significado ou de assunto pai requer novo ID e desativação do termo anterior. Renomear um rótulo no catálogo mantém os rótulos das versões aprovadas. Um subassunto só pode ser atribuído ou confirmado em nova aprovação se ele e o pai estiverem ativos. A desativação não altera versões nem retira composições já publicadas. Uma reativação, se necessária, exige revisão e preservação do significado do termo.

Os índices das chaves primárias e da unicidade das posições bastam para consultar as classificações por versão e impedir um quarto vínculo. Prever índice pelo ID do pai em `subtopics` e índices inversos por subassunto na principal e nas secundárias se as consultas de uso ou a auditoria de desativação justificarem. Evitar um índice separado de `version_id` na relação de secundárias, pois a chave composta já começa por ele. [Restrições no PostgreSQL 17](https://www.postgresql.org/docs/17/ddl-constraints.html)

### Integridade editorial e concorrência

- Instalar a trava editorial existente nas escritas de taxonomia e secundárias, em `READ COMMITTED`. Adquirir a trava antes de ler o estado usado em uma alteração. Serializar a atribuição, a aprovação e a desativação pelo mesmo fluxo.
- Reusar a proteção das tabelas filhas nas secundárias. Conferir os vínculos de origem e destino ao mover uma linha. Aprovação ou retirada congelam a principal, os rótulos e as secundárias.
- Conferir conflito com a principal nos dois sentidos, ao inserir ou mudar uma secundária e ao trocar a principal. O limite de três fica nas restrições de posição e unicidade. Evitar `CHECK` que consulte outras linhas.
- Verificar termos ativos e correspondência dos rótulos na transição de rascunho para aprovado. Essa regra pertence à aprovação. A validação reaproveitada pelo calendário deve continuar aceitando referências históricas desativadas quando a versão ainda for elegível.
- A aprovação existente registra o aceite humano da classificação temática junto com a revisão da versão. A dificuldade integra os metadados da versão aprovada e segue a [política editorial de dificuldade](difficulty-classification.md). As versões criadas pela ingestão começam como rascunhos e usam IDs da lista controlada. [Trava e guardas existentes](../../supabase/migrations/20261130150200_editorial_integrity.sql) · [Validação reutilizada pelo calendário](../../supabase/migrations/20261130150300_editorial_calendar.sql)

Na migração de estrutura, o catálogo começa vazio e a principal aceita nulo para permitir a transição. A ativação carrega ou confere a fotografia exata da v1.0, exige a principal e passa a verificar os rótulos em novas aprovações. O executor descartável compara IDs, rótulos, hierarquia e estado ativo com o JSON nas duas rotas. O snapshot SQL é fixo para reexecução histórica. O runtime consulta o PostgreSQL e os termos artificiais ficam nas fixtures.

## Mapeamento legado

**Ordem de aplicação.** Depois do índice parcial (`20261201120000`) e da validação editorial de tabelas (`20261201120100`), aplicar a [estrutura da taxonomia](../../supabase/migrations/20261201120200_question_taxonomy_structure.sql). Se houver versões legadas sem classificação principal, executar o preenchimento por UUID antes da [ativação](../../supabase/migrations/20261201120300_activate_question_taxonomy.sql).

Use o mapa revisado por UUID no destino autorizado. Os testes do repositório
usam apenas exemplos sintéticos. Os rótulos em um payload legado não são
suficientes para inferir a classificação principal.
[Fixtures editoriais](../../scripts/db-integration/editorial-fixtures.sql)
· [Testes do contrato](../../tests/challenge-contracts.test.mjs)

### Transição excepcional

Use o fluxo normal para uma base vazia. Se houver versões sem classificação
principal, aprove o mapa por UUID antes da janela de manutenção. Inclua
versões retiradas, rótulos gravados, destino e evidência da revisão. Resolva
casos ambíguos antes de avançar.

#### Suspender e drenar as escritas

1. Antes da migração estrutural, identifique o banco e os processos que podem
   escrever no catálogo, nas questões ou no calendário. Pause a interface
   editorial, importações, filas, tarefas agendadas e automações de migração.
   Suspenda também sessões administrativas de escrita fora da equipe da
   manutenção. Registre a janela e quem pode executar cada etapa.
2. No banco-alvo, impeça novas conexões de `ensinamath_editor` durante a
   janela. Registre o grant vigente e revogue temporariamente o `CONNECT`
   desse papel no banco, mantendo o acesso administrativo e de migração.
   Confira que `has_database_privilege('ensinamath_editor', current_database(), 'CONNECT')`
   retorna `false`. Feche os pools e espere as transações em curso terminarem.
   A revogação de `CONNECT` não fecha sessões que já estavam abertas.
3. Em uma sessão administrativa, confira `pg_stat_activity` no banco-alvo.
   Exija zero sessões de `ensinamath_editor` (inclusive ociosas) e confirme
   que os demais processos de escrita inventariados estão desconectados e
   com reconexão suspensa. Confira também `pg_prepared_xacts` no banco.
   Se houver sessão de escrita, transação preparada ou identidade sem
   explicação, interrompa a etapa e resolva-a com o responsável.
   Registre o histórico das migrações, o inventário de versões e do
   calendário e um ponto de restauração antes de aplicar a estrutura.

Mantenha esses bloqueios operacionais até a retomada. As travas SQL protegem
apenas a transação que as adquiriu. Repita as verificações de sessões e
permissões antes da estrutura, do preenchimento e da ativação.

#### Executar e confirmar

1. Planeje a migração estrutural separadamente da ativação. Confira que o
   plano da primeira aplicação inclui apenas a estrutura da taxonomia e
   confirme sua versão no histórico após executar.
2. Em uma sessão administrativa autorizada a criar tabelas temporárias e
   assumir `ensinamath_owner`, confira `SHOW session_replication_role` (`origin`)
   e abra transação `READ COMMITTED`. Crie `legacy_taxonomy_map` temporária
   com `version_id uuid PRIMARY KEY`, `expected_subject text NOT NULL`,
   `expected_subtopic text NOT NULL` e `subtopic_id text NOT NULL`,
   usando `ON COMMIT DROP`. Carregue somente as linhas aprovadas e conceda
   `SELECT` a `ensinamath_owner` apenas nessa tabela.
3. Na mesma transação, use `SET LOCAL ROLE ensinamath_owner`. Execute
   `DO $seed_taxonomy$` da migração de ativação e depois o script de
   preenchimento. Ele rejeita UUIDs duplicados e exige um mapa exato das
   versões ainda nulas. Preenche apenas `primary_subtopic_id`, mantém as
   FKs e guardas temáticas e restaura a guarda de imutabilidade antes do
   `COMMIT`. Confira que o número de versões preenchidas coincide com o
   mapa revisado antes de confirmar o lote.
4. Ainda com as escritas suspensas, confira no plano que resta apenas a
   ativação e aplique-a pelo fluxo normal do migrador, com o histórico
   gerenciado pela CLI. A ativação rejeita catálogo divergente ou principal nula.
   Confira o registro da ativação, o catálogo v1.0, `primary_subtopic_id`
   obrigatório e sem valores nulos, e a guarda `zz_version_guard` habilitada.
   Compare as versões com o inventário anterior, aceitando apenas o novo
   vínculo temático. Confirme a preservação dos rótulos e do calendário.

#### Falhas e retomada

- Se o preenchimento falhar, execute `ROLLBACK` e confirme que os dados e a
  guarda voltaram ao estado anterior. Corrija o mapa ou o problema de
  execução antes de tentar novamente. Mantenha as escritas suspensas.
- Se a ativação falhar depois do `COMMIT` do preenchimento, confirme o
  histórico e o estado do catálogo e das versões. Com o preenchimento
  íntegro, corrija a causa e repita apenas a ativação. Se os dados divergirem
  do mapa aprovado, mantenha a suspensão e acione o plano de recuperação.
- Retome as escritas após todas as verificações da ativação, com o aceite
  do responsável pela manutenção. Restaure apenas o `CONNECT` original,
  reabra os pools e reative os processos pausados. Uma aprovação posterior
  de rascunho legado deve usar os rótulos vigentes. As versões já aprovadas
  mantêm os rótulos históricos.

[Script de manutenção](../../supabase/maintenance/taxonomy-legacy-backfill.sql) · [Mapa de exemplo exclusivamente sintético](../../scripts/db-integration/taxonomy-legacy-map.sql)

## Segurança e contratos públicos

| Identidade | Acesso à taxonomia ativa |
|---|---|
| `ensinamath_owner` | Dono das tabelas e dos auxiliares de integridade. Mudanças no vocabulário por migração editorial revisada. |
| `ensinamath_migrator` | Fluxo existente de assumir `ensinamath_owner` para DDL e carga versionada. Sem grants diretos novos. |
| `ensinamath_editor` | `SELECT` no vocabulário e nas classificações secundárias. A leitura da classificação principal acompanha a versão. Escritas continuam fora do DML direto desse papel. |
| `ensinamath_editor_exec` | `SELECT` em `subjects(id, label, deactivated_at)`, `subtopics(id, subject_id, label, deactivated_at)` e `question_version_secondary_topics(version_id, subtopic_id)`. `EXECUTE` no auxiliar privado de atividade. |
| `ensinamath_read`, `ensinamath_grading` | Apenas as entradas públicas de cada papel já autorizadas. |
| `ensinamath_read_exec`, `ensinamath_grading_exec` | O executor de leitura consulta a classificação efetiva e o executor de correção consulta a resolução efetiva. Cada papel preserva seu escopo. |
| `PUBLIC`, `anon`, `authenticated`, `service_role` | Sem grants nos objetos da taxonomia. |

Confira propriedade, ACLs por tabela, coluna e rotina e privilégios padrão dos criadores existentes. `read_today()` projeta os rótulos `subject` e `subtopic` e a identidade `subjectId`. A mesma decisão vale para o assunto gravado junto à resposta, com os rótulos históricos da versão como fallback. `grade_item()` mantém o resultado e o gabarito originais e só projeta a resolução depois de validar o item e a alternativa. As estatísticas usam a classificação registrada em cada tentativa. [Projeção dos itens retificados](../../supabase/migrations/20261204120200_project_item_rectifications.sql)

As retificações se aplicam à data oficial do item publicado e exigem aprovação operacional antes da abertura dessa data. Uma retificação de classificação mantém um conjunto próprio de vínculos. Uma retificação de resolução substitui apenas um bloco de texto existente. A reversão cria uma nova revisão e preserva o histórico. [Registro de retificações](../../supabase/migrations/20261204120100_item_editorial_rectifications.sql)

## Critérios de validação e auditoria

| Ordem | Entrega | Verificação |
|---|---|---|
| 1 | Manter o vocabulário inicial e revisar o mapa de cada base com legado. | Validar formato, IDs únicos, pai único, rótulos e fronteiras. Separar os mapas sintético e real. |
| 2 | Validar as migrações aditivas de catálogo, vínculos e transição. | Instalação limpa e atualização com os mesmos termos e restrições finais. Preservar versão, evidência, rótulos, estado, calendário e histórico das nove migrações anteriores. Testar pré-condições inválidas, rollback e reexecução pelo migrador restrito. |
| 3 | Acrescentar guardas de classificação e atividade. | Aceitar uma principal com zero e três secundárias e subassuntos distintos do mesmo assunto. Rejeitar ausência da principal, referência inexistente, quarta posição, posição duplicada ou inválida, subassunto duplicado, repetição da principal nas duas direções, mudança de ID ou de pai e alterações de vínculos congelados. Rejeitar nova atribuição ou nova aprovação com termo ou pai desativado. Preservar referência e leitura históricas. |
| 4 | Exercitar concorrência e segurança no executor descartável. | Testes com sessões independentes para o último slot, troca de principal, aprovação e desativação concorrentes. Uma espera seguida de `COMMIT` deve revalidar o estado atual. Um `ROLLBACK` não deixa mudanças parciais. Conferir ausência de DML direto do editor e isolamento da taxonomia para leitura e correção. Conferir grants, defaults e ausência de exceção permanente. |
| 5 | Reexecutar regressões dos contratos existentes. | Comparar `read_today()` e `grade_item()` em dados equivalentes nas duas rotas. Conferir os rótulos antigos, o ID do assunto quando a projeção curricular estiver aplicada, a ausência de secundárias, `NULL` e retirada. Atualizar os inventários de objetos e ACLs e as fixtures quando o esquema mudar. |
