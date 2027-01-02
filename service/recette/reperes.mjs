// Ou cliquer dans la vraie fenetre : la page le dit elle-meme. Une position ecrite dans la recette se perimait a
// chaque retouche de l'accueil (le lien GitHub a bouge le 02/01/2027, et le clic tombait a cote sans le dire).
//
// La page reste celle de Berlioz, avec un script de plus : il ne fait que mesurer, et passe par la liaison que la page
// a deja ouverte avec le service (`graphe.placer`, que la recette recoit en `graphe.change`). Le geste, lui, est un vrai clic.
import fs from "node:fs";
import path from "node:path";
import { cliquer, vues } from "./ecran.mjs";
import { attendre } from "./outils.mjs";

// La fiche, et pas la ligne choisie : la fiche recouvre le centre de la ligne en s'ouvrant, qui n'a alors plus de repere.
export const REPERES = { lien: 'nav[aria-label="Links"] button[title^="https://github.com"]', agent: "[data-agent] > button", fiche: ".v2-fiche", fermer: ".v2-fiche [data-fermer]" };

// Tourne dans la page. Un element cache, recouvert ou encore en mouvement n'a pas de repere.
function mesurer(selecteurs, suivis) {
  const ouverte = Math.round(performance.timeOrigin);
  let liaison = null;
  const Vraie = window.WebSocket;
  window.WebSocket = class extends Vraie { constructor(...a) { super(...a); liaison = this; } };
  const envoyer = (nom, x, y) => liaison?.readyState === 1 && (liaison.send(JSON.stringify({ id: "repere", method: "graphe.placer", params: { nom, x, y } })), true);

  // Ce qui arrive, dans l'ordre : garde tant que la page n'a pas de liaison.
  const journal = [];
  let n = 0;
  const noter = (genre, cle, valeur = "") => journal.push(`${genre} ${cle} ${ouverte} ${n++} ${String(valeur).slice(0, 4000)}`);
  const vider = () => { while (journal.length && envoyer(journal[0], 0, 0)) journal.shift(); };

  // Un trait du graphe fait un coude : le centre de son cadre tombe a cote, le milieu de sa ligne est dessus.
  const milieu = (e, r) => {
    const trace = e.querySelector(":scope > polyline");
    if (!trace) return [r.x + r.width / 2, r.y + r.height / 2];
    const q = trace.getPointAtLength(trace.getTotalLength() / 2).matrixTransform(trace.getScreenCTM());
    return [q.x, q.y];
  };

  const vu = {};
  const dit = {};
  setInterval(() => {
    vider();
    for (const [cle, selecteur] of Object.entries(selecteurs)) {
      const e = document.querySelector(selecteur);
      const r = e?.getBoundingClientRect();
      const [x, y] = r ? milieu(e, r).map(Math.round) : [-1, -1];
      const ici = r?.width && e.contains(document.elementFromPoint(x, y)) ? [x, y] : [-1, -1];
      if (String(ici) === String(vu[cle]) && String(ici) !== String(dit[cle]) && envoyer(`repere ${cle} ${ouverte}`, ...ici)) dit[cle] = ici;
      vu[cle] = ici;
    }
  }, 150);
  addEventListener("click", (c) => { for (const [cle, s] of Object.entries(selecteurs)) if (c.isTrusted && c.target.closest(s)) noter("clic", cle); vider(); }, true);

  // Un etat peut ne durer qu'un instant : suivi a chaque changement de la page, pas a la cadence des reperes.
  const dernier = {};
  // « @nom » un attribut, « # selecteur » combien, sinon le texte de ce que le selecteur trouve, « . » l'element lui-meme.
  const lire = (e, champ) => (champ[0] === "@" ? e.getAttribute(champ.slice(1)) ?? "-" : champ[0] === "#" ? String(e.querySelectorAll(champ.slice(1)).length)
    : (champ === "." ? e : e.querySelector(champ))?.textContent.replace(/\s+/g, " ").trim().slice(0, 60) ?? "-");
  new MutationObserver(() => {
    for (const [cle, suivi] of Object.entries(suivis)) {
      const [selecteur, ...attributs] = suivi.tous ? [suivi.tous] : suivi;
      const e = document.querySelector(selecteur);
      const valeur = !e ? "" : suivi.tous ? [...document.querySelectorAll(selecteur)].map((x) => suivi.champs.map((c) => lire(x, c)).join(" ~ ")).join(" | ")
        : attributs.length ? attributs.map((a) => e.getAttribute(a) ?? "-").join("/") : e.textContent;
      if (valeur !== (dernier[cle] ?? "")) noter("suivi", cle, dernier[cle] = valeur);
    }
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });

  // En capture : un fichier qui ne se charge pas ne remonte pas jusqu'a la fenetre.
  addEventListener("error", (e) => noter("erreur", "page", e.message || `${e.target?.tagName} ${e.target?.src ?? e.target?.href}`), true);
  addEventListener("unhandledrejection", (e) => noter("erreur", "promesse", e.reason?.message ?? e.reason));
  addEventListener("securitypolicyviolation", (e) => noter("erreur", "politique", `${e.violatedDirective} ${e.blockedURI}`), true);
  const dire = console.error;
  console.error = (...a) => { noter("erreur", "console", a.map(String).join(" ")); dire.apply(console, a); };
}

