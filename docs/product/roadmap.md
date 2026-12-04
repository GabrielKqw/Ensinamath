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

**Publicação técnica concluída.** O ambiente oficial está disponível em [roadmath.vercel.app](https://roadmath.vercel.app/), com 300 questões aprovadas e calendário de 100 desafios publicado, conforme confirmação do proprietário. O proprietário concluiu os testes manuais do desafio, da responsividade e da privacidade. O encerramento formal da sprint permanece pendente de avaliação jurídica, com a indexação desabilitada.

- Cabeçalho horizontal com menu compacto e sequência atual.
- Refinamento da interface móvel, foco visível, contraste dos campos, tabelas e posicionamento da lousa.
- Metadados e favicon próprios. Indexação desativada por padrão, com liberação explícita da página inicial em produção.
- Aviso de privacidade publicado e contas desabilitadas. A auditoria de leitura confirmou o aviso e conferiu o HTML e o RSC das três dificuldades sem gabarito antecipado. [Inventário de privacidade](../development/privacy.md) e [procedimento de publicação](../development/release.md).
- Ensaios locais descartáveis com questões aprovadas, E101 e Auth. Inspeção em 320, 360, 768 e 1440 px no Edge e verificação visual do desafio a 320 px no Firefox.

**Evidências finais de publicação · 03/12/2026**

- Commit `1d5928c` publicado em produção. A Vercel registrou sucesso para esse commit, e o domínio público entregou o conteúdo atualizado. [Deploy na Vercel](https://vercel.com/kuhoras-projects/roadmath/ES2uBreyJzAkZQ5Fq9qyRC8XUA4Q)
- GitHub Actions **CI #1** concluído com sucesso em 41 segundos no mesmo commit. [Execução do CI](https://github.com/Kuhora/RoadMath/actions/runs/47197692562)
- O proprietário confirmou a regra ativa no Firewall: **Production AND POST**, **Fixed Window**, **30 requisições por IP em 60 segundos**, resposta **HTTP 429** ao exceder o limite. A verificação pública foi feita apenas com GET. [Regra da correção](../development/release.md#limitar-a-correção-pública-no-firewall)
- A página inicial e as três dificuldades responderam com HTTP 200, URL canônica do domínio e `noindex, nofollow`, sem gabarito no HTML inicial. O aviso publicado, sem identificação nominal do proprietário por decisão dele, preserva os direitos, a retenção e o canal de contato. O callback e a consulta de progresso confirmaram o bloqueio das contas. [Aviso publicado](https://roadmath.vercel.app/privacidade)

**Pendência jurídica**

Avaliar a identificação formal do controlador e como apresentá-la no aviso. Manter a indexação desabilitada até a resolução. Depois disso, liberar somente mediante autorização e pelo [procedimento de produção](../development/release.md#liberar-a-indexação-da-página-inicial).

A [manutenção programada](../development/release.md#manutenção-após-a-publicação) inclui conferir a figura de E101 em 25/12/2026 e renovar o calendário antes da última data publicada.

## Sprint 08 — Refinamento visual da interface

**Implementação concluída. Publicação pendente de aprovação visual.** A página do desafio recebe duas colunas em telas largas, com a questão em destaque e uma lateral para cronômetro, rascunho e progresso. Em telas menores, as ferramentas ficam compactas acima da questão e o progresso detalhado vem depois da resolução.

- Cronômetro com anel de segundos decorridos, preservando a medição ativa por questão, seus controles e a persistência local.
- Alternativas, feedback e resolução com estados visuais distintos nos temas claro e escuro. Os contratos do desafio, a correção e a agenda permanecem preservados.
- O cabeçalho mantém apenas Desafio diário, Estatísticas e Conta como destinos da navegação principal. A decisão jurídica sobre a indexação da Sprint 07 permanece pendente.

### Sprint 08.2 — Estatísticas e Conta

- Estatísticas destaca a taxa de acertos e as sequências. Barras comparam o desempenho por dificuldade, linhas mostram os resultados por assunto e a tabela mantém os totais por dia.
- O tempo de resolução mostra a média geral, a quantidade de questões cronometradas e as médias por dificuldade. A medição voluntária fica associada à primeira resposta aceita, inclusive quando incorreta.
- Conta apresenta o estudo sem cadastro e o progresso local enquanto a autenticação estiver desabilitada. Os fluxos de conta configurados para ambientes autorizados permanecem disponíveis.

### Sprint 08.3 — Lousa digital

- A barra agrupa ferramenta, cor, espessura e histórico. Os controles mantêm alvos de 44 px nos dois temas e se distribuem em duas linhas quando o espaço pede. O painel mantém suas dimensões funcionais, gestos, histórico e formato de rascunho local.

### Sprint 08.4 — Polimento geral

- O aviso de privacidade acompanha a escala de título e o alinhamento vertical das demais páginas. A revisão final inclui desafio, estatísticas, conta, privacidade, navegação e lousa aberta em desktop e mobile, nos dois temas.
- A resolução apresenta uma única indicação oficial quando o último bloco editorial repete a mesma alternativa. Referências necessárias ao raciocínio são preservadas.

### Fechamento editorial

- A taxonomia v1.1 e a retificação por item passaram pela validação em PostgreSQL 17 descartável. A reutilização de questões afetadas requer uma versão corrigida e aprovada da mesma raiz. [Operação do calendário](../development/calendar.md#gate-obrigatório-de-reutilização)
- A publicação editorial permanece pendente de autorização explícita e escolha da data oficial de corte. A publicação visual, a habilitação de contas e a indexação seguem suas decisões próprias.

## Sprint 09 — Contas de usuário e sincronização

**Implementação concluída e validada localmente. Ativação pública pendente de autorização.**

- A infraestrutura da Sprint 06 atende login e cadastro automático por Google OAuth com PKCE, saída, exclusão e sincronização entre dispositivos. O desafio e as estatísticas locais continuam disponíveis sem cadastro.
- As importações consentidas aparecem no histórico por data. Os indicadores da conta usam correções sincronizadas pelo servidor. Uma falha ao restaurar uma sessão já vinculada preserva o isolamento do estudo anônimo.
- O ensaio passou com Supabase Auth, PostgreSQL e PostgREST descartáveis. Usou identidades Google sintéticas para testar PKCE, retorno inválido, exclusão reconfirmada, RLS, concorrência, recuperação da fila e KaTeX. O fluxo de conta foi exercitado no Edge em desktop e mobile nos dois temas.
- O [procedimento de ativação](../development/accounts.md#configuração-para-ativação-autorizada) descreve o Google Cloud, o Supabase, as variáveis da Vercel, o ensaio com credenciais reais e a reversão.
