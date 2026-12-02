# Procedência, autoria e autorização de questões

## Escopo da 4.6C

O acervo segue um modelo híbrido. A curadoria prioriza as aproximadamente 1.100 questões anunciadas nos PDFs existentes. A contagem indica o volume inicial de triagem, sujeito a duplicidades, adequação ao produto e verificação de direitos. Questões autorais são elegíveis, sem meta de produção inédita nesta etapa.

## Registro de procedência

Preencha a ficha privada da versão a partir de duas referências distintas, ainda que coincidam quando a questão é obtida diretamente da prova oficial.

| Referência | O que registrar, conforme aplicável |
| --- | --- |
| Fonte original | Autoria ou crédito verificável, instituição, prova, ano, fase, referência original do item (inclusive alfanumérica) e URL oficial. Identifique separadamente o titular ou responsável pela autorização quando for diferente do autor ou da instituição. |
| Fonte de obtenção | Compilação, repositório ou canal de obtenção, responsável e edição quando conhecidos, identificação do PDF e página ou páginas. Use referência interna ao documento, lote e hash quando disponíveis e sua retenção for permitida. |
| Evidência de uso | Base jurídica, referência recuperável à evidência, titular ou concedente e sua legitimidade quando aplicável, material e modalidades cobertos, condições, prazo ou território quando pertinentes, decisão, responsável e data da revisão. |

Identifique campos não aplicáveis e fatos ainda não confirmados na ficha. Preserve o crédito original verificável e trate ausência de informação relevante como pendência. A atribuição pública contém apenas os créditos e referências apropriados para exibição. Evidências, pareceres, contatos, identificação interna de revisores, referências de obtenção, páginas, hashes e lotes ficam restritos ao fluxo editorial. Use `source_name`, `source_label` e os campos de URL projetados apenas para dados próprios à divulgação.

## Situação jurídica e alcance

Use a situação jurídica para o uso pretendido de cada versão, incluindo armazenamento, publicação e adaptação conforme o caso.

| Situação editorial | Critério |
| --- | --- |
| `authorized` | Há fundamento verificável para o uso pretendido. Registre a base específica, como licença, autorização, titularidade própria ou outra hipótese legal devidamente fundamentada e revisada. Uma hipótese legal que dispense consentimento conserva sua identificação própria na ficha. |
| `public_domain` | O domínio público foi fundamentado para a obra ou versão usada. Confira separadamente direitos sobre edições, adaptações e contribuições de terceiros, além do crédito aplicável. |
| `pending` | A origem, a base jurídica ou seu alcance ainda exigem confirmação. Bloqueia a aprovação editorial e a publicação. |
| `restricted` | Uma vedação, recusa, revogação ou condição incompatível impede o uso pretendido. Registre o alcance da restrição e mantenha o item inelegível para esse uso. |

