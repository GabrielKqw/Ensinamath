# Especificação de produto do EnsinaMath

O EnsinaMath é uma plataforma gratuita de desafios diários de matemática para estudantes do ensino médio e vestibulandos. O desafio oferece três questões, uma por dificuldade, iguais para todos na data oficial de Brasília (`America/Sao_Paulo`). A meta inicial é reunir 300 questões elegíveis, 100 por dificuldade. A capacidade de montar 100 dias sem repetir questões equivalentes depende do acervo aprovado.

Cursos completos, trilhas de aprendizado, rankings competitivos, simulados e IA em produção ficam fora do MVP.

As seções abaixo registram decisões de produto aprovadas e indicam as escolhas técnicas e de lançamento que seguem em avaliação. O [roadmap](roadmap.md) registra as etapas de entrega. A [arquitetura do banco de questões](../architecture/question-bank.md) detalha a modelagem aprovada na revisão 4.1B.

## Estado atual

O frontend usa as três questões do desafio publicado para a data oficial em Brasília, com navegação livre entre dificuldades e correção no servidor. As respostas corrigidas, as resoluções e os rascunhos do desafio vigente podem ser retomados no mesmo navegador. O progresso diário e a página de Estatísticas acompanham as respostas corrigidas. Cada questão também oferece um cronômetro opcional.

A interface oferece temas claro, escuro e sistema e um cabeçalho horizontal com acesso ao Desafio diário, às Estatísticas e à Conta. A ativação oficial do calendário e a disponibilização pública das contas seguem planejadas.

## 01 — Desafios anteriores

O desafio diário é a funcionalidade principal. Um arquivo de desafios anteriores e um modo de treino ficam fora do MVP e podem ser avaliados futuramente. Atividades de treino ficam fora do cálculo da sequência diária. O histórico de participação registra os dias do estudante.

## 02 — Progressão

As três dificuldades ficam disponíveis desde o início. O acesso a cada questão independe de acertos e de participação anterior. A navegação livre do protótipo deve ser preservada.

## 03 — Sequência diária

O desafio é concluído quando o servidor corrige as três questões, independentemente dos acertos. A sequência conta uma conclusão por data oficial de Brasília. A sequência atual pode terminar hoje ou ontem, enquanto o dia de hoje está em curso. Uma data passada sem conclusão interrompe a sequência, inclusive quando o desafio esteve indisponível. O recorde é a maior sequência de datas consecutivas no histórico local.

## 04 — Tentativas

No fluxo normal, cada questão admite uma tentativa confirmada. A confirmação registra o resultado e libera a resolução para consulta. O bloqueio e a contagem usam um registro versionado por data oficial, desafio e item. Abas do mesmo navegador compartilham os registros. Com Web Locks, a primeira correção válida gravada para o item prevalece. Em ambientes sem essa API, gravações simultâneas do mesmo item ainda podem disputar a chave, que conta uma única vez.

Quando a cota impede salvar as figuras da resolução, a gravação prioriza a resposta e o conteúdo textual e matemático. Se a escrita ainda falhar, a interface avisa e conserva a correção em memória na aba. O histórico é pessoal, pode ser apagado ou alterado no navegador e não comprova desempenho perante terceiros.

## 05 — Dificuldades

ENEM e vestibulares brasileiros tradicionais orientam o acervo inicial. Questões de ITA, IME e olimpíadas ficam fora desse acervo. A classificação em fácil, média e difícil considera o raciocínio exigido. A instituição de origem serve como referência editorial.

## 06 — Resoluções

O padrão é uma resolução didática passo a passo. Questões simples recebem explicações breves e suficientes. Questões complexas podem incluir aprofundamento, métodos alternativos e explicações de erros comuns. Todas as resoluções passam por revisão matemática.

## 07 — Persistência dos rascunhos

Os rascunhos do desafio vigente usam `localStorage` e preservam ferramentas, desenho e histórico de desfazer/refazer por item. Ao editar a mesma lousa em duas abas, prevalece a última gravação. Rascunhos de datas anteriores são descartados quando o frontend reconhece o novo dia. A sincronização de desenhos em nuvem fica fora do MVP.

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

Os indicadores derivam das respostas corrigidas, inclusive em desafios parciais. A evolução apresenta acertos e amostra por data oficial. O desempenho por assunto usa o ID estável da classificação principal, com o rótulo registrado na versão da questão. A [migração da projeção curricular](../../supabase/migrations/20261202120700_challenge_subject_projection.sql) entrega esse ID na leitura do desafio. Respostas antigas sem assunto continuam nos demais indicadores. A sugestão de revisão exige pelo menos três respostas no assunto e taxa inferior a 60%, com o tamanho da amostra ao lado da taxa.

## 09 — Compartilhamento

Botões de compartilhamento, cartões e imagens de resultados ficam fora do MVP. Qualquer funcionalidade equivalente depende de aprovação futura.

## 10 — Cronômetro

O cronômetro é opcional e começa desligado para cada questão. É possível iniciar, pausar, retomar e zerar. A medição usa um relógio monotônico enquanto a questão está em exibição e a página está visível. Ao confirmar, o cronômetro pausa durante a correção e guarda o tempo medido se o servidor aceitar a resposta. O total e as médias incluem apenas questões corrigidas com medição válida. Não há limite de tempo nem penalizações.

## 11 — Distribuição temática

O calendário deve priorizar três assuntos diferentes por dia e equilibrar a cobertura ao longo das datas, conforme a relevância pedagógica e a disponibilidade de questões elegíveis. A distribuição pode ter proporções diferentes por assunto. Integridade, autorização e composição completa têm precedência. A Sprint 04 deve definir o vocabulário controlado e os identificadores temáticos estáveis.

## 12 — Identidade visual

A interface permanece minimalista, com referências em Termo, Mathler, Nerdle e Ensina Dev. Azul continua como cor principal, com temas claro, escuro e sistema.

O cabeçalho horizontal inclui Desafio diário, Estatísticas, Conta, Configurações e um menu compacto em telas estreitas. O indicador aparece quando há uma sequência em curso. Como jogar segue sinalizado para uma entrega futura. A navegação entre dificuldades fica junto ao desafio. A lousa responsiva preserva o rascunho e o foco ao alternar entre painel e tela cheia. Simulados ficam fora do escopo.

## 13 — Contas opcionais

O acesso ao desafio diário continua disponível sem cadastro. A conta opcional usa Supabase Auth por e-mail e senha e permite sincronizar o progresso entre dispositivos, importar o histórico do navegador com confirmação e excluir a conta. As resoluções continuam disponíveis pelo fluxo de correção do dia. A lousa e os rascunhos permanecem no dispositivo. A disponibilização no MVP ou em atualização posterior ainda depende de confirmação.

## 14 — Monetização futura

Matemática permanece gratuita. Física e Química são possibilidades futuras com acesso pago. R$ 1,00 foi mencionado como hipótese, sem compromisso comercial. Pagamentos, assinaturas, disciplinas adicionais e abstrações para uma plataforma multidisciplinar ficam fora das entregas atuais.

## 15 — Lançamento

O lançamento inicial será discreto, com divulgação entre amigos e comunidades de vestibulandos. Priorizar hospedagem gratuita dentro dos limites e termos aplicáveis. Vercel e Supabase são tecnologias planejadas. Domínio próprio é opcional no lançamento. A infraestrutura e as condições comerciais devem ser reavaliadas se o produto crescer ou passar a ser monetizado.
