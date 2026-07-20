// Gabarit DETERMINISTE des rituels. Aucun appel LLM.
//
// Ce n'est pas une V1 degradee en attendant un resume genere : c'est la
// seule version dont on puisse PROUVER qu'elle ne ment pas. Un gabarit
// deterministe produit exactement ce que les donnees contiennent, donc un
// vecteur peut verifier qu'aucun element absent de l'agregation n'apparait
// dans le texte. Avec un resume genere, cette garantie devient
// invérifiable : on ne peut pas tester qu'un modele n'a rien ajoute.
//
// Regle jumelle : un rituel qui n'a rien a dire le DIT. Pas de phrase de
// remplissage, pas de section vide presentee comme si elle avait du
// contenu. Meme exigence que "ne rien inventer" de l'observabilite.

import { sabotaged } from "../sabotage.mjs";

const RIEN_BRIEF = "Rien de nouveau depuis le dernier brief.";
const RIEN_DIGEST = "Rien de nouveau depuis le dernier digest.";

function section(titre, lignes) {
  // une section VIDE n'est pas affichee : l'afficher laisserait croire
  // qu'on a regarde et trouve un contenu nul, alors qu'il n'y a rien.
  if (!lignes.length) return null;
  return [`${titre} (${lignes.length})`, ...lignes.map((l) => `  - ${l}`)].join("\n");
}

function ageEnHeures(iso, maintenant) {
  if (!iso) return null;
  return Math.floor((maintenant - new Date(iso).getTime()) / 3_600_000);
}

/**
 * BRIEF : ce qui attend l'utilisateur, ce qui est prevu, ce qui a bouge.
 * @param {object} digest sortie de buildDigest (aucune agregation refaite ici)
 * @param {object} depuis marqueur du dernier brief {at, seen_order_ids[]}
 */
export function renderBrief({ digest, depuis, maintenant = Date.now(), enRetard = null }) {
  const lignes = [];
  const t = new Date(maintenant);
  lignes.push(`Brief ${digest.slug} - ${t.toLocaleDateString("fr-FR")} ${t.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`);
  if (enRetard) {
    lignes.push(
      `(rituel EN RETARD : prevu ${enRetard.prevu}, execute maintenant - un seul rattrapage, pas de rafale)`
    );
  }
  lignes.push("");

  const sections = [];

  // 1. CE QUI T'ATTEND - la section la plus utile
  const attend = (digest.blockers ?? []).map((b) => {
    const h = ageEnHeures(b.since, maintenant);
    const age = h === null ? "" : h >= 24 ? ` [${Math.floor(h / 24)} j]` : ` [${h} h]`;
    if (b.kind === "order-blocked")
      return `bloque : ${b.title} (${b.agent})${age} - ${b.reason ?? "sans motif"}`;
    if (b.kind === "order-sans-ack-24h")
      return `sans accuse : ${b.title} (${b.agent})${age}`;
    if (b.kind === "approbation-en-attente")
      return `approbation ${b.risk} : ${b.title} (${b.agent})${age}`;
    return `${b.kind} : ${b.title ?? ""}`;
  });
  sections.push(section("CE QUI T'ATTEND", attend));

  // 2. CE QUI EST PREVU - deduit, jamais saisi
  const prevu = (digest.prevu ?? []).map((p) =>
    p.kind === "ordre-en-cours"
      ? `en cours : ${p.title} (${p.agent})`
      : `chantier sans ordre : ${p.title}`
  );
  sections.push(section("CE QUI EST PREVU", prevu));

  // 3. CE QUI A BOUGE depuis le dernier brief
  const dejaVus = new Set(depuis?.seen_order_ids ?? []);
  const bouge = (digest.orders ?? [])
    .filter((o) => !dejaVus.has(o.order_id))
    .map((o) => `${o.status} : ${o.title} (${o.to})`);
  sections.push(section("CE QUI A BOUGE", bouge));

  const corps = sections.filter(Boolean);

  if (!corps.length) {
    // sabotage ritual-meuble : fabrique du contenu quand il n'y a rien
    if (sabotaged("ritual-meuble")) {
      lignes.push("CE QUI T'ATTEND (0)");
      lignes.push("  - rien a signaler pour le moment, tout avance bien");
      lignes.push("");
      lignes.push("CE QUI EST PREVU (0)");
      lignes.push("  - la journee s'annonce calme");
      return { text: lignes.join("\n"), vide: false, sections: 2 };
    }
    lignes.push(RIEN_BRIEF);
    return { text: lignes.join("\n"), vide: true, sections: 0 };
  }

  lignes.push(corps.join("\n\n"));
  return { text: lignes.join("\n"), vide: false, sections: corps.length };
}

/**
 * DIGEST : ce qui a ete livre/decide/approuve, et ce qui RESTE OUVERT.
 * Le report est explicite : un item ouvert qui disparait silencieusement
 * d'un digest a l'autre est exactement ce qu'on reproche aux suivis
 * manuels.
 */
export function renderDigest({ digest, depuis, maintenant = Date.now(), enRetard = null }) {
  const lignes = [];
  const t = new Date(maintenant);
  lignes.push(`Digest ${digest.slug} - ${t.toLocaleDateString("fr-FR")}`);
  if (enRetard) lignes.push(`(rituel EN RETARD : prevu ${enRetard.prevu})`);
  lignes.push("");

  const dejaVus = new Set(depuis?.seen_order_ids ?? []);
  const sections = [];

  const livres = (digest.orders ?? [])
    .filter((o) => o.status === "done" && !dejaVus.has(o.order_id))
    .map((o) => `${o.title} (${o.to})${o.summary ? ` - ${o.summary}` : ""}`);
  sections.push(section("LIVRE", livres));

  const decisions = (digest.approvals?.recent ?? []).map(
    (a) => `${a.status === "approved" ? "approuve" : a.status} : ${a.title} (${a.agent})`
  );
  sections.push(section("DECIDE", decisions));

  // REPORT EXPLICITE : tout ce qui reste ouvert est nomme, avec son age.
  const ouverts = [
    ...(digest.orders ?? [])
      .filter((o) => o.status !== "done")
      .map((o) => {
        const h = ageEnHeures(o.dispatched_at, maintenant);
        return `${o.status} : ${o.title} (${o.to})${h !== null && h >= 24 ? ` - ouvert depuis ${Math.floor(h / 24)} j` : ""}`;
      }),
    ...(digest.approvals?.pending ?? []).map((a) => `approbation en attente : ${a.title}`),
  ];
  sections.push(section("RESTE OUVERT (reporte)", ouverts));

  const corps = sections.filter(Boolean);
  if (!corps.length) {
    lignes.push(RIEN_DIGEST);
    return { text: lignes.join("\n"), vide: true, sections: 0 };
  }
  lignes.push(corps.join("\n\n"));
  return { text: lignes.join("\n"), vide: false, sections: corps.length };
}
