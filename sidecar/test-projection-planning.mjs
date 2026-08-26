// LE MAGASIN DE PROJECTION DU PLANNING - vecteur du Lot A (2026-08-26).
//
// CE QU'IL JUGE, et pourquoi il existe. Le planning devient une PROJECTION
// VIVANTE du backlog deja persiste dans les fiches de chaque agent : l'agent
// pousse un INSTANTANE de son backlog (porte nommee `backlog_push`), le moteur
// n'en tient PAS une seconde copie. Trois proprietes portent ce contrat, et
// chacune a son levier de falsification (regle 9, forme sabotage.mjs) :
//
//   G1  toute carte est reliee a un agent. Un instantane sans agent est refuse.
//       Levier planning-carte-sans-agent : le refus saute, une carte orpheline
//       passe. En production l'agent est IMPOSE par le canal IPC (supervisor,
//       comme le `from` du bus et le demandeur d'arbitrage) : la garantie est
//       donc STRUCTURELLE cote porte, et ce levier est le moyen qui la verifie
//       - exactement le motif de `suivi-enregistre-comme-agent`.
//   G2  reecriture COMPLETE a chaque push (comme TodoWrite), pas de copie
//       parallele. Un chantier retire de la fiche puis re-pousse disparait.
//       Levier planning-instantane-fusion : le push FUSIONNE au lieu de
//       remplacer, un chantier retire survit -> le tableau accumule une copie
//       que la fiche ne porte plus (la double tenue que le contrat interdit).
//   G3  un agent qui a pousse apparait, meme si son backlog est VIDE et qu'il
//       n'a aucun ordre. "Pousse-vide" (je suis la, rien en backlog) n'est pas
//       "jamais pousse" (absent). Levier planning-solo-masque : la projection
//       exige au moins une carte, l'agent solo au backlog vide disparait de
//       l'ecran fait pour voir qui travaille.
//
// La cloture de partition (verifierProjectionPlanning) protege l'AJOUT futur
// d'un champ : toute cle produite par un item est SERVIE ou ECARTEE-AVEC-MOTIF,
// et une preuve portant sur zero cle doit echouer (jamais un vert vide).
//
// Vecteur ET falsif : vert sans levier, rouge sous chacun des trois leviers.
// Usage : node test-projection-planning.mjs   (exit 0 = tout passe)

import {
  creerMagasinPlanning,
  poserInstantane,
  projeterPlanning,
  retirerAgent,
  verifierProjectionPlanning,
  SERVIS_ITEM,
} from "./src/projects/projection-planning.mjs";

