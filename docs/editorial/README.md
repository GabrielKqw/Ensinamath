# Guia editorial do EnsinaMath

A curadoria prepara questões versionadas para o desafio diário. O acervo inicial reúne 300 versões autorais produzidas com assistência de IA e aprovadas editorialmente, 100 por dificuldade. Questões externas podem integrar lotes futuros mediante autorização verificável. [Especificação do produto](../product/specification.md) · [Arquitetura do banco](../architecture/question-bank.md)

## Políticas editoriais

| Política | Quando consultar |
| --- | --- |
| [Procedência, autoria e autorização](question-provenance.md) | Identificar as fontes, conferir o uso pretendido, distinguir adaptações e decidir o que pode entrar em triagem ou no catálogo. |
| [Duplicidade e equivalência](question-deduplication.md) | Confirmar pares e grupos, escolher o representante e aplicar a janela do calendário. |
| [Resolução e revisão editorial](question-review.md) | Aplicar o critério de elegibilidade pedagógica, resolver de forma independente, conferir o gabarito, preparar a resolução, registrar evidências e corrigir versões. |
| [Taxonomia matemática](mathematical-taxonomy.md) e [vocabulário v1.0](mathematical-taxonomy-v1.0.json) | Selecionar a classificação principal e as secundárias pertinentes. |
| [Classificação de dificuldade](difficulty-classification.md) | Aplicar a rubrica, justificar exceções e calibrar a classificação de um lote. |

## Da fonte à retirada

1. **Identifique a ocorrência.** Para criação própria, registre a referência interna estável, a assistência de IA, os créditos verificáveis e o responsável editorial quando designado. Para material externo, separe fonte original e fonte de obtenção. Delimite o que pode ser armazenado, tratado com IA, adaptado e publicado, incluindo apoios e figuras. Reutilize evidência de fonte somente com conferência de cobertura por versão e por recurso.
2. **Decida a entrada.** Quando faltar base para armazenar o conteúdo integral, retenha apenas os metadados permitidos em triagem privada. Com armazenamento permitido e publicação incerta, o item pode ficar em `draft` com fonte `unverified`. Para candidatos graváveis, mantenha `ingest_key` estável, registre o resultado por item e preserve a origem em reexecuções. [Pipeline de importação](../architecture/question-bank.md#pipeline-de-importação)
3. **Prepare a versão e revise.** Registre o tipo de origem, as mudanças de uma adaptação, os blocos estruturados e as opções. Resolva o item antes de consultar o gabarito oficial, confira todas as alternativas e redija a resolução própria. Classifique o tema e a dificuldade para a versão exata. Compare duplicatas e equivalências entre fontes e versões e registre a decisão com evidência. Use a ficha privada para reunir evidências matemáticas por modalidade e pendências, revalidando os pontos afetados a cada edição.
4. **Aprove a versão.** Confirme procedência, permissão, créditos, classificação, triagem e suficiência da validação matemática. Confira a prévia do enunciado, do apoio, das alternativas e da resolução no formato do produto. O editor confirma a ficha e a classificação temática, encaminha problemas materiais para apuração e chama `question_editorial.approve_version` quando os bloqueios estiverem resolvidos. A aprovação congela a versão e permite sua seleção para o calendário.
5. **Componha e publique o desafio.** Reserve uma versão aprovada de uma raiz elegível por dificuldade para a data de Brasília. Busque diversidade temática conforme a oferta. Confira identidades canônicas e pares de equivalentes na própria composição, nas reservas e nos usos que contam pela janela, ao montar, reagendar e imediatamente antes de chamar `challenge_admin.publish_challenge`. A publicação fecha a composição. Leitura e correção usam a data oficial e reavaliam a elegibilidade. [Janela de publicação](question-deduplication.md#janela-de-publicação) · [Calendário e integração](../architecture/question-bank.md#calendário-identidade-e-integração)
6. **Corrija ou retire.** Corrija uma versão aprovada criando outro `draft` da mesma questão. Registre o motivo e use `withdraw_version` para retirar a versão, `revoke_source` para revogar a permissão da fonte ou `withdraw_support` e `withdraw_asset` para retirar material compartilhado. Para um conflito de composição, use `withdraw_challenge` quando cabível. Preserve vínculos e evidências conforme a retenção permitida. A retirada é terminal e pode tornar indisponíveis os desafios publicados dependentes. [Imutabilidade editorial e remoção excepcional](../architecture/question-bank.md#imutabilidade-editorial)

## Critérios de aceitação

- **Ingestão.** Confirme a permissão para tratamento e retenção. Vincule a
  evidência recuperável à versão e a cada recurso. O lote exclui ocorrências
  restritas a metadados, mantém a identidade na reexecução e grava conteúdo
  elegível somente em rascunho. [Contratos e operação](../development/ingestion.md)
- **Aprovação.** A ficha reúne a modalidade e os resultados da validação
  matemática, a revisão de duplicatas, o tema principal, a rubrica de
  dificuldade e as referências verificadas da versão exata. Confira a prévia
  com fórmulas, tabelas, figuras e créditos. Nas adaptações, registre a
  autorização para transformar o material, confira o crédito e faça nova
  resolução e classificação. Pendências materiais conservam a versão em
  rascunho. [Validação e aprovação](question-review.md#validação-matemática-e-aprovação)
- **Publicação.** O calendário confere elegibilidade, créditos, recursos,
  identidades canônicas e pares diretamente confirmados como equivalentes.
  Uma relação A–B e outra B–C exigem decisão própria sobre A–C. A janela
  bloqueia distâncias de 0 a 99 dias. A autorização editorial precede
  reserva e publicação. [Janela de publicação](question-deduplication.md#janela-de-publicação)
  · [Operação do calendário](../development/calendar.md)

## Preparação de novos lotes

Use uma amostra representativa para calibrar a classificação antes de
ampliar um lote. Registre exceções, divergências entre revisões, casos de
fronteira da taxonomia e pendências de procedência. Use questões sintéticas
em ambiente descartável para exercitar falha parcial, reexecução, retirada
e situações de risco ausentes da amostra. A revisão, a aprovação de versões
e a publicação do calendário são decisões separadas.
[Preparação autoral](../development/ingestion.md#preparação-de-candidatas-autorais)
· [Testes de integração](../development/testing.md#integração-postgresql)
