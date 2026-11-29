This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `src/app/(daily-challenge)/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Validação do desafio diário e da lousa

Execute `npm test` para os testes unitários. Para o fluxo integrado, rode o
build com `npm run build` e inicie-o com `npm run start`. Em outro terminal,
execute `node scripts/daily-challenge-e2e.mjs` e `node scripts/whiteboard-e2e.mjs`.

Os roteiros usam uma instalação existente de Playwright. Se ela estiver fora
do projeto, defina `PLAYWRIGHT_MODULE` com o caminho absoluto para
`playwright/index.mjs`. Defina `PLAYWRIGHT_BROWSER` com o caminho do
executável do Edge ou Chromium se não estiver usando o Chromium provisionado
pelo Playwright. `E2E_BASE_URL` permite trocar o endereço padrão
`http://127.0.0.1:3000/`. As capturas e o relatório ficam em uma pasta
temporária, cujo caminho aparece ao final da execução.

## Rascunhos do desafio

Use **Rascunho** para abrir o painel lateral quando houver espaço ou o modal
em tela cheia em telas estreitas. A lousa oferece caneta com cores e
espessuras, borracha parcial e histórico por gesto. É possível desfazer,
refazer e desfazer uma limpeza. No modal, **Voltar à questão** ou **Escape**
fecha a lousa. Os controles aceitam teclado, e o desenho livre depende de
mouse, toque ou caneta digital.

Cada questão tem um rascunho criado ao abrir a lousa pela primeira vez.
Ao trocar de questão, a lousa fecha e conserva os desenhos, o histórico e as
ferramentas de cada questão. Volte à questão e reabra o rascunho para continuar.
Os dados ficam na memória desta aba enquanto o layout do desafio estiver
montado. Recarregar a página por completo ou sair desse layout reinicia os
rascunhos. O consumo de memória cresce com os pontos e operações guardados
durante a sessão. A lousa reconstrói a imagem quando é aberta.

A trava de resposta confirmada vale na aba durante a sessão. O servidor
valida cada envio e ainda não limita tentativas entre abas ou após recarregar.
Quando houver renovação diária, o ciclo de vida dos provedores de respostas e
rascunhos deverá acompanhar a identidade do desafio.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
