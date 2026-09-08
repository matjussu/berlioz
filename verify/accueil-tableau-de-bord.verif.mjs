// TABLEAU DE BORD DE L'ACCUEIL - vecteur structurel + interactions.
//
// Lot 1 (socle visuel) : le bandeau se monte au-dessus du registre, horloge +
// blocs Aujourd'hui / Notes / Emails. Lot 2 : le bloc Notes est FONCTIONNEL et
// PERSISTANT - ce vecteur exerce l'ajout par le formulaire, la coche et la
// suppression, et verifie le compteur reel. La persistance elle-meme (survie au
// redemarrage) et sa falsification sont couvertes cote moteur par
// sidecar/test-notes.mjs + test-falsification.mjs (cas NOTES-PERSIST /
// NOTES-ECRAN-DISQUE) : ici on prouve que l'ECRAN cable les bons verbes.
//
// SERVICE : dev-bridge isole (pont-de-test), JAMAIS 8790. L'accueil n'est monte
// qu'avec un agent (RosterWindow gate sur order.length > 0) : cree par le VERBE
// du produit. L'horloge est epinglee (roster:horloge-epinglee) pour une capture
// reproductible. Le workspace est neuf -> le bloc Notes part vide.
//
// Usage : node verify/accueil-tableau-de-bord.verif.mjs   (zero quota)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  startPreview,
  launchPage,
  makeCheck,
  gotoWithRetry,
  settle,
} from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const CAPTURES = path.resolve("verify/captures");
fs.mkdirSync(CAPTURES, { recursive: true });

const PIN = new Date(2026, 8, 8, 8, 40, 0).getTime(); // 8 sept 2026 08:40 local

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-tdb-"));
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: ENFANT },
});

const TDB = '[data-surface="tableau-de-bord"]';
const texteTdb = () =>
  s.page.evaluate((sel) => document.querySelector(sel)?.textContent ?? "", TDB);

