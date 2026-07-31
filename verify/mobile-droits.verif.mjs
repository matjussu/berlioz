// Vecteur DROITS COMPLETS DU TELEPHONE (lot 1 du 31/07).
//
// Demande de Matteo, vocal de 14h05 : "il faut que j'aie tous les droits pour
// mon telephone, en tout cas tous les droits qui me sont importants".
//
// LE DEFAUT QU'IL FERME : les routes existaient et la page ne les offrait pas.
// `deciderApprobation` et `reglerConfortAgent` sont branches cote serveur
// depuis le 22/07 ; la coquille ne portait que deux gestes, eteindre et
// rallumer. C'est la CAPACITE SANS GESTE, fermee cote bureau le 24/07 et
// reapparue cote mobile. Le commentaire de la page annoncait d'ailleurs un
// perimetre plus large que ce qu'elle servait.
//
// ET SA MOITIE SYMETRIQUE, qui compte autant : un bouton "Approuver" sur un
// ecran qui ne liste pas les demandes serait un GESTE SANS OBJET. Ce vecteur
// exige donc les deux bouts - que la demande soit VISIBLE, et que le geste
// l'atteigne.
//
// CE QU'IL MESURE, ET CE QU'IL NE MESURE PAS. Le serveur mobile est un
// TRANSPORT : il appelle les memes verbes que le bureau, il n'en reimplemente
// aucun. Les garanties de l'approbation (P5/P7 : seul un approbateur declare
// decide) sont celles du hub et sont prouvees chez lui. Ici on prouve que
// l'ecran montre l'objet, que le geste part avec la bonne charge, et qu'un
// refus du moteur se VOIT. La demande en attente, elle, est posee par le VRAI
// hub - pas par un queue.json ecrit a la main, qui ferait tester au vecteur sa
// propre idee du format.
//
// Usage : node verify/mobile-droits.verif.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { launchPage, makeCheck, freePort } from "/home/matteo_linux/projets/.claude/verify-kit/harness.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { check, done } = makeCheck();

const { creerServeurMobile } = await import(path.join(RACINE, "sidecar/src/mobile/server.mjs"));
const { ensureProject, listProjects } = await import(path.join(RACINE, "sidecar/src/projects/model.mjs"));
const { buildDigest, toutesLesApprobations } = await import(path.join(RACINE, "sidecar/src/projects/aggregate.mjs"));
const { ouvrirAppairage, appairer, listerAppareils, accorderAgir } = await import(
  path.join(RACINE, "sidecar/src/mobile/pairing.mjs")
);
const { ApprovalHub } = await import(path.join(RACINE, "sidecar/src/approval/hub.mjs"));
const { EFFORTS } = await import(path.join(RACINE, "sidecar/src/efforts.mjs"));
const { STATUS } = await import(path.join(RACINE, "src/lib/status-agent.mjs"));

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-droits-"));
ensureProject(WS, "atelier", { name: "Atelier" });
fs.mkdirSync(path.join(WS, "agents", "forge"), { recursive: true });

// ---- LA DEMANDE EN ATTENTE, POSEE PAR LE VRAI HUB ----
const hub = new ApprovalHub({
  dir: path.join(WS, "services", "hub"),
  workspaceDir: WS,
  bus: null,
  publishInternal: () => {},
  emit: () => {},
});
const demande = hub.request({
  agent: "forge",
  tool: "Bash",
  target: "rm -rf build/",
  action_kind: "destructive",
  title: "Effacer le dossier build",
  context: {},
  cwd: RACINE,
  risk: "eleve",
});
const APPROVAL_ID = demande.approval_id;

const AGENTS = [
  { slug: "forge", name: "Forge", status: STATUS.IDLE, color: "#131316", model: "claude-sonnet-5", effort: "medium" },
];

// Journal des appels REELS au moteur.
const appels = [];
let refuserDecision = false;
let mesureModelesCassee = false;

