import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacidade",
  description: "Saiba como o RoadMath trata dados e como apagar seu progresso local.",
  robots: { index: false, follow: false },
};

const sectionClass = "space-y-2";
const headingClass = "text-xl font-semibold tracking-tight";
const linkClass = "rounded-sm text-primary underline underline-offset-4";

export default function PrivacyPage() {
  return (
    <article className="max-w-[68ch] space-y-8 text-base leading-7">
      <header className="space-y-3">
        <h1 className="text-[2rem] leading-tight font-semibold tracking-tight sm:text-[2.75rem]">Aviso de privacidade</h1>
        <p>
          O RoadMath é gratuito e pode ser usado sem cadastro. A criação de contas, a entrada e a sincronização
          de progresso estão desabilitadas no lançamento.
        </p>
      </header>

      <section className={sectionClass}>
        <h2 className={headingClass}>O que fica no seu navegador</h2>
        <p>
          O navegador guarda seu progresso, as respostas corrigidas, os tempos do cronômetro, os rascunhos
          da lousa e a preferência de tema. O site usa esse progresso para calcular suas estatísticas neste
          navegador. Ao confirmar uma resposta, o site envia ao servidor a questão e a alternativa escolhida
          para receber a correção.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Como apagar seus dados locais</h2>
        <p>
          Nas configurações do navegador, abra a área de privacidade ou de dados de sites. Procure por{" "}
          <strong className="font-medium">roadmath.vercel.app</strong>, apague os dados desse site e recarregue
          a página. Isso apaga o progresso, as estatísticas, os tempos, os rascunhos e as preferências
          guardados nesse navegador. Repita em cada navegador ou dispositivo que você usou.
        </p>
        <p>
          O RoadMath não define um prazo automático para o histórico de estudo ou o tema. Ao reconhecer
          um novo dia de desafio, o site remove os rascunhos e os cronômetros em andamento de dias anteriores
          quando consegue acessar o armazenamento. O tempo das respostas já corrigidas fica no histórico.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Hospedagem e dados técnicos</h2>
        <p>
          A Vercel hospeda o site e pode tratar dados de acesso, como endereço IP, horário e página
          solicitada. O Supabase fornece o banco de questões e o armazenamento de figuras. Os
          provedores podem gerar registros técnicos de conexão e erros para manter o serviço
          disponível, diagnosticar falhas e proteger a infraestrutura.
        </p>
        <p>
          Saiba mais nos avisos de privacidade da <a className={linkClass} href="https://vercel.com/legal/privacy-notice">Vercel</a>
          {" "}e do <a className={linkClass} href="https://supabase.com/privacy">Supabase</a>.
        </p>
        <p>
          No plano Hobby, os <a className={linkClass} href="https://vercel.com/docs/logs/runtime">logs de execução da Vercel</a>
          {" "}ficam disponíveis no painel por 1 hora. O plano Free informa 1 dia de retenção para os{" "}
          <a className={linkClass} href="https://supabase.com/pricing">logs de API e banco do Supabase</a>.
          Essas janelas se referem a esses registros específicos dos planos.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Crianças e adolescentes</h2>
        <p>
          O RoadMath também é utilizado por estudantes menores de idade. Para resolver as questões, o site
          não pede nome, idade, data de nascimento nem e-mail. Se tiver dúvidas sobre seus dados, você pode
          pedir ajuda a um adulto de confiança. Pais e responsáveis também podem entrar em contato.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Seus direitos e como exercê-los</h2>
        <p>
          Você pode pedir confirmação de tratamento, acesso aos seus dados, correção e informações sobre
          compartilhamento. Quando aplicável, também pode pedir portabilidade, anonimização, bloqueio ou
          eliminação, opor-se ao tratamento ou solicitar revisão de uma decisão tomada apenas por meios
          automatizados. Quando o tratamento depender de consentimento, você pode perguntar sobre as
          consequências de não fornecê-lo, revogá-lo e pedir a eliminação dos dados, conforme a LGPD.
        </p>
        <p>
          Para conhecer todos os direitos ou saber como apresentar uma petição, consulte a{" "}
          <a className={linkClass} href="https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados-1/direito-dos-titulares">orientação da ANPD</a>.
        </p>
      </section>

      <section className={sectionClass}>
        <h2 className={headingClass}>Responsabilidade e contato</h2>
        <p>O RoadMath é um projeto educacional independente, gratuito e mantido de forma privada.</p>
        <p>
          Para exercer seus direitos relacionados à proteção de dados pessoais, entre em contato pelo e-mail{" "}
          <a className={linkClass + " inline-block max-w-full wrap-anywhere"} href="mailto:kuhora123@gmail.com">kuhora123@gmail.com</a>.
        </p>
        <p>
          Envie apenas as informações necessárias para explicar a solicitação e nunca compartilhe senhas.
          Usamos seu e-mail e o conteúdo da mensagem para responder e acompanhar o pedido. Conservamos
          a correspondência enquanto for necessária para esse atendimento, para comprovar a resposta
          ou para cumprir uma obrigação legal aplicável.
        </p>
      </section>
    </article>
  );
}
