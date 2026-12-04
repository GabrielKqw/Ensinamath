# Contas opcionais com Google

Em **Conta**, **Continuar com Google** entra na conta ou cria o cadastro
automaticamente no primeiro acesso. O Google fornece apenas os escopos de
identidade `openid`, `email` e `profile`. O desafio, as resoluções, a lousa
e as estatísticas locais continuam disponíveis para visitantes.

## Ensaio local

Com Docker Desktop no contexto `desktop-linux`, execute `npm run build` e
`node scripts/account-integration/run.mjs`. Use as imagens do
[provisionamento descartável](../../scripts/account-integration/stack.mjs).
Defina `PLAYWRIGHT_MODULE` e `PLAYWRIGHT_BROWSER` com caminhos absolutos caso
o Playwright e o navegador estejam fora do projeto.

O Next.js usa `127.0.0.1:3116`, o Supabase Auth e a Data API usam `55431` e
o PostgreSQL de teste usa `55432`. O ensaio intercepta a ida ao Google e cria
um código e identidades sintéticas no Auth descartável. O Supabase verifica
o PKCE real e emite a sessão. O navegador testa cancelamento, código inválido,
reuso do callback, isolamento, sincronização e exclusão. O teste automatizado
funciona sem credenciais do Google, e a pilha remove seu próprio volume ao
terminar.

Com credenciais reais em um projeto Supabase separado de produção, teste o
seletor de contas, a tela de consentimento, o primeiro cadastro, o retorno
do Google, a reentrada mantendo o mesmo histórico e a reconfirmação para
exclusão. Para testar com o Next.js local, adicione
`http://127.0.0.1:3116/auth/callback` à lista de redirecionamentos do
Supabase de teste e use `ACCOUNT_SITE_URL=http://127.0.0.1:3116`. O callback
registrado no Google continua sendo o do projeto Supabase de teste.

## Configuração para ativação autorizada

### 1. Google Cloud