/** Ajoute les reperes, `{ cle: selecteur }`, a une page d'essai : une copie, jamais la fenetre construite.
 *  `suivis` : `{ cle: [selecteur, ...attributs] }`, le texte sans attribut ; ou `{ cle: { tous: selecteur, champs } }`, une
 *  ligne par element, separees par « | ». `plus` : du script en plus, pour un sabotage. */
export function poserReperes(dossier, selecteurs = REPERES, suivis = {}, plus = "") {
  const page = path.join(dossier, "v2.html");
  const html = fs.readFileSync(page, "utf8");
  // Avant les scripts de la page : il doit voir passer sa liaison.
  const balise = '<head><script src="/reperes.js"></script>';
  if (!html.includes("<head>")) throw new Error(`${page} : pas de <head> ou poser les reperes`);
  if (!html.includes(balise)) fs.writeFileSync(page, html.replace("<head>", balise));
  fs.writeFileSync(path.join(dossier, "reperes.js"), `(${mesurer})(${JSON.stringify(selecteurs)}, ${JSON.stringify(suivis)});\n${plus}`);
}

const places = (f) => f.evenements.findLast((e) => e.event === "graphe.change")?.params.positions ?? {};

/** Ce que la page ouverte apres `depuis` a note, dans l'ordre : `clic`, `suivi` ou `erreur`. */
export const journal = (f, genre, depuis, cle = null) => Object.keys(places(f)).map((nom) => /^(\S+) (\S+) (\d+) (\d+) (.*)$/s.exec(nom))
  .filter((m) => m && m[1] === genre && Number(m[3]) >= depuis && (!cle || m[2] === cle))
  .sort((a, b) => a[3] - b[3] || a[4] - b[4]).map((m) => (cle ? m[5] : `${m[2]} : ${m[5]}`));

/** La place d'un repere a l'instant, [x, y], dans la page ouverte apres `depuis` ; `null` s'il ne se montre pas. */
export const ici = (f, cle, depuis) => {
  const la = places(f);
  const debut = `repere ${cle} `;
  const [nom] = Object.keys(la).filter((n) => n.startsWith(debut) && Number(n.slice(debut.length)) >= depuis).sort().reverse();
  return nom && la[nom].x >= 0 ? [la[nom].x, la[nom].y] : null;
};
export const repere = (f, cle, depuis, ms = 8000) => attendre(() => ici(f, cle, depuis), ms);

/** Un vrai clic, la ou la page dit que la chose est. Rend la place, si la page confirme avoir recu le clic dessus. */
export async function toucher(f, cle, depuis) {
  const place = await repere(f, cle, depuis);
  if (!place) return null;
  const avant = journal(f, "clic", depuis, cle).length;
  cliquer(vues("Berlioz")[0], ...place);
  return await attendre(() => journal(f, "clic", depuis, cle).length > avant, 3000) && place;
}

/** L'agent ouvert d'un clic sur sa ligne. La page retient la fiche d'une ouverture a l'autre : deja la, le clic ne prouverait rien. */
export async function ouvrirAgent(f, depuis) {
  if (!await repere(f, "agent", depuis) || ici(f, "fiche", depuis)) return null;
  const place = await toucher(f, "agent", depuis);
  return place && await repere(f, "fiche", depuis) && place;
}
