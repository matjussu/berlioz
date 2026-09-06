// GARDE DE FIDELITE (lot 2b) - falsif regle 9 hermetique. Temoin POSITIF : sur un
// vrai fence-in-list, la garde rougit (perte detectee). Controle NEGATIF : sur un
// doc propre, elle se tait. Config d'EDITION exacte (list-classic, comme le lecteur).
// node --test src/lib/fidelite-md.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createSlateEditor } from "platejs";
import { MarkdownPlugin } from "@platejs/markdown";
import remarkGfm from "remark-gfm";
import { BaseBasicBlocksPlugin, BaseBasicMarksPlugin } from "@platejs/basic-nodes";
import { BaseTablePlugin, BaseTableRowPlugin, BaseTableCellPlugin, BaseTableCellHeaderPlugin } from "@platejs/table";
import { BaseLinkPlugin } from "@platejs/link";
import { BaseCodeBlockPlugin, BaseCodeLinePlugin } from "@platejs/code-block";
import { BaseBulletedListPlugin, BaseNumberedListPlugin, BaseListItemPlugin, BaseListItemContentPlugin } from "@platejs/list-classic";
import { perteAuRoundTrip } from "./fidelite-md.mjs";

const plugins = () => [
  BaseBasicBlocksPlugin, BaseBasicMarksPlugin,
  BaseTablePlugin, BaseTableRowPlugin, BaseTableCellPlugin, BaseTableCellHeaderPlugin,
  BaseLinkPlugin, BaseBulletedListPlugin, BaseNumberedListPlugin, BaseListItemPlugin, BaseListItemContentPlugin,
  BaseCodeBlockPlugin, BaseCodeLinePlugin,
  MarkdownPlugin.configure({ options: { remarkPlugins: [remarkGfm] } }),
];
const deser = (md) => {
  const e = createSlateEditor({ plugins: plugins() });
  return { e, v: e.getApi(MarkdownPlugin).markdown.deserialize(md) };
};

test("controle negatif : doc propre (titres, marques, lien, liste, tableau) -> aucune perte", () => {
  const { e, v } = deser(
    "# Titre\n\nUn **gras**, un *italique*, un [lien](https://x.y) et du `code`.\n\n- a\n- b\n\n| A | B |\n|---|---|\n| 1 | 2 |\n"
  );
  assert.equal(perteAuRoundTrip(e, v), false, "un doc propre ne doit PAS declencher la garde");
});

test("temoin positif : fence de code DANS un item de liste -> perte detectee", () => {
  const { e, v } = deser("1. Item avec un fence indente :\n   ```\n   CONTENU_PERDU_MIAGE\n   ```\n2. Suivant\n");
  assert.equal(perteAuRoundTrip(e, v), true, "un fence-in-list DOIT declencher la garde (contenu perdu au round-trip)");
});

test("controle negatif : paragraphe indente sous une liste (survit) -> aucune perte", () => {
  const { e, v } = deser("1. Premier item\n\n   Un paragraphe indente qui survit au round-trip.\n\n2. Second\n");
  assert.equal(perteAuRoundTrip(e, v), false, "un simple paragraphe sous liste round-trip sans perte");
});