Use a [Lei nº 9.610/1998](https://www.planalto.gov.br/ccivil_03/leis/l9610.htm) como referência. Os arts. 7º e 8º orientam a distinção entre conceitos matemáticos e sua expressão, e o exame das hipóteses de exclusão de proteção. O caráter oficial de uma prova, por si só, é insuficiente para enquadrá-la no art. 8º, IV. Considere autoria e integridade (art. 24), as modalidades de uso, inclusive reprodução, adaptação e armazenamento (arts. 29 e 31), o domínio público (arts. 41 a 45) e as limitações aplicáveis ao caso (arts. 46 e 47). Disponibilidade pública, atribuição e finalidade educacional não equivalem a autorização. A decisão editorial depende da evidência e das condições concretas de uso.

Uma verificação pode cobrir vários itens da mesma fonte quando a evidência comprovar o escopo, como prova, edição, itens, modalidades, condições e exceções. Vincule a evidência a cada versão e confira sua inclusão no escopo. A permissão para usar uma compilação, uma prova ou uma questão só se estende a textos de apoio, imagens, tabelas ou resoluções de terceiros quando a evidência os abrange. Reavalie as versões abrangidas se o fundamento, o escopo ou a vigência mudar.

## Tipo de origem e tratamento do conteúdo

| Tipo editorial | Regra |
| --- | --- |
| `external_original` | Questão externa preservada. Permite normalização fiel, como correção de erro de OCR por confronto com o original, ajuste tipográfico e transcrição de fórmulas, desde que se preservem sentido, dados, alternativas e gabarito. |
| `external_adapted` | Questão derivada com alteração material, como dados, hipótese, comando, alternativas ou contexto relevante. Identifique a fonte e a adaptação, registre o que mudou e confirme a base que cobre a transformação e o uso da versão resultante. Exija nova resolução, validação matemática e nova classificação temática e de dificuldade. |
| `authorial` | Questão de criação própria. Registre autoria e a base interna de uso. Verifique separadamente eventuais recursos de terceiros. |

Priorize resoluções próprias, escritas a partir da versão que será publicada. Uma resolução de terceiros exige verificação de direitos e atribuição próprias. A conferência com um gabarito oficial, quando disponível, serve à validação matemática.

## Triagem e aprovação

Isole itens inconclusivos ou restritos em triagem privada e prossiga com os demais itens do lote. Quando o armazenamento integral carecer de base válida, retenha apenas metadados necessários e permitidos para identificar o item, documentar a pendência e retomar a revisão. Mantenha enunciado, alternativas, solução, figuras e cópias do PDF fora do catálogo, da fila, dos logs e de outros armazenamentos controlados nesse caso. Um item com armazenamento permitido e publicação ainda incerta pode ficar em `draft`, com situação `pending` e sem promoção.

A revisão humana é baseada em risco. Verificações de baixo risco podem reutilizar evidência validada no nível da fonte, com conferência de escopo por item. Divergência entre fontes, titularidade incerta, licença ambígua, adaptação, recurso de terceiro ou outra base legal que exija interpretação pede exame individual. Encaminhe dúvidas jurídicas relevantes para análise especializada e mantenha o bloqueio enquanto persistirem. O editor registra a decisão sobre a versão exata submetida e revalida evidências afetadas por alterações no rascunho.

O editor confirma os itens abaixo na ficha da versão antes de chamar `question_editorial.approve_version`.

1. Procedência original e de obtenção localizáveis, autoria e atribuição verificadas conforme aplicabilidade.
2. Uso fundamentado em `authorized` ou `public_domain`, com evidência recuperável que cubra a versão e os usos pretendidos.
3. Direitos e créditos de materiais complementares, inclusive na resolução, e identificação da adaptação com crédito à origem, quando houver.
4. Validação matemática do enunciado, das alternativas, do gabarito e da resolução comentada para a versão exata. Adaptações passam por nova validação integral.
5. [Taxonomia matemática](mathematical-taxonomy.md) e [dificuldade](difficulty-classification.md) confirmadas para a versão submetida.
6. Busca e triagem segundo a [política de duplicidade e equivalência](question-deduplication.md), inclusive entre fontes e versões adaptadas. Resolva as pendências aplicáveis e preserve a procedência e a decisão de uso de cada versão na consolidação.

## Compatibilidade com o banco atual

| Área | O banco garante hoje | Responsabilidade editorial atual |
| --- | --- | --- |
| Origem e atribuição | `question_sources` tem uma linha por versão e oferece campos para fonte original e referência ao documento obtido. O esquema aceita `authorial` e `external`. O contrato diário projeta apenas os campos previstos para atribuição. | Preencher e verificar os campos aplicáveis, registrar a fonte de obtenção e distinguir `external_original` de `external_adapted` na ficha privada. O banco pode aprovar fonte com campos de atribuição vazios. O contrato público carece de marcador próprio de adaptação. Antes da publicação, confirme que o crédito e a identificação exigidos podem ser exibidos. |
| Permissão e complementos | A aprovação exige fonte com `permitted`, evidência preenchida, revisor e data. Apoios vinculados e imagens referenciadas passam por verificação própria de permissão e elegibilidade. PDF, páginas, lote, hash, evidências e revisão ficam fora da atribuição diária. | Validar a substância da evidência, a autenticidade e o escopo por item e por recurso. Direitos sobre conteúdo de terceiros incorporado a texto, tabela ou resolução também precisam ser conferidos. `permitted` expressa o resultado técnico da revisão, sem distinguir a base jurídica ou vincular uma decisão comum à fonte. |
| Triagem e ciclo da versão | Toda versão nasce `draft`, com enunciado obrigatório e classificação principal. O estado `approved` congela conteúdo e metadados revisados. `withdrawn` é terminal e retira desafios publicados dependentes. A revogação de uma fonte permitida passa pelo fluxo de retirada. | Manter triagem só de metadados fora do catálogo quando o conteúdo não puder ser armazenado. Acompanhar mudanças de escopo ou validade e acionar retirada ou revogação quando cabível. Correções de conteúdo aprovado exigem nova versão revisada. |
| Conteúdo e classificação | `approve_version` promove apenas `draft`. Os guardas exigem revisão matemática registrada, enunciado, 2 a 5 alternativas contíguas, um gabarito vinculado à versão e resolução. O banco limita a dificuldade a `easy`, `medium` ou `hard` e verifica a classificação principal, os rótulos e a atividade dos termos na aprovação. | Conferir a correção matemática, a autoria da resolução, a pertinência temática e a aplicação da rubrica de dificuldade. Vincular a revisão ao conteúdo exato. |
| Duplicidades | A aprovação bloqueia pares `pending` já registrados no grupo canônico. A elegibilidade diária exige versão aprovada, fonte permitida e ausência de triagem pendente no grupo da questão canônica. | Buscar e classificar os pares. A consolidação de duplicatas não transfere autorização entre versões. Equivalências entre questões com identidades próprias exigem conferência editorial do calendário. |

Enquanto o esquema atual estiver em uso, registre `authorized` e `public_domain` como `permitted` somente após revisão documentada para o uso pretendido. Na linha de fonte de um rascunho, `pending` corresponde a `unverified` e `restricted` a `denied` quando houver impedimento confirmado para esse uso. Mantenha a situação editorial e a base detalhada na ficha privada. [Catálogo e permissões](../../supabase/migrations/20261130150000_question_catalog.sql) · [Guardas da aprovação](../../supabase/migrations/20261130150200_editorial_integrity.sql) · [Acesso operacional](../../supabase/migrations/20261130150600_question_bank_operational_access.sql) · [Ativação da taxonomia](../../supabase/migrations/20261201120300_activate_question_taxonomy.sql)

### Ajustes técnicos candidatos

1. Estruturar, no fluxo privado, origem original, obtenção, subtipo externo, evidência e decisão jurídica. Se houver verificação reutilizável por fonte, guardar alcance, condições, vigência e revisão, com vínculo por versão e conferência de cobertura antes da aprovação.
2. Antes de automatizar a ingestão, prever uma fila privada de triagem com metadados mínimos que possa existir sem uma versão ou conteúdo integral. Registrar motivo, responsável e decisão para retomar somente os itens afetados.
3. Avaliar validações de completude de procedência por tipo, vínculo da ficha com a versão exata e reavaliação de permissões afetadas por revogação ou vencimento. Avaliar em etapa própria a exibição de crédito e de identificação de adaptações quando o contrato atual for insuficiente. Manter evidências e metadados de obtenção fora do contrato público.
