import assert from "node:assert/strict";
import test from "node:test";
import { renderMath } from "../src/components/math/render-math.ts";
import { splitMathText } from "../src/components/math/split-math-text.ts";

test("preserves paragraphs, special characters and currency around multiple expressions", () => {
  assert.deepEqual(
    splitMathText("Total: R$ 12,50 & taxa.\n\n  Se \\(x^2\\), então \\(x>0\\)."),
    [
      { kind: "text", value: "Total: R$ 12,50 & taxa.\n\n  Se " },
      { kind: "math", value: "x^2" },
      { kind: "text", value: ", então " },
      { kind: "math", value: "x>0" },
      { kind: "text", value: "." },
    ],
  );
  assert.deepEqual(splitMathText("$x$ e $$y$$"), [
    { kind: "text", value: "$x$ e $$y$$" },
  ]);
});

test("keeps empty, escaped and incomplete delimiters as text and recovers later pairs", () => {
  const prefix = "\\) \\\\(literal\\\\) \\(\\) \\(sem fim; ";
  const suffix = " \\(aberto";
  assert.deepEqual(splitMathText(prefix + "\\(a\\)\\(b\\)" + suffix), [
    { kind: "text", value: prefix },
    { kind: "math", value: "a" },
    { kind: "math", value: "b" },
    { kind: "text", value: suffix },
  ]);
});

const formulas = [
  "\\frac{1}{2}",
  "\\frac{1+\\frac{1}{2}}{3}",
  "x^2 + \\sqrt[3]{8}",
  "3x+1=7",
  "x^2 \\ge 4",
  "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}",
  "\\log_2 8=3",
  "a_n=a_1+(n-1)r",
  "a_n=a_1q^{n-1}",
  "\\sin^2\\theta+\\cos^2\\theta=1",
  "A\\cup B\\subseteq\\mathbb R",
];

test("renders authorial examples in inline and display modes with MathML", () => {
  for (const latex of formulas) {
    const inline = renderMath(latex, false);
    const display = renderMath(latex, true);
    assert.match(inline, /<math\b/);
    assert.match(inline, /class="katex-html" aria-hidden="true"/);
    assert.doesNotMatch(inline, /class="katex-display"/);
    assert.match(display, /<math\b[^>]*display="block"/);
    assert.match(display, /class="katex-display"/);
  }
});

test("rejects invalid, oversized and recursive expressions and isolates macros", () => {
  assert.equal(renderMath("\\frac{1}{", false), null);
  assert.equal(renderMath("x".repeat(2_001), false), null);
  assert.equal(renderMath("\\def\\loop{\\loop}\\loop", false), null);
  assert.doesNotMatch(renderMath("\\rule{500em}{1em}", false), /width:500em/);
  assert.match(renderMath("\\gdef\\ensinamath{1}\\ensinamath", false), /<mn>1<\/mn>/);
  assert.equal(renderMath("\\ensinamath", false), null);
});

test("prevents active links, external images and arbitrary HTML", () => {
  for (const latex of [
    "\\href{https://example.invalid}{x}",
    "\\url{https://example.invalid}",
    "\\includegraphics{https://example.invalid/image.png}",
    "\\htmlClass{external}{x}",
    "\\htmlId{external}{x}",
    "\\htmlStyle{color:red}{x}",
    "\\htmlData{key=value}{x}",
    "\\text{<img src=x>}",
  ]) {
    assert.doesNotMatch(
      renderMath(latex, false) ?? "",
      /<a\b|<img\b|<script\b|\s(?:src|href|data-key)="|\s(?:id|class)="external"|\sstyle="[^"]*\bcolor:\s*red\b/i,
    );
  }
  assert.match(renderMath("\\text{<b>texto</b>}", false), /&lt;b&gt;texto&lt;\/b&gt;/);
});
