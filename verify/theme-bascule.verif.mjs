// VECTEUR DU THEME CLAIR / SOMBRE - refonte V7, lot 0a.
//
// CE QU'IL JUGE, et pourquoi il ne se contente pas de regarder la couleur.
//
// Un interrupteur de theme a trois garanties, et UNE SEULE se voit sur une
// capture : que le clic change l'ecran. Les deux autres ne se voient qu'en
// faisant quelque chose de plus :
//
//   MEMOIRE       le choix survit au RECHARGEMENT. Ne se voit qu'en rechargeant.
//   PRIORITE      le choix survit a un changement de preference du SYSTEME.
//                 Ne se voit qu'en changeant la preference du poste - donc
//                 jamais pendant une capture, seulement chez Matteo a 19 h.
//
// Chacune a son levier (src/lib/uiSabotage.ts) et ce vecteur EXIGE que le
// levier la casse : un vecteur qui resterait vert sous le levier ne mesurerait
// pas la garantie, seulement la couleur.
//
// ZERO QUOTA : dev-bridge sur espace jetable + doublure d'enfant.
//
// Usage : node verify/theme-bascule.verif.mjs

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
import { appMontee } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");
const CLE = "berlioz.theme";

const WS = path.join(os.tmpdir(), "berlioz-theme");
fs.rmSync(WS, { recursive: true, force: true });
fs.mkdirSync(WS, { recursive: true });

// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });

// Le pont est MONO-CLIENT : la connexion de decor est EPHEMERE et refermee
// avant que la page ne prenne sa place.
async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 20_000);
      ws.addEventListener("message", (e) => {
        for (const ligne of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(ligne);
          } catch {
            continue;
          }
          if (m.id === 1) {
            clearTimeout(t);
            m.ok ? resolve(m.result) : reject(new Error(m.error?.message ?? "echec"));
          }
        }
      });
      ws.send(JSON.stringify({ id: 1, method, params }));
    });
  } finally {
    ws.close();
  }
}

// La barre haute ne se rend que si le moteur a repondu ET qu'au moins un agent
// existe (RosterWindow) : sans cet agent, l'interrupteur n'est sur aucun ecran.
await rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "decor du vecteur de theme",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});

const srv = await startPreview({ command: pont.viteCommand() });

const INTERRUPTEUR = '[data-surface="barre-haute"] button[data-action="basculer-theme"]';

/**
 * Joue le scenario complet et rend ce qui a ete OBSERVE, sans juger.
 *
 * Le jugement est fait dehors, une fois sans levier et une fois par levier :
 * c'est la seule facon d'exiger qu'un levier CASSE la propriete, plutot que de
 * dupliquer trois fois la meme suite d'assertions.
 */
