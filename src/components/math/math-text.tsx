import { MathExpression } from "./math-expression";
import { splitMathText } from "./split-math-text";

export function MathText({ text }: { text: string }) {
  return (
    <span className="math-text">
      {splitMathText(text).map((part, index) =>
        part.kind === "math" ? (
          <MathExpression key={index} latex={part.value} />
        ) : (
          part.value
        ),
      )}
    </span>
  );
}
