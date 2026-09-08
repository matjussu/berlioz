// TABLEAU DE BORD DE L'ACCUEIL (ordre 2026-09-08, lot 1) - vecteur structurel.
//
// CE QUE CE VECTEUR GARDE : que le bandeau de tete se monte AU-DESSUS du registre
// des agents, qu'il porte ses trois blocs (Aujourd'hui / Notes / Emails) avec le
// bon decompte, et que l'horloge affiche une heure (ici epinglee pour que la
// capture soit reproductible). Points precis + 0 erreur console ; le RENDU global
// est juge par l'oracle vision sur la capture, pas ici.
//
// SERVICE : dev-bridge isole (pont-de-test), JAMAIS 8790 (BACKLOG 6.17). L'accueil
// n'est monte que si un agent existe (RosterWindow gate sur order.length > 0) :
// on cree donc des agents par le VERBE du produit (agent.create), jamais par une
// arborescence inventee. L'horloge est epinglee via la cle du harnais
// (roster:horloge-epinglee) : maintenant() rend l'instant fige, la capture ne
// bouge plus d'un run a l'autre.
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

// Instant epingle : 8 septembre 2026 08:40 LOCAL (l'heure de la maquette). Fige
// sur la machine du run, donc la capture est reproductible.
const PIN = new Date(2026, 8, 8, 8, 40, 0).getTime();

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-tdb-"));
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: { ROSTER_CHILD_PATH: ENFANT },
});

try {
  // Un registre garni sous le bandeau : cree par le verbe du produit.
  await pont.rpc("agent.create", { slug: "claudette", name: "Claudette", description: "dev" });
  await pont.rpc("agent.create", { slug: "cm", name: "ReadKode-CM", description: "marketing" });
  await pont.rpc("agent.create", { slug: "vera", name: "Vera", description: "veille X" });

  const srv = await startPreview({ command: pont.viteCommand() });
  const s = await launchPage({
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

    const f = await s.page.evaluate(() => {
      const sec = document.querySelector('[data-surface="tableau-de-bord"]');
      const registre = document.querySelector('[data-surface="accueil"]');
      const horloge = sec?.querySelector("[data-horloge]");
      const t = sec ? sec.textContent || "" : "";
      // Position : le bandeau doit etre AU-DESSUS du registre des agents. On
      // compare le haut du bandeau au haut de la premiere ligne d'agent.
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
      };
    });

    const a = (re) => re.test(f.texte);

    check(f.present, "le bandeau [data-surface=tableau-de-bord] est monte");
    check(f.dansAccueil, "il est bien DANS l'accueil (pas une surface flottante)");
    check(
      f.bandeauTop != null && f.agentTop != null && f.bandeauTop < f.agentTop,
      `il est AU-DESSUS du registre des agents (bandeau ${Math.round(f.bandeauTop)} < agent ${Math.round(f.agentTop)})`,
    );
    check(
      /^\d{2}:\d{2}$/.test(f.horloge || "") && f.horloge === "08:40",
      `l'horloge affiche l'heure epinglee (${f.horloge})`,
    );
    check(/MARDI 08\.09\.2026/i.test(f.texte), "la date longue est rendue (MARDI 08.09.2026)");
    check(/PARIS · UTC[+-]\d/i.test(f.texte), "le fuseau est rendu (PARIS · UTC+/-h)");
    // Bloc Aujourd'hui : les trois evenements demo et leurs categories.
    check(a(/RDV - point alternance/i) && a(/Kiné/i) && a(/Resto - Ella/i), "les 3 evenements du jour sont la");
    check(a(/VISIO/) && a(/CABINET/) && a(/PERSO/), "les 3 categories sont la (VISIO/CABINET/PERSO)");
    // Bloc Notes : decompte, todos et formulaire inerte.
    check(/Notes · 2/i.test(f.texte), "le decompte des notes est rendu (Notes · 2)");
    check(a(/Répondre au mail EDF/i) && a(/MàJ du CV - ajouter Berlioz/i), "les 2 notes demo sont la");
    check(f.champAjout, "le champ d'ajout (placeholder Intitulé…) est present");
    // Bloc Emails : decompte, expediteurs, et 2 pastilles NON LU (vermillon).
    check(/2 non lus/i.test(f.texte), "le decompte des non-lus est rendu (2 non lus)");
    check(a(/EDF/) && a(/Dauphine-PSL/) && a(/FFF/), "les 3 emails demo sont la");
    check(f.nonLus === 2, `2 pastilles NON LU (compte = ${f.nonLus})`);

    // Captures pour l'oracle vision + validation Matteo.
    await s.page.screenshot({
      path: path.join(CAPTURES, "accueil-tableau-de-bord.png"),
      fullPage: false,
    });
    const bandeau = s.page.locator('[data-surface="tableau-de-bord"]');
    await bandeau.screenshot({
      path: path.join(CAPTURES, "accueil-tableau-de-bord-bandeau.png"),
    });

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