async function jouer(sabotage = null) {
  const s = await launchPage({
    device: "desktop",
    reducedMotion: "reduce",
    ...(sabotage ? { initStorage: { "roster:ui-sabotage": sabotage } } : {}),
  });
  const erreursConsole = [];
  s.page.on("console", (m) => m.type() === "error" && erreursConsole.push(m.text()));
  s.page.on("pageerror", (e) => erreursConsole.push(String(e)));

  const sombre = () => s.page.evaluate(() => document.documentElement.classList.contains("dark"));
  const libelle = () => s.page.textContent(INTERRUPTEUR).then((t) => (t ?? "").trim());

  try {
    await s.page.setViewportSize({ width: 1440, height: 900 });
    // Le poste demarre en CLAIR : c'est le defaut d'un contexte Playwright, et
    // on le pose explicitement plutot que de le supposer.
    await s.page.emulateMedia({ colorScheme: "light" });
    await gotoWithRetry(s.page, srv.baseUrl, appMontee);
    await settle(s.page, { extraMs: 200 });

    const o = {};
    o.porteVisible = (await s.page.$(INTERRUPTEUR)) !== null;
    o.defautSuitLeSysteme = (await sombre()) === false;

    // REGLE 2 : sans choix memorise, le systeme decide, et il CONTINUE de
    // decider. On change la preference du poste, l'application suit.
    await s.page.emulateMedia({ colorScheme: "dark" });
    await s.page.waitForTimeout(120);
    o.sansChoixLeSystemeMene = await sombre();
    await s.page.emulateMedia({ colorScheme: "light" });
    await s.page.waitForTimeout(120);

    // LE GESTE. Le libelle annonce le mode VISE : en clair il dit "Sombre".
    o.libelleAvant = await libelle();
    await s.page.click(INTERRUPTEUR);
    await s.page.waitForTimeout(160);
    o.clicBascule = await sombre();
    o.libelleApres = await libelle();

    // UN SEUL MECANISME. La maquette pose `data-theme` sur <html> ; nous
    // gardons la classe `dark` que index.css connait deja. Deux mecanismes en
    // parallele, c'est celui qu'on oublie qui decide.
    o.aucunDataTheme = await s.page.evaluate(
      () => !document.documentElement.hasAttribute("data-theme"),
    );

    // MEMOIRE. La seule facon de la voir est de RECHARGER.
    await s.page.reload({ waitUntil: "networkidle" });
    await s.page.waitForFunction(appMontee, null, { timeout: 30_000 });
    await settle(s.page, { extraMs: 200 });
    o.memoireApresRechargement = await sombre();
    o.cleEcrite = await s.page.evaluate((c) => localStorage.getItem(c), CLE);

    // PRIORITE. On choisit CLAIR, puis le poste passe en sombre. Le choix doit
    // gagner : c'est exactement le comportement qui n'existait pas avant le
    // 10/09, ou la preference du systeme etait seule maitre.
    await s.page.click(INTERRUPTEUR);
    await s.page.waitForTimeout(160);
    const revenuClair = (await sombre()) === false;
    await s.page.emulateMedia({ colorScheme: "dark" });
    await s.page.waitForTimeout(200);
    o.choixGagneSurLeSysteme = revenuClair && (await sombre()) === false;
    await s.page.emulateMedia({ colorScheme: "light" });

    // ALT+T. Le raccourci ACCELERE, il ne remplace pas la porte.
    await s.page.keyboard.press("Alt+KeyT");
    await s.page.waitForTimeout(160);
    o.raccourciBascule = await sombre();

    // LA BARRE NE DEBORDE PAS A 1024. L'interrupteur est une cellule de plus
    // dans une barre deja pleine : c'est ce lot qui l'y met, c'est donc a ce
    // lot de montrer qu'elle tient (invariant de fenetre, 1024 a 2560).
    await s.page.setViewportSize({ width: 1024, height: 700 });
    await s.page.waitForTimeout(200);
    o.barre1024 = await s.page.evaluate(() => {
      const h = document.querySelector('[data-surface="barre-haute"]');
      if (!h) return null;
      const cadre = h.getBoundingClientRect();
      const dedans = (sel) => {
        const el = h.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return r.left >= cadre.left - 0.5 && r.right <= cadre.right + 0.5;
      };
      // UN CHIFFRE COUPE EST UN CHIFFRE FAUX. Chaque porteur de nombre doit
      // etre ENTIEREMENT visible ou ENTIEREMENT absent - jamais a cheval sur le
      // bord, ou "24 %" se lit "2" et "23:48" se lit "23:4".
      //
      // La marque est `data-chiffre` et PAS `data-quota-pct` : les pourcentages
      // de quota n'existent que si le moteur a REUSSI sa mesure PULL de
      // l'endpoint usage OAuth, qui est un appel reseau reel. Une assertion qui
      // ne portait que sur eux rendait une liste VIDE les jours ou l'appel
      // echoue - et une preuve portant sur zero element n'est pas une preuve.
      // LE CONTROLE POSITIF NE TIENT PLUS QU'A UN PIED, et il faut le dire. Ce
      // commentaire nommait DEUX porteurs toujours presents, l'horloge et le
      // compteur d'agents. L'horloge de la barre a ete supprimee le 12/09
      // (finitions d'accueil, point 1) : il ne reste que le COMPTEUR D'AGENTS
      // pour garantir que cette sonde ne mesure pas une liste vide. Il suffit -
      // il est inconditionnel, contrairement aux pourcentages de quota - mais la
      // marge a disparu, et le jour ou le compteur bougera a son tour, c'est ici
      // qu'il faudra reposer un porteur avant de conclure quoi que ce soit.
      const pct = [...h.querySelectorAll("[data-chiffre]")].map((el) => {
        const r = el.getBoundingClientRect();
        const dehors = r.right <= cadre.left || r.left >= cadre.right;
        const entier = r.left >= cadre.left - 0.5 && r.right <= cadre.right + 0.5;
        return { horizon: el.getAttribute("data-chiffre"), dehors, entier };
      });
      return {
        debord: h.scrollWidth - h.clientWidth,
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        interrupteurDedans: dedans('button[data-action="basculer-theme"]'),
        // L'horloge de la barre a ete supprimee le 12/09 (finitions, point 1) :
        // ce qu'on mesure ici est desormais son ABSENCE. `dedans` sur un noeud
        // disparu rendrait un faux tranquille ; on lit donc la presence en
        // propre, et le check plus bas exige qu'elle soit fausse.
        horlogeAbsente: document.querySelector('[data-surface="barre-haute"] [data-horloge]') === null,
        pct,
      };
    });
    o.libelle1024 = await s.page.evaluate(
      (sel) => {
        const el = document.querySelector(`${sel} span:last-child`);
        return el ? getComputedStyle(el).display : null;
      },
      INTERRUPTEUR,
    );

    o.erreursConsole = erreursConsole;
    return o;
  } finally {
    await s.close();
  }
}

