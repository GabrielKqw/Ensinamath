# EnsinaMath

O EnsinaMath é um projeto gratuito de prática de matemática para estudantes
do ensino médio e pessoas que se preparam para o ENEM e vestibulares.
A proposta é estudar com regularidade, resolvendo um desafio curto por dia.

## O que o projeto oferece

- Três questões por dia, uma de cada dificuldade, com navegação livre.
- Correção no servidor, fórmulas e resoluções comentadas.
- Lousa com caneta, borracha e histórico por questão.
- Cronômetro opcional, sequência diária e estatísticas de desempenho.
- Estudo sem cadastro, com progresso local e conta opcional para sincronizar.
- Interface responsiva com temas claro, escuro e do sistema.

## Tecnologias

- Next.js (App Router), React, TypeScript e Tailwind CSS.
- Lucide para ícones e KaTeX para fórmulas.
- PostgreSQL com `pg`, Supabase Auth para contas opcionais e Supabase CLI
  para o fluxo de migrações.

## Rodar localmente

Com Node.js **26.x** e npm, execute:

```bash
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abra [http://127.0.0.1:3000](http://127.0.0.1:3000). Para carregar um
desafio, configure os logins restritos de leitura e correção em `.env.local`
usando o [modelo de ambiente](.env.example). O banco também precisa ter uma
composição elegível publicada para a data oficial. O
[ensaio do frontend](docs/development/calendar.md#ensaio-do-frontend) prepara
esse cenário em um PostgreSQL descartável, com uma cópia privada autorizada.

O [guia de desenvolvimento](docs/development/local-setup.md) explica o
ambiente, as verificações e a organização do código. A configuração de
contas é opcional para testar o desafio.

## Documentação

- [Especificação do produto](docs/product/specification.md) · [Roadmap](docs/product/roadmap.md)
- [Arquitetura do catálogo e da correção](docs/architecture/question-bank.md)
- [Ambiente local](docs/development/local-setup.md) · [Testes](docs/development/testing.md)
- [Guia editorial](docs/editorial/README.md) · [Operação do calendário](docs/development/calendar.md)
- [Contas e sincronização](docs/development/accounts.md)
- [Preparação para publicação](docs/development/release.md) · [Privacidade](docs/development/privacy.md)

## Estado do projeto e créditos

O catálogo local reúne 300 questões autorais aprovadas. Existe um planejamento
privado para 100 desafios. O calendário oficial e a abertura pública do
serviço ainda aguardam autorização. A disponibilidade pública das contas
também depende de decisão de produto.

As questões do acervo inicial foram produzidas com assistência de IA e
submetidas ao [processo de validação e aprovação editorial](docs/editorial/question-review.md).
Os créditos específicos acompanham a procedência registrada de cada versão
e de seus recursos. A autoria das contribuições ao código está no histórico
do Git.
