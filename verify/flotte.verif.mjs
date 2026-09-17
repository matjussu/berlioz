// VECTEUR DE LA FLOTTE - refonte V7, lots 1c et 1d.
//
// CE QU'IL JUGE, avec son temoin :
//  1. LA FORME : une ligne par agent, grille 260 / 1fr / 130, un bouton par
//     ligne qui porte le nom (les portes du registre d'avant) ; un clic ouvre
//     le panneau de l'agent.
//  2. L'ETAT REEL DE CHAQUE LIGNE, un agent de chaque etat dans le decor : en
//     cours (onde), au repos (axe seul), en attente (pouls, "Attend votre
//     accord"), endormi / arrete / erreur, RE-DISTINGUES le 17/09 (data-etat-pause
//     porte l'etat reel, plus le « pause » unifie du 15/09). Temoin : sous
//     `flotte-arret-muet`, l'arrete ET l'endormi sont dessines au repos, et le
//     check doit ROUGIR.
//  3. LE SISMOGRAPHE : les quatre sens du journal a l'ecran, dont le commit en
//     barre orange de 7 x 30 centree sur l'axe (lot 1d) ; la hachure pour une
//     activite non mesuree, jamais une bande vide. Temoin : sous
//     ROSTER_SABOTAGE=activite-commit-comme-ecriture (levier MOTEUR : pose sur
//     ce process, le pont en herite), les deux checks du commit doivent ROUGIR.
//  3bis. L'AXE D'UN AGENT EN COURS VA JUSQU'A SON ONDE (retouches d'accueil du
//     12/09, point 4). Il s'arretait 104 px avant le bord droit alors que l'onde
//     n'en occupe que 32 : il restait une coupure d'environ 70 px de piste vide
//     avant la colonne des jetons, visible sur la capture de Matteo. L'axe est
//     desormais BORNE PAR SA BOITE (propriete `right`) et non par un masque, ce
//     qui rend la mesure possible : `getBoundingClientRect().right` est alors un
//     bord REELLEMENT peint, la ou un masque laisse la boite pleine largeur et
//     ne cache que la peinture - on aurait mesure le CSS au lieu du rendu.
//  4. LES ETATS PAUSE / ARRETE / ERREUR ET LEUR GESTE, RE-DISTINGUES le 17/09 (ordre
//     2026-09-17-1700). Sur la flotte, plus d'heure pour la pause ni l'arret : endormi
//     dit « en pause » (badge colle au nom, barres orange) + Reprendre ; arrete (mesure
//     ou jamais demarre, meme rendu) dit « arrete » (carre plein gris) + Reprendre ; un
//     CRASH garde "Erreur a HH:MM" (hors perimetre, carre plein orange) + Relancer, et
//     JAMAIS « en pause » (crash != pause). Chaque check exige le marqueur de son etat
//     ET l'absence de celui du voisin (controle croise). Pas le mot "actif", jamais
//     "continu" (sans source). Un agent VIVANT sans usage mesure garde le creux des jetons.
//  5. L'ONDE ET LE POULS : animes en mouvement permis, en pause fenetre cachee,
//     coupes sous mouvement reduit.
//  6. LES TRANSITIONS : un agent qu'on arrete se debranche, un agent qu'on
//     relance se rebranche ; rien de tel sous mouvement reduit.
//  7. A 1024 x 700, rien ne deborde.
//
// L'HORLOGE N'EST PAS EPINGLEE : les journaux de la doublure sont horodates a
// l'heure REELLE, au demarrage de chaque agent. Le decor passe par `rpc` avant
// chaque page ; pendant la page, par SA socket (verify/socket-page.mjs : le
// pont est mono-client). L'agent "en cours" l'est grace a BERLIOZ_CHILD_TOUR_MS,
// qui retient la fin de son tour dans la doublure.
//
// L'ENDORMISSEMENT SE POSE AVANT L'OUVERTURE (lot 1d). Au lot 1c, un agent
// endormi avant l'ouverture apparaissait "arrete" : le drapeau ne venait que de
// l'evenement `agent.suspendu`, qu'un client arrive apres ne recoit jamais. Le
// statut le porte desormais (supervisor.mjs, agentStatus) et la fenetre le lit
// dans agent.list. Temoin : sous ROSTER_SABOTAGE=sommeil-non-relu (levier
// MOTEUR), le check de l'etat reel doit ROUGIR sur le dormeur.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startPreview, launchPage, makeCheck } from "../../.claude/verify-kit/harness.mjs";
import { demarrerPontDeTest } from "./pont-de-test.mjs";
import { suivreTrames, parLaPage } from "./socket-page.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const OUT = "verify/captures/flotte";
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith(".png")) fs.rmSync(path.join(OUT, f));

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-flotte-"));
const USAGE = path.join(WS, "usage.json");
fs.writeFileSync(
  USAGE,
  JSON.stringify({
    limits: [
      { kind: "session", group: "session", percent: 68, severity: "normal", resets_at: "2026-09-11T20:10:00.000+00:00", scope: null, is_active: true },
      { kind: "weekly_all", group: "weekly", percent: 24, severity: "normal", resets_at: "2026-09-15T05:59:59.000+00:00", scope: null, is_active: false },
    ],
  }),
);
const pont = await demarrerPontDeTest({
  workspace: WS,
  env: {
    ROSTER_CHILD_PATH: ENFANT,
    BERLIOZ_USAGE_FIXTURE: USAGE,
    BERLIOZ_CHILD_TOUR_MS: "180000",
    BERLIOZ_CHILD_COMMIT: "1",
    // Un agent qui CRASHE (sortie en echec -> health "dead" -> "Erreur", distinct
    // de "En pause") : le marqueur fait sortir la doublure en code 1 (lot D,
    // crash != pause sur la flotte).
    BERLIOZ_CHILD_CRASH_SI: "[plante]",
    // Grace du watchdog du pont : sur un worktree a cache vite froid, la premiere
    // compile depasse les 10 s par defaut et le moteur serait tue avant l'ouverture
    // (meme raison que fil-1a / graphe / reglages-hub).
    ROSTER_WATCHDOG_GRACE_MS: "60000",
  },
});

