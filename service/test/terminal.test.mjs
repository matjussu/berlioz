// Un programme en plein ecran, comme Claude Code : un decor dessine une fois, puis seulement ce qui change.
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";
import xterm from "@xterm/headless";
import { saisieFinitPar, saisieLibre } from "../src/harnais/claude-code.mjs";
import { ouvrirTerminal } from "../src/terminal.mjs";
import { attendre } from "./faux.mjs";

const lances = [];
afterEach(() => { for (const t of lances.splice(0)) t.tuer("SIGKILL"); });
const lancer = (code) => lances[lances.push(ouvrirTerminal({ programme: process.execPath, args: ["-e", code], dossier: "/", env: { PATH: process.env.PATH }, colonnes: 60, lignes: 8 })) - 1];
const ecranDe = async (texte) => {
  const t = new xterm.Terminal({ cols: 60, rows: 8, allowProposedApi: true });
  await new Promise((ok) => t.write(texte, ok));
  const b = t.buffer.active;
  const cellule = (x, y) => b.getLine(b.baseY + y).getCell(x);
  return { lignes: Array.from({ length: 8 }, (_, y) => b.getLine(b.baseY + y).translateToString(true)), type: b.type, souris: t.modes.mouseTrackingMode, curseur: [b.cursorX, b.cursorY], cellule };
};
const DECOR = "\\x1b[?1049h\\x1b[?1003h\\x1b[?1006h\\x1b[2J\\x1b[H\\x1b[1;38;2;255;74;0mLE DECOR\\x1b[0m\\x1b[7;1H─ é 日本 ─";
const programme = (tours, fin) => `const e = (s) => process.stdout.write(s); e("${DECOR}");
for (let i = 1; i <= ${tours}; i++) e("\\x1b[3;1H\\x1b[2Ktour " + i + " ".repeat(40));
e("\\x1b[4;1HPRET\\x1b[7;3H"); process.stdin.once("data", () => { ${fin} });`;
const pret = (t) => attendre(() => t.ecran().lignes[3].texte === "PRET", 15_000);

test("plein ecran : apres la coupe du tampon, une fenetre retrouve l'ecran entier, la souris et le curseur", async () => {
  const t = lancer(programme(12_000, "process.exit()"));
  await pret(t);
  const e = await ecranDe(t.tampon());
  assert.deepEqual(e.lignes, ["LE DECOR", "", "tour 12000".padEnd(e.lignes[2].length), "PRET", "", "", "─ é 日本 ─", ""]);
  assert.deepEqual([e.type, e.souris, e.curseur], ["alternate", "any", [2, 6]]);
  assert.ok(e.cellule(0, 0).isBold() && e.cellule(0, 0).getFgColor() === 0xff4a00);
  t.tuer("SIGKILL");
  await t.fin;
});

test("plein ecran : un agent eteint garde sa derniere page, sans prendre la souris", async () => {
  for (const fin of ["e('\\x1b[?1003l\\x1b[?1049l\\r\\nResume this session with:\\r\\n'); process.exit()", "process.kill(process.pid, 'SIGKILL')"]) {
    const t = lancer(programme(3, fin));
    await pret(t);
    assert.match(t.page(), /LE DECOR/);
    t.frapper("\r");
    await t.fin;
    const e = await ecranDe(t.tampon());
    assert.deepEqual([e.lignes[0], e.lignes[3], e.type, e.souris], ["LE DECOR", "PRET", "normal", "none"], fin);
  }
});

test("affichage classique : le tampon reste brut, meme apres un editeur ouvert en plein ecran", async () => {
  const t = lancer(`process.stdout.write("${DECOR}\\x1b[?1003l\\x1b[?1049l" + "la suite\\r\\n".repeat(400) + "\\x1b[?25h")`);
  await t.fin;
  assert.equal(t.page(), null);
  assert.ok(t.tampon().includes("LE DECOR") && t.tampon().includes("la suite"));
});

test("saisie : la mascotte reste dehors, meme derriere des signes larges ou composes", async () => {
  for (const [texte, libre] of [["", true], ["日本語日本語日本語", false], ["e\u0301te\u0301 fini", false], ["fini 🎻🎻🎻", false]]) {
    const filet = "─".repeat(40);
    const t = lancer(`process.stdout.write(${JSON.stringify(`${filet}\r\n❯ ${texte}\x1b[2;44H/(oo)\r\n${filet}\x1b[2;44H\x1b[2;${libre ? 3 : 20}H`)}); setTimeout(() => {}, 1e5)`);
    await attendre(() => t.ecran().lignes[2].texte, 15_000);
    assert.equal(saisieLibre(t.ecran()), libre, texte);
    if (texte) assert.ok(saisieFinitPar(t.ecran(), texte), texte);
  }
});
