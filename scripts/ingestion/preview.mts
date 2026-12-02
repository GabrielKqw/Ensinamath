import { join } from "node:path";
import { renderMath } from "../../src/components/math/render-math.ts";
import { splitMathText } from "../../src/components/math/split-math-text.ts";
import { independentSolution } from "./assistance.mts";
import { readVerifiedAsset, writePrivateFile } from "./batch.mts";
import { ingestKey, parseReviewedItem, record, requireValue, type Block, type Alternative } from "./contracts.mts";
import { checkPreparedReview, directory, findCheckpoint, normalizedItem, optional, previewSolution, readJson,
  type PreparationArea } from "./preparation.mts";

const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = (value: string) => value.replace(/[&<>"']/g, (character) => entities[character]);
const math = (latex: string, display: boolean) => renderMath(latex, display) ?? '<span class="warning">' + escape(latex) + "</span>";
const inline = (value: string) => splitMathText(value).map(({ kind, value }) =>
  kind === "math" ? math(value, false) : escape(value)).join("");

function renderBlocks(blocks: Block[], assets: ReadonlyMap<string, string>) {
  return blocks.map((block) => {
    switch (block.kind) {
      case "text": return "<p>" + inline(block.text) + "</p>";
      case "math": return '<div class="display">' + math(block.latex, true) + "</div>";
      case "table": return '<div class="scroll"><table><thead><tr>' + block.headers.map((cell) =>
        '<th scope="col">' + inline(cell) + "</th>").join("") + "</tr></thead><tbody>" +
        block.rows.map((row) => "<tr>" + row.map((cell) => "<td>" + inline(cell) + "</td>").join("") + "</tr>").join("") +
        "</tbody></table></div>";
      case "image": {
        const source = assets.get(block.assetId);
        return "<figure>" + (source ? '<img src="' + escape(source) + '" alt="' + escape(block.alt) + '">' :
          '<p class="warning">Imagem indisponível · ' + escape(block.alt) + "</p>") +
          (block.caption ? "<figcaption>" + escape(block.caption) + "</figcaption>" : "") + "</figure>";
      }
    }
  }).join("");
}

const labels: Record<string, string> = {
  missing_question: "Início da questão não localizado",
  repeated_question: "Número de questão repetido",
  out_of_scope: "Fragmento fora das páginas autorizadas",
  page_error: "Página indisponível ou com erro de extração",
  column_boundary: "Glifos cortados no limite de coluna",
  figure_review: "Figura ou traço vetorial a conferir no PDF",
  table_review: "Tabela e cabeçalho a conferir no PDF",
  math_review: "Glifos ou estrutura matemática a conferir no PDF",
  answer_boundary: "Possível gabarito na região destinada a questões",
  alternative_order: "Alternativas repetidas ou fora da ordem",
  incomplete: "Enunciado ou alternativas incompletos",
  invalid_content: "Blocos reprovados pela validação V1",
  unassigned_fragment: "Há fragmentos sem questão identificada nas páginas do item",
  solution_review: "Há uma resolução de origem a conferir separadamente",
};

type Preview = {
  attribution: string;
  statement?: Block[];
  alternatives?: Alternative[];
  support?: Block[];
  solution?: Block[];
  solutionLabel?: string;
  images: Map<string, string>;
  warnings: string[];
  fragmentDetails?: string;
  adaptation?: string;
};

export function previewHtml(model: Preview) {
  const { images } = model;
  const options = model.alternatives?.map(({ id, content }) =>
    '<li aria-label="Alternativa ' + escape(id.toUpperCase()) + '">' + renderBlocks(content, images) + "</li>").join("");
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
    '<meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<title>Prévia editorial privada · EnsinaMath</title><style>" +
    "html{color-scheme:light dark;font:1rem/1.6 system-ui}body{margin:0 auto;padding:clamp(1rem,4vw,3rem);max-width:48rem}" +
    "p,pre,td,th{white-space:pre-wrap;overflow-wrap:anywhere}h1,h2{line-height:1.2}section{margin:2rem 0}" +
    ".katex-html{display:none}.display,.scroll,pre{overflow:auto}figure{margin:1rem 0}img{max-width:100%;height:auto}" +
    "table{border-collapse:collapse}th,td{border:1px solid GrayText;padding:.4rem .7rem}ol{list-style:upper-alpha}" +
    ".warning{border-inline-start:3px solid #8a6923;padding-inline-start:.8rem}" +
    "</style></head><body><main><h1>Prévia editorial privada</h1><p>" + escape(model.attribution) + "</p>" +
    (model.adaptation ? "<p>Adaptação · " + escape(model.adaptation) + "</p>" : "") +
    (model.warnings.length ? '<section class="warning"><h2>Avisos de extração e validação</h2><ul>' +
      model.warnings.map((warning) => "<li>" + escape(Object.hasOwn(labels, warning) ? labels[warning] : warning) + "</li>").join("") +
      "</ul></section>" : "") +
    (model.support ? "<section><h2>Apoio</h2>" + renderBlocks(model.support, images) + "</section>" : "") +
    (model.statement ? "<section><h2>Enunciado</h2>" + renderBlocks(model.statement, images) + "</section>" : "") +
    (options ? "<section><h2>Alternativas</h2><ol>" + options + "</ol></section>" : "") +
    (model.solution ? "<section><h2>" + escape(model.solutionLabel ?? "Resolução") + "</h2>" +
      renderBlocks(model.solution, images) + "</section>" : "") +
    (model.fragmentDetails ? "<details><summary>Fragmentos e coordenadas no PDF</summary><pre>" +
      escape(model.fragmentDetails) + "</pre></details>" : "") + "</main></body></html>\n";
}

async function reviewedPreview(area: string, item: ReturnType<typeof parseReviewedItem>) {
  const source = item.source;
  const attribution = source.kind === "authorial" ? [source.author, source.sourceName] :
    [source.author, source.institution, source.examName, source.examYear, source.phase, source.originalReference, source.officialUrl, source.sourceName];
  const images = new Map<string, string>();
  let bytes = 0;
  for (const asset of item.assets) {
    requireValue(asset.width * asset.height <= 16_000_000);
    const image = await readVerifiedAsset(area, asset);
    bytes += image.length;
    requireValue(bytes <= 16 * 1024 * 1024);
    images.set(asset.id, "data:" + asset.mimeType + ";base64," + image.toString("base64"));
  }
  return {
    occurrence: item.occurrence, attribution: attribution.filter(Boolean).join(" · "), statement: item.statement,
    alternatives: item.alternatives, support: item.support?.content, solution: item.solution, images, warnings: [] as string[],
    adaptation: source.kind === "external_adapted" ? source.adaptation.changes : undefined,
  };
}

export async function writePreview(location: PreparationArea, itemId: string) {
  const checkpoint = await findCheckpoint(location, itemId);
  if (checkpoint) requireValue(checkpoint.item.occurrence.retention.kind === "full");
  const folder = await optional(directory(location, "items"));
  const raw = folder && await optional(readJson(join(folder, itemId + ".json")));
  let model: Preview;
  if (raw !== undefined && Object.hasOwn(record(raw), "review")) {
    const item = parseReviewedItem(raw);
    if (checkpoint) {
      const { occurrence } = checkpoint.item;
      requireValue(ingestKey(item.occurrence) === ingestKey(occurrence));
      await checkPreparedReview(location, itemId, item, checkpoint);
    }
    const reviewed = await reviewedPreview(location.area, item);
    reviewed.warnings.push(...checkpoint?.warnings ?? []);
    model = reviewed;
  } else {
    requireValue(checkpoint);
    let invalidNormalization = false;
    const material = checkpoint.result === "failed" ? undefined :
      await optional(normalizedItem(location, itemId, checkpoint)).catch(() => {
        invalidNormalization = true;
      });
    const candidate = material?.candidate ?? checkpoint.candidate;
    const independent = material ? await independentSolution(location, itemId) : undefined;
    model = { attribution: checkpoint.item.attribution ?? "",
      statement: candidate?.statement, alternatives: candidate?.alternatives, support: candidate?.support,
      solution: independent ?? previewSolution(checkpoint.solution),
      solutionLabel: independent ? "Resolução independente · revisão humana pendente" : "Resolução presente na fonte",
      images: material?.images ?? new Map(), warnings: [...checkpoint.warnings],
      fragmentDetails: JSON.stringify(checkpoint.fragments, null, 2),
      adaptation: material?.kind === "adapted" ? "Alterações registradas na decisão de normalização." : undefined };
    if (invalidNormalization) model.warnings.push("Decisão de normalização ou recurso inválido");
    if (!model.statement && !model.warnings.length) model.warnings.push("Validação dos blocos pendente");
  }
  const html = previewHtml(model);
  requireValue(Buffer.byteLength(html) <= 32 * 1024 * 1024);
  await writePrivateFile(await directory(location, "preview", true), itemId + ".html", html);
  return [{ itemId, result: "preview_ready" }];
}
