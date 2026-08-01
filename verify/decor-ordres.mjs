// DECOR D'ORDRES POUR LES VECTEURS DE CAPTURE.
//
// POURQUOI CE FICHIER EXISTE (lot 1, 01/08).
//
// Jusqu'ici, les vecteurs de capture posaient leur decor en appelant
// `bus.publish` avec `type: "order"`. C'etait le VERBE DE PRODUCTION : fixture
// et production empruntaient la meme porte, et c'est pour cette raison que la
// garantie « une fixture ne doit pas pouvoir se faire passer pour de la
// production » n'avait pas de formulation possible - il n'y avait rien a
// distinguer.
//
// Depuis, l'ordre a sa porte (`order.dispatch`) et la porte brute est fermee.
// Le decor ne peut donc plus emprunter ni l'une ni l'autre :
//
//   - la porte brute est fermee, et c'est le but ;
//   - la porte nommee GENERE l'identifiant et HORODATE A L'INSTANT. Or un
//     decor de capture a precisement besoin du contraire : des identifiants
//     stables ("2026-07-26-0900-claudette-socle" se lit sur la carte) et des
//     evenements PLACES DANS LE PASSE ("bloque il y a 57 min", "livre il y a
//     3 h", "echeance dans 6 h"). Une porte de production a raison de refuser
//     d'antidater ; c'est le decor qui a besoin d'un passe, pas le produit.
//
// LA SOLUTION RETENUE : le decor n'emprunte PLUS AUCUNE PORTE. Il ecrit les
// fichiers de bus de l'espace de travail qu'il possede - un dossier jetable
// qu'il vient de creer. Ce n'est pas un chemin derobe dans le produit : c'est
// un decor qui pose ses meubles chez lui.
//
// CE QU'ON PERD, ET COMMENT ON LE RATTRAPE. En court-circuitant `bus.publish`,
// on perd `validateEnvelope`, donc le decor pourrait ecrire des enveloppes
// malformees et les vecteurs seraient verts sur du bruit - c'est exactement le
// defaut deja rencontre ici le 26/07, quand ce vecteur inventait un format
// `orders/<id>.json` que le moteur ne lisait pas. On importe donc le
// validateur DU PRODUIT et on refuse tout ce qu'il refuse. Validation sans
// porte.
//
// L'ALTERNATIVE ECARTEE : donner a `order.dispatch` un parametre d'horodatage
// utilisable par les tests. Ce serait rouvrir la porte qu'on vient de fermer,
// avec un nom plus poli.

import fs from "node:fs";
import path from "node:path";
import { validateEnvelope } from "../sidecar/src/bus.mjs";

/**
 * Pose une enveloppe dans l'espace de travail, sans passer par le superviseur.
 *
 * Ecrit dans l'INBOX du destinataire seulement : `readAllEnvelopes` lit inbox
 * ET outbox puis deduplique par id (aggregate.mjs:22-41), donc une seule
 * ecriture suffit et n'entraine aucun double comptage.
 *
 * @param {string} workspaceDir racine de l'espace jetable
 * @param {object} envelope     enveloppe COMPLETE, aux 7 champs du CONTRACT
 */
export function poserEnveloppe(workspaceDir, envelope) {
  const err = validateEnvelope(envelope);
  if (err) {
    // On JETTE, on n'avertit pas. Un decor invalide rend le vecteur vert sur
    // du vide : il doit arreter le run, pas laisser une ligne dans un journal.
    throw new Error(`decor: enveloppe invalide (${err}) : ${JSON.stringify(envelope)}`);
  }
  for (const racine of ["agents", "connectors", "services"]) {
    const dir = path.join(workspaceDir, racine, envelope.to, "bus");
    if (fs.existsSync(dir)) {
      fs.appendFileSync(path.join(dir, "inbox.jsonl"), JSON.stringify(envelope) + "\n");
      return envelope.id;
    }
  }
  // Silence interdit : un destinataire inconnu signifie que le decor pose ses
  // meubles dans une piece qui n'existe pas, et le vecteur mesurerait alors
  // l'absence de sa propre donnee.
  throw new Error(`decor: destinataire inconnu ou non enregistre : ${envelope.to}`);
}

/** Enveloppe complete aux 7 champs. `reply_to` explicite, jamais omis. */
export function enveloppe({ id, ts, from, to, type, payload, reply_to = null }) {
  return { id, ts, from, to, type, reply_to, payload };
}
