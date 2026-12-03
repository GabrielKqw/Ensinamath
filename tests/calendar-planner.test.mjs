import assert from "node:assert/strict";
import test from "node:test";
import { planCalendar } from "../scripts/calendar/planner.mjs";

const difficulties = ["easy", "medium", "hard"];
const start = "2090-01-01";
const inventory = (count) => ({
  versions: difficulties.flatMap((difficulty, index) => Array.from({ length: count }, (_, i) => ({
    id: `${difficulty}-${i}`, root: `${difficulty}-${i}`, difficulty, subject: String((i + index) % 5),
  }))),
  pairs: [], days: [],
});

test("planeja 100 dias e cobre o catalogo sem repeticoes, com diversidade e reproducibilidade", () => {
  const catalog = inventory(100);
  const plan = planCalendar(catalog, start, 100);
  assert.equal(plan.length, 100);
  assert.equal(plan.at(-1).date, "2090-04-10");
  assert.equal(new Set(plan.flatMap(({ versions }) => versions)).size, 300);
  assert.deepEqual(planCalendar({ ...catalog, versions: [...catalog.versions].reverse() }, start, 100), plan);
  const subjects = new Map(catalog.versions.map(({ id, subject }) => [id, subject]));
  assert.ok(plan.filter(({ versions }) => new Set(versions.map((id) => subjects.get(id))).size === 3).length > 85);
});

test("diagnostica falta de dificuldade, conflitos com reservas e equivalencia direta", () => {
  const missing = inventory(1);
  missing.versions.pop();
  assert.throws(() => planCalendar(missing, start, 1), /hard/);
  const catalog = inventory(1);
  catalog.days.push({ date: "2090-04-10", used: true, roots: ["easy-0"] });
  assert.throws(() => planCalendar(catalog, start, 1), /easy/);
  catalog.days[0].date = "2090-04-11";
  assert.equal(planCalendar(catalog, start, 1).length, 1);
  catalog.pairs.push(["easy-0", "hard-0"]);
  assert.throws(() => planCalendar(catalog, start, 1), /equivalência/);
});

test("procura alternativa viavel sem propagar equivalencia em cadeia", () => {
  const catalog = inventory(2);
  catalog.pairs = [["easy-0", "medium-0"], ["medium-0", "hard-0"]];
  catalog.days = [{ date: "2090-02-01", used: true, roots: ["easy-1", "hard-1"] }];
  assert.deepEqual(planCalendar(catalog, start, 1)[0].versions, ["easy-0", "medium-1", "hard-0"]);
});

test("uma raiz com versões de dificuldades diferentes pode ocupar apenas uma delas", () => {
  const catalog = inventory(1);
  catalog.versions[1].root = "easy-0";
  catalog.versions.push({ id: "medium-1", root: "medium-1", difficulty: "medium", subject: catalog.versions[1].subject });
  assert.deepEqual(planCalendar(catalog, start, 1)[0].versions, ["easy-0", "medium-1", "hard-0"]);
});

test("preserva uma reserva completa e diagnostica data ocupada sem composição reaproveitável", () => {
  const catalog = inventory(2);
  const selection = ["easy-1", "medium-1", "hard-1"];
  catalog.days = [{ date: "2090-01-02", status: "draft", used: true, roots: selection, versions: selection }];
  const plan = planCalendar(catalog, start, 2);
  assert.deepEqual(plan.map(({ versions }) => versions), [
    ["easy-0", "medium-0", "hard-0"], selection,
  ]);
  catalog.days[0].status = "withdrawn";
  assert.throws(() => planCalendar(catalog, start, 2), /2090-01-02/);
});

test("detecta insuficiência de raízes com muitos pares disjuntos sem enumerar combinações", () => {
  const catalog = inventory(100);
  catalog.pairs = Array.from({ length: 50 }, (_, i) => [`easy-${i}`, `easy-${i + 50}`]);
  assert.throws(() => planCalendar(catalog, start, 70), /easy: no máximo 50/);
});

test("considera usos históricos fora do intervalo de anos admitido no plano", () => {
  const catalog = inventory(1);
  catalog.days = [{ date: "10000-01-01", ordinal: 2932897, used: true, roots: ["easy-0"] }];
  assert.equal(planCalendar(catalog, start, 1).length, 1);
  assert.throws(() => planCalendar(catalog, "9999-12-31", 1), /easy/);
});