// ---------------------------------------------------------------------------
// LE DECOR : un agent de chaque etat (l'endormi l'est avant l'ouverture)
// ---------------------------------------------------------------------------
const AGENTS = [
  ["ouvrier", "Ouvrier", "en cours"],
  ["veilleur", "Veilleur", "au repos"],
  ["demandeur", "Demandeur", "attend un accord"],
  ["dormeur", "Dormeur", "endormi"],
  ["eteint", "Eteint", "arrete a heure mesuree"],
  ["inconnu", "Inconnu", "jamais demarre"],
  ["planteur", "Planteur", "en erreur (crash)"],
];
for (const [slug, name, description] of AGENTS) {
  await pont.rpc("agent.create", { slug, name, description, allowed_tools: ["Read"], claude_md: `# ${name}\n` });
}
const statut = async (slug) => (await pont.rpc("agent.status", { agent: slug }))?.status ?? null;
const attendreStatut = async (slug, predicat, ms = 15_000) => {
  const fin = Date.now() + ms;
  let s = null;
  while (Date.now() < fin) {
    s = await statut(slug);
    if (predicat(s)) return s;
    await new Promise((r) => setTimeout(r, 150));
  }
  return s;
};
for (const slug of ["ouvrier", "veilleur", "dormeur", "eteint"]) {
  await pont.rpc("agent.start", { agent: slug });
  await attendreStatut(slug, (s) => s === "idle");
}
await pont.rpc("chat.send", { agent: "ouvrier", text: "travaille" });
const enCours = await attendreStatut("ouvrier", (s) => s === "working");
await pont.rpc("agent.stop", { agent: "eteint" });
await attendreStatut("eteint", (s) => s === "stopped");
// Endormi AVANT l'ouverture : la fenetre ne le connaitra que par agent.list.
await pont.rpc("agent.suspend", { agent: "dormeur" });
const dort = await attendreStatut("dormeur", (s) => s === "stopped");
// Le planteur CRASHE : on le demarre, un message porteur du marqueur le fait
// sortir en echec (code 1). Le superviseur pose alors health "dead" et le rendu
// dit "Erreur", jamais "En pause" (crash != pause, lecon #217/#218).
await pont.rpc("agent.start", { agent: "planteur" });
await attendreStatut("planteur", (s) => s === "idle");
await pont.rpc("chat.send", { agent: "planteur", text: "[plante] tombe" });
const plante = await attendreStatut("planteur", (s) => s === "stopped");
await pont.rpc("approval.seed", { agent: "demandeur", tool: "Bash", target: "git push", title: "pousser", risk: "medium", context: null });
check(enCours === "working", `D0 le decor tient un agent EN COURS (statut ${enCours}) : sans BERLIOZ_CHILD_TOUR_MS, son tour finirait en 105 ms`);
check(dort === "stopped", `D1 le dormeur est endormi avant l'ouverture de la page (statut ${dort})`);
check(plante === "stopped", `D2 le planteur a crashe (statut ${plante} apres sortie en echec)`);

