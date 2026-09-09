// DECOR PARTAGE DU TABLEAU DE BORD PROJET (lot 1, 01/08).
//
// Deux consommateurs : le vecteur d'interactions
// (`mobile-tableau-bord-projet.verif.mjs`) et la regression visuelle
// (`visual-mobile.spec.mjs`). Un seul decor pour les deux, et c'est
// deliberé : deux decors jumeaux divergeraient, et la baseline finirait par
// montrer un ecran que le vecteur ne mesure plus.
//
// TOUT EST RELATIF A L'INSTANT DU RUN. Les dates sont posees en « il y a N »,
// jamais en absolu : c'est ce qui rend les captures stables d'un jour a
// l'autre. Une date absolue dans le decor ferait vieillir la baseline toute
// seule, et le rouge dirait « le calendrier a avance », pas « l'ecran a
// change ».
//
// DEUX PROJETS, ET LES DEUX SONT NECESSAIRES :
//   plein - tout est rempli, DEUX listes au-dela de leur plafond (7 chantiers
//           pour 6, 6 decisions pour 4) et UNE en dessous (2 assets pour 4).
//           Sans la troisieme, « pas de mention de coupe » n'aurait aucun
//           temoin et l'assertion de troncature serait invalidable.
//   vide  - rien n'est rempli. C'est le seul qui rende le bloc de fin
//           atteignable ; sans lui, la garantie « les manques s'enumerent »
//           serait vraie a vide.
import fs from "node:fs";
import path from "node:path";
import { poserEnveloppe, enveloppe } from "./decor-ordres.mjs";

const H = 3600_000;
const iso = (msAvant) => new Date(Date.now() - msAvant).toISOString();

/**
 * Garnit un espace de travail jetable.
 *
 * @param {string} WS espace de travail (deja cree)
 * @param {(ws: string, slug: string, opts: object) => void} ensureProject
 *        le createur de projet DU PRODUIT - le decor ne fabrique pas sa propre
 *        arborescence de projet, il emprunte celle qui sera lue.
 */
