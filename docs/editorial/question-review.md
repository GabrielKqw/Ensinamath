# Resolução e revisão editorial de questões

## Resolução independente e conferência do gabarito

A IA resolve independentemente todas as questões submetidas à revisão, inclusive as autorais e as adaptadas, com o tratamento do conteúdo amparado pela [política de procedência](question-provenance.md). Na primeira passagem, use apenas o enunciado, as alternativas e os recursos que o estudante receberá. Mantenha o gabarito fornecido e as resoluções de referência fora dessa entrada. Registre a conclusão matemática e a alternativa identificada antes da comparação. Se o resultado apontar para nenhuma ou mais de uma opção, registre a inconsistência.

Quando houver gabarito oficial verificável, confira se ele corresponde à instituição, prova, fase, caderno ou versão e referência do item. Registre a fonte e a edição do gabarito, incluindo errata ou anulação aplicável. Compare as alternativas pelo conteúdo e pelo ID da versão editorial, considerando eventuais mudanças de ordem. Em uma adaptação, o gabarito original é referência para o item de origem. A versão adaptada exige resolução e resposta próprias.

Registre quando o gabarito oficial estiver indisponível ou quando uma fonte secundária fornecer uma resposta sem confirmação oficial. A ausência de gabarito oficial permite seguir com a validação independente e os demais controles quando a procedência estiver regular. Registre separadamente o resultado independente, o gabarito encontrado e o desfecho da conferência. Diante de divergência, confira a transcrição, a variante da prova, a correspondência entre opções, eventuais erratas e a resolução. Encaminhe divergências que persistam à revisão humana. Uma anulação aplicável impede aprovar o item como transcrição da prova enquanto o problema subsistir.

## Validação matemática e editorial

| Verificação | Critério |
| --- | --- |
| Enunciado e dados | O comando é claro, o problema é determinado como proposto e os dados necessários estão presentes e coerentes. Confira texto, notação, referências a figuras, tabelas e textos de apoio. |
| Domínio, hipóteses e unidades | Confira restrições de domínio, condições de existência, casos-limite, soluções espúrias, conversões e unidades. Use o arredondamento e a precisão pedidos, observando se mudam a opção correta. |
| Unicidade da alternativa correta | Avalie todas as alternativas sob as mesmas hipóteses do enunciado. Exatamente uma deve satisfazer o que se pede. Confira opções equivalentes em formas algébricas, frações, decimais ou unidades distintas. Associe a resposta ao ID dessa alternativa na versão submetida. |
| Recursos complementares | Confira disponibilidade, legibilidade, valores, rótulos, escalas, legendas e texto alternativo. O conteúdo visual e os apoios devem sustentar o enunciado e a resolução. Verifique as permissões e a atribuição segundo a política de procedência. |
| Prontidão editorial | Confirme a [taxonomia](mathematical-taxonomy.md), a [dificuldade](difficulty-classification.md), a [triagem de duplicidades](question-deduplication.md) e a procedência da versão exata submetida. |

## Resolução didática e blocos estruturados

Redija uma resolução própria em português brasileiro para a versão que será exibida. Explique a ideia decisiva, justifique as passagens necessárias e conclua com o resultado, a unidade quando aplicável e a alternativa correspondente. Priorize estratégias acessíveis a estudantes do ensino médio e vestibulandos, compatíveis com o perfil definido na política de dificuldade. Quando um passo depender de hipótese, caso especial ou aproximação, explicite sua função. Uma verificação complementar pode reforçar o resultado quando esclarecer um ponto difícil.

Use um array ordenado e não vazio de blocos do `content_format = 1`.

| Bloco | Uso na resolução |
| --- | --- |
| `text` | Parágrafos com o campo `text`. Para matemática inline, use `\(...\)`. |
| `math` | Expressões destacadas no campo `latex`. Confira a renderização no mesmo formato usado pelo produto. |
| `table` | `headers` e `rows` de strings, com ao menos um cabeçalho e linhas da mesma largura dos cabeçalhos. |
| `image` | Referência editorial por `assetId`, com `alt` e `caption` opcional. Use recursos autorizados e elegíveis. Recursos `solution_only` ficam restritos à resolução. |

Confira a projeção e a legibilidade da resolução no formato do produto. O catálogo guarda a referência da imagem. A projeção de correção acrescenta os metadados públicos do recurso e mantém a ficha editorial privada. [Conteúdo e recursos na arquitetura](../architecture/question-bank.md#conteúdo-e-recursos) · [Validador do contrato](../../src/features/daily-challenge/challenge-contracts.ts)

## Revisão humana e aprovação

O editor registra a decisão sobre cada versão e confirma sua classificação temática. A profundidade da conferência matemática humana depende do risco. Uma versão com evidências consistentes e verificações satisfatórias admite conferência da ficha. Divergências não resolvidas, ambiguidades e inconsistências relevantes exigem revisão humana individual. Isso inclui ausência ou multiplicidade de respostas corretas, recurso contraditório ou ilegível e conclusão que dependa de hipótese ausente. Nesses casos, o revisor refaz os passos contestados, verifica as evidências e registra o desfecho.

Mantenha a versão em `draft` enquanto houver problema matemático ou editorial impeditivo e deixe a publicação bloqueada. Revisar um caso não encerra a pendência por si só. Corrija a versão, confira novamente o que a mudança afetou e registre a justificativa antes de solicitar `question_editorial.approve_version`. Se o problema persistir, mantenha o bloqueio. Quando a correção material de um item externo resultar em adaptação, siga a política de procedência para classificar e autorizar a versão resultante.

### Evidências da revisão

Vincule a ficha privada à versão e ao conteúdo efetivamente revisado. Registre data, resultados, fontes consultadas, pendências e decisão final, distinguindo duas origens de evidência.

- **Verificações automatizadas** registram o método ou ferramenta, a resolução independente e seu resultado, a comparação do gabarito, as checagens estruturais e as divergências detectadas. Inclua a identificação do modelo ou da execução quando disponível.
- **Confirmações humanas** registram responsável, data, itens efetivamente conferidos, fundamentação para resolver divergências e decisão. Preserve a diferença entre conferência da ficha e verificação matemática individual.

Use `math_reviewer_ref` e `math_reviewed_at` para identificar a revisão responsável pela aprovação e `math_review_evidence` para referenciar a ficha recuperável. Se o rascunho mudar, revalide as verificações e confirmações afetadas antes de aprovar.

## Correções após aprovação

Corrija a questão em uma nova versão `draft` da mesma identidade editorial, com nova revisão e aprovação. Ajustes a um apoio ou recurso já congelado exigem um novo registro para a versão corrigida. Preserve o conteúdo e as evidências da versão anterior.

Se o defeito tornar a versão anterior imprópria para uso, retire-a com motivo registrado por `withdraw_version`. Use as operações de retirada de apoio ou recurso quando o defeito estiver no material compartilhado. Elas alcançam as versões dependentes. A retirada é terminal e torna indisponíveis os desafios publicados que usam a versão atingida. Preserve os vínculos históricos e use a versão nova em composições ainda editáveis ou futuras, observadas as regras do calendário. A aprovação da nova versão deixa intactos os itens de um desafio já publicado. [Imutabilidade editorial e retirada](../architecture/question-bank.md#imutabilidade-editorial)

[Matriz de lacunas e critérios de aceitação da revisão](README.md#matriz-de-lacunas-e-critérios-de-aceitação)
