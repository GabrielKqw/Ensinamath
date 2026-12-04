# Contas opcionais e sincronização

O desafio, as resoluções, as estatísticas locais, o cronômetro e a lousa
funcionam sem cadastro. A página **Conta** oferece cadastro por e-mail,
confirmação, login, recuperação de senha, importação do histórico e exclusão.
A disponibilização pública ainda depende de decisão de produto.

## Ensaio local

Use Docker Desktop no contexto `desktop-linux`, faça o build e execute
`node scripts/account-integration/run.mjs`. O ensaio cria e remove uma
instância Supabase descartável com as imagens indicadas no
[provisionamento do teste](../../scripts/account-integration/stack.mjs).
Baixe essas imagens públicas previamente. Configure `PLAYWRIGHT_MODULE`
com o caminho absoluto do Playwright disponível no seu ambiente e
`PLAYWRIGHT_BROWSER` com o executável do navegador, se necessário.

O ensaio usa `127.0.0.1:3116` para o Next.js, `55431` para Auth e REST,
`55432` para PostgreSQL e `55434` para a caixa de e-mail Mailpit.
Confirmação e recuperação entregam mensagens apenas ao Mailpit.
O cluster de teste recebe a sequência completa de migrações e questões sintéticas.
Os volumes existentes e a instância de desenvolvimento em `54322`
permanecem fora desse fluxo.

## Configuração

Para habilitar as contas, defina `ACCOUNTS_ENABLED=1` no servidor e preencha
as variáveis do [modelo de ambiente](../../.env.example). O padrão é fechado.

| Variável | Uso |
|---|---|
| `ACCOUNT_SITE_URL` | Origem fixa do aplicativo. Use `https://roadmath.vercel.app` em produção e HTTPS fora do loopback. |
| `SUPABASE_AUTH_URL` | Origem da API Supabase que atende Auth e PostgREST. |
| `SUPABASE_AUTH_KEY` | Chave publicável da instância ou chave legada `anon`. |
| `SUPABASE_AUTH_ADMIN_KEY` | Chave administrativa usada exclusivamente para excluir uma conta reautenticada. |
| `ACCOUNT_PROGRESS_SECRET` | 32 bytes aleatórios em hexadecimal para assinar os comprovantes de correção. Preserve o valor enquanto houver respostas pendentes. |

Use as credenciais de leitura e correção do mesmo banco que contém
`auth.users`. A migração `20261203120000_study_answers` exige o administrador
do banco integrado ao Auth, pois cria a tabela e a referência a `auth.users`.
As três migrações da revisão editorial v1.1 vêm em seguida e são aplicadas por
`ensinamath_migrator`.
O Auth precisa exigir a confirmação de e-mail. Configure o endereço do site
e os modelos para apontarem a
`{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
no cadastro e `type=recovery` na recuperação. O callback valida o token
com o Auth e usa destinos fixos no aplicativo. Em um proxy de entrada,
omita a query string do callback dos logs de acesso.

## Como o progresso é sincronizado

- As rotas do Next.js usam o cliente oficial `@supabase/ssr` para ler e
  renovar cookies HttpOnly. Nessas rotas é possível gravar cookies durante
  as requisições. Operações privadas verificam a identidade com
  `getUser()` e respondem com `Cache-Control: private, no-store`.
- O corretor devolve um comprovante assinado para a fila local. A escrita
  da conta valida o comprovante e atribui o proprietário à identidade da
  sessão verificada. A fila reenvia ao voltar a conexão. Duas confirmações
  para a mesma conta e item conservam a primeira inserção aceita no banco.
- A importação exige confirmação e valida o desafio, a data oficial e a
  alternativa de cada registro. O catálogo fornece dificuldade e assunto.
  A tabela identifica o resultado autorrelatado como `imported`. A
  importação conserva registros existentes e pode ser repetida.
- O histórico guarda a alternativa, o resultado, a identidade do item e
  o tempo voluntário disponível. Sequências e estatísticas são derivadas.
  A retomada da resolução usa apenas o corretor do dia para itens já
  registrados na conta. Gabaritos e resoluções passadas ou futuras ficam
  fora da API de progresso.
- A política RLS libera apenas a leitura dos próprios registros. Rotas
  privadas não aceitam um proprietário arbitrário. O papel de correção
  pode inserir somente pela função restrita da migração.
- Lousa, rascunhos e cronômetro em andamento ficam no dispositivo. O
  progresso anônimo continua independente. Ao sair ou trocar de conta,
  o navegador tenta sincronizar a fila, incluindo respostas de outras abas.
  Se houver pendências ou a fila de outra aba não puder ser conferida, é
  possível cancelar ou confirmar o descarte.
  A saída limpa os dados privados locais e invalida as respostas em trânsito.
  Se a sessão expirar, a fila fica oculta e pode ser retomada ao entrar
  novamente na mesma conta.
- A exclusão exige confirmação e senha atual. Ela descarta a fila e remove
  o histórico em cascata. Tokens residuais ficam sem acesso aos registros
  da conta excluída.
