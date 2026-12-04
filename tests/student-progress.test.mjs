import assert from "node:assert/strict";
import { test } from "node:test";
import { answerKey, cacheResolution, decodeAnswer, persistAnswer, readResolution, resolutionKey, summarizeProgress } from "../src/features/daily-challenge/student-progress.ts";
import { isCurrentWorkDate, readLocal, rememberWorkDate, writeLocal } from "../src/features/daily-challenge/local-storage.ts";

const id = (value) => `00000000-0000-0000-0000-${String(value).padStart(12, "0")}`;
const difficulties = ["easy", "medium", "hard"];
const day = (date, challenge, size = 3) => difficulties.slice(0, size).map((difficulty, index) => ({
  challengeId: id(challenge), date, itemId: id(challenge * 10 + index), difficulty,
  alternativeId: "A", elapsedMs: null,
  result: { correct: index !== 1, correctAlternativeId: index === 1 ? "B" : "A", solution: [{ kind: "text", text: "Resolução" }], images: {} },
}));

test("reutiliza a apresentação por item e alternativa sem alterar a tentativa", () => {
  const [answer, otherItem] = day("2026-12-02", 1);
  answer.elapsedMs = 3200;
  const values = new Map();
  const storage = () => ({ getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) });
  const key = resolutionKey(answer, answer.alternativeId, answer.result.correctAlternativeId);
  assert.equal(persistAnswer(answer, storage), true);
  const attempt = values.get(answerKey(answer));
  const formatted = { ...answer.result, solution: [{ kind: "math", latex: "x^2=4" }] };
  const entry = cacheResolution(key, formatted, storage);
  assert.deepEqual(readResolution(key, answer.result, storage), entry);
  assert.equal(readResolution(resolutionKey(otherItem, "A", "A"), answer.result, storage), null);
  assert.equal(readResolution(resolutionKey(answer, "B", "A"), answer.result, storage), null);
  assert.equal(values.get(answerKey(answer)), attempt);
  assert.equal(Object.hasOwn(entry, "correctAlternativeId"), false);
  writeLocal(key, { ...entry, solution: [{ kind: "math", latex: null }] }, storage);
  assert.equal(readResolution(key, answer.result, storage), null);
});

test("recupera apenas registros válidos e vinculados à chave do item e do dia", () => {
  const [answer] = day("2026-12-02", 1);
  const key = answerKey(answer);
  const encode = (value) => JSON.stringify({ version: 1, value });
  assert.deepEqual(decodeAnswer(key, encode(answer)), answer);
  assert.equal(decodeAnswer(key, "{broken"), null);
  assert.equal(decodeAnswer(key, JSON.stringify({ version: 2, value: answer })), null);
  assert.equal(decodeAnswer(key, encode({ ...answer, itemId: id(90) })), null);
  assert.equal(decodeAnswer(key, encode({ ...answer, date: "2026-02-30" })), null);
  assert.equal(decodeAnswer(key, encode({ ...answer, result: { ...answer.result, correct: false } })), null);
  assert.equal(decodeAnswer(key, encode({ ...answer, result: { ...answer.result, solution: [{ kind: "text", text: null }] } })), null);
});

test("deduplica respostas e dias, inclui participação parcial e calcula a taxa", () => {
  const complete = day("2026-11-30", 1);
  const partial = day("2026-12-01", 2, 1);
  const summary = summarizeProgress([...complete, ...complete, ...partial], "2026-12-01");
  assert.equal(summary.completed, 1);
  assert.equal(summary.total, 4);
  assert.equal(summary.correct, 3);
  assert.equal(summary.accuracy, 0.75);
  assert.deepEqual(summary.byDifficulty.medium, { total: 1, correct: 0 });
  assert.equal(summarizeProgress([], "2026-12-01").accuracy, null);
  assert.equal(summarizeProgress([...complete, ...day("2026-11-30", 8)], "2026-11-30").completed, 1);
});

