// PROVIDERS DE L'ÉCRAN RÉGLAGES - ce que ce test garde, et comment il sait échouer.
//
// Le lot 1 a ajouté un champ `provider` aux catalogues et une table ouverte pour
// les MCP. Trois défauts sont possibles, et AUCUN des trois ne lève d'exception
// en production : ils rangent l'item au mauvais endroit, en silence. C'est
// exactement pour cette famille-là qu'un test vaut quelque chose.
//
//   1. un `provider` mal orthographié -> l'item perd son groupe ;
//   2. un serveur MCP inconnu rangé sous "Maison" -> un import tiers passe pour
//      du code de Matteo ;
//   3. le renommage des libellés a touché une clé de JOINTURE -> le statut des
//      connecteurs se joint dans le vide.
//
// Le (3) est le risque réel du lot : les libellés connecteurs ont été réécrits
// (retrait du préfixe "claude.ai"), et la jointure du statut se fait dans le
// MÊME objet, sur `url`. Un test qui ne regarderait que les nouveaux champs
// serait vert en laissant la régression passer à côté de lui.
//
// Falsification (règle 9) :
//   ROSTER_SABOTAGE=providers-defaut-maison    -> doit rougir sur le défaut
//   ROSTER_SABOTAGE=providers-coherence-muette -> doit rougir sur la garde

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  PROVIDERS,
  PROVIDER_MCP,
  NON_ATTRIBUE,
  MAISON,
  providerDeMcp,
  nomProvider,
  verifierCoherence,
} from "./src/mcp/providers.mjs";
import { CATALOGUE } from "./src/mcp/connecteurs-par-agent.mjs";
import { CATALOGUE_PLUGINS } from "./src/mcp/skills-plugins-par-agent.mjs";
import { mapperStatuts } from "./src/mcp/statut-connecteurs.mjs";

test("aucun provider référencé ne pointe dans le vide", () => {
  const manquements = verifierCoherence({
    connecteurs: CATALOGUE,
    plugins: CATALOGUE_PLUGINS,
  });
  assert.deepEqual(manquements, [], `références cassées : ${manquements.join(" | ")}`);
});

test("la garde de cohérence sait accuser (contrôle positif)", () => {
  // Sans ce cas, le test précédent serait satisfait par une garde qui ne
  // regarde rien - une preuve portant sur zéro élément doit échouer, pas
  // passer. On lui donne donc un catalogue fautif et on exige qu'elle le dise.
  const fautifs = verifierCoherence({
    faux: {
      "id-sans-provider": { nom: "x" },
      "id-provider-inconnu": { nom: "y", provider: "provider-qui-nexiste-pas" },
    },
  });
  assert.equal(fautifs.length, 2, `attendu 2 manquements, vu ${fautifs.length}`);
  assert.match(fautifs.join(" "), /aucun provider déclaré/);
  assert.match(fautifs.join(" "), /absent de PROVIDERS/);
});

test("un serveur MCP inconnu tombe en Non attribué, JAMAIS en Maison", () => {
  // Le coeur de l'arbitrage du 09/09. La table MCP est ouverte : n'importe quel
  // .mcp.json importé y fait entrer un nom qu'on n'a pas prévu.
  for (const inconnu of ["serveur-jamais-vu", "pencil", "figma", ""]) {
    const p = providerDeMcp(inconnu);
    assert.equal(p, NON_ATTRIBUE, `"${inconnu}" devrait être non attribué, vu "${p}"`);
    assert.notEqual(p, MAISON, `"${inconnu}" ne doit jamais passer pour du code maison`);
  }
});

test("providerDeMcp rend toujours un id nommable, jamais undefined", () => {
  for (const nom of [...Object.keys(PROVIDER_MCP), "inconnu-total"]) {
    const id = providerDeMcp(nom);
    assert.ok(PROVIDERS[id], `"${nom}" -> "${id}" absent de PROVIDERS`);
    assert.ok(nomProvider(id).length > 0);
  }
});

test("Maison reste une attribution positive et rare", () => {
  // Si "Maison" se mettait à ramasser du monde, c'est que le défaut a glissé.
  const maison = Object.entries(PROVIDER_MCP).filter(([, p]) => p === MAISON);
  assert.deepEqual(
    maison.map(([n]) => n),
    ["claude-peers"],
    "Maison ne doit contenir que ce que Matteo a écrit lui-même",
  );
});

