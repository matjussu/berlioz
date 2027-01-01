import test from "node:test";
import assert from "node:assert/strict";
import { morceaux } from "./prose.ts";

const fixes = (t) => morceaux(t).filter((m) => m.fixe).map((m) => m.texte);

test("un tableau et un bloc de code restent en chasse fixe, le reste non", () => {
  const t = "# Shop\n\nRun it:\n```sh\npnpm dev\n\n# not a title\n```\nThen open it.\n\n| a | b |\n|---|---|\n- a list\n    - inside it\n    code();\nend";
  assert.deepEqual(fixes(t), ["```sh\npnpm dev\n\n# not a title\n```\n", "| a | b |\n|---|---|\n", "    code();\n"]);
});

test("aucun caractère ne se perd, même sans fin de ligne ou avec une clôture oubliée", () => {
  for (const t of ["", "a", "a\n", "\n\n", "```\nx", "~~~\n```\n~~~\nfin", "a\r\nb"]) assert.equal(morceaux(t).map((m) => m.texte).join(""), t);
  assert.deepEqual(fixes("~~~\n```\n~~~\nfin"), ["~~~\n```\n~~~\n"]);
});