test("indicadores da conta usam correções sincronizadas e mantêm as importações no histórico", () => {
  const date = "2026-12-02";
  const [first, second, third] = day(date, 1);
  const imported = { ...second, origin: "imported", elapsedMs: 1, result: { ...second.result, correct: true } };
  const pending = { ...third, elapsedMs: 1 };
  const verified = { ...first, origin: "server", elapsedMs: 3200 };
  const history = summarizeProgress([imported, pending, verified, imported], date, "account");
  assert.equal(history.total, 1);
  assert.equal(history.correct, 1);
  assert.equal(history.completed, 0);
  assert.equal(history.perfectChallenges, 0);
  assert.equal(history.streak.current, 0);
  assert.deepEqual(history.time.total, { count: 1, totalMs: 3200 });
  assert.deepEqual(history.byDate, [{ date, total: 1, correct: 1, completed: false, imported: 1 }]);
});

test("sequências cruzam meses e se encerram depois de uma lacuna oficial", () => {
  const answers = [...day("2026-11-30", 1), ...day("2026-12-01", 2), ...day("2026-12-04", 3)];
  assert.deepEqual(summarizeProgress(answers, "2026-12-02").streak, { current: 2, best: 2 });
  assert.deepEqual(summarizeProgress(answers, "2026-12-03").streak, { current: 0, best: 2 });
  assert.deepEqual(summarizeProgress(answers, "2026-12-04").streak, { current: 1, best: 2 });
  assert.deepEqual(summarizeProgress(day("2026-12-04", 3, 2), "2026-12-04").streak, { current: 0, best: 0 });
});

test("falhas de acesso e gravação local são tratadas", () => {
  const blocked = () => { throw new Error("disabled"); };
  const quota = () => ({ setItem() { throw new Error("quota"); } });
  assert.equal(readLocal("test", blocked), null);
  assert.equal(writeLocal("test", {}, blocked), false);
  assert.equal(writeLocal("test", {}, quota), false);
});

test("a data observada da lousa e do cronômetro não retrocede ao reabrir uma aba antiga", () => {
  const values = new Map();
  const storage = () => ({ getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) });
  assert.equal(rememberWorkDate("2026-12-01", storage), "2026-12-01");
  assert.equal(rememberWorkDate("2026-12-02", storage), "2026-12-02");
  assert.equal(rememberWorkDate("2026-12-01", storage), "2026-12-02");
  assert.equal(isCurrentWorkDate("2026-12-01", storage), false);
  assert.equal(isCurrentWorkDate("2026-12-02", storage), true);
});

test("mantém registros antigos e ignora metadados opcionais corrompidos sem perder a correção", () => {
  const [answer] = day("2026-12-02", 1);
  const key = answerKey(answer);
  const restore = (fields) => decodeAnswer(key, JSON.stringify({ version: 1, value: { ...answer, ...fields } }));
  const subject = { id: "functions", label: "Funções" };
  assert.deepEqual(restore({ subject }), { ...answer, subject });
  assert.deepEqual(restore({ subject: { id: "!", label: " " }, elapsedMs: -3 }), answer);
  assert.deepEqual(restore({ elapsedMs: undefined }), answer);
});

test("deriva evolução, dias perfeitos e revisão a partir da primeira correção de cada item", () => {
  const subject = { id: "functions", label: "Funções" };
  const following = { ...subject, label: "Funções e gráficos" };
  const first = day("2026-12-01", 1);
  const second = day("2026-12-02", 2).map((answer) => ({
    ...answer, result: { ...answer.result, correct: true, correctAlternativeId: "A" },
  }));
  const answers = [
    { ...first[0], subject },
    { ...first[1], subject },
    { ...first[1], subject, result: { ...first[1].result, correct: true, correctAlternativeId: "A" } },
    first[2],
    { ...second[0], subject: following, result: { ...second[0].result, correct: false, correctAlternativeId: "B" } },
    { ...second[1], subject: { id: "probability", label: "Probabilidade" }, result: { ...second[1].result, correct: false, correctAlternativeId: "B" } },
    second[2],
    ...day("2026-12-04", 4),
  ];
  const summary = summarizeProgress(answers, "2026-12-03");
  assert.equal(summary.completed, 2);
  assert.equal(summary.perfectChallenges, 0);
  assert.equal(summarizeProgress(second, "2026-12-02").perfectChallenges, 1);
  assert.deepEqual(summary.byDate, [
    { date: "2026-12-02", correct: 1, total: 3, completed: true },
    { date: "2026-12-01", correct: 2, total: 3, completed: true },
  ]);
  assert.equal(summary.withoutSubject, 2);
  assert.deepEqual(summary.bySubject.map(({ label, total, correct, review }) => ({ label, total, correct, review })), [
    { label: following.label, total: 3, correct: 1, review: true },
    { label: "Probabilidade", total: 1, correct: 0, review: false },
  ]);
});

