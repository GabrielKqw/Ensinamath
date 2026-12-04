# Privacidade do RoadMath

Este inventário descreve o código atual e serve de referência para o [aviso público](../../src/app/privacidade/page.tsx). No lançamento, o desafio é gratuito e funciona sem cadastro, com contas e sincronização desabilitadas. O endereço público de contato é `kuhora123@gmail.com`. O inventário mantém os fluxos opcionais de conta para uma eventual ativação futura.

## Dados e finalidades

| Dados | Finalidade e local |
|---|---|
| Alternativa escolhida, resultado, resolução e estatísticas de estudo | O servidor recebe a escolha para corrigi-la. O navegador guarda o progresso do desafio e deriva o histórico e as estatísticas. O estudo sem conta depende apenas desse histórico local. |
| Lousa, rascunhos, cronômetro em andamento e tema | Ficam no navegador. O site usa as preferências para retomar o estudo e a aparência. Ao reconhecer um novo dia oficial, descarta estados de lousa e cronômetro anteriores. |
| Identidade, e-mail, perfil e sessão | Quando as contas estiverem habilitadas, o Google autentica o usuário e envia dados básicos de identidade ao Supabase Auth. O escopo de perfil pode incluir nome e imagem. O RoadMath mostra o e-mail em Conta e usa o identificador do Auth para vincular o progresso. [Identidade do Google](https://developers.google.com/identity/openid-connect/openid-connect) |
| Cookies de sessão, autorização e vínculo | Guardam a sessão do Auth e ajudam a manter o progresso na conta correta após expiração. São `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. A confirmação da exclusão vale cinco minutos e está vinculada à sessão verificada. A marca de vínculo é configurada por até 400 dias e é removida na saída confirmada neste navegador. |
| Respostas sincronizadas e tempo de resolução | Se houver conta, o PostgreSQL guarda o identificador do titular, do desafio e do item, a data, a alternativa, o resultado, a dificuldade, o assunto quando disponível, a procedência do registro e o tempo medido se o estudante iniciou o cronômetro. A sincronização usa uma fila local separada por conta. O estudante pode confirmar a importação do histórico anônimo. |

O aplicativo atual não inclui SDK de publicidade, rastreamento comportamental ou analytics de produto. Hospedagem, banco, armazenamento e os provedores de autenticação podem gerar registros técnicos como IP, horário, rota e eventos de login. Confirme seu conteúdo e uso antes de atualizar o aviso.

## Acesso, saída e exclusão

- A leitura de progresso remoto exige sessão verificada e usa uma política de acesso por titular. O servidor limita os papéis de leitura e correção e marca as respostas privadas como `no-store`.
- O usuário pode limpar os dados locais do site pelo navegador. Essa ação pode apagar o histórico de visitante, preferências, rascunhos e pendências ainda não sincronizadas. Para progresso já sincronizado, use os controles da conta.
- Na saída ou troca de conta, o aplicativo tenta enviar as pendências ou pede confirmação de descarte. A limpeza abrange os dados privados locais da conta neste navegador. A expiração da sessão mantém a fila oculta para retomada pela mesma conta.
- Em **Conta**, a exclusão exige uma nova autorização com a mesma identidade Google e a confirmação da ação. A remoção no Auth apaga as respostas vinculadas na base ativa. O histórico de visitante permanece no navegador. A limpeza da fila ocorre no navegador que realizou a exclusão. O tratamento de logs e backups depende da política definitiva e dos fornecedores.

## Informações operacionais a confirmar

- A identificação formal do controlador e a forma de apresentá-la no aviso estão pendentes de avaliação jurídica. Confirmar o atendimento de adultos, menores e seus responsáveis pelo canal publicado.
- Os limites públicos dos planos são 1 hora de consulta dos logs de execução no painel da Vercel Hobby e 1 dia de retenção dos logs de API e banco no Supabase Free. Conferir as regiões e quaisquer exportações ou cópias adicionais no ambiente definitivo. [Vercel](https://vercel.com/docs/logs/runtime) · [Supabase](https://supabase.com/pricing)
- Na caixa de privacidade, revisar mensagens conforme o critério do aviso. Manter só o que for necessário para atender, acompanhar ou comprovar o pedido e para obrigações legais aplicáveis.
- Antes de ativar as contas, revisar este inventário e o aviso, incluindo Google OAuth, Supabase Auth, sincronização, logs, filas e exclusão.