1. No [Google Auth Platform](https://console.cloud.google.com/auth/overview),
   selecione um projeto e preencha **Branding** com o nome RoadMath, e-mails
   de suporte e contato, página inicial e aviso de privacidade. Adicione
   o domínio autorizado da implantação e comprove a propriedade se o
   console exigir.
2. Em **Audience**, use **External** para contas Google fora de uma organização.
   Durante o ensaio, mantenha **Testing** e cadastre os usuários de teste
   quando solicitado pelo console. Publique a audiência somente quando a
   abertura pública estiver autorizada.
3. Em **Data Access**, configure apenas `openid`,
   `https://www.googleapis.com/auth/userinfo.email` e
   `https://www.googleapis.com/auth/userinfo.profile`. Os dois últimos são
   os equivalentes de `email` e `profile` exibidos no console.
4. Em **Clients → Create client**, selecione **Web application**. Em
   **Authorized JavaScript origins**, informe a origem autorizada, por exemplo
   `https://roadmath.vercel.app`. Em **Authorized redirect URIs**, copie
   exatamente o **Callback URL** mostrado pelo provedor Google no Supabase,
   normalmente `https://<project-ref>.supabase.co/auth/v1/callback`.
   Guarde o **Client ID** e o **Client secret** para o próximo passo.

[Configurar o Google com Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) ·
[Escopos de identidade do Google](https://developers.google.com/identity/openid-connect/openid-connect#scope-param) ·
[Audiência e publicação](https://support.google.com/cloud/answer/15549945)

### 2. Supabase

1. Em **Authentication → Sign In / Providers → Google**, habilite Google
   e preencha **Client ID** e **Client Secret**. Mantenha a criação de novos
   usuários permitida para o primeiro login. Desabilite o provedor de e-mail,
   telefone, login anônimo do Supabase e os demais provedores. O modo
   visitante do RoadMath usa o armazenamento do navegador.
2. Em **Authentication → URL Configuration**, use
   `https://roadmath.vercel.app` como **Site URL** e adicione
   `https://roadmath.vercel.app/auth/callback` a **Redirect URLs**.
   Cadastre o endereço exato de cada ambiente autorizado, sem curingas.
   O callback `/auth/v1/callback` recebe o Google no Supabase. O callback
   `/auth/callback` recebe o código PKCE no RoadMath.
3. Confirme que `public.study_answers` e `auth.users` estão no mesmo projeto
   e que o RLS libera apenas a leitura do titular. A tabela usa a migração
   existente `20261203120000_study_answers`. Mantenha os schemas editoriais
   fora da Data API e siga o [guia de banco](release.md#preparar-o-banco).

[Redirecionamentos do Supabase](https://supabase.com/docs/guides/auth/redirect-urls) ·
[PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

### 3. Vercel

Em **Project → Settings → Environment Variables**, configure as variáveis
de servidor com escopo **Production**. Use ambientes e chaves independentes
para prévias. Veja o [modelo de ambiente](../../.env.example).

| Variável | Valor |
|---|---|
| `ACCOUNTS_ENABLED` | `0` até a autorização. Use `1` no deploy aprovado. |
| `ACCOUNT_SITE_URL` | `https://roadmath.vercel.app`, sem barra final. |
| `SUPABASE_AUTH_URL` | Origem da API Supabase, por exemplo `https://<project-ref>.supabase.co`, sem barra final. |
| `SUPABASE_AUTH_KEY` | Chave publicável do projeto ou chave legada `anon`. |
| `SUPABASE_AUTH_ADMIN_KEY` | Chave secreta ou legada `service_role`, usada na exclusão de uma conta reconfirmada. |
| `ACCOUNT_PROGRESS_SECRET` | 32 bytes aleatórios em hexadecimal. Assina comprovantes de correção e confirmações de exclusão, com contextos distintos. |

Mantenha os segredos fora de `NEXT_PUBLIC_`. As credenciais do Google ficam
no Supabase. Preserve o segredo de progresso enquanto houver correções
pendentes e use o mesmo projeto Supabase nas conexões de Auth, leitura e
correção.

Após autorização e revisão do [aviso de privacidade](privacy.md), faça um
deploy novo e repita o roteiro com credenciais reais. Evite registrar
os parâmetros do callback. Para reverter, volte a `ACCOUNTS_ENABLED=0` em
um novo deploy. Para fechar também o acesso direto, siga o
[procedimento de reversão](release.md#configurar-ou-reverter-contas).

[Variáveis de ambiente da Vercel](https://vercel.com/docs/environment-variables)

## Sessão, sincronização e exclusão

- O servidor usa `@supabase/ssr` para iniciar PKCE e trocar o código por uma
  sessão Supabase em cookies `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS.
  O callback redireciona sempre para **Conta** na origem configurada. O
  RoadMath guarda os tokens da própria sessão Supabase e descarta os tokens
  de acesso do Google.
- O progresso remoto usa `getUser()`, RLS de leitura por titular e escrita
  restrita ao servidor. A fila local reenvia comprovantes de correção após
  reconexão. O primeiro registro aceito por conta e item é preservado.
- A importação exige confirmação e valida o desafio, a data publicada e a
  alternativa. O histórico mostra as importações por data. Os indicadores
  da conta usam as correções sincronizadas pelo servidor. Lousa, rascunhos
  e cronômetro em andamento permanecem no dispositivo.
- Na saída, o navegador tenta sincronizar a fila de todas as abas. Se
  houver pendências, o usuário pode cancelar ou confirmar o descarte.
  Após expiração da sessão, a mesma conta pode recuperar sua fila.
- A exclusão exige voltar pelo Google com a mesma conta e depois confirmar
  a ação no RoadMath. A confirmação vale cinco minutos e é vinculada à
  nova sessão. A remoção exclui a conta do RoadMath e seu progresso
  sincronizado em cascata.
