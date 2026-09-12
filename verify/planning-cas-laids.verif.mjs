// LE PLANNING DANS SES CAS LAIDS (refonte V7, lot 3c).
//
// DEUX NATURES D'ASSERTION VIVENT ICI, et il faut les distinguer sous peine de
// croire que ce vecteur protege plus qu'il ne protege :
//
//   A. UNE GARANTIE NEUVE, avec son levier : l'aplat orange de la colonne
//      Bloquee se RETIRE quand elle est vide. Cet aplat dit "quelque chose
//      attend une decision" ; a zero carte il affirmait une alerte pour rien.
//      Defaut introduit au lot 3a, trouve au 3c EN REGARDANT LA CAPTURE - ni la
//      derivation, ni `verify:berlioz`, ni un test pur ne pouvaient le voir.
//
//   B. DES GARDES DE REGRESSION, sans levier et sans modification : le
//      debordement ("vingt livres") et le tableau vide sont DEJA tenus par
//      l'existant (mesure du 12/09 : a 20 cartes la colonne defile, l'en-tete
//      reste visible, la page ne deborde a aucune des deux largeurs). On ne
//      corrige rien ici, on POSE UN GARDE pour que ca le reste. Un garde n'est
//      pas une garantie neuve et n'a pas a etre falsifie : il n'y a pas de
//      propriete nouvelle a casser, seulement un etat de fait a surveiller.
//
// LE VIDE N'EST PAS DECORE, ET C'EST UNE DECISION (Matteo via Jarvis, 12/09).
// Les quatre "Aucune carte" restent : chacune est vraie. On n'ajoute AUCUN
// message de tableau disant "laquelle" des absences c'est - distinguer
// aucun-agent / agents-oisifs / moteur-muet fabriquerait du sens, et le moteur
// muet se dit ailleurs (rideau, states). Meme precedent que la zone Repos
// retiree le 04/09. Ce vecteur VERIFIE donc la retenue, il ne la contourne pas.
//
// DEUX PHASES, DEUX PONTS. Le tableau vide et le tableau charge sont deux
// decors incompatibles dans un meme espace de travail : un ordre pose ne se
// depose pas. On monte donc deux ponts successifs, jamais en parallele - deux
// chromium concurrents sur cette machine, c'est l'OOM.
//
// Usage : node verify/planning-cas-laids.verif.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launchPage, makeCheck, startPreview } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { poserEnveloppe, enveloppe } from "./decor-ordres.mjs";
import { ongletHaut } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");

/** Monte un pont + une preview + une page sur un decor, joue `fn`, et range. */
async function phase({ decor, sabotage = null }, fn) {
  const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-3c-"));
  const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });
  let srv = null;
  let s = null;
  try {
    await decor(WS, (m, p) => pont.rpc(m, p));
    srv = await startPreview({ command: pont.viteCommand() });
    s = await launchPage({
      device: "desktop",
      reducedMotion: "reduce",
      initStorage: sabotage ? { "roster:ui-sabotage": sabotage } : null,
    });
    const erreurs = [];
    s.page.on("console", (m) => m.type() === "error" && erreurs.push(m.text()));
    s.page.on("pageerror", (e) => erreurs.push(String(e)));
    await s.page.setViewportSize({ width: 1440, height: 900 });
    await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
    await s.page.waitForFunction(
      () =>
        document.querySelector('[data-surface="barre-haute"]') !== null &&
        document.querySelector('[data-surface="rideau"]') === null,
      null,
      { timeout: 30_000 },
    );
    await ongletHaut(s.page, "Planning");
    await s.page.waitForFunction(
      () => document.querySelector('[data-surface="planning"]') !== null,
      null,
      { timeout: 20_000 },
    );
    return await fn(s.page, erreurs);
  } finally {
    await s?.close();
    await srv?.stop?.();
    pont.arreter();
  }
}

const agents = (liste) => async (_WS, rpc) => {
  for (const [slug, name] of liste)
    await rpc("agent.create", { slug, name, description: "decor", allowed_tools: ["Read"], claude_md: `# ${name}\n` });
};

/**
 * L'en-tete de la colonne Bloquee, tel qu'il est A L'ECRAN.
 *
 * On lit l'attribut ET la couleur PEINTE. L'attribut seul mesurerait ma propre
 * comptabilite : il dirait "non" pendant qu'un aplat orange resterait affiche
 * si la classe et l'attribut divergeaient un jour. La couleur seule ne dirait
 * pas laquelle des colonnes on regarde. Les deux ensemble disent ce que Matteo
 * voit.
 */
