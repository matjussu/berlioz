// Doublure d'enfant pour le VECTEUR DE CREATION D'AGENT (brouillon, brique 1).
//
// CE QU'ELLE PROUVE, ET CE QU'ELLE NE PROUVE PAS. Il faut le dire ici, c'est le
// genre de confusion qui produit un vert creux.
//
// Elle remplace le SDK, PAS le canal IPC : elle emet un message `brouillon-out`
// EXACTEMENT comme l'outil MCP `agent_brouillon` l'emet, avec la meme forme et
// par le meme tuyau. Sont donc reellement exerces : le handler du superviseur,
// ses refus, le journal (un marqueur SANS corps de texte), l'evenement transient
// pousse a l'ecran, et surtout la propriete G1 - RIEN sur disque tant que non
// valide.
//
// CE QUI N'EST PAS EXERCE : qu'un vrai agent redige un CLAUDE.md sense a partir
// d'une description libre. Aucune doublure ne peut le montrer - c'est la partie
// qu'elle remplace. Cette garantie se paie en quota et vit dans l'e2e reel.
//
// Le brouillon porte une SENTINELLE unique (injectee par l'env du test) : le
// test verifie que c'est bien CE texte qui voyage (temoin positif), et le meme
// levier servira a G2 (l'agent porte le relu) au lot suivant.

const dodo = (ms) => new Promise((r) => setTimeout(r, ms));

const SENTINELLE = process.env.ROSTER_BROUILLON_SENTINELLE || "SENTINELLE-BROUILLON-7Z3";
const NOM = process.env.ROSTER_BROUILLON_NOM || "Nora";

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
    process.send?.({ type: "session", sessionId: "brouillon-vecteur" });
    return;
  }

  if (msg.type !== "send") return;

  /** Meme aller-retour que l'outil MCP agent_brouillon : on attend le verdict. */
  const brouiller = (claudeMd, recommandations, conseils) => {
    const callId = prochainAppel++;
    return new Promise((resolve) => {
      enAttente.set(callId, resolve);
      process.send?.({ type: "brouillon-out", callId, claude_md: claudeMd, recommandations, conseils });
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

  dire("Je redige le CLAUDE.md.\n");
  await dodo(20);

  // Un CLAUDE.md "riche" simule, avec la sentinelle au milieu du corps. Style
  // sobre (regle 11) pour que le brouillon lui-meme soit un livrable propre.
  const claudeMd = [
    `# ${NOM}`,
    "",
    SENTINELLE,
    "",
    "Tu reponds en francais, de facon concise. Style sobre : pas d'emoji, pas de",
    "tiret long.",
    "",
    "## Ce que tu fais",
    "Tu assistes sur les taches decrites par l'utilisateur, sans en inventer.",
    "",
  ].join("\n");

  // Recommandations (brique 2) : deux VALIDES (dans le catalogue) et une FANTOME
  // (hors catalogue). Le superviseur doit ne transporter que les valides. Elles
  // NE BRANCHENT RIEN : le test verifie qu'aucune attribution n'est ecrite.
  const recommandations = [
    { type: "plugin", id: "context7", nom: "Context7", pourquoi: "docs a jour des libs" },
    { type: "connecteur", id: "notion", nom: "Notion", pourquoi: "acces aux notes" },
    { type: "plugin", id: "faux-plugin-fantome", nom: "Fantome", pourquoi: "n'existe pas au catalogue" },
  ];

  // Conseils (brique 5) : deux VALIDES (types connus) + une entree au type INVALIDE
  // (a dropper par le form-guard) + une au texte vide (a dropper aussi).
  const conseils = [
    { type: "conception", texte: "Perimetre volontairement etroit : il assiste, il ne cree pas de projet." },
    { type: "vigilance", texte: "Ne pas lui laisser deviner un contexte metier non ecrit." },
    { type: "type-inconnu", texte: "Ce conseil a un type hors enum, il doit etre droppe." },
    { type: "amelioration", texte: "   " },
  ];

  const r = await brouiller(claudeMd, recommandations, conseils);
  dire(`brouillon : ${r.ok ? "transmis" : "refuse"}\n`);
  process.send?.({ type: "stream", payload: { type: "result" } });
  process.send?.({ type: "idle" });
});