test("pencil n'est PAS mappé : son extension a disparu du disque", () => {
  // Régression sur une décision, pas sur du code : mapper pencil serait une
  // affirmation non établie (règle 13), l'extension n'étant plus lisible.
  assert.equal(
    Object.prototype.hasOwnProperty.call(PROVIDER_MCP, "pencil"),
    false,
    "pencil doit rester non attribué tant qu'aucune métadonnée n'est lisible",
  );
});

test("le renommage des libellés n'a pas touché la clé de jointure du statut", () => {
  // LE contrôle qui compte pour ce lot. `nom` a été réécrit ; `url` est ce qui
  // joint le statut réel. On rejoue la jointure sur des entrées de la forme
  // rendue par mcpServerStatus, avec les URLs du catalogue.
  const entrees = Object.values(CATALOGUE).map((def) => ({
    config: { type: "claudeai-proxy", url: def.url },
    status: "connected",
  }));
  const statuts = mapperStatuts(entrees);
  for (const id of Object.keys(CATALOGUE)) {
    assert.equal(statuts[id], "connected", `${id} ne se joint plus par son url`);
  }
});

test("la jointure du statut sait rendre absent (contrôle positif)", () => {
  // Le test précédent serait vert si mapperStatuts rendait "connected" pour
  // tout le monde. On exige donc qu'il sache dire l'inverse sur une session
  // qui ne porte aucun connecteur.
  const statuts = mapperStatuts([]);
  for (const id of Object.keys(CATALOGUE)) {
    assert.equal(statuts[id], "absent", `${id} devrait être absent sans mesure`);
  }
});

test("les libellés connecteurs ne reportent plus le préfixe de leur section", () => {
  for (const [id, def] of Object.entries(CATALOGUE)) {
    assert.ok(def.nom?.length, `${id} sans libellé`);
    assert.doesNotMatch(def.nom, /claude\.ai/i, `${id} porte encore le préfixe claude.ai`);
  }
});

test("les trois catalogues couvrent des providers tous nommables", () => {
  const utilises = new Set([
    ...Object.values(CATALOGUE).map((d) => d.provider),
    ...Object.values(CATALOGUE_PLUGINS).map((d) => d.provider),
    ...Object.values(PROVIDER_MCP),
  ]);
  assert.ok(utilises.size >= 10, `couverture suspecte : ${utilises.size} providers utilisés`);
  for (const p of utilises) assert.ok(PROVIDERS[p], `provider "${p}" utilisé mais non déclaré`);
});

test("chaque provider déclaré a son glyphe dessiné", () => {
  // COUVERTURE ENTRE DEUX FICHIERS QUI VONT DÉRIVER : le registre vit dans le
  // moteur (providers.mjs), les dessins dans l'interface (icones-provider.tsx).
  // Rien ne les relie à l'exécution - un provider ajouté sans glyphe rend le
  // neutre, ce qui est correct mais muet. Ce test est le seul endroit qui le
  // dira.
  //
  // CE QU'IL MESURE, ET PAS PLUS : il LIT LA SOURCE du composant, il ne l'importe
  // pas (c'est du TSX, hors de portée de node --test). Il constate donc qu'une
  // clé est écrite, jamais que le tracé rendu est correct.
  const src = readFileSync(new URL("../src/components/roster/icones-provider.tsx", import.meta.url), "utf8");
  const bloc = src.slice(src.indexOf("const GLYPHES"), src.indexOf("export function IconeProvider"));
  assert.ok(bloc.length > 200, "bloc GLYPHES introuvable : ce test ne mesure plus rien");

  const dessines = new Set(
    [...bloc.matchAll(/^ {2}"?([a-z0-9-]+)"?:/gm)].map((m) => m[1]),
  );
  // Contrôle positif : si l'extraction rendait un ensemble vide ou minuscule,
  // la boucle ci-dessous passerait sans rien vérifier.
  assert.ok(dessines.size >= 10, `extraction suspecte : ${dessines.size} glyphes trouvés`);

  const manquants = Object.keys(PROVIDERS).filter((id) => !dessines.has(id));
  assert.deepEqual(manquants, [], `providers sans glyphe : ${manquants.join(", ")}`);
});