const teteBloquee = (page) =>
  page.evaluate(() => {
    const t = document.querySelector('[data-tete-colonne="Bloquée"]');
    if (!t) return { absente: true };
    const fond = getComputedStyle(t).backgroundColor;
    const [r, g, b] = (fond.match(/\d+/g) ?? []).map(Number);
    return {
      absente: false,
      alerte: t.getAttribute("data-alerte"),
      fond,
      // L'orange V7 est #FF4A00 : tres rouge, tres peu bleu. Le papier est gris
      // clair et quasi neutre. Le predicat porte sur l'ECART des canaux, pas
      // sur une egalite de chaine qui casserait au moindre reglage de teinte.
      fondOrange: r > 200 && g < 120 && b < 80,
      texte: (t.innerText ?? "").replace(/\s+/g, " ").trim(),
    };
  });

const etatTableau = (page, hv) =>
  page.evaluate((h) => {
    const b = document.querySelector('[data-surface="planning"]');
    const cols = [...b.querySelectorAll(":scope > div")];
    return {
      deborde: document.documentElement.scrollWidth > window.innerWidth,
      largeurs: [document.documentElement.scrollWidth, window.innerWidth],
      vides: (b.innerText.match(/Aucune carte/g) ?? []).length,
      colonnes: cols.map((c) => {
        const liste = c.querySelector(".overflow-y-auto");
        const tete = c.querySelector(":scope > [data-tete-colonne]");
        const r = tete?.getBoundingClientRect();
        return {
          titre: tete?.getAttribute("data-tete-colonne") ?? "?",
          cartes: liste ? liste.querySelectorAll(":scope > div > button, :scope > div > div").length : 0,
          defile: liste ? liste.scrollHeight > liste.clientHeight + 1 : null,
          teteVisible: r ? r.top >= 0 && r.bottom <= h : null,
        };
      }),
    };
  }, hv);

// ===========================================================================
// PHASE 1 - TABLEAU VIDE : des agents qui existent, et rien a faire.
// ===========================================================================
{
  const r = await phase(
    { decor: agents([["jarvis", "Jarvis"], ["claudette", "Claudette"]]) },
    async (page, erreurs) => {
      const tete = await teteBloquee(page);
      const t1440 = await etatTableau(page, 900);
      await page.setViewportSize({ width: 1024, height: 700 });
      await page.waitForTimeout(300);
      const t1024 = await etatTableau(page, 700);
      return { tete, t1440, t1024, erreurs };
    },
  );

  check(r.tete.absente === false, "la colonne Bloquee a bien son en-tete");
  // LA GARANTIE NEUVE, dans les deux lectures a la fois.
  check(
    r.tete.alerte === "non",
    `A : a zero carte, l'en-tete Bloquee ne se declare PAS en alerte (data-alerte=${r.tete.alerte})`,
  );
  check(
    r.tete.fondOrange === false,
    `A : a zero carte, l'aplat orange N'EST PAS PEINT (fond mesure = ${r.tete.fond})`,
  );
  // CE QUI RESTE : la colonne ne disparait pas, elle se nomme toujours.
  check(
    /BLOQU/i.test(r.tete.texte),
    `A : le libelle de la colonne reste (c'est son alarme qui s'en va, pas elle) - "${r.tete.texte}"`,
  );
  // LA RETENUE, verifiee : quatre "Aucune carte", et AUCUN message de tableau.
  check(
    r.t1440.vides === 4,
    `retenue : les quatre colonnes disent chacune leur vide (${r.t1440.vides}/4), sans message de tableau ajoute`,
  );
  // GARDES DE REGRESSION sur le vide.
  check(r.t1440.deborde === false, `garde : a 1440, la page ne deborde pas (${r.t1440.largeurs.join(" / ")})`);
  check(r.t1024.deborde === false, `garde : a 1024, la page ne deborde pas (${r.t1024.largeurs.join(" / ")})`);
  check(r.erreurs.length === 0, `0 erreur console (${r.erreurs.length})`);
  if (r.erreurs.length) console.error(r.erreurs);
}

