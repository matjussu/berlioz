// Ce que Claude Code a vraiment charge pour une session, lu dans sa conversation (lecture seule).
// Formes relevees le 29/12/2026 sur Claude Code 2.1.358 : des lignes `attachment` de type
// instructions, skill_listing, deferred_tools_delta, mcp_instructions_delta et prompt_snapshot.
import fs from "node:fs";
import readline from "node:readline";

const prefixe = (nom) => nom.replace(/[^A-Za-z0-9_-]/g, "_");
const serveurDe = (outil) => /^mcp__(.+?)__/.exec(outil)?.[1] ?? null;

// Pure : une liste d'`attachment` dans l'ordre. null : la conversation n'en dit rien.
export function lireCharge(attachments) {
  let fichiers = null;
  let skills = null;
  let vu = false;
  const differes = new Set();
  let directs = [];
  const noms = new Map(); // forme des outils -> nom affiche
  let echecs = [];
  for (const a of attachments) {
    if (a.type === "instructions") fichiers = (a.files ?? []).map((f) => ({ chemin: f.path, type: f.type ?? null }));
    if (a.type === "skill_listing") skills = new Set([...(a.isInitial ? [] : skills ?? []), ...(a.names ?? [])]);
    if (a.type === "mcp_instructions_delta") for (const n of a.addedNames ?? []) noms.set(prefixe(n), n);
    if (a.type === "prompt_snapshot" && Array.isArray(a.tools)) directs = a.tools.map((t) => t.name);
    if (a.type === "deferred_tools_delta") {
      vu = true;
      for (const n of a.addedNames ?? []) differes.add(n);
      for (const n of a.removedNames ?? []) differes.delete(n);
      for (const n of a.pendingMcpServers ?? []) noms.set(prefixe(n), n);
      echecs = a.failedMcpServers ?? [];
    }
  }
  const outils = new Map();
  for (const o of new Set([...differes, ...directs])) {
    const s = serveurDe(o);
    if (s) outils.set(s, (outils.get(s) ?? 0) + 1);
  }
  return {
    fichiers,
    skills: skills && [...skills].sort(),
    mcp: vu || directs.length ? [
      ...[...outils].map(([s, n]) => ({ nom: noms.get(s) ?? s, etat: "branche", outils: n })),
      ...echecs.map((nom) => ({ nom: String(nom?.name ?? nom), etat: "en-echec", outils: 0 })),
    ].sort((a, b) => a.nom.localeCompare(b.nom)) : null,
  };
}

export async function lireConversation(fichier) {
  const attachments = [];
  for await (const ligne of readline.createInterface({ input: fs.createReadStream(fichier), crlfDelay: Infinity })) {
    if (!ligne.includes('"attachment"')) continue;
    try { const a = JSON.parse(ligne).attachment; if (a?.type) attachments.push(a); } catch { /* ligne en cours d'ecriture */ }
  }
  return lireCharge(attachments);
}
