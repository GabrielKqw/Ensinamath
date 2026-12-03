# Roadmap do RoadMath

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
- **4.7 concluída.** O acervo inicial tem 300 questões autorais aprovadas no catálogo local, com 100 por dificuldade. As 111 candidatas elegíveis excedentes ficam em reserva para expansão. [Acervo autoral](../development/ingestion.md#acervo-autoral)
- **4.8 · Calendário concluído tecnicamente.** A migração está aplicada no banco local com as 300 versões aprovadas preservadas. O plano privado cobre 100 posições, com reserva e publicação verificadas em ambiente descartável. O calendário oficial fica para a Sprint 07. [Operação privada do calendário](../development/calendar.md)
- **4.9 · Integração com o desafio concluída tecnicamente.** O frontend lê e corrige os itens do calendário no PostgreSQL, com credenciais separadas e disponibilização controlada das figuras. O ensaio descartável verificou três questões reais, incluindo E101, em desktop e largura móvel. A ativação oficial fica para a Sprint 07. [Ensaio do frontend](../development/calendar.md#ensaio-do-frontend)
- **4.10 · Revisão integrada concluída.** Catálogo conferido em modo somente leitura, plano de 100 dias validado e testes de segurança, migrações, concorrência, correção, virada e lousa aprovados. O catálogo persistente segue com zero reservas e publicações oficiais.

## Sprint 05 — Experiência e desempenho

**Concluída.** O desafio preserva o progresso, as resoluções, a sequência diária, os rascunhos do dia e o cronômetro opcional no navegador.

- Estatísticas com totais, desafios com três acertos, evolução diária, desempenho e amostras por dificuldade e assunto, sugestões de revisão e agregados de tempo voluntário.
- Revisão integrada em PostgreSQL descartável com dois desafios reais, recuperação de progresso, concorrência entre abas, contraste, teclado e lousa em desktop e mobile. [Guia de testes](../development/testing.md#testes-no-navegador)
- Projeção do ID curricular validada no ambiente descartável. A nova migração fica para aplicação no ambiente definitivo antes da ativação oficial da Sprint 07.

## Sprint 06 — Autenticação e sincronização

**Concluída.** Contas opcionais com Supabase Auth por e-mail e senha,
confirmação, recuperação e exclusão. A autenticação pelo Google permanece
fora do escopo desta entrega.

- Importação consentida e sincronização do progresso entre dispositivos.
- Isolamento por conta, coleta mínima de dados e testes reais das políticas de acesso.
- Fluxo anônimo preservado, com lousa e rascunhos locais.
- [Configuração, sincronização e segurança](../development/accounts.md).

A disponibilização pública das contas segue pendente de decisão. Elas podem entrar no MVP ou em atualização posterior. O desafio diário mantém acesso sem cadastro em ambos os cenários.

## Sprint 07 — Refinamento visual e publicação

**Em andamento.** O ambiente oficial está disponível em [roadmath.vercel.app](https://roadmath.vercel.app/), com 300 questões aprovadas e calendário de 100 desafios publicado, conforme confirmação do proprietário. O proprietário concluiu os testes manuais do desafio, da responsividade e da privacidade. A liberação de indexação ainda está pendente.

- Cabeçalho horizontal com menu compacto e sequência atual.
- Refinamento da interface móvel, foco visível, contraste dos campos, tabelas e posicionamento da lousa.
- Metadados e favicon próprios. Indexação desativada por padrão, com liberação explícita da página inicial em produção.
- Aviso de privacidade publicado e contas desabilitadas. A auditoria de leitura confirmou o aviso e conferiu o HTML e o RSC das três dificuldades sem gabarito antecipado. [Inventário de privacidade](../development/privacy.md) e [procedimento de publicação](../development/release.md).
- Ensaios locais descartáveis com questões aprovadas, E101 e Auth. Inspeção em 320, 360, 768 e 1440 px no Edge e verificação visual do desafio a 320 px no Firefox.

**Pendências para encerrar a sprint**

- Confirmar no painel da Vercel o deploy associado ao domínio de produção e publicar a [regra de limite da correção](../development/release.md#limitar-a-correção-pública-no-firewall).
- Encaminhar a identificação formal do controlador e a forma de apresentá-la no aviso para avaliação jurídica. Os direitos e critérios de retenção estão descritos na página de privacidade.
- Confirmar a primeira execução do [CI](../../.github/workflows/ci.yml) no GitHub e, após resolver as pendências e autorizar a divulgação, executar a [liberação de indexação](../development/release.md#liberar-a-indexação-da-página-inicial).

A [manutenção programada](../development/release.md#manutenção-após-a-publicação) inclui conferir a figura de E101 em 25/12/2026 e renovar o calendário antes da última data publicada.