// ===========================================================================
// PHASE 2 - TEMOIN POSITIF : une carte en Bloquee, l'aplat DOIT revenir.
//
// Sans cette phase, "pas d'orange a vide" serait vert sur un ecran qui n'aurait
// plus JAMAIS d'orange - on aurait remplace un mensonge par une cecite.
// ===========================================================================
{
  const ID = "2026-09-12-1200-claudette-bloque";
  const r = await phase(
    {
      decor: async (WS, rpc) => {
        await agents([["jarvis", "Jarvis"], ["claudette", "Claudette"]])(WS, rpc);
        const ts = (m) => new Date(Date.UTC(2026, 8, 12, 12, m)).toISOString();
        poserEnveloppe(WS, enveloppe({ id: "b1", ts: ts(0), from: "jarvis", to: "claudette", type: "order",
          payload: { order_id: ID, title: "Ordre bloque, temoin de l'aplat", project: "berlioz", priority: "normal" } }));
        poserEnveloppe(WS, enveloppe({ id: "b2", ts: ts(1), from: "claudette", to: "jarvis", type: "order-ack",
          payload: { order_id: ID } }));
        poserEnveloppe(WS, enveloppe({ id: "b3", ts: ts(2), from: "claudette", to: "jarvis", type: "order-blocked",
          payload: { order_id: ID, reason: "le merge vise une branche protegee" } }));
      },
    },
    async (page, erreurs) => ({ tete: await teteBloquee(page), etat: await etatTableau(page, 900), erreurs }),
  );

  const bloquee = r.etat.colonnes.find((c) => c.titre === "Bloquée");
  check(
    (bloquee?.cartes ?? 0) > 0,
    `TEMOIN de decor : la colonne Bloquee porte bien une carte (${bloquee?.cartes ?? 0})`,
  );
  check(
    r.tete.alerte === "oui" && r.tete.fondOrange === true,
    `TEMOIN POSITIF : des qu'une carte est bloquee, l'aplat orange REVIENT (data-alerte=${r.tete.alerte}, fond=${r.tete.fond})`,
  );
  check(r.erreurs.length === 0, `0 erreur console (${r.erreurs.length})`);
  if (r.erreurs.length) console.error(r.erreurs);
}

// ===========================================================================
// PHASE 3 - VINGT LIVRES : garde de regression sur le debordement.
// ===========================================================================
{
  const r = await phase(
    {
      decor: async (WS, rpc) => {
        await agents([["jarvis", "Jarvis"], ["charge", "Charge"]])(WS, rpc);
        let n = 0;
        for (let i = 0; i < 20; i++) {
          const id = `2026-09-12-${1300 + i}-charge-livre-${i}`;
          const ts = (m) => new Date(Date.UTC(2026, 8, 12, 13, m)).toISOString();
          poserEnveloppe(WS, enveloppe({ id: `l${++n}`, ts: ts(0), from: "jarvis", to: "charge", type: "order",
            payload: { order_id: id, title: `Livrable numero ${i + 1}, dont l'intitule est volontairement long pour eprouver la carte et sa troncature`, project: "berlioz", priority: "normal" } }));
          poserEnveloppe(WS, enveloppe({ id: `l${++n}`, ts: ts(1), from: "charge", to: "jarvis", type: "order-ack",
            payload: { order_id: id } }));
          poserEnveloppe(WS, enveloppe({ id: `l${++n}`, ts: ts(2), from: "charge", to: "jarvis", type: "order-done",
            payload: { order_id: id, summary: "fait" } }));
        }
      },
    },
    async (page, erreurs) => {
      const a = await etatTableau(page, 900);
      await page.setViewportSize({ width: 1024, height: 700 });
      await page.waitForTimeout(300);
      const b = await etatTableau(page, 700);
      return { a, b, erreurs };
    },
  );

  for (const [nom, etat, h] of [["1440", r.a, 900], ["1024", r.b, 700]]) {
    const livree = etat.colonnes.find((c) => c.titre === "Livrée");
    check(
      (livree?.cartes ?? 0) >= 20,
      `TEMOIN de decor a ${nom} : la colonne Livree porte bien les 20 cartes (${livree?.cartes ?? 0})`,
    );
    check(livree?.defile === true, `garde a ${nom} : la colonne chargee DEFILE au lieu de deborder`);
    check(livree?.teteVisible === true, `garde a ${nom} : l'en-tete de colonne reste visible malgre la charge`);
    check(etat.deborde === false, `garde a ${nom} : la page ne deborde pas en largeur (${etat.largeurs.join(" / ")})`);
  }
  check(r.erreurs.length === 0, `0 erreur console (${r.erreurs.length})`);
  if (r.erreurs.length) console.error(r.erreurs);
}

// ===========================================================================
// PHASE 4 - FALSIFICATION : sous levier, l'aplat reste a vide et A rougit.
// ===========================================================================
{
  const r = await phase(
    { decor: agents([["jarvis", "Jarvis"], ["claudette", "Claudette"]]), sabotage: "bloquee-alerte-a-vide" },
    async (page, erreurs) => ({ tete: await teteBloquee(page), etat: await etatTableau(page, 900), erreurs }),
  );

  check(
    r.etat.vides === 4,
    `TEMOIN : sous levier le tableau est bien vide (${r.etat.vides}/4 colonnes vides) - c'est donc bien l'aplat qu'on mesure`,
  );
  check(
    r.tete.alerte === "oui" && r.tete.fondOrange === true,
    `TEMOIN : sous bloquee-alerte-a-vide, l'aplat orange est peint sur une colonne VIDE - les deux checks A rougissent (data-alerte=${r.tete.alerte}, fond=${r.tete.fond})`,
  );
  check(r.erreurs.length === 0, `page temoin : 0 erreur console (${r.erreurs.length})`);
  if (r.erreurs.length) console.error(r.erreurs);
}

done();