function monter() {
  return creerServeurMobile({
    workspaceDir: WS,
    listerProjets: () => listProjects(WS),
    digest: (slug) => buildDigest(WS, slug, { withGit: false }),
    etatAgents: () => AGENTS,
    listerOrdres: () => [],
    // La source des approbations, cablee comme en production.
    listerApprobations: () => toutesLesApprobations(WS),
    listerConfort: async () =>
      mesureModelesCassee
        ? { mesure: false, erreur: "mesure indisponible (levier de vecteur)", modeles: [], efforts: EFFORTS }
        : {
            mesure: true,
            mesure_a: "2026-07-31T12:00:00.000Z",
            modeles: [
              { id: "claude-sonnet-5", alias: "sonnet", display_name: "Sonnet 5", description: null },
              { id: "claude-opus-5", alias: "opus", display_name: "Opus 5", description: null },
            ],
            efforts: EFFORTS,
            champs: ["name", "description", "color", "model", "effort"],
          },
    reglerConfortAgent: (slug, champs) => {
      appels.push(["confort", slug, champs]);
      return { slug, retenus: champs, refuses: [] };
    },
    deciderApprobation: ({ approval_id, decision }) => {
      if (refuserDecision) throw new Error("le hub refuse : la fenetre a expire");
      appels.push(["approbation", approval_id, decision]);
      return { approval_id, decision, ok: true };
    },
    eteindreAgent: (slug) => {
      appels.push(["eteindre", slug]);
      return { slug };
    },
    rallumerAgent: (slug) => {
      appels.push(["rallumer", slug]);
      return { slug };
    },
    sentinelleUrl: null,
  });
}

