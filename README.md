# EnsinaMath

**Pratique matemática, um desafio por dia.**

EnsinaMath é um projeto de prática de matemática para estudantes do ensino médio
e pessoas que se preparam para o ENEM e vestibulares brasileiros.
A proposta é estudar com regularidade, em desafios curtos de três questões.

## O que já funciona

- Três questões autorais de múltipla escolha, uma por nível: fácil, médio e difícil.
- Navegação livre entre as dificuldades, sem cadastro.
- Correção da alternativa após confirmar a resposta, com resolução comentada.
- Fórmulas matemáticas no enunciado e na resolução.
- Lousa interativa por questão, com caneta, borracha, desfazer e refazer.
- Interface responsiva com temas claro, escuro e do sistema.

## Status do desenvolvimento

A interface ainda usa questões fixas em memória,
sem renovação diária. O esquema do banco e a camada de acesso a dados já existem,
e a integração da tela do desafio com o PostgreSQL está em desenvolvimento.

## Tecnologias

- **Interface:** Next.js (App Router), React e TypeScript.
- **Estilos e componentes:** Tailwind CSS, shadcn/ui e Lucide.
- **Fórmulas:** KaTeX.
- **Banco de questões:** PostgreSQL, driver `pg` e Supabase CLI para migrações.

## Rodar localmente

Use Node.js **26.x** e npm. Em uma cópia do repositório, execute:

```bash
npm ci
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).
A interface funciona sem Docker, banco de dados ou credenciais.

## Documentação

- [Especificação do produto](docs/product/specification.md)
- [Roadmap](docs/product/roadmap.md)
- [Ambiente local e contribuição](docs/development/local-setup.md)
- [Arquitetura do banco de questões](docs/architecture/question-bank.md)
