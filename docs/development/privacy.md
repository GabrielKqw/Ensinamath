# Privacidade do RoadMath

Este inventário descreve o código atual e serve de referência para o [aviso público](../../src/app/privacidade/page.tsx). No lançamento, o desafio é gratuito e funciona sem cadastro, com contas e sincronização desabilitadas. O endereço público de contato é `kuhora123@gmail.com`. O inventário mantém os fluxos opcionais de conta para uma eventual ativação futura.

## Dados e finalidades

| Dados | Finalidade e local |
|---|---|
| Alternativa escolhida, resultado, resolução e estatísticas de estudo | O servidor recebe a escolha para corrigi-la. O navegador guarda o progresso do desafio e deriva o histórico e as estatísticas. O estudo sem conta depende apenas desse histórico local. |
| Lousa, rascunhos, cronômetro em andamento e tema | Ficam no navegador. O site usa as preferências para retomar o estudo e a aparência. Ao reconhecer um novo dia oficial, descarta estados de lousa e cronômetro anteriores. |
| E-mail, senha, identificador de conta e sessão | A rota de conta envia credenciais ao Supabase Auth para cadastro, autenticação, confirmação, recuperação e verificação antes de excluir a conta. O aplicativo não grava a senha no catálogo nem no armazenamento local. O Auth guarda o registro de conta e a senha em formato de hash. O provedor SMTP escolhido processará as mensagens transacionais. [Armazenamento de senhas no Supabase Auth](https://supabase.com/docs/guides/auth/password-security) |
| Cookies de sessão, recuperação e vínculo | Guardam a sessão do Auth, vinculam a recuperação à sessão verificada e ajudam a manter o progresso na conta correta após expiração. São `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. O cookie de recuperação expira em 15 minutos. A marca de vínculo é configurada por até 400 dias e é removida na saída confirmada neste navegador. |
| Respostas sincronizadas e tempo de resolução | Se houver conta, o PostgreSQL guarda o identificador do titular, do desafio e do item, a data, a alternativa, o resultado, a dificuldade, o assunto quando disponível, a procedência do registro e o tempo medido se o estudante iniciou o cronômetro. A sincronização usa uma fila local separada por conta. O estudante pode confirmar a importação do histórico anônimo. |

O aplicativo atual não inclui SDK de publicidade, rastreamento comportamental ou analytics de produto. Hospedagem, Auth, banco, armazenamento de figuras e SMTP podem gerar registros técnicos, como endereço IP, horário, rota, eventos de autenticação ou entrega. Confirme seu conteúdo e uso com os fornecedores escolhidos antes de publicar o aviso. O Mailpit usado nos testes locais captura apenas mensagens do ambiente descartável.

## Acesso, saída e exclusão

- A leitura de progresso remoto exige sessão verificada e usa uma política de acesso por titular. O servidor limita os papéis de leitura e correção e marca as respostas privadas como `no-store`.
- O usuário pode limpar os dados locais do site pelo navegador. Essa ação pode apagar o histórico de visitante, preferências, rascunhos e pendências ainda não sincronizadas. Para progresso já sincronizado, use os controles da conta.
- Na saída ou troca de conta, o aplicativo tenta enviar as pendências ou pede confirmação de descarte. A limpeza abrange os dados privados locais da conta neste navegador. A expiração da sessão mantém a fila oculta para retomada pela mesma conta.
- Em **Conta**, a exclusão exige senha atual e confirmação. A remoção da identidade no Auth apaga as respostas vinculadas na base ativa. A operação não apaga o histórico de visitante. A limpeza da fila ocorre no navegador que realizou a exclusão. O tratamento de logs, backups e mensagens já entregues depende da política definitiva e dos fornecedores.

## Informações operacionais a confirmar

- A identificação formal do controlador e a forma de apresentá-la no aviso estão pendentes de avaliação jurídica. Confirmar o atendimento de adultos, menores e seus responsáveis pelo canal publicado.
- Os limites públicos dos planos são 1 hora de consulta dos logs de execução no painel da Vercel Hobby e 1 dia de retenção dos logs de API e banco no Supabase Free. Conferir as regiões e quaisquer exportações ou cópias adicionais no ambiente definitivo. [Vercel](https://vercel.com/docs/logs/runtime) · [Supabase](https://supabase.com/pricing)
- Na caixa de privacidade, revisar mensagens conforme o critério do aviso. Manter só o que for necessário para atender, acompanhar ou comprovar o pedido e para obrigações legais aplicáveis.
- Antes de qualquer ativação de contas, revisar este inventário e o aviso, incluindo Auth, SMTP, sincronização, logs, backups, filas e exclusão.
