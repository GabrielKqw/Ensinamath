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
