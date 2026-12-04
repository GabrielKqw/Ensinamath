# RoadMath

Prática diária de matemática para quem se prepara para o ENEM e vestibulares.
Todo dia, três questões autorais com dificuldades diferentes e resolução comentada.

[Acesse o RoadMath](https://roadmath.vercel.app/)

Estude sem cadastro, com cronômetro opcional, lousa e estatísticas salvas no navegador.

## Desenvolvimento

O projeto usa Next.js, TypeScript, Tailwind CSS, KaTeX e PostgreSQL.
Com Node.js 26.x e npm, instale as dependências e inicie o servidor local.

```bash
npm ci
npm run dev -- --hostname 127.0.0.1
```

Abra [localhost:3000](http://127.0.0.1:3000). Para exibir um desafio, configure
os logins restritos de leitura e correção a partir do [modelo de ambiente](.env.example).
O banco deve ter uma composição publicada para a data oficial.

- [Ambiente local](docs/development/local-setup.md) e [testes](docs/development/testing.md)
- [Arquitetura do catálogo](docs/architecture/question-bank.md) e [guia editorial](docs/editorial/README.md)
- [Roadmap](docs/product/roadmap.md) e [privacidade](docs/development/privacy.md)