const srv = await startPreview({ command: pont.viteCommand() });

// Script d'init : la socket de l'application (meme capture que
// verify/socket-page.mjs), la visibilite pilotable, et un journal de tout ce
// qui a porte une transition.
const INSTRUMENTS = () => {
  const Origine = window.WebSocket;
  window.WebSocket = class extends Origine {
    constructor(...a) {
      super(...a);
      window.__socketApp = this;
    }
  };
  let v = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
  Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" });
  window.__cacher = (c) => {
    v = c ? "hidden" : "visible";
    document.dispatchEvent(new Event("visibilitychange"));
  };
  window.__transitions = [];
  new MutationObserver(() => {
    for (const e of document.querySelectorAll("[data-flotte] [data-transition]"))
      window.__transitions.push({ agent: e.getAttribute("data-agent"), transition: e.getAttribute("data-transition") });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-transition"] });
};

async function ouvrir({ mouvement = "reduce", sabotage = null, taille = { width: 1440, height: 900 } } = {}) {
  const s = await launchPage({
    device: taille,
    reducedMotion: mouvement,
    initStorage: sabotage ? { "roster:ui-sabotage": sabotage } : null,
    init: INSTRUMENTS,
  });
  s.trames = suivreTrames(s.page);
  await s.page.goto(srv.baseUrl, { waitUntil: "domcontentloaded" });
  await s.page.waitForFunction(
    () => !!document.querySelector("[data-flotte] [data-agent]") && !document.querySelector('[data-surface="rideau"]'),
    null,
    { timeout: 30_000 },
  );
  return s;
}
const attendre = (s, fn, arg, ms = 15_000) =>
  s.page
    .waitForFunction(fn, arg, { timeout: ms })
    .then(() => true)
    .catch(() => false);
const etatDe = (slug) => document.querySelector(`[data-flotte] [data-agent="${slug}"]`)?.getAttribute("data-etat-ligne");
const LIGNES = () =>
  Object.fromEntries(
    [...document.querySelectorAll("[data-flotte] [data-agent]")].map((b) => [
      b.getAttribute("data-agent"),
      {
        // La ligne n'est plus un <button> (15/09) : c'est un <div> qui porte SA
        // porte d'ouverture (button.rk-flotte-ouvrir).
        ouvrable: !!b.querySelector("button.rk-flotte-ouvrir"),
        etat: b.getAttribute("data-etat-ligne"),
        onde: !!b.querySelector(".rk-sismo-onde"),
        pouls: !!b.querySelector(".rk-sismo-pouls"),
        // ETAT D'UN AGENT QUI NE TOURNE PAS (15/09, re-distingue le 17/09). data-etat-pause
        // porte l'etat REEL : "endormi" et "arrete" sur un badge COLLE AU NOM, "erreur"
        // dans la colonne du milieu (avec son heure). Un geste (Reprendre / Relancer).
        // Le sismographe (onde/silence/prise) ne vit plus que pour un agent VIVANT.
        etatPause: b.querySelector("[data-etat-pause]")?.getAttribute("data-etat-pause") ?? null,
        // Le libelle vit soit dans la colonne (.rk-flotte-etat, erreur), soit dans le badge
        // (endormi / arrete) : on le lit sur le porteur stable [data-etat-pause].
        etatPauseTexte: b.querySelector("[data-etat-pause]")?.innerText.replace(/\s+/g, " ").trim() ?? "",
        geste: b.querySelector("[data-geste-ligne]")?.getAttribute("data-geste-ligne") ?? null,
        // LE MARQUEUR DE L'ETAT (re-distinction du 17/09), couleur PEINTE lue via une sonde
        // --rk-accent posee dans le porteur (comme l'orange du commit) : barres orange =
        // pause, carre plein gris = arrete, carre plein orange = erreur.
        marqueur: (() => {
          const e = b.querySelector("[data-etat-pause]");
          if (!e) return null;
          const barre = e.querySelector(".rk-flotte-pause-bars i");
          const carre = e.querySelector(".rk-flotte-puce");
          const sonde = document.createElement("i");
          sonde.style.background = "var(--rk-accent)";
          e.append(sonde);
          const orange = getComputedStyle(sonde).backgroundColor;
          sonde.remove();
          const fond = (el) => (el ? getComputedStyle(el).backgroundColor : null);
          const opaque = (c) => !!c && c !== "rgba(0, 0, 0, 0)" && c !== "transparent";
          return {
            barres: !!barre,
            barresOrange: barre ? getComputedStyle(barre).backgroundColor === orange : false,
            carre: !!carre,
            carrePlein: opaque(fond(carre)),
            carreOrange: carre ? fond(carre) === orange : false,
          };
        })(),
        // L'ECART REEL nom <-> badge, en pixels peints (ordre 2026-09-17-1930). Distance
        // entre le bord droit du nom et le bord gauche du badge colle au nom : c'est la
        // respiration que Matteo a demandee. Mesure sur les boites, pas sur la regle CSS.
        // null quand la ligne ne porte pas de badge (agent vivant / erreur).
        ecartNomBadge: (() => {
          const nom = b.querySelector(".rk-flotte-nom");
          const badge = b.querySelector(".rk-flotte-badge");
          if (!nom || !badge) return null;
          return Math.round(badge.getBoundingClientRect().left - nom.getBoundingClientRect().right);
        })(),
        hachure: !!b.querySelector(".rk-sismo-nm"),
        sens: [...new Set([...b.querySelectorAll("[data-sens]")].map((t) => t.getAttribute("data-sens")))].sort(),
        // LE CHIP D'ETAT A QUITTE LA FLOTTE le 12/09 (finitions, point 3). On
        // garde la lecture pour EXIGER SON ABSENCE : une suppression que rien ne
        // garde revient au premier coup de clavier suivant. L'etat reste nomme en
        // toutes lettres dans la fiche d'agent (AgentPane, PanneauAgent).
        puce: !!b.querySelector("[data-etat]"),
        role: b.querySelector(".rk-flotte-role")?.textContent.trim() ?? "",
        cout: b.querySelector(".rk-flotte-cout")?.innerText.trim() ?? "",
        // Le creux hachure DANS LA COLONNE DE DROITE (point 7 du 12/09). Lu par
        // ligne, pour pouvoir dire qu'il a disparu chez l'arrete SANS disparaitre
        // chez le vivant : un retrait trop large se verrait ici.
        creuxCout: !!b.querySelector(".rk-flotte-cout .rk-nm-creux"),
        // LA GEOMETRIE REELLE DE LA PISTE (point 4 du 12/09) : l'ecart, en pixels
        // peints, entre la fin de l'axe et le debut de l'onde. Mesure sur les
        // boites, pas sur la regle CSS.
        piste: (() => {
          const axe = b.querySelector(".rk-sismo-axe");
          const onde = b.querySelector(".rk-sismo-onde");
          const sismo = b.querySelector(".rk-sismo");
          if (!axe || !sismo) return null;
          const a = axe.getBoundingClientRect();
          const s = sismo.getBoundingClientRect();
          if (!onde) return { ecart: null, resteADroite: Math.round(s.right - a.right) };
          const o = onde.getBoundingClientRect();
          return { ecart: Math.round(o.left - a.right), ondeL: Math.round(o.width), resteADroite: Math.round(s.right - a.right) };
        })(),
        colonnes: getComputedStyle(b).gridTemplateColumns,
      },
    ]),
  );

// ---------------------------------------------------------------------------
// 1 a 4 - la forme, les etats, le sismographe, la colonne de droite
// ---------------------------------------------------------------------------
{
  const s = await ouvrir();
  try {
    await attendre(s, etatDe, "ouvrier");
    // Le journal arrive apres la liste (useRoster, agent.activite) : on attend ses traits.
    await attendre(s, () => document.querySelectorAll('[data-flotte] [data-agent="ouvrier"] [data-sens]').length > 0);
    const L = await s.page.evaluate(LIGNES);
    check(Object.keys(L).length === AGENTS.length && Object.values(L).every((x) => x.ouvrable), `1 une ligne par agent, chacune avec sa porte d'ouverture (${Object.keys(L).length})`);
    // LE CHIP D'ETAT N'EST PLUS DANS LA FLOTTE (12/09, point 3), et on l'exige.
    // Ce check disait l'inverse jusqu'a ce matin : "chacune avec sa puce d'etat".
    // Le retourner plutot que le supprimer, c'est ce qui empeche le chip de
    // revenir sans decision - et c'est la seule trace vivante du fait que son
    // absence est voulue.
    check(
      Object.values(L).every((x) => !x.puce),
      `1 aucune ligne ne porte de chip d'etat (lignes avec chip : ${Object.entries(L).filter(([, x]) => x.puce).map(([a]) => a).join(", ") || "aucune"})`,
    );
    const cols = L.ouvrier?.colonnes.split(" ") ?? [];
    check(cols[0] === "260px" && cols[cols.length - 1] === "130px", `1 la grille de la maquette, 260 / 1fr / 130 (${L.ouvrier?.colonnes})`);
    // La ligne = <div data-agent> contenant un button.rk-flotte-ouvrir (le nom en
    // capitales dedans) : la porte se lit sur le data-agent ANCETRE du bouton.
    const porte = await s.page.evaluate(() => document.querySelector('[data-flotte] button.rk-flotte-ouvrir .rk-flotte-nom')?.closest("[data-agent]")?.getAttribute("data-agent") ?? null);
    check(porte !== null, `1 la porte des vecteurs du ciel et du tableau de bord mene a une ligne de la flotte (${porte})`);
    // LE COMPTE DE LA BARRE HAUTE, AU PLURIEL (ordre 2026-09-15-2106, sous-lot 1) : le
    // chiffre seul, sans total, accorde. Ce decor est le seul des vecteurs de l'accueil a
    // faire tourner PLUSIEURS agents (ouvrier en cours, veilleur au repos) ; le singulier
    // est juge par verify:barre, dont le decor n'en fait tourner aucun.
    const compte = await s.page.evaluate(() => {
      const c = document.querySelector('[data-surface="barre-haute"] [data-chiffre="agents"]');
      return c ? { chiffre: c.textContent.trim(), libelle: c.nextElementSibling?.textContent.trim() ?? null } : null;
    });
    check(
      compte?.chiffre === "2" && compte?.libelle === "actifs",
      `1bis la barre haute compte les deux agents vivants, sans total et au pluriel (${JSON.stringify(compte)})`,
    );

    const attendu = { ouvrier: "en-cours", veilleur: "repos", demandeur: "attente", dormeur: "endormi", eteint: "arrete", inconnu: "arrete", planteur: "erreur" };
    check(
      Object.entries(attendu).every(([a, e]) => L[a]?.etat === e),
      `2 chaque ligne dit l'etat reel : ${Object.entries(attendu).map(([a]) => `${a}=${L[a]?.etat}`).join(", ")}`,
    );
    check(L.ouvrier.onde && !L.ouvrier.pouls && !L.veilleur.onde && !L.veilleur.pouls, "2 seul l'agent en cours ondule ; l'agent au repos n'a que son axe");
    check(L.demandeur.pouls && L.demandeur.role === "Attend votre accord", `2 l'agent en attente a son pouls et "Attend votre accord" (${L.demandeur.role})`);
    // Un agent qui ne tourne pas rend son etat A LA PLACE du sismographe (pas d'onde).
    // RE-DISTINCTION du 17/09 (ordre 2026-09-17-1700) : data-etat-pause porte l'etat REEL
    // (arrete / endormi / erreur), plus le « pause » unifie du 15/09. L'endormi et l'arrete
    // sont donc DISTINCTS ici. Le sismographe (onde, silence, prise) et ses traits ne
    // vivent que pour un agent VIVANT.
    check(
      L.eteint.etatPause === "arrete" && L.inconnu.etatPause === "arrete" && L.dormeur.etatPause === "endormi" && !L.eteint.onde && !L.dormeur.onde,
      `2 arrete et endormi sont re-distingues (pas de sismographe) : eteint ${L.eteint.etatPause}, inconnu ${L.inconnu.etatPause}, dormeur ${L.dormeur.etatPause}`,
    );

    check(
      ["commit", "delegation", "ecriture", "lecture"].every((x) => L.ouvrier.sens.includes(x)),
      `3 le sismographe montre les quatre sens du journal (${L.ouvrier.sens.join(", ")})`,
    );
    // Le commit : barre orange de 7 x 30 a cheval sur l'axe (maquette, .tl-ev--c).
    // L'orange est lu sur une sonde posee DANS le sismographe, sous les memes jetons.
    const jalon = await s.page.evaluate(() => {
      const t = document.querySelector('[data-flotte] [data-agent="ouvrier"] .rk-sismo-trait--commit');
      const axe = document.querySelector('[data-flotte] [data-agent="ouvrier"] .rk-sismo-axe');
      if (!t || !axe) return null;
      const sonde = document.createElement("i");
      sonde.style.background = "var(--rk-accent)";
      t.parentElement.append(sonde);
      const orange = getComputedStyle(sonde).backgroundColor;
      sonde.remove();
      // Par-dessus les traits de la meme minute : le point au centre de la barre
      // doit etre la barre. On l'amene a l'ecran, puis on rend chaque defilement.
      const defilements = [];
      for (let e = t.parentElement; e; e = e.parentElement) defilements.push([e, e.scrollTop]);
      t.scrollIntoView({ block: "nearest" });
      const r = t.getBoundingClientRect();
      const a = axe.getBoundingClientRect();
      const auCentre = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      for (const [e, haut] of defilements) e.scrollTop = haut;
      return {
        fond: getComputedStyle(t).backgroundColor,
        orange,
        largeur: r.width,
        hauteur: r.height,
        ecart: Math.abs((r.top + r.bottom) / 2 - (a.top + a.bottom) / 2),
        dessus: auCentre === t,
      };
    });
    check(
      jalon !== null && jalon.fond === jalon.orange && jalon.largeur === 7 && jalon.hauteur === 30 && jalon.ecart <= 1 && jalon.dessus,
      `3 le commit est une barre orange de 7 x 30, centree sur l'axe, par-dessus les traits de la meme minute (${JSON.stringify(jalon)})`,
    );
    check(L.demandeur.hachure, "3 un agent sans journal garde la hachure du non-mesure, pas une bande vide");

    // 4. LES TROIS ETATS QUI NE TOURNENT PAS, RE-DISTINGUES le 17/09 (ordre 2026-09-17-1700).
    // Sur la flotte, plus d'heure pour la pause ni pour l'arret ; l'erreur, hors perimetre,
    // garde la sienne. Chaque check exige le marqueur de SON etat ET l'absence de celui du
    // voisin : c'est ce qui empeche de re-unifier les deux sans faire rougir (controle croise).
    //  - endormi (dormeur) : « en pause », barres ORANGE, PAS de carre, pas d'heure, Reprendre.
    //  - arrete  (eteint, inconnu) : « arrete », carre PLEIN GRIS (ni orange ni barres), pas
    //    d'heure, Reprendre. Arret mesure ou jamais demarre : meme rendu (l'heure a disparu).
    //  - erreur  (planteur) : INCHANGE, "Erreur a HH:MM", carre plein ORANGE, Relancer, jamais « en pause ».
    check(
      /^en pause$/i.test(L.dormeur.etatPauseTexte) &&
        !/\d\d:\d\d/.test(L.dormeur.etatPauseTexte) &&
        L.dormeur.marqueur?.barres &&
        L.dormeur.marqueur?.barresOrange &&
        !L.dormeur.marqueur?.carre &&
        L.dormeur.geste === "reprendre",
      `4 endormi : « en pause » barres orange, sans carre ni heure, geste Reprendre (texte ${JSON.stringify(L.dormeur.etatPauseTexte)}, marqueur ${JSON.stringify(L.dormeur.marqueur)}, geste ${L.dormeur.geste})`,
    );
    for (const slug of ["eteint", "inconnu"]) {
      const l = L[slug];
      check(
        /arrêté/i.test(l.etatPauseTexte) &&
          !/\d\d:\d\d/.test(l.etatPauseTexte) &&
          l.marqueur?.carre &&
          l.marqueur?.carrePlein &&
          !l.marqueur?.carreOrange &&
          !l.marqueur?.barres &&
          l.geste === "reprendre",
        `4 arrete (${slug}) : « arrete » carre plein gris, sans barres ni heure, geste Reprendre (texte ${JSON.stringify(l.etatPauseTexte)}, marqueur ${JSON.stringify(l.marqueur)}, geste ${l.geste})`,
      );
    }
    check(
      L.planteur.etatPause === "erreur" &&
        /^erreur à/i.test(L.planteur.etatPauseTexte) &&
        !/en pause/i.test(L.planteur.etatPauseTexte) &&
        L.planteur.marqueur?.carre &&
        L.planteur.marqueur?.carreOrange &&
        L.planteur.geste === "relancer",
      `4 crash : "Erreur a ...", carre plein orange, data-etat-pause=erreur, geste Relancer, JAMAIS « en pause » (${JSON.stringify(L.planteur.etatPauseTexte)}, marqueur ${JSON.stringify(L.planteur.marqueur)}, geste ${L.planteur.geste})`,
    );
    // 4bis - LA RESPIRATION nom <-> badge (ordre 2026-09-17-1930, recette de Matteo). Le
    // badge etait trop colle au nom depuis le 17/09 ; l'ecart passe a 14px. On exige un
    // ecart >= 12px sur endormi ET arrete (seuil sous 14 pour absorber l'arrondi, mais bien
    // au-dessus des 8px d'avant : un retour a 8 rougirait). Erreur n'a pas de badge dans la
    // ligne du nom, donc pas d'ecart a mesurer la (son etat vit dans la colonne du milieu).
    const ecarts = ["dormeur", "eteint", "inconnu"].map((s) => [s, L[s]?.ecartNomBadge]);
    check(
      ecarts.every(([, e]) => typeof e === "number" && e >= 12),
      `4bis respiration nom<->badge >= 12px sur endormi et arrete (${ecarts.map(([s, e]) => `${s}=${e}`).join(", ")})`,
    );
    const couts = Object.values(L).map((x) => `${x.etatPauseTexte} ${x.cout}`).join(" | ");
    check(!/actif|continu/i.test(couts), `4 ni "actif" ni "continu" dans les metriques (${couts})`);
    // POINT 7 DU 12/09, LES DEUX MOITIES DANS LE MEME CHECK. Le creux quitte les
    // lignes ARRETEES et RESTE sur un agent vivant sans usage mesure. Si on ne
    // mesurait que la premiere moitie, un retrait trop large - "plus de creux
    // nulle part" - passerait au vert en ayant efface une information vraie.
    check(
      !L.eteint.creuxCout && !L.inconnu.creuxCout && L.demandeur.creuxCout,
      `4 le creux des jetons a quitte les lignes arretees (eteint ${L.eteint.creuxCout}, inconnu ${L.inconnu.creuxCout}) et reste sur un vivant sans usage mesure (demandeur ${L.demandeur.creuxCout})`,
    );
    // POINT 4 DU 12/09 : l'axe d'un agent EN COURS court jusqu'a son onde, mesure
    // sur les boites REELLEMENT peintes. Avant, il s'arretait 104 px avant le
    // bord pour une onde de 32 : environ 70 px de piste morte.
    check(
      L.ouvrier.piste?.ecart != null && L.ouvrier.piste.ecart >= 0 && L.ouvrier.piste.ecart <= 14,
      `3bis l'axe d'un agent en cours s'arrete juste avant son onde (ecart ${L.ouvrier.piste?.ecart} px, onde ${L.ouvrier.piste?.ondeL} px)`,
    );
    // LE CONTROLE POSITIF : sans lui, "l'ecart est petit" serait vrai d'une piste
    // vide ou d'un axe absent. Au repos, l'axe traverse toute la piste.
    check(
      L.veilleur.piste != null && L.veilleur.piste.resteADroite <= 1,
      `3bis controle positif : au repos, l'axe traverse toute la piste (reste ${L.veilleur.piste?.resteADroite} px a droite)`,
    );

    await s.page.screenshot({ path: path.join(OUT, "flotte-1440.png") });
    // Le clic vise la PORTE d'ouverture interne (button.rk-flotte-ouvrir), le
    // handler n'est plus sur la ligne (devenue un div, 15/09).
    await s.page.locator('[data-flotte] [data-agent="veilleur"] button.rk-flotte-ouvrir').click();
    check(await attendre(s, () => !!document.querySelector('[data-surface="panneau-agent"]')), "1 un clic sur une ligne ouvre le panneau de l'agent");
    check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// TEMOIN DE 2 : sous le levier, un agent arrete est dessine au repos.
{
  const s = await ouvrir({ sabotage: "flotte-arret-muet" });
  try {
    const L = await s.page.evaluate(LIGNES);
    check(
      L.inconnu?.etat === "repos" && !L.inconnu.etatPause && L.dormeur?.etat === "repos" && !L.dormeur.etatPause,
      `SOUS LEVIER flotte-arret-muet, l'arrete ET l'endormi sont dessines au repos (inconnu ${L.inconnu?.etat}/${L.inconnu?.etatPause}, dormeur ${L.dormeur?.etat}/${L.dormeur?.etatPause}) : les checks de 2 et 4 SAVENT ROUGIR`,
    );
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 5, 6 - l'onde, le pouls et les transitions, mouvement permis
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ mouvement: "no-preference" });
  try {
    await attendre(s, () => !!document.querySelector('[data-flotte] [data-agent="ouvrier"] .rk-sismo-onde'));
    const lire = () => {
      const onde = getComputedStyle(document.querySelector('[data-agent="ouvrier"] .rk-sismo-onde i'));
      const pouls = getComputedStyle(document.querySelector('[data-agent="demandeur"] .rk-sismo-pouls'), "::after");
      return { onde: `${onde.animationName} ${onde.animationPlayState}`, pouls: `${pouls.animationName} ${pouls.animationPlayState}` };
    };
    const vivant = await s.page.evaluate(lire);
    check(vivant.onde === "rk-sismo-eq-a running" && vivant.pouls === "rk-sismo-pouls running", `5 l'onde et le pouls vivent (${vivant.onde} ; ${vivant.pouls})`);
    await s.page.evaluate(() => window.__cacher(true));
    await s.page.waitForTimeout(150);
    const cache = await s.page.evaluate(lire);
    check(/paused$/.test(cache.onde) && /paused$/.test(cache.pouls), `5 fenetre cachee : l'onde et le pouls s'arretent (${cache.onde} ; ${cache.pouls})`);
    await s.page.evaluate(() => window.__cacher(false));

    // LES TRANSITIONS, sur un changement de statut REEL pose par la socket.
    await parLaPage(s.page, s.trames, "agent.stop", { agent: "veilleur" });
    await attendre(s, () => document.querySelector('[data-agent="veilleur"]')?.getAttribute("data-etat-ligne") === "arrete");
    await parLaPage(s.page, s.trames, "agent.start", { agent: "eteint" });
    await attendre(s, () => document.querySelector('[data-agent="eteint"]')?.getAttribute("data-etat-ligne") !== "arrete");
    await s.page.waitForTimeout(200);
    const t = await s.page.evaluate(() => window.__transitions);
    check(t.some((x) => x.agent === "veilleur" && x.transition === "debranche"), `6 l'agent qu'on arrete se debranche (${JSON.stringify(t)})`);
    check(t.some((x) => x.agent === "eteint" && x.transition === "rebranche"), "6 l'agent qu'on relance se rebranche");
    check(s.consoleErrors.length === 0, `aucune erreur console ${s.consoleErrors.join(" | ")}`);
  } finally {
    await s.close();
  }
}

// 5 et 6 sous mouvement reduit : ni onde ni pouls animes, aucune transition.
{
  const s = await ouvrir({ mouvement: "reduce" });
  try {
    const coupe = await s.page.evaluate(() => ({
      onde: getComputedStyle(document.querySelector('[data-agent="ouvrier"] .rk-sismo-onde i')).animationName,
      pouls: getComputedStyle(document.querySelector('[data-agent="demandeur"] .rk-sismo-pouls'), "::after").animationName,
    }));
    check(coupe.onde === "none" && coupe.pouls === "none", `5 mouvement reduit : ni onde ni pouls animes (${coupe.onde} ; ${coupe.pouls})`);
    await parLaPage(s.page, s.trames, "agent.stop", { agent: "eteint" });
    await attendre(s, () => document.querySelector('[data-agent="eteint"]')?.getAttribute("data-etat-ligne") === "arrete");
    await parLaPage(s.page, s.trames, "agent.start", { agent: "veilleur" });
    await attendre(s, () => document.querySelector('[data-agent="veilleur"]')?.getAttribute("data-etat-ligne") !== "arrete");
    await s.page.waitForTimeout(200);
    const t = await s.page.evaluate(() => window.__transitions);
    check(t.length === 0, `6 mouvement reduit : arret et relance en coupe franche (${JSON.stringify(t)})`);
  } finally {
    await s.close();
  }
}

// ---------------------------------------------------------------------------
// 7 - a 1024 x 700
// ---------------------------------------------------------------------------
{
  const s = await ouvrir({ taille: { width: 1024, height: 700 } });
  try {
    const g = await s.page.evaluate(() => ({
      debord: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      lignes: [...document.querySelectorAll("[data-flotte] [data-agent]")].every((b) => b.scrollWidth <= b.clientWidth + 1),
    }));
    check(g.debord <= 0 && g.lignes, `7 a 1024 x 700, ni la page ni une ligne ne debordent (${g.debord} px)`);
    await s.page.screenshot({ path: path.join(OUT, "flotte-1024x700.png") });
  } finally {
    await s.close();
  }
}

srv.stop();
pont.arreter();
fs.rmSync(WS, { recursive: true, force: true });
done();
