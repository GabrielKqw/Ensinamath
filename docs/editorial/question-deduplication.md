# Duplicidade e equivalência matemática de questões

## Categorias editoriais

| Categoria | Critério | Decisão editorial |
| --- | --- | --- |
| Duplicidade exata | Mesmo item, com enunciado, dados, comando, alternativas, gabarito e recursos relevantes iguais após normalização fiel. Diferenças de formatação, transcrição ou origem da cópia preservam a identidade do item. | Escolher uma representante e manter o vínculo com as fontes e versões de cada ocorrência. |
| Duplicidade reformulada | Mesmo item reapresentado com ajustes de redação, contexto ornamental, notação ou ordem das opções. O objetivo, as condições matemáticas e o papel das alternativas são preservados, e as apresentações são intercambiáveis para a curadoria. | Aplicar o mesmo tratamento da duplicidade exata. Conferir a condição de adaptação e a autorização segundo a [política de procedência](question-provenance.md). |
| Equivalência matemática | Dois itens têm a mesma estrutura essencial, o mesmo objetivo e o mesmo raciocínio decisivo, com diferenças predominantemente superficiais para a solução. Uma versão pode ter valor pedagógico próprio, por exemplo ao apresentar os mesmos dados em outra representação já explícita no enunciado. | Preservar as questões pedagogicamente úteis com identidades próprias. Impedir que o par apareça na mesma janela de 100 dias ou no mesmo desafio. |
| Questões distintas | Há diferença material no objetivo, nas hipóteses, no domínio, na modelagem, nas inferências necessárias ou nas alternativas que determinam o que está sendo avaliado. | Avaliar e agendar cada questão pelas regras gerais. |

Confirme a equivalência somente quando for possível corresponder os objetos e condições relevantes, o que se pede e as etapas decisivas de uma resolução plausível. Compartilhar assunto, fórmula, método, gabarito ou pontuação de dificuldade é insuficiente. Uma troca de números pode alterar o número de soluções ou introduzir um caso especial. Uma troca de representação pode exigir uma inferência nova. Avalie essas mudanças junto com enunciados, apoios, figuras, alternativas e resoluções.

Uma questão que pede as raízes reais de uma quadrática e outra que pede os valores de um parâmetro para que haja duas raízes positivas são distintas, mesmo se ambas usarem o discriminante. Já duas apresentações do mesmo problema que trocam apenas os nomes das variáveis e a ordem das alternativas podem ser duplicatas reformuladas se a correspondência entre as opções, os dados e o gabarito for confirmada.

## Representante e rastreabilidade

