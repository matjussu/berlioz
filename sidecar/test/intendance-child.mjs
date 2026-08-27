// Doublure d'enfant pour le VECTEUR D'INTENDANCE.
//
// CE QU'ELLE PROUVE, ET CE QU'ELLE NE PROUVE PAS. Il faut le dire ici parce
// que c'est exactement le genre de confusion qui produit un vert creux.
//
// Elle remplace le SDK, pas le canal IPC. Elle emet donc les messages
// `projet-out` EXACTEMENT comme l'outil MCP `berlioz-projet` les emet, avec la
// meme forme et par le meme tuyau. Ce qui est reellement exerce : le handler
// du superviseur, les trois refus, l'execution du verbe, le journal, la
// derivation de l'etat, l'evenement pousse a l'ecran, et le rendu.
//
// CE QUI N'EST PAS EXERCE : qu'un VRAI agent, lisant un vrai dossier, decide
// d'appeler ces outils avec des arguments senses. Aucune doublure ne peut le
// montrer, parce que c'est precisement la partie qu'elle remplace. Cette
// garantie-la se paie en quota et vit dans l'e2e reel.
//
// LE SCENARIO EST UN IMPORT QUI ECHOUE A MOITIE, parce que c'est le cas qui
// commande toute la conception. Deux ecritures passent, la troisieme est
// refusee par le moteur pour une vraie raison (le fichier n'existe pas) - on
// ne simule pas l'echec, on le provoque.

const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

let prochainAppel = 1;
const enAttente = new Map();

process.on("message", async (msg) => {
  if (msg.type === "bus-result") {
    const resoudre = enAttente.get(msg.callId);
    if (resoudre) {
      enAttente.delete(msg.callId);
      resoudre(msg);
    }
    return;
  }

  if (msg.type === "start") {
    process.send?.({ type: "ready" });
    process.send?.({ type: "session", sessionId: "intendance-vecteur" });
    return;
  }

  if (msg.type !== "send") return;

  /** Meme aller-retour que l'outil MCP : on attend le verdict du superviseur. */
  const ecrire = (verbe, params, cible) => {
    const callId = prochainAppel++;
    return new Promise((resolve) => {
      enAttente.set(callId, resolve);
      process.send?.({ type: "projet-out", callId, verbe, params, cible });
    });
  };

  const dire = (texte) =>
    process.send?.({
      type: "stream",
      payload: {
        type: "stream_event",
        event: { type: "content_block_delta", delta: { type: "text_delta", text: texte } },
      },
    });

  dire("Je lis le dossier.\n");
  await dodo(20);

  // 1. Le projet. Doit passer.
  const a = await ecrire(
    "project.create",
    { slug: "atelier", name: "Atelier", repos: [] },
    "atelier",
  );
  dire(`projet : ${a.ok ? "ecrit" : "refuse"}\n`);

  // 2. Un chantier trouve dans le backlog. Doit passer.
  const b = await ecrire(
    "project.chantier",
    { slug: "atelier", title: "Reprendre la migration des vues" },
    "Reprendre la migration des vues",
  );
  dire(`chantier : ${b.ok ? "ecrit" : "refuse"}\n`);

  // 3. UNE DECISION SANS TITRE. L'echec est REEL : le moteur refuse une decision
  //    sans titre ("titre de decision requis"), ce n'est pas la doublure qui
  //    annonce un echec. Un echec simule ne prouverait que la doublure. (Avant le
  //    chantier reflet-du-dossier c'etait une attache d'asset introuvable ;
  //    l'attache est retiree, mais le scenario "import casse a moitie" reste, avec
  //    un autre refus tout aussi reel.)
  const c = await ecrire(
    "project.decision",
    { slug: "atelier", rationale: "un motif sans decision" },
    "(decision sans titre)",
  );
  dire(`decision : ${c.ok ? "ecrite" : "refusee"}\n`);

  dire("Import termine, un element n'a pas pu etre range.");
  process.send?.({ type: "stream", payload: { type: "result" } });
  process.send?.({ type: "idle" });
});