try {
  // ------------------------------------------------------------------ SANS LEVIER
  const v = await jouer();

  check(v.porteVisible, "la porte est visible : un bouton de theme dans la barre haute");
  check(v.defautSuitLeSysteme, "sans choix memorise, un poste en clair ouvre l'application en clair");
  check(v.sansChoixLeSystemeMene, "sans choix memorise, passer le poste en sombre fait suivre l'application");
  check(v.clicBascule, "le clic bascule en sombre");
  check(
    /sombre/i.test(v.libelleAvant) && /clair/i.test(v.libelleApres),
    `le libelle annonce le mode VISE, pas le mode courant (avant "${v.libelleAvant}", apres "${v.libelleApres}")`,
  );
  check(v.aucunDataTheme, "un seul mecanisme : la classe dark, aucun data-theme en parallele");
  check(v.memoireApresRechargement, "MEMOIRE : le choix survit au rechargement");
  check(v.cleEcrite === "sombre", `MEMOIRE : la cle ${CLE} porte le choix (lu: ${v.cleEcrite})`);
  check(
    v.choixGagneSurLeSysteme,
    "PRIORITE : un choix memorise n'est pas ecrase quand le poste change de preference",
  );
  check(v.raccourciBascule, "Alt+T bascule le theme");
  // A 1024, ET C'EST UNE MESURE, PAS UN CONFORT.
  //
  // Sonde du 2026-09-10 sur main, AVANT ce lot : la barre reclamait 1507 px
  // pour 1024 disponibles, soit 483 px de debord avale en silence par
  // `overflow-hidden` - le compteur d'agents et l'horloge etaient hors ecran a
  // la largeur minimale supportee, et personne ne l'avait vu. Ce lot ajoute une
  // cellule de plus : sans rien faire, il aurait mis sa propre porte dehors.
  check(
    v.barre1024 && v.barre1024.debord <= 0 && v.barre1024.page <= 0,
    `a 1024 la barre haute ne deborde plus (barre ${v.barre1024?.debord} px, page ${v.barre1024?.page} px ; 483 px de debord sur main avant ce lot)`,
  );
  check(v.barre1024?.interrupteurDedans === true, "a 1024 l'interrupteur de theme est entierement dans la barre");
  // RETOURNE LE 12/09 (finitions, point 1). Ce check exigeait que l'horloge soit
  // entierement DANS la barre a 1024 - elle en sortait avant le lot 0a. Elle a
  // ete SUPPRIMEE : on exige desormais son absence. Un check qui teste la place
  // d'un element disparu rendrait `undefined === true`, donc un rouge qui ne
  // parle pas de l'ecran ; retourne, il garde la decision au lieu de la subir.
  check(v.barre1024?.horlogeAbsente === true, "a 1024 la barre ne porte plus d'horloge (retiree le 12/09, point 1)");
  check(
    // >= 1 DEPUIS LE 12/09, ET LE SEUIL A BAISSE POUR UNE RAISON, PAS PAR CONFORT.
    // Il valait 2 : l'horloge de la barre et le compteur d'agents, tous deux
    // inconditionnels, servaient de controle positif a cette sonde - un compte
    // plus bas voulait dire qu'elle n'avait rien trouve, pas que tout allait
    // bien. L'horloge a ete SUPPRIMEE (finitions, point 1) : il ne reste qu'un
    // seul porteur inconditionnel, le compteur d'agents. Le controle positif
    // tient encore, mais sans marge - le jour ou le compteur bougera a son tour,
    // ce seuil tombera a zero et la sonde passera au vert sur une liste vide.
    // C'est ecrit ici pour que ce jour-la on repose un porteur, pas le seuil.
    (v.barre1024?.pct ?? []).length >= 1 &&
      v.barre1024.pct.every((p) => p.entier || p.dehors),
    `a 1024 aucun nombre de la barre n'est coupe en deux, sur ${
      (v.barre1024?.pct ?? []).length
    } porteurs trouves : ${(v.barre1024?.pct ?? [])
      .map((p) => `${p.horizon}=${p.entier ? "entier" : p.dehors ? "absent" : "COUPE"}`)
      .join(", ")}`,
  );
  check(v.libelle1024 === "none", `a 1024 le libelle du theme s'efface, le carre reste (display: ${v.libelle1024})`);
  check(
    v.erreursConsole.length === 0,
    `zero erreur console (${v.erreursConsole.slice(0, 2).join(" | ") || "aucune"})`,
  );

  // ------------------------------------------------------- FALSIFICATION 1 : MEMOIRE
  //
  // Sous ce levier l'ecran bascule TOUJOURS - c'est le piege - mais le choix
  // ne survit plus au rechargement. On exige donc que la propriete tombe, ET
  // que ce qui se voit a l'oeil reste vrai : sinon on aurait fabrique un
  // sabotage grossier qui prouverait autre chose.
  const m = await jouer("theme-sans-memoire");
  check(m.clicBascule, "levier theme-sans-memoire : le clic bascule toujours (le defaut est INVISIBLE a l'oeil)");
  check(
    !m.memoireApresRechargement,
    "levier theme-sans-memoire : le choix NE survit PLUS au rechargement, donc le temoin de memoire sait rougir",
  );
  check(
    m.cleEcrite === null,
    `levier theme-sans-memoire : rien n'est ecrit dans ${CLE} (lu: ${m.cleEcrite})`,
  );

  // ------------------------------------------------------ FALSIFICATION 2 : PRIORITE
  //
  // Sous ce levier, la preference du systeme reprend la main sur le choix -
  // le comportement exact d'avant le 10/09. Il ne se declenche que si le poste
  // change d'avis : ni le clic, ni le rechargement ne le revelent.
  const p = await jouer("theme-systeme-prime");
  check(p.clicBascule, "levier theme-systeme-prime : le clic bascule toujours");
  check(
    p.memoireApresRechargement,
    "levier theme-systeme-prime : le choix est bien ecrit et relu (ce levier-la ne touche pas la memoire)",
  );
  check(
    !p.choixGagneSurLeSysteme,
    "levier theme-systeme-prime : le systeme ECRASE le choix, donc le temoin de priorite sait rougir",
  );
} finally {
  srv.stop();
  pont.arreter();
}

done();
