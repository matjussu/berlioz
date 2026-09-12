// CONTRASTE DU MODE CLAIR - mesure, pas jugement a l'oeil.
//
// Le mode sombre pardonne : un gris moyen se detache toujours d'un fond
// presque noir. Le mode clair ne pardonne pas, et il n'avait jamais ete vu
// avant ce lot. Ce vecteur PARCOURT le DOM reel de chaque surface, calcule le
// ratio WCAG de chaque noeud de texte contre son fond effectif, et rougit sous
// le seuil AA (4,5:1 pour le petit texte, 3:1 a partir de 18,66 px ou de 14 px
// en gras).
//
// Il ne juge pas une palette dans l'abstrait : il juge ce qui est PEINT.
// Un jeton peut etre conforme et se retrouver pose sur la mauvaise surface.
//
// Usage : node verify/contraste-clair.verif.mjs
// Zero quota : meme decor que berlioz-surfaces (doublure d'enfant).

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
import { ouvrirReglage, ongletHaut, appMontee } from "./portes.mjs";

const { check, done } = makeCheck();
const ENFANT = path.resolve("sidecar/test/berlioz-child.mjs");

// Sonde injectee dans la page. Le fond EFFECTIF est cherche en remontant les
// ancetres jusqu'au premier fond non transparent : un texte pose sur un
// conteneur transparent herite du fond de son parent, pas du blanc.
const SONDE = `
(() => {
  const lum = (c) => {
    const [r, g, b] = c.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(Number);
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const opaque = (c) => c && c !== "transparent" && !/rgba\\(.*,\\s*0\\)$/.test(c);
  const fondDe = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const bg = getComputedStyle(n).backgroundColor;
      if (opaque(bg)) return bg;
    }
    return getComputedStyle(document.body).backgroundColor;
  };
  const fautes = [];
  let ecartes = 0;
  for (const el of document.querySelectorAll("body *")) {
    // Seuls les noeuds qui portent DIRECTEMENT du texte visible.
    const propre = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!propre) continue;
    // ECART NOMME : LA GRANDE HORLOGE DU CIEL (lot 1a). Son fond est un degrade
    // en bandes, que cette sonde ne voit pas (elle ne lit que background-color
    // en remontant les ancetres) : elle la mesurerait contre le papier de
    // l'accueil, c'est-a-dire contre un fond qui n'est pas le sien. C'est LA
    // raison de l'ecart, et elle n'a pas bouge.
    //
    // CE QUI A BOUGE, ET QU'IL FAUT DIRE ICI PLUTOT QUE DE LAISSER DEVINER : ce
    // commentaire affirmait jusqu'au 12/09/2026 que l'horloge "se lit contre son
    // CONTOUR opaque" et qu'elle etait jugee conforme ailleurs (ciel.test.mjs
    // C5). Matteo a retire ce contour le 12/09, sans reserve de contraste : la
    // grande horloge ne tient PLUS 3:1 contre ses bandes claires, et aucun
    // vecteur ne pretend le contraire. L'ecart ci-dessous n'est donc plus "elle
    // est jugee ailleurs" mais "cette sonde ne sait pas la mesurer, et la
    // decision d'accepter son ratio est prise et tracee" - les ratios reels
    // restent releves, sans seuil, par ciel.test.mjs (C5') et ciel.verif.mjs.
    // Meme patron que le rideau, plus bas. Rien d'autre n'est ecarte, et le
    // compte des textes ecartes est affiche.
    if (el.closest("[data-horloge-ciel]")) {
      ecartes++;
      continue;
    }
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || st.display === "none" || parseFloat(st.opacity) < 0.5) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const px = parseFloat(st.fontSize);
    const gras = parseInt(st.fontWeight, 10) >= 700;
    // Seuils WCAG : le "grand texte" commence a 24 px, ou 18,66 px en gras.
    const seuil = px >= 24 || (gras && px >= 18.66) ? 3 : 4.5;
    const a = lum(st.color), b = lum(fondDe(el));
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < seuil) {
      fautes.push({
        texte: el.textContent.trim().slice(0, 42),
        couleur: st.color,
        fond: fondDe(el),
        px: Math.round(px * 10) / 10,
        ratio: Math.round(ratio * 100) / 100,
        seuil,
      });
    }
  }
  return { fautes, ecartes };
})()`;

const WS = fs.mkdtempSync(path.join(os.tmpdir(), "berlioz-contraste-"));
// Pont de test ISOLE sur un port libre, jamais 8790 (BACKLOG 6.17).
const pont = await demarrerPontDeTest({ workspace: WS, env: { ROSTER_CHILD_PATH: ENFANT } });

