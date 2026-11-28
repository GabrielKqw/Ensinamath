import "server-only";
import type { Question, QuestionAnswer } from "./question";

export const sampleQuestions: readonly { question: Question; answer: QuestionAnswer }[] = [
  {
    question: {
      id: "rectangle-cutout",
      difficulty: "easy",
      subject: "Geometria plana",
      subtopic: "Áreas de figuras planas",
      statement: [
        {
          kind: "text",
          text: "De um terreno retangular de 12 m por 8 m, retira-se uma região quadrada de 3 m de lado em um dos cantos. Qual é a área da região restante?",
        },
      ],
      alternatives: [
        { id: "rectangle-cutout-a", content: [{ kind: "text", text: "75 m²" }] },
        { id: "rectangle-cutout-b", content: [{ kind: "text", text: "84 m²" }] },
        { id: "rectangle-cutout-c", content: [{ kind: "text", text: "87 m²" }] },
        { id: "rectangle-cutout-d", content: [{ kind: "text", text: "93 m²" }] },
        { id: "rectangle-cutout-e", content: [{ kind: "text", text: "96 m²" }] },
      ],
      origin: { kind: "authorial" },
    },
    answer: {
      correctAlternativeId: "rectangle-cutout-c",
      solution: [
        {
          kind: "text",
          text: "Multiplique os lados do terreno para obter a área total: \\(12 \times 8 = 96\\,\\mathrm{m}^2\\). O quadrado retirado ocupa \\(3^2 = 9\\,\\mathrm{m}^2\\).",
        },
        { kind: "text", text: "Subtraia a área retirada da área total." },
        { kind: "math", latex: "A = 96 - 9 = 87\\,\\mathrm{m}^2" },
      ],
    },
  },
  {
    question: {
      id: "theater-rows",
      difficulty: "medium",
      subject: "Progressão aritmética",
      subtopic: "Soma de termos e termo geral",
      statement: [
        {
          kind: "text",
          text: "Um teatro tem 12 fileiras. As quantidades de assentos por fileira, na ordem da primeira à última, formam uma progressão aritmética. As fileiras 1 a 5 somam 100 assentos, e as fileiras 6 a 10 somam 175.",
        },
        { kind: "text", text: "Quantos assentos há na 12ª fileira?" },
      ],
      alternatives: [
        { id: "theater-rows-a", content: [{ kind: "text", text: "38" }] },
        { id: "theater-rows-b", content: [{ kind: "text", text: "41" }] },
        { id: "theater-rows-c", content: [{ kind: "text", text: "44" }] },
        { id: "theater-rows-d", content: [{ kind: "text", text: "47" }] },
        { id: "theater-rows-e", content: [{ kind: "text", text: "50" }] },
      ],
      origin: { kind: "authorial" },
    },
    answer: {
      correctAlternativeId: "theater-rows-d",
      solution: [
        {
          kind: "text",
          text: "Cada fileira do segundo grupo está cinco posições à frente da correspondente no primeiro. Se \\(r\\) é a razão, são \\(5r\\) assentos a mais por fileira. Como há cinco fileiras em cada grupo, \\(25r = 175 - 100 = 75\\). Logo, \\(r = 3\\).",
        },
        {
          kind: "text",
          text: "Na PA, os termos à mesma distância do centro têm média igual ao termo central. Assim, a 3ª fileira tem \\(100/5 = 20\\) assentos. Da 3ª até a 12ª, são nove passos de três assentos.",
        },
        { kind: "math", latex: "a_{12} = 20 + 9 \\times 3 = 47" },
      ],
    },
  },
  {
    question: {
      id: "quadratic-root-parameter",
      difficulty: "hard",
      subject: "Funções quadráticas",
      subtopic: "Discriminante e relações entre raízes",
      statement: [
        {
          kind: "text",
          text: "Considere a função quadrática a seguir.",
        },
        { kind: "math", latex: "f(x) = x^2 - 2mx + 3m - 1" },
        {
          kind: "text",
          text: "Para quais valores reais de \\(m\\) ela tem duas raízes reais distintas, ambas estritamente maiores que 1?",
        },
      ],
      alternatives: [
        { id: "quadratic-root-parameter-a", content: [{ kind: "text", text: "m > 1" }] },
        {
          id: "quadratic-root-parameter-b",
          content: [{ kind: "text", text: "m > (3 + √5)/2" }],
        },
        {
          id: "quadratic-root-parameter-c",
          content: [{ kind: "text", text: "m ≥ (3 + √5)/2" }],
        },
        {
          id: "quadratic-root-parameter-d",
          content: [{ kind: "text", text: "m < (3 − √5)/2 ou m > (3 + √5)/2" }],
        },
        {
          id: "quadratic-root-parameter-e",
          content: [{ kind: "text", text: "m > (3 − √5)/2" }],
        },
      ],
      origin: { kind: "authorial" },
    },
    answer: {
      correctAlternativeId: "quadratic-root-parameter-b",
      solution: [
        {
          kind: "text",
          text: "Substitua \\(x = y + 1\\). Assim, exigir duas raízes distintas maiores que \\(1\\) em \\(x\\) equivale a exigir duas raízes distintas positivas em \\(y\\).",
        },
        { kind: "math", latex: "y^2 - 2(m - 1)y + m = 0" },
        {
          kind: "text",
          text: "Para que as raízes sejam reais e distintas, o discriminante deve ser positivo.",
        },
        { kind: "math", latex: "\\Delta = 4(m^2 - 3m + 1) > 0" },
        {
          kind: "text",
          text: "Isso ocorre fora do intervalo entre \\(\\frac{3-\\sqrt{5}}{2}\\) e \\(\\frac{3+\\sqrt{5}}{2}\\). Para que as duas raízes reais também sejam positivas, o produto \\(m\\) e a soma \\(2(m-1)\\) devem ser positivos. Juntas, essas duas condições exigem \\(m > 1\\).",
        },
        { kind: "text", text: "Ao cruzar as condições, sobra apenas o intervalo abaixo. O extremo fica excluído porque ali há uma raiz dupla." },
        { kind: "math", latex: "m > \\frac{3+\\sqrt{5}}{2}" },
      ],
    },
  },
];