const port = await freePort(4671);
const srv = monter();
let s = null;
try {
  await new Promise((r) => srv.listen(port, "127.0.0.1", r));
  const BASE = `http://127.0.0.1:${port}`;

  const { code } = ouvrirAppairage(WS);
  const app = appairer(WS, { code, appareil: { nom: "telephone de vecteur" } });
  accorderAgir(WS, listerAppareils(WS)[0].id, { permanent: true });
  check(Boolean(APPROVAL_ID), `D0: le hub reel a pose une demande en attente (${APPROVAL_ID})`);

  // ---------- D1 : LE VOCABULAIRE VIENT DU SERVEUR ----------
  const voc = await (
    await fetch(`${BASE}/api/confort`, { headers: { "x-roster-appareil": app.jeton } })
  ).json();
  check(voc.mesure === true && voc.modeles.length >= 2, `D1: /api/confort rend des modeles MESURES (${voc.modeles.length})`);
  check(
    Array.isArray(voc.efforts) && voc.efforts.join(",") === EFFORTS.join(","),
    `D1: et les efforts viennent de la source unique, pas d'une copie (${voc.efforts?.join(",")})`
  );
  const sansJeton = await fetch(`${BASE}/api/confort`);
  check(sansJeton.status === 401, `D1: la route reste gardee (sans jeton -> ${sansJeton.status})`);

  s = await launchPage({ device: "mobile", initStorage: { roster_jeton: app.jeton } });
  await s.page.goto(BASE, { waitUntil: "networkidle" });

  // ================= APPROBATION : L'OBJET, PUIS LE GESTE =================
  // L'objet est sur l'ACCUEIL, et c'est le coeur du lot : l'agent "forge" n'a
  // aucun ordre, donc sa demande est NON CLASSEE. Rangee sous un projet, elle
  // serait invisible - c'est le cas courant quand on allume un agent depuis le
  // telephone.
  const objetVisible = await s.page
    .waitForFunction(() => /Effacer le dossier build/.test(document.body.innerText), { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(objetVisible, "D2: la demande en attente est VISIBLE sur le telephone (le geste a un objet)");
  const ecran = await s.page.evaluate(() => document.body.innerText);
  check(
    !/à décider sur le bureau/i.test(ecran),
    "D2: l'ecran ne renvoie plus vers une surface qui peut ne pas exister"
  );
  check(/risque eleve/i.test(ecran), "D2: et il porte le risque, qui est ce qui fait decider");

  const boutons = await s.page.evaluate(() =>
    [...document.querySelectorAll("[data-approbation]")].map((b) => b.textContent.trim())
  );
  check(
    boutons.includes("Approuver") && boutons.includes("Refuser"),
    `D3: les deux decisions sont offertes (${boutons.join(", ")})`
  );

  // Premier appui : rien ne part. Une decision ne se defait pas.
  appels.length = 0;
  await s.page.click(`[data-approbation][data-decision="approve"]`);
  await s.page.waitForTimeout(800);
  check(appels.length === 0, `D3: le PREMIER appui n'envoie rien (${JSON.stringify(appels)})`);
  const arme = await s.page.evaluate(
    () => document.querySelector('[data-approbation][data-decision="approve"]')?.textContent ?? ""
  );
  check(/confirmer/i.test(arme), `D3: il arme une confirmation ("${arme}")`);
  await s.page.screenshot({ path: "verify/captures/mobile-b-approbation.png" });

  // ---------- D4 : LE REFUS DU MOTEUR SE VOIT ----------
  refuserDecision = true;
  await s.page.click(`[data-approbation][data-decision="approve"]`);
  const refusVu = await s.page
    .waitForFunction(() => /fenetre a expire/i.test(document.body.innerText), { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(refusVu, "D4: un refus du moteur s'affiche - l'ecran n'affirme pas une decision qu'il n'a pas obtenue");
  refuserDecision = false;

  // ---------- D5 : le geste ABOUTIT, avec la bonne charge ----------
  appels.length = 0;
  await s.page.click(`[data-approbation][data-decision="approve"]`);
  await s.page.waitForTimeout(500);
  await s.page.click(`[data-approbation][data-decision="approve"]`);
  let t0 = Date.now();
  while (!appels.length && Date.now() - t0 < 10_000) await s.page.waitForTimeout(100);
  check(
    appels.some(([g, id, d]) => g === "approbation" && id === APPROVAL_ID && d === "approve"),
    `D5: la decision part avec le bon approval_id et la bonne valeur (${JSON.stringify(appels)})`
  );

  // ===================== CONFORT : MODELE ET EFFORT =======================
  await s.page.click("#ouvrir-agents");
  await s.page.waitForFunction(() => document.querySelector("[data-regler]") !== null, { timeout: 15_000 });
  await s.page.click("[data-regler]");
  const selecteurs = await s.page
    .waitForFunction(() => document.querySelectorAll(".reglage__select").length === 2, { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(selecteurs, "D6: le reglage offre DEUX selecteurs (modele et effort)");

  const options = await s.page.evaluate(() => ({
    modeles: [...document.querySelectorAll('.reglage__select[name="model"] option')].map((o) => o.value),
    efforts: [...document.querySelectorAll('.reglage__select[name="effort"] option')].map((o) => o.value),
  }));
  check(
    options.modeles.includes("claude-opus-5"),
    `D6: les modeles proposes viennent de la MESURE du serveur (${options.modeles.join(", ")})`
  );
  check(
    EFFORTS.every((e) => options.efforts.includes(e)),
    `D6: et les cinq efforts de la source unique sont la (${options.efforts.join(", ")})`
  );
  await s.page.screenshot({ path: "verify/captures/mobile-b-reglage.png" });

  // ---------- D7 : appliquer n'envoie QUE ce qui a ete choisi ----------
  appels.length = 0;
  await s.page.selectOption('.reglage__select[name="model"]', "claude-opus-5");
  await s.page.click("[data-appliquer]");
  t0 = Date.now();
  while (!appels.length && Date.now() - t0 < 10_000) await s.page.waitForTimeout(100);
  const appel = appels.find(([g]) => g === "confort");
  check(Boolean(appel), `D7: le reglage atteint le moteur (${JSON.stringify(appels)})`);
  check(
    appel && appel[2]?.model === "claude-opus-5" && !("effort" in (appel[2] ?? {})),
    `D7: et il n'envoie QUE le champ choisi - un champ "inchange" n'est pas transmis (${JSON.stringify(appel?.[2])})`
  );

  // ---------- D8 : une mesure ratee ne devient pas un choix invente ----------
  mesureModelesCassee = true;
  // Le "Appliquer" precedent a declenche un rafraichissement : la ligne a ete
  // reconstruite, donc le panneau est REFERME. Un vecteur qui compterait les
  // clics au lieu de lire l'etat serait faux ici. On ouvre en s'assurant qu'il
  // l'est.
  await s.page.evaluate(() => {
    const z = document.querySelector("[data-reglage]");
    if (z && !z.hidden) document.querySelector("[data-regler]").click();
  });
  await s.page.click("[data-regler]");
  const ditIgnorer = await s.page
    .waitForFunction(() => /n'ont pas pu être mesurés/i.test(document.body.innerText), { timeout: 15_000 })
    .then(() => true)
    .catch(() => false);
  check(ditIgnorer, "D8: mesure ratee -> l'ecran le DIT");
  const apresCasse = await s.page.evaluate(
    () => document.querySelectorAll('.reglage__select[name="model"]').length
  );
  check(
    apresCasse === 0,
    `D8: et il n'offre AUCUN choix de modele plutot qu'une liste vide ou inventee (${apresCasse} selecteur)`
  );
  mesureModelesCassee = false;

  check(
    s.consoleErrors.every((e) => /status of 400/.test(String(e))),
    `Z: pas d'erreur console hors les 400 provoques (${s.consoleErrors.join(" | ") || "aucune"})`
  );
} finally {
  if (s) await s.close();
  await new Promise((r) => srv.close(r));
  fs.rmSync(WS, { recursive: true, force: true });
}

done();
