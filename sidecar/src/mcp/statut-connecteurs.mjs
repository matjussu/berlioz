// STATUT DES CONNECTEURS claude.ai - sonde GLOBALE, cachée (2.12 UI).
//
// Mesure (2.12) : le statut d'un connecteur (connected / needs-auth / ...) est
// GLOBAL à l'abonnement - le même pour tous les agents. L'allowlist par agent
// filtre QUELS connecteurs un agent voit, pas leur statut. Donc UNE sonde
// globale suffit, jointe ensuite aux attributions par agent - pas une session
// par agent.
//
// LE BON TÉMOIN : mcpServerStatus. Les connecteurs sont des serveurs claudeai-proxy
// EXTERNES, donc VISIBLES à mcpServerStatus (il rend leur `status`). Son
// aveuglement ne concerne que les serveurs sdk IN-PROCESS (roster-bus), qui ne
// sont pas des connecteurs. On mappe chaque entrée du catalogue par son URL.
//
// COLD-START : le 1er fetch des connecteurs lague (>30s mesuré). On CACHE le
// résultat (TTL), on DÉDUPLIQUE les sondes concurrentes, et tant qu'aucune
// mesure n'existe on rend `chargement:true` - JAMAIS "aucun connecté", qui
// ferait croire à une absence là où il y a une chauffe (leçon lisibilité).

import { query } from "@anthropic-ai/claude-agent-sdk";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CATALOGUE } from "./connecteurs-par-agent.mjs";

const TTL_MS = Number(process.env.ROSTER_CONNECTEURS_TTL_MS ?? 60_000);

let cache = null; // { mesure_a: number(ms), statuts: {id: string} }
let enCours = null; // Promise en vol : déduplique les sondes concurrentes

/**
 * Mappe des entrees mcpServerStatus vers {id de catalogue -> status}. Pure et
 * testable a sec : le statut vient de la MESURE, jamais d'une constante. Un
 * connecteur du catalogue ABSENT de la session rend "absent", pas "connected" -
 * le statut ne se fige pas a une valeur rassurante.
 */
export function mapperStatuts(entrees) {
  const parUrl = new Map();
  for (const s of entrees ?? []) {
    if (s?.config?.type === "claudeai-proxy" && s?.config?.url) parUrl.set(s.config.url, s.status);
  }
  const statuts = {};
  for (const [id, def] of Object.entries(CATALOGUE)) {
    statuts[id] = parUrl.get(def.url) ?? "absent";
  }
  return statuts;
}

/** Ouvre une session SANS tour, lit mcpServerStatus, ferme. Garde anti-blocage. */
async function sonder(hardMs) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "statut-conn-"));
  let fermer;
  const jamais = new Promise((r) => (fermer = r));
  async function* vide() {
    await jamais;
  }
  const q = query({ prompt: vide(), options: { cwd } });
  const garde = new Promise((_, rej) => setTimeout(() => rej(new Error(`sonde statut > ${hardMs}ms`)), hardMs));
  try {
    const st = await Promise.race([q.mcpServerStatus(), garde]);
    return mapperStatuts(st);
  } finally {
    fermer();
    try {
      await Promise.race([q.interrupt?.(), new Promise((r) => setTimeout(r, 3000))]);
    } catch {}
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

/**
 * Statut courant des connecteurs, joignable par id de catalogue.
 *
 * @param {object} opts
 * @param {boolean} [opts.force] ignore le cache et re-sonde.
 * @param {boolean} [opts.attendre=false] si true, ATTEND la sonde (jusqu'à
 *   hardMs) ; sinon rend l'état immédiat (cache ou chargement) et lance la
 *   sonde en fond.
 * @param {number} [opts.hardMs=90000]
 * @returns {Promise<{chargement:boolean, mesure_a:string|null, statuts:object}>}
 */
export async function statutConnecteurs({ force = false, attendre = false, hardMs = 90_000 } = {}) {
  const frais = cache && Date.now() - cache.mesure_a < TTL_MS;
  if (frais && !force) {
    return { chargement: false, mesure_a: new Date(cache.mesure_a).toISOString(), statuts: cache.statuts };
  }

  // Lance (ou rejoint) une sonde. Déduplication : une seule en vol.
  if (!enCours) {
    enCours = sonder(hardMs)
      .then((statuts) => {
        cache = { mesure_a: Date.now(), statuts };
        return cache;
      })
      .finally(() => {
        enCours = null;
      });
  }

  if (attendre) {
    const c = await enCours;
    return { chargement: false, mesure_a: new Date(c.mesure_a).toISOString(), statuts: c.statuts };
  }

  // Non bloquant : on rend l'état immédiat. Si un cache (même périmé) existe, on
  // le montre marqué non-frais ; sinon CHARGEMENT (jamais "aucun").
  if (cache) {
    return { chargement: true, mesure_a: new Date(cache.mesure_a).toISOString(), statuts: cache.statuts };
  }
  return { chargement: true, mesure_a: null, statuts: {} };
}

/** Pour les tests : vide le cache. */
export function _viderCache() {
  cache = null;
  enCours = null;
}
