import "server-only";
import "katex/dist/katex.min.css";
import "./math.css";
import { renderMath } from "./render-math";

export function MathExpression({
  latex,
  display = false,
}: {
  latex: string;
  display?: boolean;
}) {
  const Element = display ? "div" : "span";
  const className = display
    ? "math-expression math-expression-display"
    : "math-expression math-expression-inline";
  const html = renderMath(latex, display);

  if (html === null) {
    return <Element className={className}>Expressão matemática indisponível.</Element>;
  }

  return <Element className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
