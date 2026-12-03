# Roadmap do EnsinaMath

As entregas seguem a [especificação de produto](specification.md). Os itens listados sem indicação de conclusão são trabalho planejado.

## Sprint 01 — Fundação

**Concluída.**

## Sprint 02 — Desafios diários

**Concluída.** A sprint entregou o fluxo de seleção e correção. A integração com o calendário entrou na Sprint 04.

## Sprint 03 — Lousa interativa

**Concluída.** A lousa preserva o rascunho por questão enquanto o layout do desafio está montado. A persistência após recarregar entra na Sprint 05.

## Sprint 04 — Banco de questões

**Concluída.** O catálogo local, o calendário e o fluxo do desafio passaram pela revisão integrada.

- Modelagem relacional concluída na tarefa 4.1, com a [revisão 4.1B aprovada](../architecture/question-bank.md).
- **4.2 · Ambiente local.** PostgreSQL e ferramentas do Supabase configurados para desenvolvimento e ensaios descartáveis. [Guia do banco](../development/database.md)
- **4.3 · Schema e migrações.** Instalação limpa e atualização verificadas com as 15 migrações. [Testes PostgreSQL](../development/testing.md#integração-postgresql)
- Políticas de segurança concluídas na tarefa 4.4, com a [auditoria integrada 4.4B.3 aprovada](../architecture/question-bank.md#auditoria-integrada-de-segurança-44b3).
- Camada de acesso a dados concluída na tarefa 4.5, com a [auditoria integrada 4.5E aprovada](../architecture/question-bank.md#contratos-para-a-integração-45).
- Políticas editoriais consolidadas na 4.6F, incluindo procedência, taxonomia, dificuldade, duplicidade e revisão. [Guia editorial](../editorial/README.md)
- **4.7 concluída.** O acervo inicial tem 300 questões autorais aprovadas no catálogo local, com 100 por dificuldade. As 111 candidatas elegíveis excedentes ficam em reserva para expansão. [Encerramento da ingestão autoral](../development/ingestion.md#encerramento-da-47)
- **4.8 · Calendário concluído tecnicamente.** A migração está aplicada no banco local com as 300 versões aprovadas preservadas. O plano privado cobre 100 posições, com reserva e publicação verificadas em ambiente descartável. O calendário oficial fica para a Sprint 07. [Operação privada do calendário](../development/calendar.md)
- **4.9 · Integração com o desafio concluída tecnicamente.** O frontend lê e corrige os itens do calendário no PostgreSQL, com credenciais separadas e disponibilização controlada das figuras. O ensaio descartável verificou três questões reais, incluindo E101, em desktop e largura móvel. A ativação oficial fica para a Sprint 07. [Ensaio do frontend](../development/calendar.md#ensaio-de-integração-na-etapa-49)
- **4.10 · Revisão integrada concluída.** Catálogo conferido em modo somente leitura, plano de 100 dias validado e testes de segurança, migrações, concorrência, correção, virada e lousa aprovados. O catálogo persistente segue com zero reservas e publicações oficiais.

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
- Configuração do PostgreSQL hospedado e disponibilização durável dos recursos visuais autorizados.
- Ativação editorial do calendário oficial. Definir a data de início, validar e reservar o plano aprovado e autorizar a publicação.
- Publicação com lançamento discreto, priorizando hospedagem gratuita dentro dos limites e termos aplicáveis.
