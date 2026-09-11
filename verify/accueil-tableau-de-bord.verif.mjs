// TABLEAU DE BORD DE L'ACCUEIL - vecteur structurel + interactions.
//
// Lot 1 : bandeau + horloge. Lot 2 : notes fonctionnelles. Lot 3 : Agenda Google.
// Lot 4 : Emails (Gmail lecture seule, greffe sur le meme OAuth).
// Ce vecteur tourne SOUS LES SEAMS agenda + gmail (BERLIOZ_AGENDA_FIXTURE +
// BERLIOZ_GMAIL_FIXTURE) : l'etat OAuth est "connected" avec des donnees figees,
// donc on teste en navigateur la LECTURE reelle (bloc Aujourd'hui), la CREATION
// d'event (mode Evenement) et la LECTURE des mails (bloc Emails) sans Google reel.
// L'etat non-connecte (CTA agenda, "Non connecté" cote emails) est garde par la
// baseline visuelle (visual.spec, sans fixture) et par la falsification cote moteur
// (test-agenda A1 + agenda-faux-connecte, test-gmail G1 + gmail-lecture-vide).
// L'OAuth reel (agenda + gmail) est valide a la RECETTE avec Matteo.
//
// Usage : node verify/accueil-tableau-de-bord.verif.mjs   (zero quota, hors reseau)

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
const RACINE = path.resolve(".");
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const CLIENT_FAKE = path.resolve("sidecar/test/agenda-client-fake.json");
// Fixture gmail : LECTURE SEULE, aucune mutation depuis le front -> on pointe
// directement la reference commitee (pas de copie ecrivable comme l'agenda).
const GMAIL_FIXTURE = path.resolve("sidecar/test/gmail-fixture.json");
const CAPTURES = path.resolve("verify/captures");
fs.mkdirSync(CAPTURES, { recursive: true });

const PIN = new Date(2026, 8, 8, 8, 40, 0).getTime(); // 8 sept 2026 08:40 local

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-tdb-"));
// Fixture agenda ECRIVABLE (la creation y ajoute) : copie temp de la reference.
const FIXTURE = path.join(WS, "agenda-fixture.json");
fs.copyFileSync(path.join(RACINE, "sidecar/test/agenda-fixture.json"), FIXTURE);

const pont = await demarrerPontDeTest({
  workspace: WS,
  env: {
    ROSTER_CHILD_PATH: ENFANT,
    BERLIOZ_AGENDA_FIXTURE: FIXTURE,
    BERLIOZ_GMAIL_FIXTURE: GMAIL_FIXTURE,
    BERLIOZ_OAUTH_CLIENT: CLIENT_FAKE,
  },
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
    // Attendre que l'agenda ait resolu son etat (connected via la fixture).
    await s.page.waitForFunction(
      (sel) => /Point equipe/.test(document.querySelector(sel)?.textContent || ""),
      TDB,
      { timeout: 15000 },
    );
    await settle(s.page, { extraMs: 300 });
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
      };
    }, TDB);
    check(f.present && f.dansAccueil, "le bandeau est monte DANS l'accueil");
    check(
      f.bandeauTop != null && f.agentTop != null && f.bandeauTop < f.agentTop,
      `au-dessus du registre (bandeau ${Math.round(f.bandeauTop)} < agent ${Math.round(f.agentTop)})`,
    );
    check(f.horloge === "08:40", `horloge epinglee (${f.horloge})`);
    check(/MARDI 08\.09\.2026/i.test(f.texte), "date longue rendue");
    check(/PARIS · UTC[+-]\d/i.test(f.texte), "fuseau rendu");
    // ---- EMAILS CONNECTE : lecture Gmail reelle (lot 4) -------------------
    // Compte derive du reel (nonLus=2 discrimine gmail-lecture-vide=0 et
    // gmail-faux-charge=1) + les VRAIS expediteurs de la fixture sont a l'ecran.
    check(/2 non lus/i.test(f.texte) && f.nonLus === 2, "emails : 2 non lus + 2 pastilles (derive du reel)");
    check(
      /EDF/.test(f.texte) && /Dauphine-PSL/.test(f.texte) && /FFF/.test(f.texte),
      "emails : les 3 expediteurs de la fixture sont lus (pas fabriques)",
    );
    check(!/Non connecté/.test(f.texte), "emails : etat connecte, PAS de mention non-connecte");

    // ---- AGENDA CONNECTE : lecture (lot 3) --------------------------------
    let txt = await texteTdb();
    check(/Point equipe/.test(txt) && /Dejeuner Ella/.test(txt), "agenda : les 2 events de la fixture sont lus");
    check(/10:00/.test(txt) && /12:30/.test(txt), "agenda : les horaires reels sont affiches");
    check(!/Agenda non connecté/.test(txt), "agenda : etat connecte, PAS de CTA de connexion");

    // ---- NOTES (lot 2) : toujours fonctionnelles -------------------------
    check(/Aucune note/.test(txt), "notes : etat initial vide");
    // UN PAS DE PLUS DEPUIS LE LOT 1a DE LA REFONTE V7 : le composeur est
    // REPLIE derriere "+ Nouvelle tache", comme dans la maquette (l.872-889).
    // Les portes, elles, n'ont pas bouge - memes libelles, memes boutons.
    await tdb.getByRole("button", { name: "+ Nouvelle tâche" }).click();
    await tdb.getByLabel("Intitulé de la note").fill("Repondre au mail EDF");
    await tdb.getByRole("button", { name: "Ajouter" }).click();
    await s.page.waitForFunction(
      (sel) => /Repondre au mail EDF/.test(document.querySelector(sel)?.textContent || ""),
      TDB,
      { timeout: 10000 },
    );
    check(true, "notes : ajout d'une note fonctionne (lot 2 intact)");

    // ---- EVENEMENT (lot 3) : creer un event via le toggle ----------------
    await tdb.getByRole("button", { name: "Événement" }).click();
    await s.page.waitForFunction(
      (sel) => document.querySelector(`${sel} input[type="date"]`) !== null,
      TDB,
      { timeout: 5000 },
    );
    check(true, "evenement : le mode expose date + heure");
    await tdb.getByLabel("Titre de l'événement").fill("Cafe avec Paul");
    await tdb.locator('input[type="date"]').fill("2026-09-08");
    await tdb.locator('input[type="time"]').fill("16:00");
    await tdb.getByRole("button", { name: "Ajouter" }).click();
    await s.page.waitForFunction(
      (sel) => /Cafe avec Paul/.test(document.querySelector(sel)?.textContent || ""),
      TDB,
      { timeout: 10000 },
    );
    txt = await texteTdb();
    check(/Cafe avec Paul/.test(txt) && /16:00/.test(txt), "evenement : l'event cree APPARAIT dans Aujourd'hui (16:00)");

    await settle(s.page, { extraMs: 200 });
    await s.page.screenshot({ path: path.join(CAPTURES, "accueil-tableau-de-bord-agenda.png"), fullPage: false });
    await tdb.screenshot({ path: path.join(CAPTURES, "accueil-tableau-de-bord-agenda-bandeau.png") });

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
