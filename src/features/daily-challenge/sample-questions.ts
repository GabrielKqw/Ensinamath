import type { Question, QuestionAnswer } from "./question";

export const sampleQuestions: readonly { question: Question; answer: QuestionAnswer }[] = [
  {
    question: {
      id: "rectangle-cutout",
      difficulty: "easy",
      subject: "Geometria plana",
      subtopic: "Áreas de figuras planas",
      statement:
        "De um terreno retangular de 12 m por 8 m, retira-se uma região quadrada de 3 m de lado em um dos cantos. Qual é a área da região restante?",
      alternatives: [
        { id: "rectangle-cutout-a", text: "75 m²" },
        { id: "rectangle-cutout-b", text: "84 m²" },
        { id: "rectangle-cutout-c", text: "87 m²" },
        { id: "rectangle-cutout-d", text: "93 m²" },
        { id: "rectangle-cutout-e", text: "96 m²" },
      ],
      origin: { kind: "authorial" },
    },
    answer: {
      correctAlternativeId: "rectangle-cutout-c",
      solution:
        "O retângulo tem área de 12 × 8 = 96 m². O quadrado retirado tem área de 3 × 3 = 9 m². A região restante tem área de 96 − 9 = 87 m².",
    },
  },
  {
    question: {
      id: "theater-rows",
      difficulty: "medium",
      subject: "Progressão aritmética",
      subtopic: "Soma de termos e termo geral",
      statement:
        "Um teatro tem 12 fileiras. As quantidades de assentos por fileira, na ordem da primeira à última, formam uma progressão aritmética. As fileiras 1 a 5 somam 100 assentos, e as fileiras 6 a 10 somam 175. Quantos assentos há na 12ª fileira?",
      alternatives: [
        { id: "theater-rows-a", text: "38" },
        { id: "theater-rows-b", text: "41" },
        { id: "theater-rows-c", text: "44" },
        { id: "theater-rows-d", text: "47" },
        { id: "theater-rows-e", text: "50" },
      ],
      origin: { kind: "authorial" },
    },
    answer: {
      correctAlternativeId: "theater-rows-d",
      solution:
        "Se r é a razão da progressão, cada fileira do segundo grupo tem 5r assentos a mais que a fileira correspondente do primeiro grupo. A diferença entre as somas é 25r = 175 − 100 = 75, então r = 3. A média das cinco primeiras fileiras é igual ao termo central, o da 3ª fileira: 100 ÷ 5 = 20. Da 3ª à 12ª fileira há nove passos de 3 assentos. Assim, a 12ª tem 20 + 9 × 3 = 47 assentos.",
    },
  },
  {
    question: {
      id: "quadratic-root-parameter",
      difficulty: "hard",
      subject: "Funções quadráticas",
      subtopic: "Discriminante e relações entre raízes",
      statement:
        "Para quais valores reais de m a função f(x) = x² − 2mx + 3m − 1 tem duas raízes reais distintas, ambas estritamente maiores que 1?",
      alternatives: [
        { id: "quadratic-root-parameter-a", text: "m > 1" },
        { id: "quadratic-root-parameter-b", text: "m > (3 + √5)/2" },
        { id: "quadratic-root-parameter-c", text: "m ≥ (3 + √5)/2" },
        {
          id: "quadratic-root-parameter-d",
          text: "m < (3 − √5)/2 ou m > (3 + √5)/2",
        },
        { id: "quadratic-root-parameter-e", text: "m > (3 − √5)/2" },
      ],
      origin: { kind: "authorial" },
    },
    answer: {
      correctAlternativeId: "quadratic-root-parameter-b",
      solution:
        "Substitua x = y + 1. As raízes em x são maiores que 1 quando as raízes de y² − 2(m − 1)y + m = 0 são positivas. Para duas raízes reais distintas, o discriminante deve ser positivo: Δ = 4(m² − 3m + 1) > 0. Isso ocorre quando m < (3 − √5)/2 ou m > (3 + √5)/2. Duas raízes reais são positivas quando a soma e o produto são positivos. Aqui, a soma é 2(m − 1) e o produto é m, logo as duas condições equivalem a m > 1. Cruzando com a condição do discriminante, resta m > (3 + √5)/2. A igualdade daria uma raiz dupla.",
    },
  },
];
