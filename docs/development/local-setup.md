# Ambiente de desenvolvimento

O [README](../../README.md#rodar-localmente) mostra os comandos para instalar as
dependências e iniciar a interface. Configure as credenciais restritas do
[PostgreSQL local](database.md#configuração-privada) para usar o catálogo real.
Para navegar pelas três questões sem publicar no catálogo persistente, use o
[ensaio descartável](calendar.md#ensaio-de-integração-na-etapa-49).

## Conferir a interface

A página inicial aceita `?difficulty=easy`, `?difficulty=medium` ou
`?difficulty=hard`. Também é possível navegar pelos três níveis na tela.

**Rascunho** abre um painel lateral quando há espaço e um modal em tela
cheia em telas estreitas. A lousa guarda o desenho, as ferramentas e o
histórico por questão ao trocar de dificuldade. Os controles aceitam teclado.
Para desenhar, use mouse, toque ou caneta digital. No modal, **Voltar à questão**
ou **Escape** fecha a lousa.

Respostas e rascunhos ficam na memória da aba durante a sessão do desafio.
Recarregar a página por completo, sair do layout ou confirmar que o desafio
mudou descarta esse estado. A confirmação bloqueia a questão na aba durante a sessão. O servidor valida
cada envio usando a data oficial. Uma questão que deixou de estar disponível
oferece **Atualizar desafio**. Tentativas entre abas ou após recarregar seguem
acessíveis a estudantes anônimos.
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
