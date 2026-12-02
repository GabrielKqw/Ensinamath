# Procedência, autoria e autorização de questões

## Estratégia do acervo

O acervo prioriza questões originais do EnsinaMath produzidas com assistência de IA. A meta inicial é de 300 questões aprovadas, 100 por dificuldade, com expansão posterior para aproximadamente 1.100 questões. Itens externos podem complementar o acervo quando houver fundamento documentado para os usos pretendidos. PDFs de terceiros podem orientar a análise de competências e formatos se houver base para esse tratamento. A retenção, extração, transmissão, adaptação e publicação de conteúdo externo exigem conferência do respectivo escopo.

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
| `pending` | A origem, a base jurídica ou seu alcance ainda exigem confirmação. Bloqueia a aprovação editorial e a publicação. O tratamento pendente de autorização também fica bloqueado, inclusive armazenamento integral ou uso de IA quando sua cobertura estiver incerta. |
| `restricted` | Uma vedação, recusa, revogação ou condição incompatível impede o uso pretendido. Registre o alcance da restrição e mantenha o item inelegível para esse uso. |

Use a [Lei nº 9.610/1998](https://www.planalto.gov.br/ccivil_03/leis/l9610.htm) como referência. Os arts. 7º e 8º orientam a distinção entre conceitos matemáticos e sua expressão, e o exame das hipóteses de exclusão de proteção. O caráter oficial de uma prova, por si só, é insuficiente para enquadrá-la no art. 8º, IV. Considere autoria e integridade (art. 24), as modalidades de uso, inclusive reprodução, adaptação e armazenamento (arts. 29 e 31), o domínio público (arts. 41 a 45) e as limitações aplicáveis ao caso (arts. 46 e 47). Disponibilidade pública, atribuição e finalidade educacional não equivalem a autorização. A decisão editorial depende da evidência e das condições concretas de uso.

Uma verificação pode cobrir vários itens da mesma fonte quando a evidência comprovar o escopo, como prova, edição, itens, modalidades, condições e exceções. Reutilize uma referência privada recuperável e registre a conferência de cobertura em cada versão. A permissão para usar uma compilação, uma prova ou uma questão só se estende a textos de apoio, imagens, tabelas ou resoluções de terceiros quando a evidência os abrange. Reavalie as versões abrangidas se o fundamento, o escopo ou a vigência mudar. Quando a revogação atingir várias versões, identifique o conjunto afetado e execute as revogações por versão na mesma transação. [Operações transacionais](../architecture/question-bank.md#operações-transacionais-43b)

## Tipo de origem e tratamento do conteúdo

| Tipo editorial | Regra |
| --- | --- |
| `external_original` | Questão externa preservada. Permite normalização fiel, como correção de erro de OCR por confronto com o original, ajuste tipográfico e transcrição de fórmulas, desde que se preservem sentido, dados, alternativas e gabarito. |
| `external_adapted` | Questão derivada com alteração material, como dados, hipótese, comando, alternativas ou contexto relevante. Identifique a fonte e a adaptação, registre o que mudou e confirme a base que cobre a transformação e o uso da versão resultante. Exija nova resolução, validação matemática e nova classificação temática e de dificuldade. |
| `authorial` | Questão de criação própria. Registre o crédito verificável, o uso de IA na produção, a referência da versão, a base interna de uso e o responsável editorial quando designado. Use um crédito de produção que descreva a assistência de IA quando aplicável. Registre contribuições humanas, instituições, provas e autorizações somente quando houver evidência. Verifique separadamente eventuais recursos de terceiros. |

A resolução publicada é própria e segue a [política de resolução e revisão editorial](question-review.md). Quando a consulta ou o uso de material de terceiros exigir autorização ou atribuição, registre a base e os créditos conforme o uso aplicável.

## Triagem e aprovação

Isole itens inconclusivos ou restritos em triagem privada e prossiga com os demais itens do lote. Quando o armazenamento integral carecer de base válida, retenha apenas metadados necessários e permitidos para identificar o item, documentar a pendência e retomar a revisão. Mantenha enunciado, alternativas, solução, figuras e cópias do PDF fora do catálogo, da fila, dos logs e de outros armazenamentos controlados nesse caso. Um item com armazenamento permitido e publicação ainda incerta pode ficar em `draft`, com situação `pending` e sem promoção.

A revisão humana é baseada em risco. Verificações de baixo risco podem reutilizar evidência validada no nível da fonte, com conferência de escopo por item. Divergência entre fontes, titularidade incerta, licença ambígua, adaptação, recurso de terceiro ou outra base legal que exija interpretação pede exame individual. Encaminhe dúvidas jurídicas relevantes para análise especializada e mantenha o bloqueio enquanto persistirem. O editor registra a decisão sobre a versão exata submetida e revalida evidências afetadas por alterações no rascunho.

Antes da aprovação, confirme na ficha a procedência, a base de uso e os créditos da versão e de seus materiais complementares. Na publicação de uma adaptação, identifique-a como tal e credite a origem. A consolidação de duplicatas preserva a procedência e a decisão de uso de cada versão. [Fluxo completo de aprovação e publicação](README.md#da-fonte-à-retirada)

## Correspondência com o banco

Enquanto o esquema atual estiver em uso, registre `authorized` e `public_domain` como `permitted` somente após revisão documentada para o uso pretendido. Na linha de fonte de um rascunho, `pending` corresponde a `unverified` e `restricted` a `denied` quando houver impedimento confirmado para esse uso. Mantenha a situação editorial e a base detalhada na ficha privada. [Catálogo e permissões](../../supabase/migrations/20261130150000_question_catalog.sql) · [Guardas da aprovação](../../supabase/migrations/20261130150200_editorial_integrity.sql) · [Acesso operacional](../../supabase/migrations/20261130150600_question_bank_operational_access.sql) · [Ativação da taxonomia](../../supabase/migrations/20261201120300_activate_question_taxonomy.sql)

Registre `external_original` e `external_adapted` como `external` no banco e mantenha o subtipo na ficha. A aprovação aceita campos opcionais de atribuição vazios. Cabe ao editor preencher os aplicáveis e confirmar que a atribuição exigida pode ser exibida. [Matriz de lacunas](README.md#matriz-de-lacunas-e-critérios-de-aceitação)
