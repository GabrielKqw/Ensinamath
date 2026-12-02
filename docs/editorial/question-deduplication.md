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

Enquanto o banco verificar apenas a identidade canônica, mantenha as equivalências confirmadas em registro editorial privado e confira o calendário ao montar, reagendar e imediatamente antes de publicar. Se uma nova decisão afetar composição ativa ou futura já publicada, reavalie a elegibilidade e use o fluxo de retirada quando houver conflito. Preserve o histórico encerrado. Um par técnico `pending` que represente equivalência ainda bloqueia a aprovação e a agenda. Encaminhe o caso para resolução editorial e técnica antes da promoção. Use `same` para consolidar duplicatas e `distinct` para decisões de que os itens são distintos.

## Compatibilidade com o banco atual

| Mecanismo | Garantia atual | Lacuna para a 4.6D |
| --- | --- | --- |
| Triagem e aprovação | `question_duplicate_candidates` registra pares ordenados, com `pending`, `same` e `distinct`. Decisões finais exigem revisão registrada e ficam congeladas. `approve_version` bloqueia pendências registradas no grupo canônico. Agendamento, publicação, leitura e correção também consideram essas pendências. | A descoberta dos pares e a classificação em quatro categorias dependem do fluxo editorial. Uma suspeita de baixa qualidade pode bloquear um grupo inteiro que já esteja em uso. |
| Consolidação | `consolidate_questions` confirma `same`, exige uma das raízes e move o grupo absorvido por inteiro. Os guardas impedem cadeias, ciclos e fusões que contradigam um `distinct` registrado. Os IDs originais continuam ligados às suas versões. | Um par `same` revisado pode unir dois grupos sem evidência direta para os demais membros. O fluxo normal não oferece desmembramento nem revisão de uma decisão final. `same` é inadequado para equivalentes que precisam permanecer publicáveis separadamente. |
| Calendário | Agendamento exige versão aprovada de uma raiz e checa usos da mesma identidade a menos de 100 dias. A publicação revalida os itens e exige três identidades canônicas distintas. Após uma consolidação, o banco pode retirar publicações ativas ou futuras afetadas e preserva composições encerradas. | Raízes distintas com equivalência confirmada passam pelas verificações atuais, inclusive no mesmo desafio. A checagem editorial é necessária até que exista uma restrição própria. |

O comportamento foi conferido no [calendário editorial](../../supabase/migrations/20261130150300_editorial_calendar.sql), nos [guardas de auditoria e janela](../../supabase/migrations/20261130150400_question_bank_audit.sql), no [acesso operacional](../../supabase/migrations/20261130150600_question_bank_operational_access.sql) e nos testes de [aprovação e calendário](../../supabase/tests/question-editorial.sql) e [auditoria](../../supabase/tests/question-audit.sql).

### Ajustes técnicos candidatos

1. Registrar a categoria e a evidência no fluxo privado. Tratar equivalências confirmadas entre identidades próprias como restrições simétricas por par, sem consolidar as raízes ou propagar por cadeias. Vincular a revisão às versões comparadas e definir a revalidação após mudanças relevantes.
2. Reaproveitar a trava transacional editorial e as regras de datas e reservas nas verificações da agenda e da publicação. Checar também os pares dentro da própria composição, porque a consulta de usos em outras datas exclui o desafio em análise. Ao confirmar uma equivalência, reavaliar as composições afetadas, preservando o histórico encerrado.
3. Prever conferência de fusões entre grupos e correção auditável de decisões equivocadas. Cobrir em testes a distância de 99 e 100 dias, a mesma composição, as reservas futuras, uma cadeia sem propagação A–C, decisões `distinct` conflitantes e a revalidação após mudança de versão ou raiz.
