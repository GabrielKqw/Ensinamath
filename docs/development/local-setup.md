# Ambiente de desenvolvimento

O [README](../../README.md#rodar-localmente) mostra os comandos para instalar as
dependências e iniciar a interface. A origem das questões do protótipo é
[`sample-questions.ts`](../../src/features/daily-challenge/sample-questions.ts).
A integração com o PostgreSQL tem um [guia próprio](database.md).

## Conferir a interface

A página inicial aceita `?difficulty=easy`, `?difficulty=medium` ou
`?difficulty=hard`. Também é possível navegar pelos três níveis na tela.

**Rascunho** abre um painel lateral quando há espaço e um modal em tela
cheia em telas estreitas. A lousa guarda o desenho, as ferramentas e o
histórico por questão ao trocar de dificuldade. Os controles aceitam teclado.
Para desenhar, use mouse, toque ou caneta digital. No modal, **Voltar à questão**
ou **Escape** fecha a lousa.

Respostas e rascunhos ficam na memória da aba enquanto o layout do desafio
está montado. Recarregar a página por completo ou sair do layout descarta
esse estado. A confirmação bloqueia a questão na aba durante a sessão. O servidor valida
cada envio, sem limitar tentativas entre abas ou após recarregar.
Consulte o [estado atual do produto](../product/specification.md#estado-atual)
para ver o que ainda depende de persistência.

## Build local

```bash
npm run build
npm run start
```

O primeiro comando prepara a versão de produção local e o segundo sobe o servidor.
Para verificar os fluxos no navegador, siga o [guia de testes](testing.md#testes-no-navegador).

## Onde fica cada parte

- [Rotas e layout](../../src/app/) e [componentes compartilhados](../../src/components/).
- [Desafio e correção](../../src/features/daily-challenge/) e [lousa](../../src/features/whiteboard/).
- [Acesso a dados no servidor](../../src/lib/database/) e [migrações SQL](../../supabase/migrations/).
- [Scripts de desenvolvimento e validação](../../scripts/).

## Contribuir

Crie uma branch a partir de `main`, execute as [verificações](testing.md)
pertinentes e abra um pull request descrevendo a mudança e como ela foi verificada.
