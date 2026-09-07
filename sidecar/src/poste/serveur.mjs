// POSTE DE TRAVAIL - serveur MCP EN-PROCESS, cote agent-child.
//
// Monte pour TOUS les agents (comme roster-bus/berlioz-arbitrage) : c'est la
// SEULE porte mesuree comme fonctionnelle pour donner des outils a un agent (un
// MCP declare dans le settings.json d'un agent n'est jamais lu par le CLI -
// vecteur test-mcp-canal-e2e.mjs, 24/07). Les BACKENDS sont detenus par le
// superviseur : chaque outil fait un aller-retour IPC via `appel(verbe, params)`
// -> {ok, data?, error?}. L'agent ne choisit pas l'attribution de son action au
// journal : le slug est impose par le superviseur depuis le canal IPC.
//
// G1 (regle 9) : un backend absent rend une RAISON explicite (isError + texte),
// jamais un timeout muet. Le superviseur repond {ok:false, error:<raison>}.
//
// ORDRE DE COUT, ecrit dans les descriptions (guidance a l'agent). Deux axes, et
// il faut les deux pour ne pas induire en erreur : le cout AGENT (un arbre
// d'accessibilite = texte, une capture = tokens vision d'une image ~2,6 Mo, donc
// l'arbre est moins cher pour le modele) ET le cout HORLOGE (une capture ~33 ms
// bat un arbre UIA complet ~930 ms). "arbre avant capture" vaut sur l'axe token,
// pas sur l'axe horloge. Regle generale : texte avant image, recherche avant
// fetch, fetch avant navigateur.

import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";

/**
 * @param {(verbe:string, params:object)=>Promise<{ok:boolean, data?:any, error?:string}>} appel
 */
export function creerServeurPoste(appel) {
  return createSdkMcpServer({
    name: "poste",
    version: "0.1.0",
    tools: [
      tool(
        "poste_capacites",
        "Ton POSTE DE TRAVAIL : la CARTE DES CHEMINS (pour telle tache, tel outil natif) ET l'etat par palier (web public, bureau Windows, Chrome connecte : disponible ou non ET pourquoi). C'est la MEME carte que celle de ton prompt de depart - appelle-le pour la relire apres une compaction, ou AVANT un geste dont tu doutes qu'il soit branche : un moyen indisponible te DIT pourquoi (connecteur non attribue, pont non installe, extension a brancher), il ne pend pas.",
        {},
        async () => {
          const r = await appel("capacites", {});
          if (!r.ok) {
            return { content: [{ type: "text", text: `poste_capacites indisponible : ${r.error}` }], isError: true };
          }
          const d = r.data ?? {};
          const paliers = (d.paliers ?? []).map(
            (c) => `- ${c.palier} : ${c.disponible ? "DISPONIBLE" : "indisponible"} (${c.raison})`,
          );
          const texte = [
            d.carte ?? "",
            "",
            "PALIERS :",
            ...paliers,
          ].join("\n").trim();
          return { content: [{ type: "text", text: texte || "aucune capacite declaree" }] };
        },
      ),
      tool(
        "poste_web_lire",
        "Lit UNE page web publique connue et rend son contenu en markdown, de facon deterministe et sans modele. Ordre de cout : pour CHERCHER, prefere WebSearch ; pour un resume dirige, WebFetch ; poste_web_lire est la lecture brute d'une URL que tu as deja. Pour du web CONNECTE (la session de Matteo, ex X/Notion connectes), c'est le navigateur - indisponible tant que le palier navigateur n'est pas branche (voir poste_capacites).",
        { url: z.string().describe("URL http(s) de la page a lire") },
        async (args) => {
          const r = await appel("web_lire", { url: args.url });
          if (!r.ok) {
            return { content: [{ type: "text", text: `poste_web_lire indisponible : ${r.error}` }], isError: true };
          }
          const d = r.data ?? {};
          const tete = d.titre ? `# ${d.titre}\n\n` : "";
          return { content: [{ type: "text", text: tete + (d.markdown ?? "") }] };
        },
      ),
    ],
  });
}

/** Noms complets des outils du poste, tels que le SDK les presente au gate. Sert
 *  a les pre-approuver (comme l'arbitrage) : decision Matteo "aucun garde-fou
 *  d'approbation sur ces outils". */
export const OUTILS_POSTE = ["mcp__poste__poste_capacites", "mcp__poste__poste_web_lire"];