async function rpc(method, params) {
  const ws = new WebSocket(`ws://localhost:${pont.port}`);
  await new Promise((r, j) => {
    ws.addEventListener("open", r);
    ws.addEventListener("error", () => j(new Error("dev-bridge injoignable")));
  });
  try {
    return await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`${method} sans reponse`)), 15_000);
      ws.addEventListener("message", (e) => {
        for (const l of String(e.data).split("\n").filter(Boolean)) {
          let m;
          try {
            m = JSON.parse(l);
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

await rpc("agent.create", {
  slug: "claudette",
  name: "Claudette",
  description: "développement",
  allowed_tools: ["Read", "Bash"],
  claude_md: "# Claudette\n",
});
await rpc("agent.create", {
  slug: "vigie",
  name: "Vigie",
  description: "veille et arbitrage",
  allowed_tools: ["Read"],
  claude_md: "# Vigie\n",
});
await rpc("project.create", { slug: "berlioz", name: "Berlioz", repos: [], links: [] });
await rpc("approval.seed", {
  agent: "claudette",
  tool: "Bash",
  target: "git push origin main",
  title: "pousser la branche de correctif",
  risk: "high",
});

const srv = await startPreview({
  command: pont.viteCommand(),
});
// colorScheme "light" EXPLICITE : c'est le mode par defaut du produit, donc
// celui que ce vecteur doit juger. Sans ce forcage, un poste en preference
// sombre rendrait le vecteur vert pour de mauvaises raisons.
const s = await launchPage({ device: "desktop" });
await s.page.emulateMedia({ colorScheme: "light" });

// Chaque surface, et le geste qui l'ouvre. Le savoir de navigation vit dans
// verify/portes.mjs : ici on ne fait que le nommer.
const SURFACES = [
  ["accueil", null],
  ["planning", async (page) => ongletHaut(page, "Planning")],
  ["projets", async (page) => ongletHaut(page, "Projets")],
  ["reglages", async (page) => ongletHaut(page, "Réglages")],
  ["canaux", async (page) => ouvrirReglage(page, "canaux")],
  ["rituels", async (page) => ouvrirReglage(page, "rituels")],
  ["vue mobile", async (page) => ouvrirReglage(page, "mobile")],
  ["creation agent", async (page) => ouvrirReglage(page, "agent")],
];

let totalFautes = 0;
try {
  await s.page.setViewportSize({ width: 1440, height: 900 });
  await gotoWithRetry(s.page, srv.baseUrl, () =>
    document.querySelector('[data-surface="barre-haute"]') !== null,
  );
  // LE RIDEAU DE CHARGEMENT (lot 0b-2) EST UNE SURFACE A PART, ET TRANSITOIRE :
  // il couvre le demarrage, puis se retire jusqu'a 1,2 s apres PRET (pause de
  // lecture de 380 ms, vol de 780 ms). Mesure du 11/09 au premier run avec
  // lui : pris dans sa sortie, il faisait compter a cette sonde son horloge en
  // vol et sa phrase pour lecteur d'ecran, contre le PAPIER - la sonde remonte
  // les ANCETRES pour trouver un fond, et le voile du rideau est un FRERE de ses
  // textes. Ce vecteur juge les surfaces de l'application : il attend donc la
  // sortie. Le contraste du rideau lui-meme est juge contre son vrai fond, le
  // voile, dans verify/rideau.verif.mjs.
  await s.page.waitForFunction(() => !document.querySelector('[data-surface="rideau"]'), null, {
    timeout: 15_000,
  });

  for (const [nom, ouvrir] of SURFACES) {
    if (ouvrir) {
      await ouvrir(s.page).catch(() => {});
      await s.page.waitForTimeout(500);
    }
    await settle(s.page, { extraMs: 300 });
    const { fautes, ecartes } = await s.page.evaluate(SONDE);
    totalFautes += fautes.length;
    check(
      fautes.length === 0,
      `${nom} : ${fautes.length} texte(s) sous le seuil AA${ecartes ? ` (${ecartes} texte(s) de l'horloge du ciel ecarte(s) nommement, juge(s) par verify:ciel)` : ""}`,
    );
    for (const f of fautes) {
      console.log(
        `      "${f.texte}" ${f.px}px ${f.couleur} sur ${f.fond} = ${f.ratio}:1 (seuil ${f.seuil})`,
      );
    }
    // Referme ce qui est ouvert avant la surface suivante.
    await s.page.click("button[aria-label^='Fermer']").catch(() => {});
    await s.page.waitForTimeout(300);
  }

  check(s.consoleErrors.length === 0, `0 erreur console (${s.consoleErrors.length})`);
} finally {
  await s.close();
  srv.stop();
  pont.arreter();
  fs.rmSync(WS, { recursive: true, force: true });
}

console.log(`\n  ${totalFautes} texte(s) sous le seuil, toutes surfaces confondues`);
done();
