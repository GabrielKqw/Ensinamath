# Classificação editorial de dificuldade

## Modelo

A classificação é editorial e assistida por IA. O perfil de referência é um vestibulando intermediário, familiarizado com os conteúdos do ensino médio, que resolve a questão sem consulta externa e sem calculadora.

## Rubrica

Atribua a cada dimensão uma nota inteira de 0 a 3. A tabela descreve o que observar em uma resolução correta e plausível para o perfil de referência.

| Dimensão | Peso | 0 · Ausente | 1 · Elementar | 2 · Moderada | 3 · Elevada |
| --- | ---: | --- | --- | --- | --- |
| D1 · Conhecimento matemático | 20% | Basta ler ou comparar um resultado já apresentado, sem aplicar um conceito matemático específico. | Aplica um conceito básico ou uma propriedade familiar, como porcentagem direta. | Mobiliza conceitos de ensino médio com condições de aplicação relevantes, como discriminante e relações entre raízes. | Integra conceitos de áreas distintas ou exige domínio aprofundado de um conceito para lidar com restrições pouco usuais. |
| D2 · Interpretação e modelagem | 25% | O modelo, os dados e a incógnita já estão explícitos em linguagem matemática. | Extrai os dados e traduz uma relação direta, como aplicar um desconto ao preço informado. | Constrói um modelo a partir de várias relações ou integra informações de representações diferentes. | Infere relações implícitas ou elabora um modelo que satisfaça restrições interdependentes. |
| D3 · Estratégia de resolução | 30% | A tarefa já indica a operação ou fornece o procedimento. | Reconhece um caminho padrão, como isolar a incógnita em uma equação linear. | Escolhe um caminho entre abordagens plausíveis ou adapta um procedimento conhecido. | Identifica uma transformação ou ideia decisiva pouco evidente, como deslocar a origem para converter um limite sobre raízes em uma condição de positividade. |
| D4 · Encadeamento lógico | 15% | Uma aplicação direta basta, sem conclusões intermediárias. | Encadeia poucas inferências diretas. | Usa conclusões intermediárias dependentes entre si ou separa casos simples. | Combina condições necessárias e suficientes, trata casos que interagem ou verifica que o argumento cobre todas as possibilidades. |
| D5 · Complexidade operacional | 10% | O resultado pode ser lido ou identificado sem manipulação. | Executa poucas operações rotineiras. | Coordena manipulações em que sinais, frações ou substituições exigem atenção. | Controla manipulações técnicas exigentes, como transformações algébricas com restrições de domínio. |

Use D1 para o repertório necessário, D2 para construir o modelo, D3 para escolher o caminho, D4 para justificar as inferências e D5 para executar as operações. Cálculos extensos, enunciados longos e a instituição de origem, por si sós, não indicam maior dificuldade cognitiva.

Calcule a pontuação pela fórmula `P = (20D1 + 25D2 + 30D3 + 15D4 + 10D5) / 3`.

| Classificação | Pontuação não arredondada |
| --- | --- |
| `easy` | `0 <= P < 40` |
| `medium` | `40 <= P < 70` |
| `hard` | `70 <= P <= 100` |

Atribua o nível usando a pontuação não arredondada. Os pesos e limites são critérios editoriais iniciais, sem validação psicométrica.

### Exemplos ilustrativos

Os exemplos são autorais. As notas aparecem na ordem D1, D2, D3, D4 e D5.

| Tarefa | Justificativa | Notas | Pontuação e nível |
| --- | --- | --- | --- |
| Calcular 10% de R$ 80 para obter o valor de um desconto. | O enunciado indica a operação. Basta interpretar a porcentagem e fazer um cálculo direto. | (1, 1, 0, 0, 1) | 55/3 · `easy` |
| Comparar um plano de R$ 12 fixos mais R$ 3 por uso com outro de R$ 4 fixos mais R$ 5 por uso e determinar a partir de quantos usos o primeiro fica mais barato. | É preciso modelar os custos, escolher como compará-los e interpretar o ponto de empate em uma quantidade inteira de usos. O empate ocorre em quatro usos e o primeiro fica mais barato a partir de cinco. | (1, 2, 2, 1, 1) | 155/3 · `medium` |
| Dois pontos móveis têm posições `t² + 2` e `m(2t − 1)` na mesma reta, com `t >= 0`. Para quais valores reais de `m` os pontos se encontram em dois instantes distintos depois de `t = 1`? | Igualar as posições produz `t² − 2mt + m + 2 = 0`. Com `t = y + 1`, a exigência sobre os instantes vira um problema de positividade. A solução combina discriminante positivo, soma positiva e produto positivo para obter `2 < m < 3`. | (2, 2, 3, 3, 2) | 245/3 · `hard` |

## Processo de classificação

1. Obtenha uma resolução independente conforme a [política de resolução e revisão editorial](question-review.md) e classifique a questão pela rubrica. Registre na ficha editorial a resolução, o gabarito obtido, as notas justificadas por dimensão, a pontuação e o nível resultante.
2. Após a resolução independente, confira o gabarito oficial conforme a política de revisão. Consulte as estatísticas por item quando disponíveis. Use parâmetros da Teoria de Resposta ao Item (TRI), especialmente o parâmetro B, e taxas de acerto como evidências complementares. Registre a fonte, a escala e a população de referência conforme os dados publicados. Interprete B na escala de proficiência da calibração original e a taxa de acerto no grupo avaliado. Evite comparações diretas entre escalas ou populações sem base para fazê-las. Registre lacunas sem inventar parâmetros ou taxas.
3. Permita exceções fundamentadas à rubrica. Preserve o nível obtido pela pontuação e registre o nível adotado, a evidência e o motivo da exceção. Uma divergência entre o nível da rubrica e uma estatística merece análise do contexto antes de justificar uma exceção.
4. Trate divergências matemáticas, ambiguidades e problemas materiais segundo a [política de validação matemática](question-review.md#validação-matemática-e-aprovação). A revisão humana da classificação de dificuldade por amostragem é opcional. O editor confirma a elegibilidade segundo a [política de procedência e autorização](question-provenance.md#triagem-e-aprovação) antes da aprovação da versão.

## Calibração e versionamento

Na [calibração de um novo lote](README.md#preparação-de-novos-lotes), aplique a rubrica a cada item e registre dimensões de aplicação inconsistente e motivos de exceção. Se um nível estiver pouco representado, procure outras candidatas e preserve a classificação fundamentada de cada questão, mesmo que a distribuição final fique desigual.

No futuro, evidências do desempenho real poderão embasar a recalibração da rubrica, dos pesos ou dos limites. Esta etapa se limita à política editorial, sem implementar coleta de dados ou TRI.

A dificuldade integra os metadados imutáveis de uma versão aprovada. Uma reclassificação exige nova versão em rascunho da mesma questão, com justificativa e nova aprovação editorial. As composições publicadas e o histórico continuam vinculados à versão e à dificuldade originais.
