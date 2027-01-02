// Ou cliquer dans la vraie fenetre : la page le dit elle-meme. Une position ecrite dans la recette se perimait a
// chaque retouche de l'accueil (le lien GitHub a bouge le 02/01/2027, et le clic tombait a cote sans le dire).
//
// La page reste celle de Berlioz, avec un script de plus : il ne fait que mesurer, et passe par la liaison que la page
// a deja ouverte avec le service (`graphe.placer`, que la recette recoit en `graphe.change`). Le geste, lui, est un vrai clic.
import fs from "node:fs";
import path from "node:path";
import { attendre } from "./outils.mjs";

// Tourne dans la page. Un element cache, recouvert ou encore en mouvement n'a pas de repere.
function mesurer(selecteurs) {
  const ouverte = Math.round(performance.timeOrigin);
  let liaison = null;
  const Vraie = window.WebSocket;
  window.WebSocket = class extends Vraie { constructor(...a) { super(...a); liaison = this; } };
  const dire = (cle, x, y) => liaison?.readyState === 1 && (liaison.send(JSON.stringify({ id: "repere", method: "graphe.placer", params: { nom: `repere ${cle} ${ouverte}`, x, y } })), true);
  const vu = {};
  const dit = {};
  setInterval(() => {
    for (const [cle, selecteur] of Object.entries(selecteurs)) {
      const e = document.querySelector(selecteur);
      const r = e?.getBoundingClientRect();
      const [x, y] = r ? [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)] : [-1, -1];
      const ici = r?.width && e.contains(document.elementFromPoint(x, y)) ? [x, y] : [-1, -1];
      if (String(ici) === String(vu[cle]) && String(ici) !== String(dit[cle]) && dire(cle, ...ici)) dit[cle] = ici;
      vu[cle] = ici;
    }
  }, 150);
  addEventListener("click", (c) => { for (const [cle, s] of Object.entries(selecteurs)) if (c.isTrusted && c.target.closest(s)) dire(`clic-${cle}`, c.clientX, c.clientY); }, true);
}

/** Une copie de la fenetre construite, avec ses reperes : `{ cle: selecteur }`. */
export function poserReperes(fenetre, copie, selecteurs) {
  fs.cpSync(fs.realpathSync(fenetre), copie, { recursive: true });
  const page = path.join(copie, "v2.html");
  const html = fs.readFileSync(page, "utf8");
  // Avant les scripts de la page : il doit voir passer sa liaison.
  if (!html.includes("<head>")) throw new Error(`${page} : pas de <head> ou poser les reperes`);
  fs.writeFileSync(page, html.replace("<head>", '<head><script src="/reperes.js"></script>'));
  fs.writeFileSync(path.join(copie, "reperes.js"), `(${mesurer})(${JSON.stringify(selecteurs)});`);
  return copie;
}

/** La place d'un repere, [x, y], dans une page ouverte apres `depuis` ; `null` s'il ne se montre pas. */
export const repere = (f, cle, depuis, ms = 8000) => attendre(() => {
  const places = f.evenements.findLast((e) => e.event === "graphe.change")?.params.positions ?? {};
  const debut = `repere ${cle} `;
  const [nom] = Object.keys(places).filter((n) => n.startsWith(debut) && Number(n.slice(debut.length)) >= depuis).sort().reverse();
  return nom && places[nom].x >= 0 ? [places[nom].x, places[nom].y] : null;
}, ms);
