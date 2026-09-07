// MESURE Lot 5 (07/09) - consigner une VRAIE recette depuis le journal REEL de
// jarvis, et montrer la carte rendue. LECTURE SEULE du journal ; consignerRecette
// est PUR (ne touche pas ~/AgentDesk/poste-recettes). Reproductible.
import os from "node:os";
import path from "node:path";
import { lireJournalPoste } from "../../../sidecar/src/poste/journal.mjs";
import { consignerRecette, recettesPourCarte, formaterSectionRecettes } from "../../../sidecar/src/poste/recettes.mjs";
import { carteDesChemins, formaterCarte } from "../../../sidecar/src/poste/carte.mjs";
import { OUTILS_POSTE_COURTS } from "../../../sidecar/src/poste/serveur.mjs";

const WORKSPACE = process.env.ROSTER_WORKSPACE || path.join(os.homedir(), "AgentDesk");
const entries = lireJournalPoste(WORKSPACE, { max: 500 });
const okJarvis = entries.filter((e) => e.slug === "jarvis" && !e.avant && e.ok === true);
console.log(`journal reel : ${WORKSPACE}/poste-journal.ndjson`);
console.log(`gestes ok de jarvis : ${okJarvis.length} (${okJarvis.map((e) => e.verbe).join(", ")})`);

const r = consignerRecette({
  slug: "jarvis",
  tache: "Ouvrir le Bloc-notes, y ecrire et lire son contenu",
  declencheurs: ["lis ce document", "qu'y a-t-il d'ecrit", "ouvre le bloc-notes"],
  journalEntries: entries,
});
console.log("\n=== consignerRecette (PUR, aucune ecriture) ===");
if (!r.ok) { console.log("REFUS :", r.raison); process.exit(0); }
console.log("id       :", r.recette.id);
console.log("tache    :", r.recette.tache);
console.log("etat     :", r.recette.etat);
console.log("etapes   :", r.recette.etapes.length, "(gabarisees, valeurs du jour effacees) :");
for (const [i, e] of r.recette.etapes.entries()) {
  console.log(`  ${i + 1}. ${e.outil}(${Object.entries(e.args).map(([k, v]) => `${k}: ${v}`).join(", ")})`);
}
console.log("source_journal (ts) :", r.recette.source_journal.length, "horodatages");

console.log("\n=== CARTE RENDUE pour jarvis (familles + section recettes) ===");
const section = formaterSectionRecettes(recettesPourCarte([r.recette], OUTILS_POSTE_COURTS));
const carte = formaterCarte(
  carteDesChemins({
    slug: "jarvis",
    peers: [{ slug: "tg:jarvis" }],
    connecteurs: ["gmail", "google-drive", "google-agenda", "notion"],
    posteBackends: { web: { ok: true }, windows: { ok: true }, navigateur: { ok: true } },
  }),
  section,
);
console.log(carte);