let echecs = 0;
function check(cond, libelle) {
  if (cond) console.log(`OK   ${libelle}`);
  else {
    echecs++;
    console.log(`FAIL ${libelle}`);
  }
}
function jette(fn) {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

const AT = "2026-08-26T20:00:00.000Z";

// ---------------------------------------------------------------------------
// CONTROLE POSITIF - la porte s'ouvre, et ce qui la franchit ARRIVE.
// En premier a dessein : un magasin qui refuserait tout rendrait les refus
// ci-dessous verts sans rien prouver.
// ---------------------------------------------------------------------------
{
  const m = creerMagasinPlanning();
  const r = poserInstantane(m, "claudette", [
    { ref: "planning-refonte", titre: "Refonte planning projection vivante" },
    { ref: "lot-a-socle", titre: "Socle porte + magasin" },
  ], AT);
  check(r.count === 2, "POSITIF-1 : le push rend le nombre de cartes posees");

  const vue = projeterPlanning(m);
  const ligne = vue.find((l) => l.agent === "claudette");
  check(!!ligne, "POSITIF-2 : l'agent qui a pousse apparait dans la projection");
  check(ligne?.cartes?.length === 2, "POSITIF-3 : ses deux cartes sont projetees");
  check(
    ligne?.cartes?.[0]?.ref === "planning-refonte" &&
      ligne?.cartes?.[0]?.titre === "Refonte planning projection vivante",
    "POSITIF-4 : chaque carte porte ref + titre, servis tels quels"
  );
  check(ligne?.pushed_at === AT, "POSITIF-5 : l'instant du push est transporte");
}

// ---------------------------------------------------------------------------
// G1 - toute carte est reliee a un agent. Levier planning-carte-sans-agent.
// ---------------------------------------------------------------------------
{
  const m = creerMagasinPlanning();
  const items = [{ ref: "x", titre: "sans agent" }];
  check(
    jette(() => poserInstantane(m, "", items, AT)),
    "G1 : un instantane sans agent (slug vide) est refuse"
  );
  check(
    jette(() => poserInstantane(m, null, items, AT)),
    "G1b : un instantane sans agent (slug null) est refuse"
  );
}

// ---------------------------------------------------------------------------
// VALIDATION du schema minimal : un item doit porter ref ET titre.
// ---------------------------------------------------------------------------
{
  const m = creerMagasinPlanning();
  check(
    jette(() => poserInstantane(m, "claudette", [{ titre: "sans ref" }], AT)),
    "SCHEMA-1 : un item sans ref est refuse"
  );
  check(
    jette(() => poserInstantane(m, "claudette", [{ ref: "sans-titre" }], AT)),
    "SCHEMA-2 : un item sans titre est refuse"
  );
  check(
    jette(() => poserInstantane(m, "claudette", "pas-un-tableau", AT)),
    "SCHEMA-3 : un instantane qui n'est pas une liste est refuse"
  );
  // Un backlog VIDE est un enonce valide ("rien en backlog"), pas une erreur.
  check(
    !jette(() => poserInstantane(m, "claudette", [], AT)),
    "SCHEMA-4 : un instantane vide est accepte (backlog vide, pas une erreur)"
  );
}

// ---------------------------------------------------------------------------
// G2 - reecriture COMPLETE, pas de copie parallele. Levier
// planning-instantane-fusion.
// ---------------------------------------------------------------------------
{
  const m = creerMagasinPlanning();
  poserInstantane(m, "claudette", [
    { ref: "a", titre: "chantier A" },
    { ref: "b", titre: "chantier B" },
  ], AT);
  // La fiche a change : B est retire, l'agent re-pousse sans B.
  poserInstantane(m, "claudette", [{ ref: "a", titre: "chantier A" }], AT);
  const ligne = projeterPlanning(m).find((l) => l.agent === "claudette");
  const refs = (ligne?.cartes ?? []).map((c) => c.ref);
  check(
    refs.length === 1 && refs[0] === "a",
    "G2 : un chantier retire de la fiche puis re-pousse disparait (pas de copie parallele)"
  );
}
{
  // Divergence structurelle : sans re-push, la projection ne bouge pas. Elle
  // ne relit aucune fiche - elle ne porte que le dernier push.
  const m = creerMagasinPlanning();
  poserInstantane(m, "claudette", [{ ref: "a", titre: "A" }], AT);
  const v1 = JSON.stringify(projeterPlanning(m));
  const v2 = JSON.stringify(projeterPlanning(m));
  check(v1 === v2, "G2b : sans re-push, la projection est stable (aucune relecture de source)");
}

// ---------------------------------------------------------------------------
// G3 - un agent qui a pousse apparait, meme backlog vide, meme sans ordre.
// Levier planning-solo-masque.
// ---------------------------------------------------------------------------
{
  const m = creerMagasinPlanning();
  poserInstantane(m, "solo", [{ ref: "s1", titre: "chantier solo" }], AT);
  check(
    projeterPlanning(m).some((l) => l.agent === "solo"),
    "G3 : un agent solo (sans ordre) apparait via son instantane"
  );
}
{
  const m = creerMagasinPlanning();
  poserInstantane(m, "frais", [], AT);
  check(
    projeterPlanning(m).some((l) => l.agent === "frais"),
    "G3b : un agent au backlog vide apparait (pousse-vide n'est pas absent)"
  );
}

// ---------------------------------------------------------------------------
// RETRAIT PAR AGENT (Lot B) - retirer un agent n'affecte QUE le sien. C'est
// l'operation que le handler session appelle au changement de session_id ; le
// scope (seulement le sien) est la garantie que le levier du Lot B protege.
// ---------------------------------------------------------------------------
{
  const m = creerMagasinPlanning();
  poserInstantane(m, "a1", [{ ref: "x", titre: "X" }], AT);
  poserInstantane(m, "a2", [{ ref: "y", titre: "Y" }], AT);
  check(retirerAgent(m, "a1") === true, "RETRAIT-1 : retirer un agent present rend true");
  const vue = projeterPlanning(m);
  check(!vue.some((l) => l.agent === "a1"), "RETRAIT-2 : l'agent retire disparait de la projection");
  check(vue.some((l) => l.agent === "a2"), "RETRAIT-3 : les autres agents restent intacts");
  check(retirerAgent(m, "inconnu") === false, "RETRAIT-4 : retirer un agent absent rend false");
}

// ---------------------------------------------------------------------------
// CLOTURE DE PARTITION - toute cle produite est servie ou ecartee ; une preuve
// portant sur zero cle echoue.
// ---------------------------------------------------------------------------
{
  check(
    Object.keys(SERVIS_ITEM).sort().join(",") === "ref,titre",
    "PARTITION-1 : le schema minimal servi est exactement {ref, titre}"
  );
  check(
    verifierProjectionPlanning(["ref", "titre"]).length === 0,
    "PARTITION-2 : un item {ref, titre} est entierement declare (clos)"
  );
  check(
    verifierProjectionPlanning([]).length > 0,
    "PARTITION-3 : une preuve portant sur zero cle echoue, jamais un vert vide"
  );
  const manques = verifierProjectionPlanning(["ref", "titre", "inconnu"]);
  check(
    manques.some((s) => s.includes("inconnu")),
    "PARTITION-4 : une cle produite ni servie ni ecartee est nommee"
  );
}

console.log(
  echecs === 0 ? "\nPROJECTION PLANNING : tout est vert" : `\nPROJECTION PLANNING : ${echecs} echec(s)`
);
process.exit(echecs === 0 ? 0 : 1);