let s;
try {
  await pont.rpc("agent.create", { slug: "claudette", name: "Claudette", description: "dev" });
  await pont.rpc("agent.create", { slug: "cm", name: "ReadKode-CM", description: "marketing" });
  await pont.rpc("agent.create", { slug: "vera", name: "Vera", description: "veille X" });

  const srv = await startPreview({ command: pont.viteCommand() });
  s = await launchPage({
    device: "desktop",
    initStorage: { "roster:horloge-epinglee": String(PIN) },
  });
  try {
    await s.page.setViewportSize({ width: 1440, height: 900 });
    await gotoWithRetry(
      s.page,
      srv.baseUrl,
      () => document.querySelector('[data-surface="tableau-de-bord"]') !== null,
    );
    await settle(s.page, { extraMs: 400 });

    const tdb = s.page.locator(TDB);

    // ---- STRUCTURE (lot 1) ------------------------------------------------
    const f = await s.page.evaluate((sel) => {
      const sec = document.querySelector(sel);
      const registre = document.querySelector('[data-surface="accueil"]');
      const horloge = sec?.querySelector("[data-horloge]");
      const t = sec ? sec.textContent || "" : "";
      const bandeauTop = sec?.getBoundingClientRect().top ?? null;
      const premierAgent = document
        .querySelector('[data-surface="accueil"] button [class*="uppercase"]')
        ?.closest("button");
      const agentTop = premierAgent?.getBoundingClientRect().top ?? null;
      return {
        present: !!sec,
        dansAccueil: !!(sec && registre && registre.contains(sec)),
        horloge: horloge ? horloge.textContent.trim() : null,
        bandeauTop,
        agentTop,
        texte: t,
        nonLus: sec ? sec.querySelectorAll('[aria-label="Non lu"]').length : 0,
        champAjout: !!sec?.querySelector('input[placeholder="Intitulé…"]'),
        evenementInerte: /\(lot 3\)/.test(t),
      };
    }, TDB);
    const a = (re) => re.test(f.texte);

    check(f.present && f.dansAccueil, "le bandeau est monte DANS l'accueil");
    check(
      f.bandeauTop != null && f.agentTop != null && f.bandeauTop < f.agentTop,
      `au-dessus du registre (bandeau ${Math.round(f.bandeauTop)} < agent ${Math.round(f.agentTop)})`,
    );
    check(f.horloge === "08:40", `horloge epinglee (${f.horloge})`);
    check(/MARDI 08\.09\.2026/i.test(f.texte), "date longue rendue");
    check(/PARIS · UTC[+-]\d/i.test(f.texte), "fuseau rendu");
    check(a(/RDV - point alternance/i) && a(/Kiné/i) && a(/Resto - Ella/i), "les 3 evenements du jour");
    check(a(/VISIO/) && a(/CABINET/) && a(/PERSO/), "les 3 categories");
    check(/2 non lus/i.test(f.texte) && f.nonLus === 2, "emails : 2 non lus + 2 pastilles");
    check(f.champAjout, "notes : le champ d'ajout est present");
    check(f.evenementInerte, "notes : le mode Evenement est signale inerte (lot 3)");

    // ---- NOTES FONCTIONNELLES (lot 2) -------------------------------------
    const compteur = (txt) => /Notes · (\d+)/.exec(txt)?.[1] ?? null;

    // Etat initial : workspace neuf -> vide.
    let txt = await texteTdb();
    check(compteur(txt) === "0" && /Aucune note/.test(txt), "notes : etat initial vide (Notes · 0)");

    // Ajout par le formulaire (champ + bouton Ajouter).
    await tdb.locator("input").fill("Acheter du pain");
    await tdb.getByRole("button", { name: "Ajouter" }).click();
    await s.page.waitForFunction(
      (sel) => (document.querySelector(sel)?.textContent || "").includes("Acheter du pain"),
      TDB,
      { timeout: 10000 },
    );
    txt = await texteTdb();
    check(compteur(txt) === "1", "notes : ajout via le formulaire -> Notes · 1");

    // 2e ajout par la touche Entree.
    await tdb.locator("input").fill("Repondre a Ella");
    await tdb.locator("input").press("Enter");
    await s.page.waitForFunction(
      (sel) => /Notes · 2/.test(document.querySelector(sel)?.textContent || ""),
      TDB,
      { timeout: 10000 },
    );
    check(true, "notes : 2e ajout via Entree -> Notes · 2");

    // Coche la 1re note.
    await tdb.getByRole("checkbox", { name: /Acheter du pain/ }).click();
    await s.page.waitForFunction(
      (sel) => document.querySelector(`${sel} [role="checkbox"][aria-checked="true"]`) !== null,
      TDB,
      { timeout: 10000 },
    );
    check(true, "notes : coche -> l'etat fait est reflete (aria-checked)");

    // Capture avec 2 notes (1 cochee) pour l'oracle + reference.
    await settle(s.page, { extraMs: 200 });
    await s.page.screenshot({ path: path.join(CAPTURES, "accueil-tableau-de-bord.png"), fullPage: false });
    await tdb.screenshot({ path: path.join(CAPTURES, "accueil-tableau-de-bord-bandeau.png") });

    // Suppression de la 2e note.
    await tdb.getByRole("button", { name: /Supprimer : Repondre a Ella/ }).click();
    await s.page.waitForFunction(
      (sel) => /Notes · 1/.test(document.querySelector(sel)?.textContent || ""),
      TDB,
      { timeout: 10000 },
    );
    txt = await texteTdb();
    check(compteur(txt) === "1" && !/Repondre a Ella/.test(txt), "notes : suppression -> Notes · 1, la note retiree n'est plus la");

    check(s.consoleErrors.length === 0, `0 erreur console (${s.consoleErrors.length})`);
    if (s.consoleErrors.length) console.log("     console:", s.consoleErrors.slice(0, 5));
  } finally {
    await s.close();
    srv.stop();
  }
} finally {
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
