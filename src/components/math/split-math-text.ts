type MathTextPart = { kind: "text" | "math"; value: string };

export function splitMathText(text: string): MathTextPart[] {
  const parts: MathTextPart[] = [];
  let textStart = 0;
  let mathStart = -1;

  // Match escaped backslashes first so they cannot start or end a formula.
  for (const { 0: delimiter, index } of text.matchAll(/\\[\\()]/g)) {
    if (delimiter === "\\(") {
      mathStart = index;
    } else if (delimiter === "\\)" && mathStart !== -1) {
      const latex = text.slice(mathStart + 2, index);
      if (latex.trim()) {
        if (textStart < mathStart) {
          parts.push({ kind: "text", value: text.slice(textStart, mathStart) });
        }
        parts.push({ kind: "math", value: latex });
        textStart = index + 2;
      }
      mathStart = -1;
    }
  }

  if (textStart < text.length) {
    parts.push({ kind: "text", value: text.slice(textStart) });
  }
  return parts;
}
