const difficulties = ["easy", "medium", "hard"];
const day = 86_400_000;
const exclusionKey = (root, difficulty = null) => JSON.stringify([root, difficulty]);

function dateNumber(value) {
  const date = new Date(value + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+date)
    || date.toISOString().slice(0, 10) !== value || value < "0001-01-01") {
    throw new Error("Informe uma data civil válida no formato AAAA-MM-DD.");
  }
  return +date / day;
}

export function planCalendar({ versions, pairs, days }, start, count) {
  const first = dateNumber(start);
  if (!Number.isInteger(count) || count < 1 || count > 100 || first + count - 1 > dateNumber("9999-12-31")) {
    throw new Error("O plano deve ter de 1 a 100 datas consecutivas.");
  }
  const dates = Array.from({ length: count }, (_, i) => new Date((first + i) * day).toISOString().slice(0, 10));
  const calendar = new Map(days.map((entry) => [entry.date, entry]));
  const fixed = dates.map((date) => calendar.get(date));
  const blocked = dates.filter((_, i) => fixed[i] && (fixed[i].status === "withdrawn" || fixed[i].versions?.length !== 3));
  if (blocked.length) throw new Error(`Datas ocupadas sem composição reaproveitável: ${blocked.join(", ")}.`);

  const neighbors = new Map();
  for (const [left, right] of pairs) {
    for (const [root, other] of [[left, right], [right, left]]) {
      if (!neighbors.has(root)) neighbors.set(root, new Set());
      neighbors.get(root).add(other);
    }
  }
  const conflicts = (left, right) => left === right || neighbors.get(left)?.has(right);
  const uses = days.filter(({ used }) => used).map(({ date, ordinal, roots }) => [ordinal ?? dateNumber(date), roots]);
  const groups = difficulties.map((difficulty) => versions.filter((version) =>
    !version.issue && version.difficulty === difficulty).sort((a, b) => a.id < b.id ? -1 : Number(a.id > b.id)));
  const domains = groups.map((group, difficulty) => dates.map((_, index) => group.filter(({ id, root }) =>
    (!fixed[index] || fixed[index].versions[difficulty] === id) &&
    !uses.some(([date, roots]) => date !== first + index && Math.abs(first + index - date) < 100
      && roots.some((other) => conflicts(root, other))))));

  function match(excluded) {
    const allowed = ({ root, difficulty }) =>
      !excluded.has(exclusionKey(root)) && !excluded.has(exclusionKey(root, difficulty));
    for (const [difficulty, name] of difficulties.entries()) {
      const roots = new Set(domains[difficulty].flat().filter(allowed).map(({ root }) => root));
      const paired = new Set();
      for (const root of roots) {
        if (paired.has(root)) continue;
        for (const peer of neighbors.get(root) ?? []) {
          if (roots.has(peer) && !paired.has(peer)) {
            paired.add(root);
            paired.add(peer);
            break;
          }
        }
      }
      // Each disjoint pair removes at least one usable root within the requested block.
      const capacity = roots.size - paired.size / 2;
      if (capacity < count) {
        return { failure: `${name}: no máximo ${capacity} raízes utilizáveis para ${count} dias após considerar reservas e equivalência.` };
      }
    }
    const assignments = difficulties.map(() => Array(count).fill(null));
    const frequencies = groups.map((group) => {
      const counts = new Map();
      for (const { subject } of group) counts.set(subject, (counts.get(subject) ?? 0) + 1);
      return counts;
    });
    function assign(difficulty, index, visited, matched) {
      const row = assignments[difficulty];
      const score = ({ subject }) => {
        const siblings = assignments.filter((_, i) => i !== difficulty);
        return 8 * siblings.filter((other) => other[index]?.subject === subject).length
          + 2 * Number(row[index - 1]?.subject === subject) + 2 * Number(row[index + 1]?.subject === subject);
      };
      const candidates = domains[difficulty][index].filter(allowed);
      candidates.sort((a, b) => Number(matched.has(a.root)) - Number(matched.has(b.root))
        || score(a) - score(b) || frequencies[difficulty].get(b.subject) - frequencies[difficulty].get(a.subject));
      for (const candidate of candidates) {
        const { root } = candidate;
        if (visited.has(root)) continue;
        visited.add(root);
        if (!matched.has(root) || assign(difficulty, matched.get(root), visited, matched)) {
          matched.set(root, index);
          row[index] = candidate;
          frequencies[difficulty].set(candidate.subject, frequencies[difficulty].get(candidate.subject) - 1);
          return true;
        }
      }
      return false;
    }
    const matching = difficulties.map(() => new Map());
    for (let index = 0; index < count; index++) {
      for (const [difficulty, name] of difficulties.entries()) {
        if (!assign(difficulty, index, new Set(), matching[difficulty])) {
          return { failure: `${dates[index]}: ${name} sem atribuição para ${count} dias (${groups[difficulty].length} versões elegíveis).` };
        }
      }
    }
    return { assignments };
  }

  const initial = match(new Set());
  if (initial.failure) throw new Error(initial.failure);
  // In at most 100 consecutive dates, a conflicting pair cannot coexist anywhere in the plan.
  const searched = new Set();
  let firstConflict;
  function solve(excluded, result) {
    if (result.failure) return;
    const selected = result.assignments.flat();
    for (const [index, candidate] of selected.entries()) {
      const other = selected.slice(index + 1).find(({ root }) => conflicts(candidate.root, root));
      if (!other) continue;
      firstConflict ??= [candidate.root, other.root];
      const sameRoot = candidate.root === other.root;
      for (const entry of [other, candidate]) {
        const next = new Set([...excluded, exclusionKey(entry.root, sameRoot ? entry.difficulty : null)]);
        const key = JSON.stringify([...next].sort());
        if (searched.has(key)) continue;
        searched.add(key);
        const solution = solve(next, match(next));
        if (solution) return solution;
      }
      return;
    }
    return result.assignments;
  }
  const solution = solve(new Set(), initial);
  if (!solution) throw new Error(`Sem distribuição válida para ${count} dias após verificar identidade e equivalência. Primeiro conflito: ${firstConflict.join(" / ")}.`);
  return dates.map((date, index) => ({ date, versions: solution.map((row) => row[index].id) }));
}
