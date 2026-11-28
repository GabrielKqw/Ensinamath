import { renderToString } from "katex";

const MAX_LATEX_LENGTH = 2_000;

export function renderMath(latex: string, displayMode: boolean): string | null {
  if (latex.length > MAX_LATEX_LENGTH || !latex.trim()) {
    return null;
  }

  try {
    return renderToString(latex, {
      displayMode,
      output: "htmlAndMathml",
      trust: false,
      strict: "error",
      throwOnError: true,
      errorColor: "currentColor",
      maxExpand: 200,
      maxSize: 20,
    });
  } catch {
    return null;
  }
}
