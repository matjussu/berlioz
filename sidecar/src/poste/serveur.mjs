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

      // --- PALIERS 4-5 : bureau Windows (pont Python, action CIBLEE par message).
      tool(
        "poste_fenetres",
        "Liste les fenetres Windows visibles (titre, classe, pid, hwnd, position). COMMENCE par la pour obtenir le hwnd d'une application avant d'en lire l'arbre ou d'y agir.",
        {},
        async () => txteOuErr(await appel("fenetres", {}), (d) =>
          (d.fenetres ?? []).map((f) => `- [${f.classe}] hwnd=${f.hwnd} pid=${f.pid} ${JSON.stringify(f.rect)} :: ${f.titre}`).join("\n") || "aucune fenetre",
        ),
      ),
      tool(
        "poste_arbre",
        "Arbre d'accessibilite (UI Automation) d'une fenetre : texte structure des controles (type, nom, profondeur). Ordre de cout : PREFERE-le a une capture d'ecran - il coute des tokens de TEXTE (pas de vision), il est actionnable (donne les controles a cibler), et il suffit dans l'immense majorite des cas. Borne (cap de noeuds + budget temps).",
        {
          hwnd: z.number().describe("hwnd de la fenetre (via poste_fenetres)"),
          max_noeuds: z.number().optional().describe("plafond de noeuds (defaut 300)"),
        },
        async (args) => txteOuErr(await appel("arbre", { hwnd: args.hwnd, max_nodes: args.max_noeuds }), (d) => {
          const t = (d.noeuds ?? []).map((n) => `${"  ".repeat(n.prof)}- ${n.type}${n.nom ? ` "${n.nom}"` : ""}`).join("\n");
          return t + (d.coupe ? `\n[arbre coupe : ${d.coupe}]` : "") + `\n(${(d.noeuds ?? []).length} noeuds, ${d.ms} ms)`;
        }),
      ),
      tool(
        "poste_fenetre_texte",
        "Lit le TEXTE d'un document ou d'un champ editable ouvert dans une fenetre : le CORPS du document, pas seulement le titre/onglets/barre d'etat que rend poste_arbre. Voie native (WM_GETTEXT) ou document UIA (TextPattern). Ordre de cout : pour LIRE du texte, prefere-le a une capture d'ecran (texte structure, pas de tokens de vision). Pour un fichier SUR DISQUE, prefere poste_shell avec Get-Content. Le retour dit la voie, s'il est tronque, et la longueur totale.",
        {
          hwnd: z.number().describe("hwnd de la fenetre (via poste_fenetres)"),
          max_chars: z.number().optional().describe("plafond de caracteres (defaut 20000)"),
        },
        async (args) => txteOuErr(await appel("fenetre_texte", { hwnd: args.hwnd, max_chars: args.max_chars }), (d) => {
          const lu = (d.texte ?? "").length;
          const tete = d.tronque ? `[${d.voie}, tronque a ${lu}/${d.longueur_totale} caracteres]` : `[${d.voie}, ${d.longueur_totale} caracteres]`;
          return `${tete}\n${d.texte ?? ""}`;
        }),
      ),
      tool(
        "poste_saisir",
        "Ecrit un texte dans le champ editable CIBLE d'une fenetre, par message (WM_SETTEXT / UIA), SANS voler le focus. Sur : utilisable meme pendant que Matteo travaille (ne perturbe pas son premier plan). C'est la voie PRIMAIRE pour saisir - jamais la frappe globale.",
        {
          hwnd: z.number().describe("hwnd de la fenetre cible (via poste_fenetres)"),
          texte: z.string().describe("le texte a ecrire dans le champ editable"),
        },
        async (args) => txteOuErr(await appel("saisir", { hwnd: args.hwnd, texte: args.texte }), (d) =>
          `saisie ${d.ok ? "OK" : "echec"} (voie ${d.voie}, focus inchange ${d.focus_inchange})${d.relu != null ? `, relu: ${JSON.stringify(d.relu)}` : ""}`,
        ),
      ),
      tool(
        "poste_invoquer",
        "Active un controle NOMME (bouton, lien, case) d'une fenetre par son nom, via UI Automation (Invoke), de facon CIBLEE. Trouve le nom avec poste_arbre.",
        {
          hwnd: z.number().describe("hwnd de la fenetre"),
          nom: z.string().describe("le nom exact du controle a activer (via poste_arbre)"),
        },
        async (args) => txteOuErr(await appel("invoquer", { hwnd: args.hwnd, nom: args.nom }), (d) => `invoque : ${d.invoque}`),
      ),
      tool(
        "poste_lancer",
        "Lance une application ou une commande Windows (ex : notepad.exe, explorer.exe C:\\\\...). Rend le pid cree. Pour AGIR ensuite dessus, retrouve sa fenetre avec poste_fenetres.",
        { commande: z.string().describe("l'executable/commande a lancer") },
        async (args) => txteOuErr(await appel("lancer", { commande: args.commande }), (d) => `lance (pid ${d.pid})`),
      ),
      tool(
        "poste_shell",
        "Execute une commande PowerShell sur le PC et rend sa sortie. Ordre de cout : pour un fichier ou une info systeme, PREFERE shell a une suite de clics (deterministe, pas de vision). Une commande CLAIREMENT catastrophique (rm -rf, mkfs, dd vers un disque...) est refusee (garde plancher).",
        { commande: z.string().describe("la commande PowerShell") },
        async (args) => txteOuErr(await appel("shell", { commande: args.commande }), (d) =>
          `code ${d.code}\n--- stdout ---\n${d.stdout ?? ""}${d.stderr ? `\n--- stderr ---\n${d.stderr}` : ""}`,
        ),
      ),
      tool(
        "poste_capture",
        "Capture d'ecran (IMAGE). DERNIER RECOURS : une image coute cher en tokens de vision. PREFERE poste_arbre (texte structure, actionnable) et poste_fenetres. N'utilise la capture que si l'arbre ne suffit pas (rendu graphique, canvas, verification visuelle).",
        { monitor: z.number().optional().describe("index du moniteur (defaut 1 = principal)") },
        async (args) => {
          const r = await appel("capture", { monitor: args.monitor });
          if (!r.ok) return { content: [{ type: "text", text: `poste_capture indisponible : ${r.error}` }], isError: true };
          const d = r.data ?? {};
          return {
            content: [
              { type: "text", text: `capture ${d.w}x${d.h}` },
              { type: "image", source: { type: "base64", media_type: "image/png", data: d.png_b64 } },
            ],
          };
        },
      ),
    ],
  });
}

/** Formate une reponse {ok, data|error} du pont en contenu texte, ou en isError
 *  avec la RAISON si le geste a echoue (G1/G3 : jamais un silence). */
function txteOuErr(r, rendu) {
  if (!r || !r.ok) {
    return { content: [{ type: "text", text: `indisponible : ${r?.error ?? "sans reponse"}` }], isError: true };
  }
  return { content: [{ type: "text", text: rendu(r.data ?? r) }] };
}

/** Noms complets des outils du poste, tels que le SDK les presente au gate. Sert
 *  a les pre-approuver (comme l'arbitrage) : decision Matteo "aucun garde-fou
 *  d'approbation sur ces outils". */
export const OUTILS_POSTE = [
  "mcp__poste__poste_capacites",
  "mcp__poste__poste_web_lire",
  "mcp__poste__poste_fenetres",
  "mcp__poste__poste_arbre",
  "mcp__poste__poste_fenetre_texte",
  "mcp__poste__poste_saisir",
  "mcp__poste__poste_invoquer",
  "mcp__poste__poste_lancer",
  "mcp__poste__poste_capture",
  "mcp__poste__poste_shell",
];