test("calcula tempo por dificuldade apenas sobre medições voluntárias válidas", () => {
  const [easy, medium] = day("2026-12-01", 1);
  const [nextEasy, nextMedium, hard] = day("2026-12-02", 2);
  const summary = summarizeProgress([
    { ...easy, elapsedMs: 10_000 }, medium,
    { ...nextEasy, elapsedMs: 30_000, result: { ...nextEasy.result, correct: false, correctAlternativeId: "B" } },
    { ...nextEasy, elapsedMs: 100_000 },
    { ...nextMedium, elapsedMs: 0 }, { ...hard, elapsedMs: Infinity },
  ], "2026-12-02");
  assert.deepEqual(summary.time.total, { count: 3, totalMs: 40_000 });
  assert.deepEqual(summary.time.byDifficulty, {
    easy: { count: 2, totalMs: 40_000 }, medium: { count: 1, totalMs: 0 }, hard: { count: 0, totalMs: 0 },
  });
});

test("exige amostra de três questões e taxa estritamente abaixo de 60% para sugerir revisão", () => {
  const subject = { id: "functions", label: "Funções" };
  const answers = [...day("2026-12-01", 1), ...day("2026-12-02", 2, 2)].map((answer) => ({ ...answer, subject }));
  assert.equal(summarizeProgress(answers, "2026-12-02").bySubject[0].review, false);
  assert.equal(summarizeProgress(answers.slice(0, 2), "2026-12-02").bySubject[0].review, false);
  assert.equal(summarizeProgress(answers.slice(1), "2026-12-02").bySubject[0].review, true);
});

test("usa o assunto gravado por tentativa ao combinar histórico e itens retificados", () => {
  const original = { id: "plane_geometry", label: "Geometria plana" };
  const rectified = { id: "analytic_geometry", label: "Geometria analítica" };
  const [historical] = day("2026-12-02", 1, 1);
  const [correct, wrong] = day("2026-12-04", 2, 2);
  const [, anotherWrong] = day("2026-12-05", 3, 2);
  const records = [
    { ...historical, subject: original },
    ...[correct, wrong, anotherWrong].map((answer) => ({ ...answer, subject: rectified })),
  ];
  const restored = records.map((answer) =>
    decodeAnswer(answerKey(answer), JSON.stringify({ version: 1, value: answer })));
  assert.deepEqual(restored, records);
  const summary = summarizeProgress(restored, "2026-12-05");
  assert.equal(summary.total, 4);
  assert.equal(summary.correct, 2);
  assert.deepEqual(summary.bySubject.map(({ key, total, correct, review }) => ({ key, total, correct, review })), [
    { key: "analytic_geometry", total: 3, correct: 1, review: true },
    { key: "plane_geometry", total: 1, correct: 1, review: false },
  ]);
});

test("se a figura exceder a cota, conserva a correção e o conteúdo da resolução", () => {
  const [answer] = day("2026-12-02", 1);
  const assetId = id(90);
  const image = { src: "data:image/png;base64,AA==", width: 1, height: 1 };
  answer.result.solution.push({
    kind: "image", assetId, alt: "Figura", resource: { mimeType: "image/png", width: 1, height: 1, sourceLabel: "Fonte" },
  });
  answer.result.images[assetId] = image;
  let raw;
  const storage = () => ({ setItem(_, value) {
    if (value.includes(image.src)) throw new Error("quota");
    raw = value;
  } });
  assert.equal(persistAnswer(answer, storage), true);
  assert.deepEqual(decodeAnswer(answerKey(answer), raw), {
    ...answer, result: { ...answer.result, images: { [assetId]: null } },
  });
});
