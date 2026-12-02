import test from "node:test";
import { exerciseEditorialFlow } from "./fixtures/editorial-flow.mjs";

test("CLI resumes PDF extraction and prepares private normalization, preview and blind review", {
  skip: process.env.ENSINAMATH_REQUIRE_PDF !== "1" && "Requer o extrator Docker",
}, () => exerciseEditorialFlow());
