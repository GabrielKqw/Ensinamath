import { Fragment } from "react";
import { MathExpression } from "./math-expression";
import { splitMathText } from "./split-math-text";

export function MathText({ text, wrapSlashes = false }: { text: string; wrapSlashes?: boolean }) {
  return (
    <span className="math-text">
      {splitMathText(text).map((part, index) =>
        part.kind === "math" ? (
          <MathExpression key={index} latex={part.value} />
        ) : wrapSlashes ? (
          <Fragment key={index}>
            {part.value.split(/(?<=\/)(?=\p{L})/u).map((segment, position) => (
              <Fragment key={position}>{position > 0 && <wbr />}{segment}</Fragment>
            ))}
          </Fragment>
        ) : part.value,
      )}
    </span>
  );
}
