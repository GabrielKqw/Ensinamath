# Especificação de produto do EnsinaMath

O EnsinaMath é uma plataforma gratuita de desafios diários de matemática para estudantes do ensino médio e vestibulandos. O desafio oferece três questões, uma por dificuldade, iguais para todos na data oficial de Brasília (`America/Sao_Paulo`). A meta inicial é reunir 300 questões elegíveis, 100 por dificuldade. A capacidade de montar 100 dias sem repetir questões equivalentes depende do acervo aprovado.

Cursos completos, trilhas de aprendizado, rankings competitivos, simulados e IA em produção ficam fora do MVP.

As seções abaixo registram decisões de produto aprovadas e indicam as escolhas técnicas e de lançamento que seguem em avaliação. O [roadmap](roadmap.md) registra as etapas de entrega. A [arquitetura do banco de questões](../architecture/question-bank.md) detalha a modelagem aprovada na revisão 4.1B.

## Estado atual

O frontend usa as três questões do desafio publicado para a data oficial em Brasília, com navegação livre entre dificuldades e correção no servidor. Cada questão confirmada fica bloqueada na interface enquanto dura a sessão do desafio. O resultado e a resolução ficam disponíveis nessa sessão. A lousa responsiva conserva o rascunho por questão ao alternar dificuldades. Respostas e desenhos ficam em memória e são descartados ao trocar de desafio, recarregar por completo ou sair do layout do desafio.

A interface já oferece azul como cor principal, temas claro, escuro e sistema e uma barra lateral com entradas inativas para Estatísticas e Como jogar. O calendário oficial, a persistência do progresso, a página de estatísticas e as contas são entregas planejadas.

## 01 — Desafios anteriores

O desafio diário é a funcionalidade principal. Um arquivo de desafios anteriores e um modo de treino ficam fora do MVP e podem ser avaliados futuramente. Atividades de treino ficam fora do cálculo da sequência diária. O histórico de participação registra os dias do estudante.

## 02 — Progressão

As três dificuldades ficam disponíveis desde o início. O acesso a cada questão independe de acertos e de participação anterior. A navegação livre do protótipo deve ser preservada.

## 03 — Sequência diária

O desafio é concluído quando o estudante confirma as respostas das três questões, independentemente dos acertos. A sequência conta dias consecutivos de conclusão pela data oficial de Brasília e representa participação. O produto não usa mecanismos punitivos de engajamento.

## 04 — Tentativas

No fluxo normal, cada questão admite uma tentativa confirmada. A confirmação registra o resultado e libera a resolução para consulta. Hoje a interface aplica a trava enquanto o estado da aba existe. A persistência local das respostas está prevista na Sprint 05. Atualmente não há garantia técnica de uma tentativa por pessoa anônima entre abas, sessões ou dispositivos.

## 05 — Dificuldades

ENEM e vestibulares brasileiros tradicionais orientam o acervo inicial. Questões de ITA, IME e olimpíadas ficam fora desse acervo. A classificação em fácil, média e difícil considera o raciocínio exigido. A instituição de origem serve como referência editorial.

## 06 — Resoluções

O padrão é uma resolução didática passo a passo. Questões simples recebem explicações breves e suficientes. Questões complexas podem incluir aprofundamento, métodos alternativos e explicações de erros comuns. Todas as resoluções passam por revisão matemática.

## 07 — Persistência dos rascunhos

Os rascunhos do desafio vigente devem ser preservados localmente ao fechar ou recarregar a página. Os rascunhos anteriores devem ser descartados na renovação diária. A Sprint 05 vai avaliar IndexedDB considerando o tamanho dos históricos da lousa. A sincronização de desenhos em nuvem fica fora do MVP.

## 08 — Estatísticas educacionais

O MVP inclui uma página dedicada de estatísticas. A página inicial continua centrada no desafio. A página de estatísticas apresenta os seguintes indicadores.

- Sequência atual e maior sequência.
- Questões respondidas e taxa geral de acertos.
- Desafios concluídos e desafios com três acertos.
- Histórico de participação.
- Desempenho por dificuldade e por assunto.
- Evolução temporal.
- Identificação de conteúdos que merecem revisão.
- Estatísticas opcionais de tempo, baseadas em medições voluntárias.

Exibir o tamanho das amostras e evitar conclusões pedagógicas fortes a partir de poucos registros, inclusive nas indicações de revisão. Usar classificações temáticas consistentes e preservar a associação histórica do resultado ao conteúdo correspondente, inclusive após revisões do acervo.

## 09 — Compartilhamento

Botões de compartilhamento, cartões e imagens de resultados ficam fora do MVP. Qualquer funcionalidade equivalente depende de aprovação futura.

## 10 — Cronômetro

O cronômetro é opcional, desativado por padrão e ativado manualmente pelo estudante. Deve permitir iniciar, pausar, retomar e reiniciar. Pausa ao trocar de questão ou sair da aba e encerra na confirmação da resposta. Só medições voluntárias entram nas estatísticas de tempo. Não há limite de tempo nem penalizações. A persistência e os critérios de validade das medições serão definidos na Sprint 05.

## 11 — Distribuição temática

O calendário deve priorizar três assuntos diferentes por dia e equilibrar a cobertura ao longo das datas, conforme a relevância pedagógica e a disponibilidade de questões elegíveis. A distribuição pode ter proporções diferentes por assunto. Integridade, autorização e composição completa têm precedência. A Sprint 04 deve definir o vocabulário controlado e os identificadores temáticos estáveis.

## 12 — Identidade visual

A interface permanece minimalista, com referências em Termo, Mathler, Nerdle e Ensina Dev. Azul continua como cor principal, com temas claro, escuro e sistema.

No refinamento, um cabeçalho horizontal substituirá a barra lateral permanente. O cabeçalho inclui menu discreto, Desafio diário, Estatísticas, Como jogar, indicador de sequência e Configurações. A navegação entre dificuldades fica junto ao desafio. A lousa responsiva e os comportamentos acessíveis existentes devem ser preservados. Simulados ficam fora do escopo.

## 13 — Contas opcionais

O acesso ao desafio diário continua disponível sem cadastro. Contas opcionais permitirão preservar e sincronizar o progresso entre dispositivos, com coleta mínima de dados, isolamento de informações, exclusão de conta e integração segura do progresso local. Supabase Auth e autenticação pelo Google são opções em avaliação. A disponibilização no MVP ou em atualização posterior ainda depende de confirmação.

## 14 — Monetização futura

Matemática permanece gratuita. Física e Química são possibilidades futuras com acesso pago. R$ 1,00 foi mencionado como hipótese, sem compromisso comercial. Pagamentos, assinaturas, disciplinas adicionais e abstrações para uma plataforma multidisciplinar ficam fora das entregas atuais.

## 15 — Lançamento

O lançamento inicial será discreto, com divulgação entre amigos e comunidades de vestibulandos. Priorizar hospedagem gratuita dentro dos limites e termos aplicáveis. Vercel e Supabase são tecnologias planejadas. Domínio próprio é opcional no lançamento. A infraestrutura e as condições comerciais devem ser reavaliadas se o produto crescer ou passar a ser monetizado.