Cada conjunto confirmado de duplicatas tem uma única questão representativa para o acervo publicável. A versão escolhida precisa atender à [política de procedência e autorização](question-provenance.md#triagem-e-aprovação), inclusive quanto aos recursos complementares. Entre as candidatas elegíveis, priorize fidelidade à fonte, correção do enunciado, alternativas, gabarito e resolução, clareza de apresentação e recursos completos e legíveis. Registre a escolha e o motivo. Se nenhuma candidata for elegível, mantenha o conjunto fora da publicação.

Vincule a decisão aos IDs, versões e referências disponíveis de cada ocorrência. Preserve a fonte original, a fonte de obtenção e a decisão de uso de cada uma, dentro dos limites de retenção. A consolidação não transfere autorização entre versões. Mantenha os vínculos históricos com a versão exibida no desafio.

## Detecção e revisão

A detecção automatizada gera candidatos para a triagem editorial. Processe apenas conteúdo cujo tratamento esteja amparado pela política de procedência.

1. Normalize formatação, espaços, Unicode e notações reconhecidamente equivalentes. Preserve sinais, unidades, quantificadores, domínio, condições e vínculos com alternativas, gabarito e recursos.
2. Gere hashes do conteúdo normalizado e compare os componentes em caso de coincidência. A falta de uma figura ou de um apoio impede a confirmação pelo hash do texto. O hash do PDF serve à integridade do documento. A `ingest_key` serve à reexecução da importação pelo registro de origem.
3. Compare a estrutura matemática, considerando incógnitas, condições, relações, objetivo e passos essenciais da resolução. Use a análise semântica por IA para priorizar pares e apontar semelhanças e diferenças que o revisor possa conferir. Similaridade textual ou pontuação do modelo é evidência de triagem e não prova conclusiva.
4. Registre na ficha o par, as versões comparadas, os indícios, a categoria decidida, a justificativa, o responsável e a data. Reavalie a decisão se uma revisão alterar elementos relevantes.

A revisão humana usa o risco para definir a profundidade. Cópias com componentes e referência original coincidentes admitem conferência breve. Reformulações ambíguas, equivalência matemática, divergências de gabarito, recursos ausentes, sinais conflitantes e fusões que afetem outros membros ou o calendário exigem análise individual. Mantenha o par inconclusivo em triagem até resolver a dúvida. Antes de registrar um bloqueio que afeta questões já aprovadas, confira o indício, pois um `pending` cadastrado pode tornar itens indisponíveis na leitura e na correção do desafio atual.

### Relações entre pares e grupos

Analise o grupo inteiro antes de consolidar duplicatas. Um par confirmado entre dois grupos pode unir todos os membros no banco. Confira se cada membro continua representado pelo mesmo item, se os critérios são coerentes entre os grupos e se há decisões ou evidências contraditórias. Preserve a dúvida quando a ligação entre os grupos for insuficiente.

Trate a equivalência matemática que mantém identidades próprias como relação entre pares revisados. Se A e B forem equivalentes e B e C também, avalie A e C diretamente antes de aplicar um bloqueio entre eles. Uma cadeia de pequenas mudanças pode alterar a tarefa decisiva nos extremos. O calendário deve considerar cada par confirmado e as ocorrências históricas dos respectivos grupos de duplicatas, sem estender o bloqueio por cadeias de equivalência.

## Janela de publicação

Para um par de equivalentes preservados, bloqueie usos com diferença absoluta de 0 a 99 dias entre as datas oficiais de Brasília. Distância de 100 dias fica fora deste bloqueio. A distância zero inclui itens do mesmo desafio, mesmo se tiverem classificações de dificuldade diferentes. Confira o próprio desafio e as datas em ambas as direções, incluindo usos históricos que contam pela regra vigente, publicações futuras e reservas em rascunho.

O calendário conta publicações vigentes, inclusive futuras, reservas em rascunho e publicações retiradas a partir da data oficial do desafio. A reserva e o reagendamento de rascunhos usam a data oficial corrente. Ao publicar, o banco considera também as retiradas que passarão a contar até a data do novo desafio. Novas decisões sobre identidades e equivalência conferem essa mesma projeção para as publicações futuras afetadas. [Operação do calendário](../development/calendar.md)

O banco verifica também os pares de equivalência ao reservar, reagendar e publicar. O par é resolvido pelas raízes atuais de seus membros, nos dois sentidos. Se A equivale a B e B equivale a C, uma restrição de A com C exige decisão direta. A confirmação de um par e a consolidação que mudaria suas raízes passam pela mesma trava do calendário. Se uma delas criar conflito com rascunho ou publicação vigente da data oficial em diante, a operação é recusada. Resolva o conflito no calendário e registre novamente a decisão. O histórico encerrado permanece preservado.

## Correspondência com o banco

`question_duplicate_candidates` registra pares ordenados. Use `same` para consolidar duplicatas e `distinct` para decisões de distinção. Use `question_editorial.confirm_equivalence(id_a, id_b, evidência, revisor)` para registrar `equivalent` entre raízes distintas ou concluir um par `pending`. A equivalência preserva as identidades e o vínculo da decisão com os IDs originais. Mera semelhança temática entra apenas nas preferências do planejamento. As decisões finais exigem revisão registrada e ficam congeladas. O fluxo normal carece de operação de desmembramento ou correção de decisão final. [Operação privada do calendário](../development/calendar.md)

[Arquitetura de duplicatas e identidade canônica](../architecture/question-bank.md#duplicatas-e-identidade-canônica) · [Testes de auditoria](../../supabase/tests/question-audit.sql) · [Matriz de lacunas](README.md#matriz-de-lacunas-e-critérios-de-aceitação)
