# Roadmap do EnsinaMath

As entregas seguem a [especificação de produto](specification.md). Os itens listados sem indicação de conclusão são trabalho planejado.

## Sprint 01 — Fundação

**Concluída.**

## Sprint 02 — Desafios diários

**Concluída.** O fluxo de desafio usa questões autorais fixas. A renovação pelo calendário oficial entra na Sprint 04.

## Sprint 03 — Lousa interativa

**Concluída.** A lousa preserva o rascunho por questão enquanto o layout do desafio está montado. A persistência após recarregar entra na Sprint 05.

## Sprint 04 — Banco de questões

- Modelagem relacional concluída na tarefa 4.1, com a [revisão 4.1B aprovada](../architecture/question-bank.md).
- Configuração do Supabase.
- Schema e migrations.
- Políticas de segurança concluídas na tarefa 4.4, com a [auditoria integrada 4.4B.3 aprovada](../architecture/question-bank.md#auditoria-integrada-de-segurança-44b3).
- Camada de acesso a dados concluída na tarefa 4.5, com a [auditoria integrada 4.5E aprovada](../architecture/question-bank.md#contratos-para-a-integração-45).
- Políticas editoriais consolidadas na 4.6F, incluindo procedência, taxonomia, dificuldade, duplicidade e revisão. [Guia editorial](../editorial/README.md)
- Pipeline de importação com revisão, verificação de procedência e autorização e piloto de 30 questões na 4.7. [Preparação do piloto](../editorial/README.md#preparação-da-47-e-piloto-de-30-questões)
- Calendário oficial pela data de Brasília, com composição completa e preferência por diversidade temática diária e equilíbrio ao longo das datas.
- Integração do calendário e do banco com o desafio.
- Revisão integrada.

## Sprint 05 — Experiência e desempenho

- Persistência local das respostas.
- Histórico de participação e sequência diária com base nos desafios concluídos.
- Persistência local dos rascunhos do desafio vigente, com descarte na renovação diária e avaliação de IndexedDB.
- Cronômetro opcional, com definição da persistência e da validade das medições.
- Página dedicada de estatísticas educacionais completas, com amostras visíveis e associação histórica do desempenho à dificuldade e aos assuntos.
- Revisão integrada.

## Sprint 06 — Autenticação e sincronização

- Contas opcionais, com avaliação de Supabase Auth e autenticação pelo Google.
- Segurança e privacidade com coleta mínima de dados.
- Integração segura do progresso local.
- Sincronização do progresso entre dispositivos.
- Exclusão de conta.
- Testes de isolamento de dados.

A disponibilização pública das contas segue pendente de decisão. Elas podem entrar no MVP ou em atualização posterior. O desafio diário mantém acesso sem cadastro em ambos os cenários.

## Sprint 07 — Refinamento visual e publicação

- Cabeçalho horizontal.
- Refinamento da interface e da usabilidade mobile.
- Correção de contrastes.
- Testes em dispositivos físicos e diferentes navegadores.
- Acessibilidade.
- CI e infraestrutura reproduzível de testes.
- Auditoria de segurança.
- Avaliação de proteção contra abuso.
- Publicação com lançamento discreto, priorizando hospedagem gratuita dentro dos limites e termos aplicáveis.
