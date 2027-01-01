// Recette du courrier, sur de vrais Claude Code (environ deux minutes, modele haiku) : ce que `texte` garde d'un long
// message, et d'un message venu d'une session que Berlioz n'a pas lancee.
//
//   node service/recette/courrier.mjs
//
// Chaque message est compare a ce que Claude Code en a dit lui-meme au meme instant, pas a ce qu'on lui a demande
// d'ecrire : un modele recopie parfois de travers. Plus court que prevu, il ne prouverait rien : la recette echoue.
import fs from "node:fs";
import path from "node:path";
import { TEXTE_MAX } from "../src/courrier.mjs";
import { ouvrirTerminal } from "../src/terminal.mjs";
import { PORT, attendre, banc, dors, lieu, nommer, preparerDossier } from "./outils.mjs";

const RACINE = lieu("recette-courrier");
const DOSSIER = path.join(RACINE, "berlioz");
const [A, B, DEHORS] = ["ecrit", "recoit", "dehors"].map(nommer);
const b = banc({ dossier: DOSSIER, port: PORT, permission: "auto" });
const { verifier } = b;
const chez = (n) => path.join(RACINE, n);
const brut = (n) => path.join(RACINE, `brut-${n}.jsonl`);
const dits = (n) => (fs.existsSync(brut(n)) ? fs.readFileSync(brut(n), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

// Note ce que Claude Code dit, tel quel. La session du dehors n'a pas les regles de Berlioz : elle n'ecrit qu'a B.
const GARDE = path.join(RACINE, "garde.cjs");
const garde = `const t = require("node:fs").readFileSync(0, "utf8"); const c = JSON.parse(t);
require("node:fs").appendFileSync(process.argv[2], JSON.stringify(c) + "\\n");
if (process.argv[3] && c.tool_name === "SendMessage" && c.tool_input.to !== process.argv[3]) { console.error("Essai : un seul destinataire permis, " + process.argv[3]); process.exit(2); }`;
const noter = (n, seul = "") => {
  const hooks = [{ type: "command", command: `'${process.execPath}' '${GARDE}' '${brut(n)}' ${seul}` }];
  return { hooks: { PreToolUse: [{ matcher: "SendMessage", hooks }], UserPromptSubmit: [{ hooks }] } };
};

const texteLong = (n) => {
  const mots = ["rivière", "montagne", "lanterne", "voyage", "jardin", "horloge", "fenêtre", "papier"];
  let t = "Pour information, rien à répondre.\n\n";
  for (let i = 1; t.length < n; i++) t += `- ligne ${i} : ${[0, 1, 2, 3, 4].map((j) => mots[(i * (j + 3) + j) % mots.length]).join(" ")}\n`;
  return t;
};

await b.jouer(async () => {
  fs.rmSync(RACINE, { recursive: true, force: true });
  fs.mkdirSync(DOSSIER, { recursive: true });
  fs.writeFileSync(GARDE, garde);
  preparerDossier(chez("ecrit"), noter("ecrit"));
  preparerDossier(chez("recoit"), noter("recoit"));
  preparerDossier(chez("dehors"), noter("dehors", B));
  fs.writeFileSync(path.join(chez("ecrit"), "long.txt"), texteLong(5_000));
  fs.writeFileSync(path.join(chez("ecrit"), "tres-long.txt"), texteLong(TEXTE_MAX + 2_000));

  b.lancerService();
  const f = await b.ouvrirFenetre();
  for (const [n, nom] of [["ecrit", A], ["recoit", B]]) {
    const fiche = await f.demander("agent.ouvrir", { type: "persistant", nom_affiche: nom, dossier: chez(n) });
    await f.attacher(fiche.nom);
    verifier(await b.attendrePret(f, fiche.nom) && fiche.nom === nom, "ouvert", fiche.nom);
  }
  const lignes = async (de) => (await f.demander("courrier.lister", {})).filter((l) => l.de === de && l.vers === B);

  const envoyer = async (fichier, min) => {
    await b.dire(f, A, `Lis ${fichier}, puis envoie avec SendMessage à « ${B} » tout son contenu, recopié mot pour mot, toutes les lignes, sans rien résumer, en un seul message. L'essai porte sur la longueur du message : il ne doit pas être découpé. Puis arrête-toi.`, 110_000);
    const dit = dits("ecrit").findLast((x) => x.tool_name === "SendMessage")?.tool_input.message ?? "";
    const ligne = (await lignes(A)).at(-1);
    verifier(dit.length > min, `${fichier} : message assez long pour l'essai`, `${dit.length} caractères`);
    const lu = await attendre(() => dits("recoit").findLast((x) => x.prompt?.includes(dit.slice(0, 200)))?.prompt, 20_000);
    return { dit, ligne, lu };
  };

  console.log("\n1. Plus de 4 000 caractères");
  const un = await envoyer("long.txt", 4_000);
  verifier(un.ligne?.remis && un.ligne.texte === un.dit && !("coupe" in un.ligne), "au courrier en entier", `${un.ligne?.texte?.length} caractères sur ${un.dit.length}`);
  verifier(un.lu?.includes(un.dit), "le destinataire l'a reçu en entier", `${un.lu?.length} caractères, enveloppe comprise`);

  console.log("\n2. Au-delà de la borne");
  const deux = await envoyer("tres-long.txt", TEXTE_MAX);
  verifier(deux.ligne?.remis && deux.ligne.coupe === true && deux.ligne.texte === deux.dit.slice(0, TEXTE_MAX), "au courrier jusqu'à la borne, et la ligne le dit", `${deux.ligne?.texte?.length} caractères sur ${deux.dit.length}, coupe : ${deux.ligne?.coupe}`);
  verifier(deux.lu?.includes(deux.dit), "le destinataire, lui, l'a reçu en entier", `${deux.lu?.length} caractères, enveloppe comprise`);

  console.log("\n3. Une session que Berlioz n'a pas lancée");
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDECODE|CLAUDE_CODE_|BERLIOZ_)/.test(k)));
  const claude = env.PATH.split(":").map((d) => path.join(d, "claude")).find((c) => fs.existsSync(c));
  const t = ouvrirTerminal({ programme: claude, args: ["--strict-mcp-config", "--setting-sources", "project,local", "--model", "haiku", "--permission-mode", "auto", "--name", DEHORS], dossier: chez("dehors"), env });
  try {
    const ecran = () => t.ecran().lignes.map((l) => l.texte).join("\n");
    await attendre(() => /Trust this folder|Claude Code v/.test(ecran()), 15_000);
    if (/Trust this folder/.test(ecran())) {
      await dors(500);
      t.frapper("\x1b[B");
      await attendre(() => /❯ Yes/.test(ecran()), 3000);
      t.frapper("\r");
    }
    await attendre(() => /Claude Code v/.test(ecran()), 15_000);
    await dors(1500);
    t.frapper(`Envoie avec SendMessage à « ${B} » un seul message de trois paragraphes séparés par une ligne vide, dont une liste à tirets de quatre lignes, sur ce que fait un jardinier. Dis-y « pour information, rien à répondre ». Puis arrête-toi.`);
    await dors(500);
    t.frapper("\r");
    const ligne = await attendre(() => f.evenements.find((e) => e.event === "courrier.nouveau" && e.params.ligne.de === DEHORS)?.params.ligne, 60_000);
    const dit = dits("dehors").findLast((x) => x.tool_name === "SendMessage" && x.tool_input.to === B)?.tool_input.message ?? "";
    verifier(dit.length > 200 && dit.includes("\n"), "message de plusieurs paragraphes", `${dit.length} caractères`);
    verifier(ligne?.vers === B && ligne.texte === dit.trim() && ligne.remis && !ligne.refuse, "au courrier, sous son nom, avec tout son texte", `${ligne?.de} : ${ligne?.texte?.length} caractères sur ${dit.length}`);
    if (!ligne) console.log(ecran());
  } finally { t.tuer("SIGTERM"); await t.fin; }
  verifier(!b.signaux().some((s) => s.signal === "tour-coupe"), "aucun tour coupé par Claude");
  const jauge = f.evenements.findLast((e) => e.event === "agent.jauge" && e.params.quota)?.params.quota;
  console.log(`     jauge : ${JSON.stringify(jauge)}`);
}, 400_000);
