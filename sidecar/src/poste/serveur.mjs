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
import { sabotaged } from "../sabotage.mjs";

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
          // FORME DU BLOC IMAGE : celle de MCP, PAS celle de l'API Messages.
          // MCP `ImageContent` veut `data` + `mimeType` a PLAT ; l'API Messages
          // veut `source:{type:"base64", media_type, data}`. Les deux se
          // ressemblent assez pour qu'on prenne l'une pour l'autre, et c'est ce
          // qui s'est passe : le bloc `source{}` ne satisfait AUCUN membre de
          // `ContentBlockSchema` (une z.union), d'ou l'echec `invalid_union` sur
          // `content[1]` mesure par Jarvis le 09/09 en agent heberge et rejoue a
          // l'identique par sidecar/test-poste-capture.mjs (meme code, meme path).
          // Ce n'etait PAS propre a l'heberge : tout client MCP qui valide un
          // CallToolResult refuse ce bloc. L'heberge a juste ete le premier
          // chemin a INVOQUER l'outil - avant lui, aucun vecteur ne chargeait
          // cette surface (test-poste.mjs ne verifiait que le NOM de l'outil).
          // Levier : capture-forme-messages remet la forme fautive.
          const bloc = sabotaged("capture-forme-messages")
            ? { type: "image", source: { type: "base64", media_type: "image/png", data: d.png_b64 } }
            : { type: "image", data: d.png_b64, mimeType: "image/png" };
          // D2 : la ref du magasin est DITE a l'agent, avec le geste exact pour
          // s'en servir. Sans cette ligne la capacite existerait sans que
          // personne ne sache l'appeler - c'est le meme motif que le surfacage
          // du poste : un moyen non surface n'existe pas pour l'agent.
          const tete = d.image_ref
            ? `capture ${d.w}x${d.h} (ref ${d.image_ref} - pour l'envoyer sur un canal, bus_publish avec payload { image: { ref: "${d.image_ref}" }, text: "..." })`
            : `capture ${d.w}x${d.h}`;
          return {
            content: [{ type: "text", text: tete }, bloc],
          };
        },
      ),

      // --- PALIERS 2-3 : navigateur CONNECTE (extension Playwright dans le Chrome
      // de Matteo, sa session avec ses logins). Ordre de cout, ecrit dans les
      // descriptions : un instantane d'accessibilite (poste_nav_lire) AVANT une
      // capture (image chere en vision) ; un site a CONNECTEUR NATIF (Gmail, Drive,
      // Agenda, Notion) -> le connecteur, JAMAIS le navigateur ; rythme HUMAIN sur
      // les reseaux sociaux ; X refuse la publication automatisee (mesure 25/06),
      // ne pas insister. Indisponible tant que l'extension n'est pas branchee -
      // poste_capacites dit alors pourquoi (G6), il ne pend pas.
      tool(
        "poste_nav_ouvrir",
        "Ouvre une URL dans le Chrome CONNECTE de Matteo (sa session, ses logins), via l'extension. A n'utiliser que pour une page SANS connecteur natif : pour Gmail/Drive/Agenda/Notion, prends le CONNECTEUR natif, jamais le navigateur. Sur les reseaux sociaux, garde un rythme humain ; X refuse la publication automatisee (mesure 25/06), n'insiste pas. Enchaine avec poste_nav_lire pour agir.",
        { url: z.string().describe("URL http(s) a ouvrir") },
        async (args) => txteOuErr(await appel("nav_ouvrir", { url: args.url }), () => `ouvert : ${args.url}`),
      ),
      tool(
        "poste_nav_lire",
        "Instantane d'ACCESSIBILITE de la page courante (texte structure des elements, avec leurs refs [ref=eN] a cibler). Ordre de cout : PREFERE-le a poste_nav_capture - il coute des tokens de TEXTE, pas de vision, et il donne les refs pour cliquer/saisir. C'est ta lecture par defaut d'une page connectee. BORNE a 20000 caracteres par defaut : au-dela, l'instantane est TRONQUE et le retour te le DIT (tronque a X/Y). Pour la suite : soit cible un sous-arbre avec `ref` (recommande - lis la region utile, pas toute la page), soit relance avec un `max_chars` plus grand.",
        {
          ref: z.string().optional().describe("ref d'un element pour se limiter a son sous-arbre (recommande sur une grande page)"),
          max_chars: z.number().optional().describe("plafond de caracteres de l'instantane (defaut 20000) ; au-dela, tronque avec mention explicite"),
        },
        async (args) => txteOuErr(await appel("nav_lire", { ref: args.ref, max_chars: args.max_chars }), (d) => {
          const corps = d.texte || "(instantane vide)";
          if (d.tronque) {
            return `[instantane tronque a ${(d.texte ?? "").length}/${d.longueur_totale} caracteres - cible un sous-arbre avec ref, ou relance avec un max_chars plus grand]\n${corps}`;
          }
          return corps;
        }),
      ),
      tool(
        "poste_nav_cliquer",
        "Clique un element de la page par son ref (issu de poste_nav_lire). Donne aussi `element` (description humaine courte) - le serveur s'en sert pour tracer l'action.",
        {
          ref: z.string().describe("ref exact de l'element (issu de poste_nav_lire, ex: e42)"),
          element: z.string().optional().describe("description humaine de l'element (ex: \"bouton Publier\")"),
        },
        async (args) => txteOuErr(await appel("nav_cliquer", { ref: args.ref, element: args.element }), () => `clic sur ${args.ref}`),
      ),
      tool(
        "poste_nav_saisir",
        "Ecrit un texte dans un champ editable de la page, cible par son ref (issu de poste_nav_lire). `valider` (defaut false) presse Entree apres.",
        {
          ref: z.string().describe("ref du champ (issu de poste_nav_lire)"),
          texte: z.string().describe("le texte a saisir"),
          valider: z.boolean().optional().describe("presser Entree apres la saisie (defaut false)"),
        },
        async (args) => txteOuErr(await appel("nav_saisir", { ref: args.ref, texte: args.texte, valider: args.valider }), () => `saisi dans ${args.ref}`),
      ),
      tool(
        "poste_nav_touche",
        "Presse une touche clavier dans la page (ex: Enter, ArrowDown, Escape, ou un caractere).",
        { touche: z.string().describe("nom de la touche ou caractere (ex: Enter, ArrowLeft, a)") },
        async (args) => txteOuErr(await appel("nav_touche", { touche: args.touche }), () => `touche ${args.touche}`),
      ),
      tool(
        "poste_nav_onglets",
        "Liste, ouvre, ferme ou selectionne un onglet du navigateur connecte. action: list | new | close | select. Pour new, `url` ; pour close/select, `index`.",
        {
          action: z.enum(["list", "new", "close", "select"]).describe("operation sur les onglets"),
          index: z.number().optional().describe("index de l'onglet (close/select)"),
          url: z.string().optional().describe("URL du nouvel onglet (new)"),
        },
        async (args) => txteOuErr(await appel("nav_onglets", { action: args.action, index: args.index, url: args.url }), (d) => d.texte || `onglets:${args.action}`),
      ),
      tool(
        "poste_nav_capture",
        "Capture d'ecran (IMAGE) de la page connectee. DERNIER RECOURS : une image coute cher en tokens de vision et ne donne pas de refs actionnables. PREFERE poste_nav_lire (instantane d'accessibilite, texte + refs). N'utilise la capture que pour un rendu graphique ou une verification visuelle.",
        {},
        async () => {
          const r = await appel("nav_capture", {});
          if (!r.ok) return { content: [{ type: "text", text: `poste_nav_capture indisponible : ${r.error}` }], isError: true };
          const d = r.data ?? {};
          return {
            content: [
              { type: "text", text: "capture navigateur" },
              { type: "image", source: { type: "base64", media_type: d.media_type || "image/png", data: d.image_b64 } },
            ],
          };
        },
      ),

      // --- RECETTES APPRISES (Lot 5) : consigner une tache reussie pour la REJOUER.
      // Pas d'execution automatique : la recette est un GUIDE, l'agent rejoue avec ses
      // outils normaux (il peut devier). Le superviseur ecrit ; l'agent ne consigne
      // qu'une tache DEJA reussie (une sequence finissant sur un echec est refusee, G8).
      tool(
        "poste_recette_consigner",
        "Consigne la tache que tu VIENS DE reussir en RECETTE, pour la REJOUER la prochaine fois au lieu de re-raisonner. Le superviseur prend tes derniers gestes ok (dans l'ordre), gabarise les valeurs du jour en <hwnd>/<ref>/<url>, et l'ecrit. Donne un `tache` court, des `declencheurs`, et SURTOUT `nb_gestes` = le nombre de gestes de CETTE tache : sinon les gestes des taches PRECEDENTES entrent dans la recette (le journal ne connait pas les frontieres de tache). A n'appeler qu'apres une VRAIE reussite : une sequence qui finit sur un echec est refusee. La reponse te rend la LISTE des gestes retenus : verifie qu'elle ne contient que ta tache.",
        {
          tache: z.string().describe("resume court de la tache reussie (ex: lire le corps d'un document du Bloc-notes)"),
          declencheurs: z.array(z.string()).optional().describe("formulations qui devraient rappeler cette recette (ex: 'lis ce document', 'qu'y a-t-il d'ecrit')"),
          nb_gestes: z.number().optional().describe("nombre de gestes de CETTE tache a consigner (recommande - sinon la sequence contigue est prise, plafond 12, et peut avaler la tache precedente)"),
        },
        async (args) => txteOuErr(await appel("recette_consigner", { tache: args.tache, declencheurs: args.declencheurs, nb_gestes: args.nb_gestes }), (d) => {
          const et = (d.etapes ?? []).map((e, i) => `  ${i + 1}. ${e.outil}`).join("\n");
          return `recette consignee : "${d.tache}" [${d.id}] (etat ${d.etat}), ${(d.etapes ?? []).length} gestes retenus :\n${et}\nVerifie que ce sont bien les gestes de TA tache ; sinon donne nb_gestes la prochaine fois.`;
        }),
      ),
      tool(
        "poste_recette_lire",
        "Rend le detail d'une recette (ses etapes, outil par outil, avec les gabarits d'arguments). Trouve son id dans poste_capacites (la section Recettes affiche l'id entre crochets). Une fois la recette rejouee, appelle `poste_recette_rejouee {id, ok}` pour que je la compte : sinon ses compteurs restent faux et elle refroidira alors qu'elle sert.",
        { id: z.string().describe("id de la recette (via poste_capacites)") },
        async (args) => txteOuErr(await appel("recette_lire", { id: args.id }), (d) => {
          const et = (d.etapes ?? []).map((e, i) => `  ${i + 1}. ${e.outil}(${Object.entries(e.args ?? {}).map(([k, v]) => `${k}: ${v}`).join(", ")})`).join("\n");
          return `Recette "${d.tache}" [${d.id}] - etat ${d.etat}, rejouee ${d.rejouee ?? 0}x\ndeclencheurs : ${(d.declencheurs ?? []).join(", ") || "(aucun)"}\netapes :\n${et}`;
        }),
      ),
      tool(
        "poste_recette_rejouee",
        "Le pendant de poste_recette_lire : apres avoir REJOUE une recette (lue via poste_recette_lire, ou surface dans la carte), dis si ca a marche - je ne le detecte PAS tout seul, c'est ce geste qui compte le rejeu. Met a jour ses compteurs : une recette qui ressert reste vivante (une froide redevient active) ; une qui echoue 2 fois devient DOUTEUSE et sort de la carte. Sois honnete : ne mets ok=true que si le resultat est bon.",
        {
          id: z.string().describe("id de la recette rejouee (via poste_capacites)"),
          ok: z.boolean().describe("true si le rejeu a reussi, false sinon"),
        },
        async (args) => txteOuErr(await appel("recette_rejouee", { id: args.id, ok: args.ok }), (d) =>
          `recette [${d.id}] : rejouee ${d.rejouee}x, ${d.echecs} echec(s), etat ${d.etat}`,
        ),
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
  // Paliers 2-3 : navigateur connecte (Lot 3)
  "mcp__poste__poste_nav_ouvrir",
  "mcp__poste__poste_nav_lire",
  "mcp__poste__poste_nav_cliquer",
  "mcp__poste__poste_nav_saisir",
  "mcp__poste__poste_nav_touche",
  "mcp__poste__poste_nav_onglets",
  "mcp__poste__poste_nav_capture",
  // Recettes apprises (Lot 5)
  "mcp__poste__poste_recette_consigner",
  "mcp__poste__poste_recette_lire",
  "mcp__poste__poste_recette_rejouee",
];

/** Noms COURTS des outils du poste (sans le prefixe mcp__poste__). Sert a la carte
 *  des recettes (Lot 5, G9) : une recette ne se surface que si TOUS ses outils sont
 *  montes - meme regle que G4. Derive de OUTILS_POSTE, source unique. */
export const OUTILS_POSTE_COURTS = OUTILS_POSTE.map((n) => n.replace(/^mcp__poste__/, ""));
