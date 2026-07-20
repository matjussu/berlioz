// Presentation des demandes d'approbation sur Telegram : format du message,
// clavier inline, parsing des taps et du fallback mot-cle.
//
// Regle produit dure : la COMMANDE EXACTE est toujours visible avant
// decision. Si elle est trop longue, elle est tronquee proprement avec une
// marque explicite - jamais resumee, jamais masquee.

export const MAX_COMMAND_CHARS = 600;
// Limite Telegram : 64 octets pour callback_data. On y met le strict
// minimum (action + id court), l'etat vit cote connecteur.
export const SHORT_ID_LEN = 12;

export function shortId(approvalId) {
  return String(approvalId).replace(/-/g, "").slice(0, SHORT_ID_LEN);
}

export function truncateCommand(command) {
  const cmd = String(command ?? "").trim();
  if (!cmd) return "(aucune commande)";
  if (cmd.length <= MAX_COMMAND_CHARS) return cmd;
  const kept = cmd.slice(0, MAX_COMMAND_CHARS);
  const cut = cmd.length - MAX_COMMAND_CHARS;
  return `${kept}\n[... ${cut} caracteres tronques - commande complete dans l'app]`;
}

const RISK_LABEL = { high: "eleve", medium: "moyen", low: "faible" };

/** Message de demande. Style sobre : pas d'emoji, pas de tiret long. */
export function formatRequest(entry) {
  const lines = [
    `Approbation demandee - ${entry.agent}`,
    "",
    entry.title,
    "",
    "Commande :",
    truncateCommand(entry.command),
  ];
  if (entry.cwd) lines.push("", `Dossier : ${entry.cwd}`);
  lines.push("", `Risque : ${RISK_LABEL[entry.risk] ?? entry.risk}`);
  if (entry.context) lines.push(`Contexte : ${entry.context}`);
  // L'id doit apparaitre : il rend le fallback mot-cle utilisable et
  // interdit toute approbation high sur un "ok" ambigu.
  lines.push("", `Demande ${shortId(entry.approval_id)}`);
  return lines.join("\n");
}

export function formatDecided(entry, { decision, by, at }) {
  const label =
    decision === "approved"
      ? "APPROUVE"
      : decision === "denied"
        ? "REFUSE"
        : "EXPIRE";
  const lines = [
    `Approbation ${label} - ${entry.agent}`,
    "",
    entry.title,
    "",
    "Commande :",
    truncateCommand(entry.command),
    "",
    `${label} le ${new Date(at).toLocaleString("fr-FR")}`,
  ];
  if (by) lines.push(`Source : ${by}`);
  lines.push("", `Demande ${shortId(entry.approval_id)}`);
  return lines.join("\n");
}

/** Etape de confirmation pour un risque eleve (2e tap explicite). */
export function formatHighRiskConfirm(entry, action) {
  return [
    `Confirmation requise - risque eleve`,
    "",
    `Vous allez ${action === "approve" ? "APPROUVER" : "REFUSER"} :`,
    "",
    "Commande :",
    truncateCommand(entry.command),
    "",
    `Agent : ${entry.agent}`,
    `Demande ${shortId(entry.approval_id)}`,
    "",
    "Tapez a nouveau pour confirmer.",
  ].join("\n");
}

export function keyboardForRequest(entry) {
  const id = shortId(entry.approval_id);
  return [
    [
      { text: "Approuver", callback_data: `ap:${id}` },
      { text: "Refuser", callback_data: `dn:${id}` },
    ],
    [{ text: "Toujours autoriser", callback_data: `al:${id}` }],
  ];
}

export function keyboardForConfirm(entry, action) {
  const id = shortId(entry.approval_id);
  return [
    [
      { text: "Confirmer", callback_data: `c${action === "approve" ? "a" : "d"}:${id}` },
      { text: "Annuler", callback_data: `cx:${id}` },
    ],
  ];
}

/** Parse un callback_data. Retourne null si la forme est inconnue. */
export function parseCallbackData(data) {
  const m = String(data ?? "").match(/^(ap|dn|al|ca|cd|cx):([0-9a-f]+)$/);
  if (!m) return null;
  const kinds = {
    ap: { action: "approve", scope: "once", confirm: false },
    dn: { action: "deny", scope: "once", confirm: false },
    al: { action: "approve", scope: "always", confirm: false },
    ca: { action: "approve", scope: "once", confirm: true },
    cd: { action: "deny", scope: "once", confirm: true },
    cx: { action: "cancel", scope: null, confirm: false },
  };
  return { ...kinds[m[1]], short_id: m[2] };
}

/**
 * Fallback mot-cle : "oui <id>" / "non <id>". L'id est OBLIGATOIRE - un
 * simple "ok" ne doit jamais valoir approbation (regle spec section 3).
 */
export function parseKeywordDecision(text) {
  const m = String(text ?? "")
    .trim()
    .toLowerCase()
    .match(/^(oui|non|ok|yes|no)\s+([0-9a-f]{4,})$/);
  if (!m) return null;
  return {
    action: ["oui", "ok", "yes"].includes(m[1]) ? "approve" : "deny",
    scope: "once",
    short_id: m[2],
  };
}
