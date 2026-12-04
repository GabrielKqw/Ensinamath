import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the candidate preserves the two-level taxonomy and includes the approved refinements", () => {
  const taxonomy = JSON.parse(readFileSync(new URL("../docs/editorial/mathematical-taxonomy-v1.0.json", import.meta.url), "utf8"));
  assert.equal(taxonomy.length, 17);
  const terms = taxonomy.flatMap((subject) => [subject, ...subject.subtopics]);
  assert.equal(terms.length, 128);
  assert.equal(new Set(terms.map(({ id }) => id)).size, terms.length);
  for (const { id, label } of terms) {
    assert.match(id, /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/);
    assert.ok(label.trim());
  }
  assert.equal(new Set(taxonomy.map(({ label }) => label)).size, taxonomy.length);
  for (const { subtopics } of taxonomy) {
    assert.ok(subtopics.length);
    assert.equal(new Set(subtopics.map(({ label }) => label)).size, subtopics.length);
    assert.ok(subtopics.every((term) => Object.keys(term).sort().join() === "id,label"));
  }
  const subtopicsOf = (id) => taxonomy.find((subject) => subject.id === id).subtopics;
  assert.ok(subtopicsOf("plane_geometry").some(({ id, label }) =>
    id === "plane_transformations" && label === "Transformações geométricas"));
  assert.ok(subtopicsOf("functions").some(({ id, label }) =>
    id === "absolute_value_equations_and_inequalities" && label === "Equações e inequações modulares"));
  assert.ok(subtopicsOf("solid_geometry").some(({ id }) => id === "polyhedra"));
});

test("v1.1 keeps the historical vocabulary and exactly matches the additive migration", () => {
  const legacy = JSON.parse(readFileSync(new URL("../docs/editorial/mathematical-taxonomy-v1.0.json", import.meta.url), "utf8"));
  const taxonomy = JSON.parse(readFileSync(new URL("../docs/editorial/mathematical-taxonomy-v1.1.json", import.meta.url), "utf8"));
  const migration = readFileSync(new URL("../supabase/migrations/20261204120000_question_taxonomy_v11.sql", import.meta.url), "utf8");
  const bySubject = new Map(taxonomy.map((subject) => [subject.id, subject]));
  assert.equal(bySubject.size, taxonomy.length);
  assert.equal(taxonomy.length, legacy.length);
  const additions = [];
  for (const { id, label, subtopics } of legacy) {
    const current = bySubject.get(id);
    assert.equal(current.label, label);
    assert.deepEqual(current.subtopics.slice(0, subtopics.length), subtopics);
    for (const term of current.subtopics.slice(subtopics.length)) additions.push([term.id, id, term.label]);
  }
  assert.equal(additions.length, 12);
  assert.equal(new Set(taxonomy.flatMap(({ id, subtopics }) => [id, ...subtopics.map((term) => term.id)])).size, 140);
  assert.deepEqual(additions.sort(), [...migration.matchAll(/\('([a-z_]+)', '([a-z_]+)', '([^']+)'\)/g)]
    .map(([, id, parent, label]) => [id, parent, label]).sort());
  assert.ok(additions.some(([id, parent]) => id === "trigonometric_inequalities" && parent === "trigonometry"));
  assert.ok(additions.some(([id, parent]) => id === "functional_equations" && parent === "functions"));
});