export function garnir(WS, ensureProject) {
  // LIENS UTILES : deux libelles du vocabulaire, un libre, un SANS ADRESSE, et un
  // DEPOT. Les cinq cas que l'affichage doit distinguer.
  //
  // LE DEPOT EST STOCKE, pas derive, et c'est le cas qui compte : ce projet n'a
  // AUCUN depot git lie, donc il n'y a rien a deriver. C'est la situation de
  // `memoire-m1` sur le poste de Matteo - celle qui, avant le 10/09, ne pouvait
  // avoir aucun lien de depot, ni derive (pas de remote) ni saisi (pas de champ).
  //
  // CE DECOR N'EXERCE PAS LA FORME HERITEE, et c'est dit plutot que sous-entendu.
  // La map cle -> url existe encore sur le disque de Matteo et sa conversion est
  // une vraie propriete du lot, mais elle se mesure la ou elle peut l'etre
  // honnetement : dans src/lib/liens-projet.test.mjs, qui ECRIT une map par le
  // vrai `ensureProject`, VERIFIE qu'elle est bien une map sur le disque (temoin
  // T0) et la relit. La recopier ici sous sa forme deja convertie n'aurait teste
  // que ma facon de l'ecrire.
  ensureProject(WS, "plein", {
    name: "Projet Plein",
    links: [
      { label: "Site en production", url: "https://exemple.fr" },
      { label: "Backend", url: "https://api.exemple.fr" },
      { label: "tableau-de-suivi", url: "https://suivi.exemple.fr" },
      { label: "brouillon", url: "" },
      { label: "Dépôt", url: "https://github.com/matjussu/exemple", genre: "depot" },
    ],
  });
  ensureProject(WS, "vide", { name: "Projet Vide" });

  fs.mkdirSync(path.join(WS, "services", "poste", "bus"), { recursive: true });
  fs.mkdirSync(path.join(WS, "agents", "dev", "bus"), { recursive: true });

  const poserOrdre = ({ id, titre, heuresAvant, livre = false }) => {
    poserEnveloppe(
      WS,
      enveloppe({
        id: `env-${id}`,
        ts: iso(heuresAvant * H),
        from: "poste",
        to: "dev",
        type: "order",
        payload: {
          order_id: id,
          title: titre,
          project: "plein",
          priority: "normal",
          deadline: null,
        },
      })
    );
    poserEnveloppe(
      WS,
      enveloppe({
        id: `env-${id}-ack`,
        ts: iso((heuresAvant - 0.5) * H),
        from: "dev",
        to: "poste",
        type: "order-ack",
        payload: { order_id: id },
      })
    );
    if (livre) {
      poserEnveloppe(
        WS,
        enveloppe({
          id: `env-${id}-done`,
          ts: iso((heuresAvant - 1) * H),
          from: "dev",
          to: "poste",
          type: "order-done",
          payload: { order_id: id },
        })
      );
    }
  };

  // L'ORDRE QUI PORTE LA PROPRIETE DE CLOTURE : acquitte, JAMAIS livre, et
  // CLOS par l'humain. C'est exactement le geste de Matteo du 01/08 a 12h48.
  poserOrdre({ id: "ord-clos", titre: "Ordre clos sans etre livre", heuresAvant: 30 });
  poserOrdre({ id: "ord-livre", titre: "Ordre livre cette semaine", heuresAvant: 20, livre: true });
  poserOrdre({ id: "ord-ouvert", titre: "Ordre encore ouvert", heuresAvant: 3 });

  fs.writeFileSync(
    path.join(WS, "clotures.jsonl"),
    JSON.stringify({ order_id: "ord-clos", at: iso(2 * H), by: "ui", note: null }) + "\n"
  );

  const dirPlein = path.join(WS, "projects", "plein");

  // SEPT chantiers pour un plafond de six : la coupe doit dire SEPT moins SIX.
  fs.writeFileSync(
    path.join(dirPlein, "chantiers.json"),
    JSON.stringify({
      chantiers: Array.from({ length: 7 }, (_, i) => ({
        id: `ch-${i + 1}`,
        title: `Chantier numero ${i + 1}`,
        at: iso((i + 1) * 24 * H),
      })),
    })
  );

  // SIX decisions de projet pour un plafond de quatre.
  fs.writeFileSync(
    path.join(dirPlein, "decisions.jsonl"),
    Array.from({ length: 6 }, (_, i) =>
      JSON.stringify({
        id: `dec-${i + 1}`,
        title: `Decision de projet numero ${i + 1}`,
        rationale: i === 5 ? "le motif de la derniere" : null,
        by: "ui",
        at: iso((6 - i) * 24 * H),
      })
    ).join("\n") + "\n"
  );

  // DEUX assets, SOUS le plafond de quatre : c'est la liste temoin.
  fs.mkdirSync(path.join(dirPlein, "assets"), { recursive: true });
  const entreesAssets = [1, 2].map((i) => {
    const fichier = path.join(dirPlein, "assets", `note-${i}.txt`);
    fs.writeFileSync(fichier, `contenu de la note ${i}\n`);
    return {
      id: `asset-${i}`,
      label: `Note numero ${i}`,
      kind: "txt",
      mode: "copy",
      path: fichier,
      origin_path: fichier,
      agent: "dev",
      order_id: null,
      bytes: 20,
      attached_at: iso(i * 6 * H),
    };
  });
  fs.writeFileSync(
    path.join(dirPlein, "assets.jsonl"),
    entreesAssets.map((e) => JSON.stringify(e)).join("\n") + "\n"
  );

  // UNE APPROBATION DEJA DECIDEE : seule source d'« Activite recente » quand
  // git est debranche. Sans elle, le projet dit « plein » a une section vide.
  fs.mkdirSync(path.join(WS, "services", "hub"), { recursive: true });
  fs.writeFileSync(
    path.join(WS, "services", "hub", "queue.json"),
    JSON.stringify({
      "app-1": {
        approval_id: "app-1",
        agent: "dev",
        title: "Ecrire dans un fichier du depot",
        status: "approved",
        decision: "approved",
        by: "ui",
        created_at: iso(5 * H),
        decided_at: iso(4 * H),
      },
    })
  );
}

/** Ce que le decor PROMET. Un vecteur qui l'utilise verifie d'abord ceci. */
export const ATTENDU = {
  ordres: 3,
  chantiers: 7,
  decisions: 6,
  assets: 2,
  approbationsRecentes: 1,
  // 4 liens saisis + le depot stocke. Le compte porte sur la liste AFFICHEE
  // (`liens_affiches`), celle que les deux surfaces rendent.
  liens: 5,
};
