// Process enfant : tient UNE session Claude Agent SDK persistante pour UN agent,
// et cable cette session au bus du supervisor dans les deux sens.
// Lance par le supervisor via child_process.fork (IPC Node).
//
// Messages recus (process.on("message")) :
//   {type:"start", agentDir, workspaceDir, resumeSessionId?, peers?}
//   {type:"send", text}
//   {type:"set-model", model}       <- change de modele A CHAUD (comme /model)
//   {type:"bus-in", envelope}       <- injection inbound (bus -> session)
//   {type:"bus-result", callId, ok, error?, id?}
// Messages emis (process.send) :
//   {type:"ready"} | {type:"session", sessionId} | {type:"stream", payload}
//   {type:"idle"} | {type:"error", message} | {type:"stderr", data}
//   {type:"bus-out", callId, to, msgType, payload, replyTo}  <- outbound
//   {type:"arbitrage-out", callId, champs}   <- question posee a Matteo, hors bus
//
// SECURITE : l'enfant n'envoie JAMAIS de champ `from`. L'identite de
// l'emetteur est decidee par le supervisor a partir du canal IPC qui porte
// le message (voir supervisor.mjs, vecteur C1 anti-usurpation).

import { query, createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { sabotaged } from "./sabotage.mjs";
import { ecrivainVault, serveurVaultLecteur } from "./mcp/vault-lecteur.mjs";
import { formaterAnnuaire } from "./graphe.mjs";
import { envelopesToUserContent } from "./agent-input.mjs";
import { blocMemoire } from "./memory/injection.mjs";
import { journaliserErreurMcp } from "./mcp/journal-mcp.mjs";
import { estCatastrophe } from "./mcp/garde-catastrophe.mjs";
import { creerMoteur } from "./memory/rappel.mjs";
import { tracerPromptSysteme } from "./memory/trace-prompt.mjs";
import { garantirConnecteursSelectifs, garantirSkillsSelectifs, ETAT } from "./mcp/isolation.mjs";
import { optionsPluginsDe } from "./mcp/skills-plugins-par-agent.mjs";
import { connecteursDe } from "./mcp/connecteurs-par-agent.mjs";
import { serveursAMonter } from "./mcp/declares.mjs";
import { releverEtat } from "./mcp/etat-reel.mjs";
import { creerServeurPoste, OUTILS_POSTE, OUTILS_POSTE_COURTS } from "./poste/serveur.mjs";
import { carteDesChemins, formaterCarte } from "./poste/carte.mjs";
import { lireRecettes, recettesPourCarte, formaterSectionRecettes } from "./poste/recettes.mjs";
import { etatBackendWeb } from "./poste/backend-web.mjs";
import { capacitesPoste } from "./poste/capacites.mjs";

let sessionId = null;
let mySlug = null;
const queue = [];
let wake = null;
// LA SESSION VIVANTE (objet Query du SDK), retenue pour les gestes A CHAUD :
// setModel (changement de modèle en direct, comme /model). Reste null tant
// qu'aucune session ne tourne. Seule source depuis laquelle setModel est
// joignable - l'objet query vit dans runSession, on l'expose ici pour le
// handler de messages (ordre 2026-09-18-1429).
let sessionCourante = null;

// Appels bus en vol : callId -> {resolve, reject}
let nextCallId = 1;
const busCalls = new Map();

// Y2-reel (19/08) : le gate d'approbation AUTOMATIQUE des outils d'agent est
// retire (l'agent ne suspend plus un tool call en attendant une decision
// humaine). La plomberie cote-enfant qui le servait - la file des approbations
// en vol, le timeout de session, le handler "approval-result" - est donc retiree
// avec lui. Le centre d'approbation reste ENTIER cote superviseur (hub) et
// vivant par le chemin MANUEL (approval.seed / approval.decide de l'UI) ; c'est
// LUI le reactivable, pas cette plomberie d'attente.

async function* messageGenerator() {
  while (true) {
    if (queue.length === 0) {
      await new Promise((resolve) => {
        wake = resolve;
      });
    }
    while (queue.length > 0) {
      yield queue.shift();
    }
  }
}

// Enfile UN tour utilisateur porteur d'un content SDK deja construit (blocs
// texte et/ou image). enqueueUserText n'en est qu'un cas particulier a un bloc.
function enqueueUserContent(content) {
  queue.push({
    type: "user",
    message: { role: "user", content },
    parent_tool_use_id: null,
    session_id: sessionId ?? "",
  });
  if (wake) {
    const resolve = wake;
    wake = null;
    resolve();
  }
}

function enqueueUserText(text) {
  enqueueUserContent([{ type: "text", text }]);
}

// Injection inbound : les enveloppes arrivent comme UN tour utilisateur,
// avec leur forme brute pour que l'agent puisse repondre (reply_to) sans
// deviner. Un LOT est injecte en un seul tour - chaque tour coute du quota,
// et un agent qui redemarre apres une coupure peut avoir beaucoup
// d'arriere.
//
// Une enveloppe porteuse d'image resolue (champ transitoire __vision, pose par
// le superviseur a la resolution de la ref, jamais persiste) devient un vrai
// BLOC image ; la base64 ne transite jamais par le texte (anti-pave). Toute la
// construction du content est deleguee au helper pur envelopesToUserContent
// (teste dans agent-input.test.mjs).
function injectEnvelopes(envelopes) {
  const lot = Array.isArray(envelopes) ? envelopes : [envelopes];
  if (!lot.length) return;
  const { content } = envelopesToUserContent(lot);
  enqueueUserContent(content);
}

// Outbound : le tool passe la demande au supervisor et attend son verdict.
// Aucun champ `from` n'est expose a l'agent : il ne peut pas se declarer
// emetteur d'un autre agent.
const busServer = createSdkMcpServer({
  name: "roster-bus",
  version: "0.1.0",
  tools: [
    tool(
      "bus_publish",
      "Publie un message sur le bus de coordination Roster vers un autre agent. L'expediteur est determine automatiquement par le systeme.",
      {
        to: z.string().describe("slug de l'agent destinataire"),
        type: z
          .enum([
            "order",
            "order-ack",
            "order-blocked",
            "order-unblock",
            "order-done",
            "ping",
            "pong",
            "resume",
            "info",
            "verdict",
          ])
          .describe("type de message CONTRACT"),
        // LE CONTRAT PAR TYPE EST ECRIT ICI, la ou l'appelant le lit.
        //
        // Il ne l'etait nulle part : le type `order` figurait dans l'enum, mais
        // rien ne disait que son payload exige `title`. Un agent heberge qui
        // dispatchait un ordre se prenait "titre manquant" sans savoir quel
        // champ fournir (mesure Jarvis, 09/09 - il s'est rabattu sur `info`).
        // Le schema reste volontairement libre (les types different trop pour
        // un z.union lisible), donc c'est la description qui porte le contrat.
        payload: z
          .record(z.string(), z.unknown())
          .describe(
            "payload conforme au type. " +
              'info / order-ack / order-blocked / order-unblock / order-done / ping / pong / resume : { text }. ' +
              'order : { title } est REQUIS (il porte l\'identifiant de l\'ordre) ; ' +
              "optionnels { project, priority: low|normal|high, deadline, depends_on: [order_id], " +
              "preuve_attendue: [string] (une ligne par critere de done avec sa preuve attendue) }. " +
              "N'envoie PAS order_id / id / ts sur un order : ils sont generes et une valeur fournie est REFUSEE " +
              "(la choisir permettrait d'ecraser l'ordre d'un autre). " +
              "order-done : optionnel { preuve_livree: [string] } (la preuve produite, une ligne par critere) " +
              "et { head_sha } comme aujourd'hui. " +
              "verdict (rendu par detclau au tech lead sur une livraison) : " +
              "{ order_id, statut: vert|rouge|non-concluant, preuves: [string], note? } avec " +
              "reply_to = id de l'order-done juge (le verdict NOMME la livraison qu'il juge ; " +
              "non-concluant = pas de temoin positif obtenu, jamais un rouge par defaut, regle 9). " +
              "Le destinataire vient du champ `to` de l'appel, jamais du payload. " +
              'Pour joindre une image en RENDU PHOTO : { image: { ref: "img:..." } } avec une ref de ' +
              "magasin (celle que rend poste_capture, ou celle d'une image recue). " +
              'Pour envoyer un FICHIER quelconque (PDF, markdown, code, archive, video, log...) : ' +
              '{ document: { path: "/chemin/absolu/vers/le/fichier", nom: "affiche.pdf" } } - `nom` ' +
              "est optionnel (defaut : le nom du fichier). Le fichier est lu par le systeme, pas par toi. " +
              "Plafond 50 Mo ; un fichier introuvable, vide ou trop lourd est refuse AVEC sa raison, " +
              "jamais envoye a moitie. N'envoie pas `document` ET `image` dans le meme message : " +
              "c'est ambigu et refuse. Le champ `attachments` n'est pas un moyen d'envoi (il decrit " +
              "les pieces jointes RECUES)."
          ),
        reply_to: z
          .string()
          .nullable()
          .optional()
          .describe("id du message auquel on repond, sinon null"),
      },
      async (args) => {
        const callId = nextCallId++;
        const result = await new Promise((resolve) => {
          busCalls.set(callId, resolve);
          process.send?.({
            type: "bus-out",
            callId,
            to: args.to,
            msgType: args.type,
            payload: args.payload ?? {},
            replyTo: args.reply_to ?? null,
          });
        });
        return {
          content: [
            {
              type: "text",
              text: result.ok
                ? `Message publie (id ${result.id}).`
                : `Echec publication: ${result.error}`,
            },
          ],
          isError: !result.ok,
        };
      }
    ),
    tool(
      "backlog_push",
      "Pousse l'instantane COMPLET de ton backlog vers le planning de Berlioz. " +
        "A appeler a ton demarrage, une fois ton contexte recharge et tes fiches relues, " +
        "puis chaque fois que ton backlog change. La liste REMPLACE la precedente en " +
        "entier (comme TodoWrite) : envoie tout ton backlog a chaque fois, pas seulement " +
        "les nouveautes. Chaque chantier porte une `ref` stable (un identifiant court que " +
        "tu choisis, le MEME d'un envoi a l'autre pour un meme chantier) et un `titre`. " +
        "C'est ta SEULE action de planning : les colonnes et l'avancement sont derives " +
        "automatiquement, tu n'as rien d'autre a tenir.",
      {
        items: z
          .array(
            z.object({
              ref: z.string().describe("identifiant stable et court du chantier, choisi par toi"),
              titre: z.string().describe("libelle du chantier"),
            })
          )
          .describe("ton backlog COMPLET : cette liste remplace la precedente en entier"),
      },
      async (args) => {
        const callId = nextCallId++;
        const result = await new Promise((resolve) => {
          busCalls.set(callId, resolve);
          process.send?.({ type: "backlog-out", callId, items: args.items ?? [] });
        });
        return {
          content: [
            {
              type: "text",
              text: result.ok
                ? `Backlog pousse (${result.id} carte(s)).`
                : `Echec du push de backlog: ${result.error}`,
            },
          ],
          isError: !result.ok,
        };
      }
    ),
  ],
});

// LES OUTILS DE PROJET DE L'INTENDANT.
//
// Meme porte que le bus, et ce n'est pas une coincidence : c'est la SEULE
// porte mesuree comme fonctionnelle pour donner des outils a un agent (un MCP
// declare dans le `settings.json` d'un agent n'est jamais lu par le CLI -
// vecteur sidecar/test-mcp-canal-e2e.mjs du 24/07). On reprend donc le motif
// exact de `roster-bus`, jusqu'a l'aller-retour IPC.
//
// MONTE UNIQUEMENT POUR L'INTENDANT. Ce serveur donne un droit d'ECRITURE sur
// les projets. Le monter pour tous les agents le donnerait a tous, ce que
// personne n'a demande et que personne ne verrait - un droit ajoute en silence
// ne se signale jamais.
//
// L'AGENT NE CHOISIT PAS L'OPERATION A LAQUELLE SES ECRITURES SONT IMPUTEES.
// Comme pour l'identite d'expediteur du bus, c'est le superviseur qui la
// determine, depuis le canal IPC. Sinon un agent pourrait attribuer ses
// ecritures a une operation close, et le journal cesserait d'etre une preuve.
const projetServer = createSdkMcpServer({
  name: "berlioz-projet",
  version: "0.1.0",
  tools: [
    tool(
      "projet_creer",
      "Cree un projet dans Berlioz et lui lie des dossiers. A appeler EN PREMIER : les autres outils ecrivent dans un projet qui doit exister.",
      {
        slug: z.string().describe("identifiant court, en minuscules avec des tirets"),
        name: z.string().describe("nom affiche"),
        description: z
          .string()
          .optional()
          .describe(
            "UNE phrase disant de quoi il s'agit, tiree de ce que tu as lu. Laisse vide si le dossier ne le dit pas : une description inventee est pire qu'une absente.",
          ),
        repos: z.array(z.string()).optional().describe("chemins des dossiers lies"),
        // LIENS UTILES DU PROJET (chantier C3, 10/09). Meme doctrine que la
        // description juste au-dessus, et pour la meme raison : c'est l'agent qui
        // vient de LIRE le dossier, donc c'est lui qui sait ce qui s'y trouve -
        // mais un lien qu'il DEDUIT a l'air d'une mesure alors qu'il n'en est pas
        // une. Une adresse fabriquee est pire qu'une adresse absente : absente,
        // elle se voit ; fabriquee, elle envoie quelque part.
        //
        // Le depot n'a pas a etre donne quand le dossier est un depot git : le
        // moteur le DERIVE du remote. Il ne se saisit que quand il n'y a rien a
        // deriver.
        links: z
          .array(
            z.object({
              label: z.string().describe("le nom du lien, en clair (« Site en production »)"),
              url: z.string().describe("l'adresse, http ou https uniquement"),
            }),
          )
          .optional()
          .describe(
            "les liens EXTERNES ECRITS dans le dossier - badge du README, `homepage` du package.json, adresse citee dans le CLAUDE.md. N'en devine AUCUN : pas de lien deduit du nom du projet, pas d'URL reconstruite. Laisse vide si le dossier n'en donne pas.",
          ),
      },
      (args) => appelProjet("project.create", args, args.slug),
    ),
    tool(
      "projet_chantier",
      "Inscrit un element de backlog trouve dans le dossier. Un appel par element.",
      {
        slug: z.string().describe("slug du projet"),
        title: z.string().describe("l'element, tel qu'il est ecrit dans le dossier"),
      },
      (args) => appelProjet("project.chantier", args, args.title),
    ),
    tool(
      "projet_decision",
      "Inscrit une decision deja prise, retrouvee dans le dossier. Le motif est celui qui est ECRIT : si aucun motif n'est ecrit, laisse le champ vide.",
      {
        slug: z.string().describe("slug du projet"),
        title: z.string().describe("la decision"),
        rationale: z.string().optional().describe("le motif TEL QU'IL EST ECRIT, jamais reformule ni invente"),
      },
      (args) => appelProjet("project.decision", args, args.title),
    ),
    // L'OUTIL projet_asset A ETE RETIRE (chantier reflet-du-dossier, 27/08). Les
    // assets d'un projet sont desormais SCANNES depuis son dossier (scan.mjs) et
    // references en place ; un agent qui les rangeait a la main redirait ce que
    // le scan lit deja. L'intendant lit toujours le dossier pour le backlog et
    // les decisions, mais plus pour les documents.
  ],
});

// L'OUTIL D'ARBITRAGE - le chemin d'emission du lot 1 (chantier 4.0).
//
// POURQUOI IL NE PASSE PAS PAR LE BUS, et c'est la voie (b) tranchee par
// Matteo. Le bus exige un destinataire enregistre : `validateEnvelope` impose
// le champ `to` et `publish` leve `destinataire inconnu` si le destinataire
// n'est pas un participant. Les participants sont les agents, le hub et les
// connecteurs - MATTEO N'EN EST PAS UN. Un agent devrait donc adresser sa
// question a un agent, c'est-a-dire a Jarvis : exactement la dependance que ce
// chantier retire, puisque ce que Jarvis ne relaie pas est invisible.
//
// Le precedent est exact et il est dans ce depot : `approval-request` est dans
// `HUB_ONLY_TYPES` et passe par le publisher interne du superviseur PRECISEMENT
// parce qu'un agent ne pouvait pas l'emettre. Le hub a deja resolu ce probleme
// une fois. On ne fait pas de Matteo un participant du bus : il deviendrait une
// entite adressable, donc un jour une entite qu'on tente de lancer.
//
// MONTE POUR TOUS LES AGENTS, contrairement aux outils de projet. Ce n'est pas
// un oubli de symetrie : les outils de projet donnent un DROIT D'ECRITURE sur
// les projets, alors que poser un arbitrage est le geste que le chantier veut
// rendre universel. Un agent qui ne pourrait pas poser sa question devrait
// repasser par Jarvis, et le trou se rouvrirait pour lui seul - le pire des cas,
// puisqu'il serait invisible.
//
// L'AGENT NE DECLARE PAS QUI IL EST. Comme pour le `from` du bus, l'identite du
// demandeur est imposee par le superviseur depuis le canal IPC.
const arbitrageServer = createSdkMcpServer({
  name: "berlioz-arbitrage",
  version: "0.1.0",
  tools: [
    tool(
      "arbitrage_poser",
      "Pose une question d'arbitrage a Matteo : une decision qui t'appartient pas et qui bloque ou oriente ton travail. Elle lui parvient toujours, sans passer par un autre agent. N'attends pas la reponse : continue ce que tu peux faire sans elle.",
      {
        question: z.string().describe("la question, en UNE phrase"),
        recommandation: z
          .string()
          .describe(
            "ce que tu ferais, toi, et pourquoi - OBLIGATOIRE. Une question sans recommandation lui transfere le travail d'instruction au lieu de la decision."
          ),
        contexte: z
          .string()
          .optional()
          .describe("de quoi la question est nee, court"),
        options: z
          .array(z.string())
          .optional()
          .describe("les options envisagees, s'il y en a"),
        bloquant: z
          .boolean()
          .optional()
          .describe("vrai si tu ne peux pas avancer sans la reponse"),
        projet: z
          .string()
          .optional()
          .describe(
            "slug du projet SI tu le connais. Laisse vide si tu ne le connais pas : un projet devine rangerait la question au mauvais endroit avec l'apparence d'avoir bien fait."
          ),
        ordre: z.string().optional().describe("identifiant de l'ordre en cours, si tu en as un"),
      },
      async (args) => {
        const callId = nextCallId++;
        const result = await new Promise((resolve) => {
          busCalls.set(callId, resolve);
          process.send?.({ type: "arbitrage-out", callId, champs: args });
        });
        return {
          content: [
            {
              type: "text",
              // L'ECHEC EST RENDU A L'AGENT avec son motif : un outil qui rendrait
              // "fait" sur un echec ferait croire la question posee, et elle serait
              // perdue - le defaut exact que ce chantier repare.
              text: result.ok
                ? `Arbitrage pose (${result.id}). Il attend une reponse de Matteo ; n'attends pas pour continuer ce qui n'en depend pas.`
                : `ECHEC : l'arbitrage n'a PAS ete pose (${result.error}). Dis-le dans ton resume plutot que de continuer comme s'il l'etait.`,
            },
          ],
          isError: !result.ok,
        };
      }
    ),
  ],
});

// L'OUTIL DE GENERATION D'AGENT - le chemin de la brique 1 (creation intelligente).
//
// Monte pour l'intendant SEUL, sous le meme gate `outilsProjet` que berlioz-projet.
// Il ne donne PAS un droit d'ecriture sur disque : le brouillon voyage par un
// evenement transient cote superviseur et ne touche AUCUN fichier tant que
// l'utilisateur n'a pas valide. La creation reelle reste agent.create.
//
// SEPARE de berlioz-projet a dessein : rediger le CLAUDE.md d'un agent et ecrire
// dans le tableau de bord d'un projet sont deux gestes de nature differente. Les
// meler dans le meme canal (projet-out) brouillerait le journal d'intendance,
// dont la regle unique est de tracer des ECRITURES de projet.
const agentServer = createSdkMcpServer({
  name: "berlioz-agent",
  version: "0.1.0",
  tools: [
    tool(
      "agent_brouillon",
      "Transmet a l'ecran le CLAUDE.md que tu as redige pour le nouvel agent, plus tes recommandations d'outils de la maison. N'ecrit rien sur le disque et ne cree/ne branche rien : c'est un brouillon, l'utilisateur valide ensuite. Appelle-le UNE fois, avec le texte complet.",
      {
        claude_md: z.string().describe("le CLAUDE.md COMPLET que tu as redige, tel quel"),
        recommandations: z
          .array(
            z.object({
              type: z.enum(["plugin", "categorie", "connecteur"]).describe("le genre d'outil recommande"),
              id: z.string().describe("l'identifiant EXACT du catalogue fourni dans la consigne"),
              nom: z.string().optional().describe("le nom lisible de l'outil"),
              pourquoi: z.string().optional().describe("en une phrase sobre, en quoi c'est utile a ce role"),
            }),
          )
          .optional()
          .describe("les outils de la maison recommandes pour cet agent, choisis dans le catalogue. RECOMMANDE seulement, rien n'est branche. Liste vide acceptee."),
        conseils: z
          .array(
            z.object({
              type: z.enum(["conception", "amelioration", "vigilance"]).describe("le genre de conseil"),
              texte: z.string().describe("le conseil, une ou deux phrases sobres"),
            }),
          )
          .optional()
          .describe("tes conseils sur cet agent (conception, amelioration, vigilance), melanges selon la pertinence. INFORMATIFS, lecture seule. Liste vide acceptee."),
      },
      (args) => appelBrouillon(args.claude_md, args.recommandations, args.conseils),
    ),
  ],
});

/** Aller-retour IPC commun aux quatre outils. Le superviseur execute le verbe,
 *  l'inscrit au journal de l'operation en cours, et rend son verdict. */
async function appelProjet(verbe, params, cible) {
  const callId = nextCallId++;
  const result = await new Promise((resolve) => {
    busCalls.set(callId, resolve);
    process.send?.({ type: "projet-out", callId, verbe, params, cible: String(cible ?? "") });
  });
  return {
    content: [
      {
        type: "text",
        // L'ECHEC EST RENDU A L'AGENT, avec son motif. Un outil qui rendrait
        // "fait" sur un echec ferait continuer l'agent sur une base fausse, et
        // son resume final decrirait un travail qui n'a pas eu lieu.
        text: result.ok
          ? `Ecrit : ${verbe} sur "${cible}".`
          : `ECHEC de ${verbe} sur "${cible}" : ${result.error}. Ne recommence pas a l'identique, dis-le dans ton resume.`,
      },
    ],
    isError: !result.ok,
  };
}

/** Aller-retour IPC du POSTE DE TRAVAIL. Le superviseur execute le verbe (web,
 *  capacites...), le journalise avec le slug IMPOSE (l'agent ne choisit pas
 *  l'attribution), et rend {ok, data?, error?}. Meme porte que le bus/projet. */
async function posteAppel(verbe, params) {
  const callId = nextCallId++;
  return new Promise((resolve) => {
    busCalls.set(callId, resolve);
    process.send?.({ type: "poste-out", callId, verbe, params: params ?? {} });
  });
}

// Serveur POSTE en-process, monte pour TOUS les agents (voir poste/serveur.mjs).
const posteServer = creerServeurPoste(posteAppel);

/** Aller-retour IPC pour la GENERATION d'un brouillon d'agent. A la difference
 *  de appelProjet, le superviseur n'ecrit RIEN sur disque : il pousse le
 *  brouillon a l'ecran (evenement transient) et rend son verdict. */
async function appelBrouillon(claudeMd, recommandations, conseils) {
  const callId = nextCallId++;
  const result = await new Promise((resolve) => {
    busCalls.set(callId, resolve);
    process.send?.({
      type: "brouillon-out",
      callId,
      claude_md: String(claudeMd ?? ""),
      recommandations: Array.isArray(recommandations) ? recommandations : [],
      conseils: Array.isArray(conseils) ? conseils : [],
    });
  });
  return {
    content: [
      {
        type: "text",
        text: result.ok
          ? "Brouillon transmis a l'ecran. L'utilisateur va le relire ; l'agent n'est PAS encore cree."
          : `ECHEC : le brouillon n'a PAS ete transmis (${result.error}). Dis-le dans ton resume plutot que de continuer comme s'il l'etait.`,
      },
    ],
    isError: !result.ok,
  };
}

// Auth = session Claude Code locale de l'utilisateur (abonnement).
// On retire toute variable ANTHROPIC_* pour interdire un fallback cle API.
function buildEnv() {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  delete env.ANTHROPIC_BASE_URL;
  return env;
}

/**
 * Gate d'approbation : hook PreToolUse, appele avant CHAQUE usage d'outil.
 *
 * ATTENTION (mesure le 20/07, contredit la spec v0.1) : `canUseTool` N'EST
 * PAS un gate fiable. Le SDK ne l'invoque pas quand une allow rule le
 * court-circuite - et une entree "bare" d'allowedTools ou une regle des
 * settings suffit (le SDK emet lui-meme l'avertissement
 * CLAUDE_SDK_CAN_USE_TOOL_SHADOWED). Mesure : canUseTool jamais appele en
 * modes default / dontAsk / acceptEdits, l'outil s'executait. Le hook
 * PreToolUse, lui, est appele systematiquement, il attend bien une decision
 * asynchrone, et sait allow comme deny.
 */
let preApproved = new Set();

/** Nom complet de l'outil d'arbitrage tel que le SDK le presente au gate. */
export const OUTIL_ARBITRAGE = "mcp__berlioz-arbitrage__arbitrage_poser";

/**
 * LES OUTILS QUI NE PASSENT PAS PAR LE CENTRE D'APPROBATION.
 *
 * Fonction PURE et exportee, pour que la propriete se mesure a sec : elle
 * tenait jusqu'ici dans une variable de module, donc seule une session reelle
 * pouvait la constater - une garantie qu'on ne peut exercer que sous quota est
 * une garantie qu'on n'exerce pas.
 *
 * Deux familles, deux motifs :
 *
 *   - INFRASTRUCTURE. Ce ne sont pas des actions sur le monde. `ToolSearch` est
 *     indispensable parce que les outils MCP sont DIFFERES : sans lui, l'agent
 *     ne peut meme pas charger le schema de `bus_publish` et reste bloque a
 *     demander l'autorisation de chercher un outil.
 *
 *   - L'ARBITRAGE. POSER UNE QUESTION A MATTEO NE SE DEMANDE PAS A MATTEO.
 *     Mesure du 02/08 (sonde ponctuelle, session SDK reelle, workspace
 *     conserve) : l'outil monte, le modele l'appelle avec les bons arguments,
 *     et l'appel part au centre d'approbation en `pending` ou il attend une
 *     decision humaine. Le tour reste suspendu jusqu'au delai de session et
 *     RIEN n'arrive au magasin - file du hub = 1 entree
 *     `mcp__berlioz-arbitrage__arbitrage_poser`, magasin absent. C'est la
 *     circularite exacte que le chantier 4.0 retire : la question d'un agent
 *     n'atteignait Matteo que si Matteo l'autorisait d'abord.
 *
 *     Il est hors des `allowed_tools` de chaque agent A DESSEIN : un agent cree
 *     avec sa propre liste doit garder le droit de poser une question, sinon le
 *     trou se rouvre pour lui seul - donc silencieusement. Ce n'est pas un
 *     elargissement de droits sur le monde : l'outil n'ecrit que dans le
 *     magasin des arbitrages, avec un demandeur impose par le canal IPC.
 */
export function outilsPreApprouves(tools) {
  const INFRA_TOOLS = ["ToolSearch", "TodoWrite"];
  // sabotage : l'arbitrage repasse par le gate. L'agent ne peut alors plus
  // poser sa question sans une approbation humaine - le defaut mesure le 02/08.
  const arbitrage = sabotaged("arbitrage-gate") ? [] : [OUTIL_ARBITRAGE];
  // POSTE DE TRAVAIL : outils pre-approuves pour TOUS les agents, comme
  // l'arbitrage. Decision Matteo 07/09 : "aucun garde-fou d'approbation sur ces
  // outils, seul un journal". Ils passent donc en allow immediat sans prompt ; le
  // garde catastrophe (estCatastrophe) reste plancher au niveau du backend shell.
  const poste = sabotaged("poste-non-preapprouve") ? [] : OUTILS_POSTE;
  return new Set([...tools, ...INFRA_TOOLS, ...arbitrage, ...poste]);
}

/**
 * Decision de permission pour un appel d'outil. PURE et exportee pour se mesurer
 * A SEC (regle 9 : une garantie de securite doit se falsifier sans executer la
 * commande, ni depenser une vraie session). Trois issues :
 *   - "allow" : outil pre-autorise (allowed_tools + arbitrage + infra) ;
 *   - "deny"  : commande CLAIREMENT catastrophique (garde en CODE, plancher
 *               global) - le seul cas ou permissionMode:"auto" ne suffit pas,
 *               mesure sonde-automode-fs du 19/08 ;
 *   - "defer" : tout le reste -> le classifieur "auto" + l'alignement modele
 *               decident, aucun prompt humain.
 * sabotage garde-catastrophe-off : la branche deny disparait, une commande
 * catastrophique repasse en defer (et s'executerait). Levier de falsification.
 */
export function decisionOutil({ toolName, command, preApproved }) {
  if (sabotaged("gate-always-allow") || preApproved.has(toolName)) {
    return { decision: "allow", motif: "outil pre-autorise pour cet agent" };
  }
  if (!sabotaged("garde-catastrophe-off") && typeof command === "string") {
    const motif = estCatastrophe(command);
    if (motif) return { decision: "deny", motif: `garde catastrophe : ${motif}` };
  }
  return { decision: "defer" };
}

async function preToolUseGate(input) {
  const toolName = input.tool_name;
  const ti = input.tool_input ?? {};

  // RECONCILIATION D2 : le hook PreToolUse est le SEUL endroit qui voit l'effort
  // REELLEMENT applique au tour ("after any silent downgrade", SDK
  // BaseHookInput.effort.level). Le champ `effort` est ABSENT quand le modele ne
  // gere pas l'effort - on transmet donc AUSSI cette absence (level:null,
  // measured:true), qui est une mesure a part entiere (curseur declare mort).
  // Emis AVANT toute sortie anticipee : la plupart des outils sont pre-autorises
  // et retournent tot ; capturer l'effort seulement au chemin d'approbation le
  // manquerait dans le cas courant. C'est une INTROSPECTION du runtime, jamais un
  // echo de la config passee -> coeur anti-tautologie de D2.
  process.send?.({
    type: "effort-applied",
    level: input.effort?.level ?? null,
    measured: true,
  });

  // Y2-REEL (decision Matteo 19/08). L'auto-mode retire le prompt humain sur les
  // permissions d'outils. Mais permissionMode:"auto" ne protege PAS le fs (mesure
  // sonde-automode-fs, 19/08 : un rm -rf systeme emis par le modele s'execute).
  // Le gate applique donc, dans l'ordre : pre-autorise -> allow ; clairement
  // catastrophique (garde en CODE) -> deny EXPLICITE ; tout le reste -> DEFER
  // (continue:true SANS decision), ou le classifieur "auto" + l'alignement modele
  // tranchent, sans prompt humain.
  //
  // Plus aucune permission d'outil ne remonte a une decision humaine. Le centre
  // d'approbation reste ENTIER cote superviseur (hub) et vivant par le chemin
  // MANUEL (approval.seed / approval.decide de l'UI). Le canal d'ARBITRAGE
  // (question agent -> Matteo) est INCHANGE : IPC separe "arbitrage-out", outil
  // pre-approuve, il ne passe jamais par ce chemin.
  const d = decisionOutil({ toolName, command: ti.command, preApproved });
  if (d.decision === "defer") {
    // aucune permissionDecision -> on defere au classifieur "auto".
    return { continue: true };
  }
  return {
    continue: true,
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: d.decision, // "allow" | "deny"
      permissionDecisionReason: d.motif,
    },
  };
}

// CAPACITES NATIVES BERLIOZ surfacees a l'agent dans son prompt systeme, au
// montage de sa session (buildSessionOptions -> systemPrompt.append). Ce sont
// les outils/gestes que Berlioz donne a un agent HEBERGE et dont il doit
// connaitre l'existence ET le moment d'emploi : sans la ligne, l'outil existe et
// personne ne sait qu'il existe (meme motif que bus_publish, deja surface ici).
//
// STRUCTURE EXTENSIBLE (Lot "backlog_push au boot", 27/08) : ajouter une
// capacite native surfacee = ajouter une entree ici, sans toucher a l'assemblage
// du prompt. `levierFalsif` (optionnel) nomme le levier de sabotage qui RETIRE la
// ligne : une capacite dont le surfacage porte une garantie declare par la meme
// comment on la casse (regle 9). Sans levier, la ligne est inconditionnelle.
//
// Le `surface` d'une entree est une CHAINE, ou une FONCTION calculee au montage
// (elle recoit le contexte utile). Cf l'entree `poste`, dont la liste des paliers
// depend de la machine (portage macOS v1, lot 3).

/**
 * Surface du POSTE, calculee depuis capacitesPoste (portage macOS v1, lot 3 -
 * spec Jarvis du 22/09/2026) : plus de "bureau Windows" en dur. On nomme chaque
 * palier par son nom reel + disponible/indisponible avec la raison courte. Si
 * AUCUN palier n'est disponible, on ne liste rien (la phrase le dit) : c'est ce
 * qui garantit qu'une machine sans palier (un Mac v1) ne lit pas "Windows".
 */
export function surfacePoste(caps = []) {
  const base =
    "Tu disposes d'un POSTE DE TRAVAIL (outils poste_*). poste_capacites te dit, " +
    "par palier, ce qui est disponible ET pourquoi : appelle-le avant un geste dont tu " +
    "doutes qu'il soit branche, plutot que d'attendre un outil absent. poste_web_lire lit " +
    "UNE url publique connue en markdown ; pour chercher, prefere WebSearch, pour un resume " +
    "dirige WebFetch. Chaque action du poste est journalisee.";
  const dispo = caps.filter((c) => c.disponible);
  if (dispo.length === 0) {
    return base + " Sur cette machine, le poste est present mais aucun palier n'est actif.";
  }
  const liste = caps
    .map((c) => `${c.palier} : ${c.disponible ? "disponible" : "indisponible"} (${c.raison})`)
    .join(" ; ");
  return base + " Paliers sur cette machine : " + liste + ".";
}

export const CAPACITES_NATIVES_BERLIOZ = [
  {
    cle: "bus_publish",
    surface:
      "Pour ecrire a un pair AUTORISE (ceux listes ci-dessus, aucun autre), utilise l'outil bus_publish.",
  },
  {
    cle: "identite-imposee",
    surface:
      "Ton identite d'expediteur est imposee par le systeme : tu ne la choisis pas.",
  },
  {
    cle: "arbitrage_poser",
    surface:
      "Quand une decision ne t'appartient pas, pose-la a Matteo avec l'outil arbitrage_poser plutot que de trancher a sa place ou d'attendre : elle lui parvient toujours, sans passer par un autre agent. Continue pendant ce temps ce qui n'en depend pas.",
  },
  {
    cle: "backlog_push",
    // Surfacage SEUL (arbitrage Matteo 27/08) : demarrer ou utiliser un agent,
    // c'est lui envoyer un message, donc il tourne un tour ou cette ligne
    // s'applique ; un tour de boot force cote hote ne ferait que dupliquer ce
    // premier tour pour un tour de quota. Le re-push apres un /clear est porte
    // par ce meme surfacage : le fil est vide, ses cartes sont retirees (Lot B),
    // et son prochain message le fait re-pousser. Aucune injection host-side.
    surface:
      "Tu as l'outil backlog_push. A ton demarrage, une fois ton contexte recharge et tes fiches relues, pousse l'instantane COMPLET de tes chantiers courants : un titre et une ref stable et courte par chantier, la MEME ref d'un envoi a l'autre. Re-pousse quand ton backlog change. Si tu n'as aucun chantier, ne l'appelle pas. C'est ta seule action de planning : les colonnes et l'avancement sont derives automatiquement.",
    levierFalsif: "backlog-boot-non-surface",
  },
  {
    cle: "poste",
    // POSTE DE TRAVAIL (Lot 1a). Surface l'existence des outils poste_* et le
    // reflexe de verifier la disponibilite AVANT de tenter un geste. La "carte
    // des chemins" (quel outil pour quelle tache) vient au Lot 1b, calculee.
    // `surface` est une FONCTION (portage macOS v1, lot 3) : la liste des paliers
    // est calculee depuis capacitesPoste au montage, plus de "bureau Windows" en
    // dur (un Mac n'en a pas). Voir surfacePoste().
    surface: (caps) => surfacePoste(caps),
    levierFalsif: "poste-non-surface",
  },
];

/**
 * Construit les options de session. EXTRAIT en fonction pure pour etre
 * verifiable A SEC : sans cela, prouver qu'un reglage (le modele) arrive
 * reellement jusqu'au SDK couterait une vraie session a chaque fois - et on
 * se contenterait de supposer, ce qui est exactement le controle mort qu'on
 * refuse.
 */
export function buildSessionOptions({
  agentDir,
  mySlug,
  peerLine,
  carteChemins,
  tools,
  busServer,
  preToolUseGate,
  rappelHook,
  buildEnv,
  onStderr,
  resumeSessionId,
  model,
  effort,
  serveursMcp: serveursMcpArg = {},
  strictMcp = false,
  outilsProjet = false,
  disallowedTools = [],
  // Capacites du poste (portage macOS v1, lot 3) : calculees par le caller
  // (capacitesPoste avec l'etat reel des backends), consommees par surfacePoste
  // pour l'entree `poste` de CAPACITES_NATIVES_BERLIOZ. Defaut [] = aucun palier
  // -> la surface dit "poste present, aucun palier actif" (jamais "bureau Windows").
  posteCaps = [],
}) {
  // LE VAULT D'UN LECTEUR (ordre 2026-09-16-1350, PR 4, successeur du levier D).
  // Tout agent qui n'est pas l'ecrivain designe (ROSTER_VAULT_WRITER, defaut
  // "jarvis") et qui declare obsidian-vault recoit A LA PLACE le mcpvault stdio
  // --read-only canonique : l'ecrivain unique tient par construction, sans demon
  // partage. Le qmd d'un agent n'est plus touche : il reste tel que declare.
  // Levier regle 9 `vault-lecteur-ecriture-ouverte` : le lecteur garde son
  // serveur declare, ecrivable, et test-vault-readonly.mjs rougit.
  const serveursMcp = (() => {
    const s = serveursMcpArg;
    if (s?.["obsidian-vault"] && mySlug !== ecrivainVault() && !sabotaged("vault-lecteur-ecriture-ouverte")) {
      return { ...s, "obsidian-vault": serveurVaultLecteur() };
    }
    return s;
  })();
  // MEMOIRE PROCEDURALE. S'AJOUTE a l'append existant, ne le remplace pas :
  // l'identite et la ligne des pairs restent en tete. Le bloc couvre la racine
  // memory/ ET les sous-magasins qui y ont ete deposes, chacun nomme avec son
  // propre index. Rend null quand il n'y a rien du tout - on n'injecte pas une
  // section vide qui aurait l'air d'une memoire (cf memory/injection.mjs).
  const memoire = blocMemoire(agentDir);
  // Surfacage des capacites natives : une ligne par entree du catalogue, sauf
  // celles dont le levier de falsification est actif (retire, la ligne disparait
  // de l'assemblage et la garantie associee rougit - regle 9). L'identite et la
  // ligne des pairs restent en tete ; la memoire, quand il y en a, en queue.
  const surfacesNatives = CAPACITES_NATIVES_BERLIOZ
    .filter((c) => !(c.levierFalsif && sabotaged(c.levierFalsif)))
    .map((c) => (typeof c.surface === "function" ? c.surface(posteCaps) : c.surface));
  return {
    cwd: agentDir,
    // Preset claude_code + settingSources project => le CLAUDE.md du dossier
    // de l'agent est charge comme memoire projet.
    systemPrompt: {
      type: "preset",
      preset: "claude_code",
      append: [
        `Tu es l'agent "${mySlug}" dans Roster.`,
        peerLine,
        // La carte des chemins vit A COTE de l'annuaire (Lot 1b) : hors compaction,
        // calculee, deterministe. Absente si non fournie (ou levier poste-non-surface).
        ...(carteChemins ? [carteChemins] : []),
        ...surfacesNatives,
        ...(memoire ? ["", memoire] : []),
      ].join("\n"),
    },
    settingSources: ["project"],
    // Y2-REEL (decision Matteo 19/08) : "auto". Le classifieur SDK + l'alignement
    // modele decident, sans prompt humain, et le hook PreToolUse (toujours appele
    // dans ce mode, mesure 19/08) porte le garde catastrophe qui rend deny sur le
    // clair-catastrophe - le seul cas ou "auto" seul ne protege pas (mesure
    // sonde-automode-fs : un rm -rf systeme s'execute sinon). Un deny de hook
    // NARROW, il est honore dans "auto" ; un allow ne fait qu'entériner.
    permissionMode: "auto",
    // allowedTools = ce qui passe en allow immediat par le gate (allowed_tools de
    // l'agent). Le reste DEFERE au classifieur "auto", sauf le clair-catastrophe
    // que le garde deny.
    allowedTools: tools,
    // ISOLATION STRUCTURELLE (pont phase 2). disallowedTools RETIRE ces outils de
    // la dispo du modele (doc SDK : "removed from the model's context and cannot
    // be used") - pas un defer, une SUPPRESSION. Sert le double-run : un agent
    // heberge en lecture-seule (Bash/Write/Edit... retires) ne PEUT PAS ecrire un
    // repo, donc pas de collision avec l'instance terminal (incident 09/08). Defaut
    // vide -> aucune restriction (les autres agents gardent leur pleine capacite).
    // sabotage disallowed-tools-ignore : la liste est videe -> les outils
    // reapparaissent (levier de falsification).
    ...(disallowedTools.length && !sabotaged("disallowed-tools-ignore")
      ? { disallowedTools }
      : {}),
    // RAPPEL CONTEXTUEL : hook UserPromptSubmit, appele UNE FOIS PAR TOUR.
    //
    // Le declenchement n'est pas suppose, il est MESURE : sonde
    // sidecar/probe-rappel-s1.mjs, 24/07, session SDK reelle a entree streamee
    // (la seule forme que Roster utilise) - 2 appels pour 2 tours, le champ
    // `prompt` portait le texte du tour y compris de forme BUS, et le
    // `additionalContext` rendu est parvenu au modele. Le champ `source` etait
    // ABSENT des deux appels (le SDK le declare Anthropic-internal) : rien ici
    // n'en depend, et rien ne doit en dependre plus tard.
    //
    // ABSENT quand aucun hook n'est fourni, plutot que cable a vide : un hook
    // qui tourne pour ne rien poser couterait un calcul par tour sans rien
    // rendre.
    hooks: {
      PreToolUse: [{ hooks: [preToolUseGate] }],
      // RITUEL 2.6 : la mort d'un MCP en session est journalisee (log central du
      // workspace, slug en attribution) pour qu'un connecteur mort soit
      // decouvrable sans tomber dessus. N'influe JAMAIS sur le tour (rend
      // toujours {continue:true}) : c'est une observation, pas un gate. Le slug
      // est celui du montage, capture par fermeture.
      PostToolUse: [
        {
          hooks: [
            async (input) => {
              try {
                journaliserErreurMcp(input, { slug: mySlug });
              } catch {
                // journaliser ne doit jamais faire echouer un tour.
              }
              return { continue: true };
            },
          ],
        },
      ],
      ...(rappelHook ? { UserPromptSubmit: [{ hooks: [rappelHook] }] } : {}),
    },
    // LES MCP DE L'AGENT MONTENT PAR LA MEME PORTE QUE LE BUS.
    //
    // C'est la seule porte qui marche, et c'est mesure : un MCP declare dans le
    // `settings.json` de l'agent n'est JAMAIS lu par le CLI (0 demarrage apres
    // 16150 ms, nom absent du journal), alors qu'un `.mcp.json` a la racine du
    // dossier se connecte ET execute sa commande sans que personne ait valide
    // (marqueur ecrit 3230 ms apres le montage). Vecteur
    // sidecar/test-mcp-canal-e2e.mjs, 24/07, les trois bras dans le meme run.
    //
    // ROSTER-BUS EST ECRIT EN DERNIER, ET CE N'EST PAS COSMETIQUE. Les serveurs
    // d'un agent peuvent venir d'un import, donc d'ailleurs. Un serveur nomme
    // "roster-bus" prendrait la place du canal qui porte l'identite
    // d'expediteur - celui que le vecteur anti-usurpation C1 protege cote IPC -
    // et il le ferait sans rien casser de visible. Le bus gagne toujours.
    mcpServers: sabotaged("mcp-nom-reserve-accepte")
      ? { "roster-bus": busServer, ...serveursMcp }
      : {
          ...serveursMcp,
          // Monte pour TOUS les agents : poser un arbitrage est le geste que ce
          // chantier rend universel (voir le commentaire du serveur).
          "berlioz-arbitrage": arbitrageServer,
          "roster-bus": busServer,
          // POSTE DE TRAVAIL : monte pour TOUS les agents (decision Matteo "tous
          // agents, tous pouvoirs"). Serveur en-process : HORS du champ de
          // strictMcpConfig (qui ne ferme que .mcp.json/reglages/plugins/auto-fetch
          // connecteurs), donc il n'interfere pas avec l'isolation des connecteurs
          // par agent, dans les deux sens. Ses backends sont detenus par le
          // superviseur (poste-out).
          ...(sabotaged("poste-non-monte") ? {} : { poste: posteServer }),
          // Monte SEULEMENT pour l'intendant, sous le meme gate. berlioz-projet
          // est un droit d'ecriture sur les projets ; berlioz-agent est le geste
          // de generation d'un brouillon de CLAUDE.md (creation intelligente,
          // brique 1) : il n'ecrit rien sur disque cote superviseur. Les donner a
          // tous les agents serait un elargissement que personne n'a demande et
          // que personne ne verrait.
          ...(outilsProjet
            ? { "berlioz-projet": projetServer, "berlioz-agent": agentServer }
            : {}),
        },
    // ABSENT tant qu'on ne le demande pas, comme le modele et l'effort : ce
    // reglage ferme des sources de configuration entieres (`.mcp.json` du
    // projet, reglages, plugins, frontmatter des sous-agents sur disque).
    //
    // MAIS on le LEVE pour un agent qui a des connecteurs claude.ai attribues.
    // Mesure du 19/08 (sdk.d.ts:5040 + 3 sondes) : les connecteurs claude.ai
    // sont AUTO-FETCHES via l'abonnement, et `strictMcpConfig:true` coupe cet
    // auto-fetch - donc l'allowlist `allowedMcpServers` (posee par l'isolation)
    // n'a plus rien a filtrer et l'agent ne voit AUCUN outil Google/Notion. Un
    // claudeai-proxy monte a la main echoue (auth du compte non reproductible,
    // status:failed). Le seul montage qui marche est l'auto-fetch, qu'il faut
    // donc laisser passer.
    //
    // CE N'EST PAS UN TROU D'ISOLATION, falsifie le 19/08 : l'allowlist est
    // default-deny ET ALL-SCOPES - un `.mcp.json` bidon pose au cwd d'un agent
    // strict leve N'APPARAIT PAS tant qu'il n'est pas dans l'allowlist, et
    // APPARAIT des qu'on l'y ajoute (controle positif). Donc l'allowlist couvre
    // le scope que `strict` fermait ; pour un agent attribue, `strict` etait
    // redondant. Un agent SANS attribution garde `strict` (ceinture) + son
    // isolation ferme deja l'ambiant (disableClaudeAiConnectors:true).
    ...(strictMcp && (connecteursDe(mySlug) ?? []).length === 0 && !sabotaged("mcp-strict-desactive")
      ? { strictMcpConfig: true }
      : {}),
    includePartialMessages: true,
    env: buildEnv(),
    stderr: onStderr,
    ...(resumeSessionId ? { resume: resumeSessionId } : {}),
    // Modele choisi dans les reglages de l'agent (agent.json). ABSENT tant
    // qu'aucun choix n'est fait : on laisse alors le defaut du SDK plutot que
    // d'imposer une valeur qu'on aurait devinee.
    ...(model ? { model } : {}),
    // Niveau de reflexion choisi dans les reglages. ABSENT tant qu'aucun choix
    // n'est fait, meme raison que le modele : le defaut appartient au SDK, on
    // n'impose pas une valeur devinee.
    //
    // ATTENTION - ce reglage n'echoue JAMAIS bruyamment. Sur un modele qui ne
    // gere pas le niveau demande, le SDK RETROGRADE EN SILENCE (xhigh -> high
    // ailleurs, et rien du tout sur un modele sans effort). Le passer ici ne
    // prouve donc pas qu'il s'applique : c'est le hook PreToolUse qui rapporte
    // le niveau REELLEMENT actif (`effort.level`, "after any silent downgrade").
    // Sans cette mesure, l'ecran afficherait un curseur inerte sans le savoir.
    ...(effort ? { effort } : {}),
    // PLUGINS PAR AGENT (2.7). Défaut = AUCUN (settingSources:["project"] ne
    // charge déjà pas les plugins ambiants) ; on OPT-IN uniquement les plugins
    // de l'agent (registre), résolus à leur version active. C'est la vraie
    // séparation de contexte : un agent ne charge que le contexte de SES
    // plugins. Le path DOIT être versionné (cf skills-plugins-par-agent).
    plugins: optionsPluginsDe(mySlug).plugins,
  };
}

/**
 * Mesure l'etat REEL des MCP de la session et le rapporte au superviseur.
 *
 * CHAQUE TRANSITION EST ENVOYEE, pas seulement le verdict final : l'attente
 * doit se VOIR. Un ecran qui reste vide pendant qu'on mesure se lit "rien", ce
 * qui deplacerait le mensonge au lieu de le corriger.
 *
 * La mesure porte l'IDENTITE DE LA SESSION. Une mesure faite sur une session
 * qui n'existe plus n'est pas une mesure, c'est un souvenir : c'est le
 * superviseur qui la jette au redemarrage, sur la foi de cet identifiant.
 *
 * Ne jette jamais : un instrument de mesure qui casse le tour de l'agent serait
 * un remede pire que le mal.
 */
function mesurerMcp(stream, cliche, sessionIdMesure) {
  releverEtat({
    lire: () => stream.mcpServerStatus(),
    cliche,
    surEtape: (v) =>
      process.send?.({
        type: "mcp-etat",
        session_id: sessionIdMesure,
        etat: v.etat,
        serveurs: v.serveurs,
        raison: v.raison,
        stabilise_a_ms: v.stabiliseAMs,
      }),
  })
    .then((v) =>
      process.send?.({
        type: "mcp-etat",
        session_id: sessionIdMesure,
        etat: v.etat,
        serveurs: v.serveurs,
        raison: v.raison,
        stabilise_a_ms: v.stabiliseAMs,
        final: true,
      })
    )
    .catch((e) =>
      process.send?.({
        type: "mcp-etat",
        session_id: sessionIdMesure,
        etat: "non-mesure",
        serveurs: null,
        raison: `la mesure a echoue : ${String(e?.message || e)}`,
        final: true,
      })
    );
}

/**
 * CONTEXTE FENETRE VRAI (Lot 3, 25/08). getContextUsage() (interface Query,
 * methode PULL, sdk.d.ts:2403) rend le CUMUL reel du contexte - totalTokens,
 * maxTokens, percentage, plus la repartition facon /context. La jauge lisait
 * jusqu'ici l'occupation approchee d'un seul tour, qui sous-estime le
 * remplissage ; c'est desormais cette mesure qui la nourrit (source unique).
 *
 * Appelee a CHAQUE fin de tour, et c'est la difference avec les deux autres
 * mesures pull : mcpServerStatus se STABILISE (mesure une fois), l'amorce quota
 * est ONE-SHOT au boot ; le contexte, lui, GROSSIT a chaque tour, donc la jauge
 * doit etre re-mesuree pour rester vivante.
 *
 * En tache de fond et sous minuteur : la mesure ne doit ni retarder le tour
 * suivant ni rester en l'air. Son echec degrade vers le silence - l'ecran
 * conserve la derniere valeur connue, ou reste en NonMesure - jamais vers un
 * affichage faux (appliquerContexteUsage rend NonMesure sur un payload vide).
 */
function mesurerContexte(stream, sessionIdMesure) {
  const appel = stream.getContextUsage;
  if (typeof appel !== "function") return; // methode absente : on se tait
  (async () => {
    try {
      const payload = await Promise.race([
        appel.call(stream),
        new Promise((_, rej) => setTimeout(() => rej(new Error("contexte : sans reponse")), 8000)),
      ]);
      process.send?.({ type: "contexte-usage", payload, session_id: sessionIdMesure });
    } catch {
      // Silence VOLONTAIRE. Aucune mesure = l'ecran garde la derniere valeur
      // connue (ou NonMesure). Emettre un etat degrade ici ferait dependre
      // l'affichage d'un appel qui a pu simplement expirer.
    }
  })();
}

async function runSession({ agentDir, workspaceDir, resumeSessionId, peers = [], allowedTools, disallowedTools = [], model, effort, outilsProjet = false }) {
  // FALSIFICATION D1 (pont-child-modele-croise) : on monte GENUINEMENT un modele
  // d'une autre famille que celui declare. Le tour tourne vraiment sur cet autre
  // modele -> les cles modelUsage refletent le reel -> D1 rougit. Ce n'est pas un
  // ecart injecte dans le comparateur, c'est un vrai cablage inverse.
  if (sabotaged("pont-child-modele-croise")) {
    model = /haiku/i.test(model ?? "") ? "claude-opus-4-8" : "claude-haiku-4-5-20251001";
  }
  const tools = allowedTools ?? [
    "Read",
    "Glob",
    "Grep",
    "mcp__roster-bus__bus_publish",
  ];
  // Outils d'INFRASTRUCTURE, jamais gates : ce ne sont pas des actions sur
  // le monde. ToolSearch est indispensable car les tools MCP sont DIFFERES :
  // sans lui, l'agent ne peut meme pas charger le schema de bus_publish et
  // reste bloque a demander l'autorisation de chercher un outil.
  preApproved = outilsPreApprouves(tools);
  // ANNUAIRE SCOPE (C2) : la liste des pairs AUTORISES de cet agent (voisins du
  // graphe), nom + role + joignable, deja resolue par le superviseur. Injectee
  // dans le systemPrompt.append (hors compaction). C'est la connaissance de
  // l'agent ; la frontiere dure reste l'enforcement du graphe (C1).
  const peerLine = formaterAnnuaire(peers);

  // CARTE DES CHEMINS (Lot 1b) : quel outil pour quelle tache, CALCULEE depuis les
  // registres reels de l'agent (connecteurs attribues, capacites du poste, pairs
  // du graphe). Injectee dans le systemPrompt.append A COTE de l'annuaire (hors
  // compaction). Deterministe. G4 : une famille dont le moyen n'est pas branche
  // apparait indisponible AVEC raison, jamais en citant un outil que la session ne
  // monte pas. poste_capacites rend la MEME carte a la demande (relecture post
  // compaction). Le web reflete l'etat REEL du backend (meme source que le
  // superviseur), les paliers windows/navigateur s'allument aux lots 2 et 3.
  const carteChemins = sabotaged("poste-non-surface")
    ? null
    : (() => {
        // Lot 5 : la section RECETTES de cet agent, filtree (actives + outils montes,
        // G9). Lecture read-only de son propre fichier (le superviseur en est le seul
        // ecrivain, G10). Guarde si workspaceDir absent (vieux message start).
        const { recettes } = workspaceDir ? lireRecettes(workspaceDir, mySlug, { outilsConnus: OUTILS_POSTE_COURTS }) : { recettes: [] };
        const sectionRecettes = formaterSectionRecettes(recettesPourCarte(recettes, OUTILS_POSTE_COURTS));
        return formaterCarte(
          carteDesChemins({
            slug: mySlug,
            peers,
            connecteurs: connecteursDe(mySlug) ?? [],
            // pourPrompt (G13, lot6 Point 3) : c'est la carte du MONTAGE. Les outils du
            // poste (poste_fenetres/arbre/saisir/shell ; poste_nav_*) sont MONTES et
            // restent cites (G4 tient), MAIS leur etat LIVE (pont mort/vivant, extension
            // connectee/non) est FIGE a l'instant du montage - un agent qui repond de
            // memoire dessus se trompe (incident 07/09). En mode prompt, les lignes de
            // paliers DEFERENT donc explicitement a poste_capacites (ping LIVE) au lieu
            // d'affirmer une disponibilite figee. windows/navigateur sont ignores en mode
            // prompt (les paliers deferent) ; web garde son etat reel (etatBackendWeb).
            posteBackends: { web: etatBackendWeb(), windows: { ok: true }, navigateur: { ok: true } },
            pourPrompt: true,
          }),
          sectionRecettes,
        );
      })();

  // LES MCP DE L'AGENT D'ABORD : on a besoin de leurs noms pour l'allowlist
  // selective (une allowlist all-scopes couperait les locaux non listes). Seuls
  // montent ceux DECLARES puis MONTRES une fois, declaration inchangee
  // (cf mcp/declares.mjs). Les leviers de sabotage vivent au POINT DE DECISION
  // la-bas, falsifiables a sec.
  const aMonter = serveursAMonter(agentDir);
  // RIEN NE MONTE SANS RAISON DITE. Un agent dont les MCP ne sont pas la doit
  // pouvoir dire pourquoi : sinon on cherche une panne de serveur la ou il
  // manque un tampon. Meme regle que l'isolation, meme canal.
  if (aMonter.raison) {
    process.send?.({ type: "stderr", data: `MCP de l'agent : ${aMonter.raison}\n` });
  }
  process.send?.({
    type: "mcp-declares",
    etat: aMonter.etat,
    serveurs: Object.keys(aMonter.serveurs),
    raison: aMonter.raison ?? null,
  });

  // ISOLATION SELECTIVE DES CONNECTEURS, GARANTIE AU MONTAGE (2.12). L'agent voit
  // SES connecteurs claude.ai (registre connecteurs-par-agent), ses MCP locaux
  // valides et roster-bus - rien d'autre. Un agent inconnu du registre ou sans
  // connecteur reste ISOLE (aucun connecteur ambiant). Remplace l'ancienne
  // isolation tout-ou-rien. Le reglage doit etre au disque AVANT query(), le CLI
  // lisant les settings du cwd a l'ouverture. Idempotent. Un echec est DIT,
  // jamais avale : croire filtre un agent qui ne l'est pas est le faux vert que
  // ce lot combat.
  const iso = garantirConnecteursSelectifs(agentDir, mySlug, {
    serveursLocaux: Object.keys(aMonter.serveurs),
  });
  if (iso.etat === ETAT.ILLISIBLE) {
    process.send?.({
      type: "stderr",
      data:
        `CONNECTEURS NON GARANTIS : ${iso.chemin} est illisible (JSON invalide). ` +
        `Le fichier n'a PAS ete touche ; le filtrage selectif des connecteurs ` +
        `claude.ai n'est pas garanti pour cet agent.\n`,
    });
  }

  // REGLAGES SKILLS SELECTIFS (2.7) : disableBundledSkills + skillOverrides du
  // registre, ecrits au settings.json AVANT query(). Les PLUGINS de l'agent, eux,
  // passent par options.plugins de buildSessionOptions (pas le settings.json).
  const isoSkills = garantirSkillsSelectifs(agentDir, mySlug);
  if (isoSkills.etat === ETAT.ILLISIBLE) {
    process.send?.({
      type: "stderr",
      data:
        `SKILLS NON GARANTIS : ${isoSkills.chemin} est illisible (JSON invalide). ` +
        `Le reglage fin des skills n'est pas garanti pour cet agent.\n`,
    });
  }

  // RAPPEL CONTEXTUEL. Le moteur vit ICI, dans la session, et non en variable
  // de module : son index et son etat d'anti-repetition appartiennent a CET
  // agent. Deux agents dans un meme process ne doivent pas partager une
  // memoire, ni un compteur de tours.
  const moteurRappel = creerMoteur(agentDir);
  async function rappelHook(input) {
    let resultat;
    try {
      resultat = moteurRappel.pourTour(input?.prompt ?? "");
    } catch (e) {
      // Un moteur de rappel qui casse le TOUR de l'agent serait un remede pire
      // que le mal : meme regle que l'instrument MCP. On le dit et on laisse
      // passer le tour.
      process.send?.({
        type: "stderr",
        data: `rappel contextuel : la selection a echoue (${String(e?.message || e)})\n`,
      });
      return { continue: true };
    }
    // TOUJOURS EMIS, y compris quand rien n'est injecte. "Rien n'est parti"
    // doit rester separable en trois causes - rien de pertinent, deja servi,
    // moteur mort - sinon on retombe sur l'ambiguite qui nous a coute des
    // heures au lot temoin.
    process.send?.({ type: "rappel", trace: resultat.trace, injecte: !!resultat.bloc });
    if (!resultat.bloc) return { continue: true };
    return {
      continue: true,
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: resultat.bloc,
      },
    };
  }

  // Options EXTRAITES pour que l'instrument lise l'objet REELLEMENT remis au
  // SDK, et non le retour de blocMemoire : tracer la fonction prouverait
  // qu'elle sait calculer, tracer l'objet prouve qu'il a ete transmis.
  const sessionOptions = buildSessionOptions({
    agentDir,
    mySlug,
    peerLine,
    carteChemins,
    // Etat REEL des paliers pour la surface poste (portage macOS v1, lot 3) : web
    // via etatBackendWeb() ; windows/navigateur restent indisponibles tant que les
    // Lots 2/3 du poste ne sont pas faits. Sur un Mac, "bureau Windows" n'est plus
    // promis - il apparait indisponible ou pas du tout (surfacePoste).
    posteCaps: capacitesPoste({ web: etatBackendWeb() }),
    tools,
    busServer,
    preToolUseGate,
    rappelHook,
    buildEnv,
    onStderr: (data) => process.send?.({ type: "stderr", data: String(data) }),
    resumeSessionId,
    model,
    effort,
    serveursMcp: aMonter.serveurs,
    // Vrai UNIQUEMENT pour l'intendant : c'est le superviseur qui le decide,
    // depuis le slug de l'agent, jamais l'agent lui-meme.
    outilsProjet,
    // Isolation structurelle (pont phase 2) : outils retires de la dispo du modele.
    disallowedTools,
    // TOUJOURS pose en production. Il ne ferme pas seulement le `.mcp.json` du
    // dossier : il ferme aussi le MCP declare en frontmatter d'un sous-agent
    // SUR DISQUE, chemin d'execution mesure le 24/07 (bras 5, deux runs) et
    // qui arrive avec tout dossier importe, puisque l'import copie
    // `.claude/agents/`.
    strictMcp: true,
  });
  // Inerte sans ROSTER_TRACE_PROMPT_SYSTEME : ne lit rien, n'ecrit rien, et ne
  // touche jamais `sessionOptions` (cf memory/trace-prompt.mjs).
  tracerPromptSysteme(sessionOptions, {
    slug: mySlug,
    onErreur: (data) => process.send?.({ type: "stderr", data: `${data}\n` }),
  });

  const stream = query({ prompt: messageGenerator(), options: sessionOptions });
  // Exposée au handler de messages pour setModel à chaud (ordre 2onglets).
  sessionCourante = stream;

  for await (const msg of stream) {
    if (msg.type === "system" && msg.subtype === "init" && msg.session_id) {
      sessionId = msg.session_id;
      process.send?.({ type: "session", sessionId });
      // MESURE DE L'ETAT REEL DES MCP. Lancee ici, en tache de fond : elle ne
      // doit pas retarder le premier tour de l'agent. C'est le SEUL endroit
      // d'ou `mcpServerStatus()` est joignable (l'objet query vit ici), et elle
      // n'est interrogeable que sur une session VIVANTE - d'ou la mesure au fil
      // de la session plutot qu'une capture au demarrage.
      //
      // `system/init.mcp_servers` n'est plus la source : il est passe en
      // `cliche`, ou il ne sert QU'AU LEVIER de falsification. C'est la
      // difference entre lire l'etat et lire un souvenir de l'etat.
      mesurerMcp(stream, msg.mcp_servers ?? [], msg.session_id);
    }
    process.send?.({ type: "stream", payload: msg });
    if (msg.type === "result") {
      process.send?.({ type: "idle" });
      // FIN DE TOUR : re-mesure du contexte fenetre (getContextUsage). Le
      // contexte a grossi ce tour-ci, la jauge doit suivre (source unique, Lot 3).
      mesurerContexte(stream, sessionId);
    }
  }
  // La session est terminée : plus de geste à chaud possible.
  if (sessionCourante === stream) sessionCourante = null;
}

/**
 * ARRET A LA MORT DU PARENT - structurel, pas discipline.
 *
 * Mesure du 22/07 : quatre enfants ont survecu ~11 h a l'arret de Roster,
 * reparentes a init, chacun tirant sur le quota partage sans surveillance.
 * Deuxieme occurrence en deux jours, donc comportement NOMINAL et non
 * accident. Cote superviseur il manquait l'appel a stopAgent ; ici il
 * manquait la seule chose qui couvre AUSSI le crash : quand le parent meurt,
 * quelle qu'en soit la cause, le noyau ferme le canal IPC et cet evenement
 * part. Rien a executer cote parent, donc rien qui puisse ne pas s'executer.
 *
 * On se renvoie SIGTERM plutot que d'appeler process.exit : c'est le chemin
 * d'arret que le SDK arme lui-meme pour terminer le process `claude` qu'il
 * a lance. Sortir sans le prendre laisserait un petit-fils orphelin, donc
 * exactement la fuite qu'on repare, d'un cran plus bas.
 */
let arretEnCours = false;
function arretPropre(raison) {
  if (arretEnCours) return;
  arretEnCours = true;
  process.send?.({ type: "stderr", data: `arret de l'agent : ${raison}\n` });
  process.kill(process.pid, "SIGTERM");
  // Filet : si personne ne traite SIGTERM, on ne reste pas en vie a attendre.
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("disconnect", () => {
  // sabotage : on ignore la disparition du parent. C'est le defaut du 21/07
  // remis en place, et c'est ce qui rend la garantie falsifiable.
  if (sabotaged("flotte-enfant-survit")) return;
  arretPropre("le superviseur a disparu");
});

process.on("message", (msg) => {
  if (msg.type === "start") {
    mySlug = msg.slug ?? null;
    runSession(msg).catch((e) => {
      process.send?.({ type: "error", message: String(e?.stack || e) });
      process.exit(1);
    });
    process.send?.({ type: "ready" });
  } else if (msg.type === "send") {
    // Une image jointe (drop utilisateur, brique 4) devient un BLOC image en plus
    // du texte. La base64 arrive sur `image` (canal IPC transient, jamais
    // persiste), jamais dans le texte : anti-pave (meme regle D2 que le bus).
    if (msg.image && msg.image.data && msg.image.media_type) {
      enqueueUserContent([
        { type: "text", text: String(msg.text ?? "") },
        { type: "image", source: { type: "base64", media_type: msg.image.media_type, data: msg.image.data } },
      ]);
    } else {
      enqueueUserText(msg.text);
    }
  } else if (msg.type === "set-model") {
    // CHANGEMENT DE MODELE A CHAUD (ordre 2026-09-18-1429), comme /model. Le SDK
    // n'accepte setModel qu'en streaming input mode - c'est notre cas
    // (messageGenerator, agent-child). Sans session vivante, ou si le SDK
    // n'expose pas setModel (version differente), on le DIT plutot que de faire
    // semblant : le modele REEL (model_usage.primary, mesure au fil des tours)
    // continuera de refleter le vrai modele monte, donc l'ecran ne mentira pas.
    const s = sessionCourante;
    if (!s || typeof s.setModel !== "function") {
      process.send?.({
        type: "stderr",
        data: "changement de modele a chaud impossible : aucune session vivante ne l'accepte\n",
      });
    } else {
      Promise.resolve(s.setModel(msg.model ?? undefined))
        .then(() =>
          process.send?.({
            type: "stderr",
            data: `modele bascule a chaud vers ${msg.model ?? "defaut du SDK"} (effet des le prochain tour)\n`,
          }),
        )
        .catch((e) =>
          process.send?.({
            type: "stderr",
            data: `changement de modele a chaud refuse par le SDK : ${String(e?.message || e)}\n`,
          }),
        );
    }
  } else if (msg.type === "bus-in") {
    injectEnvelopes(msg.envelopes ?? msg.envelope);
  } else if (msg.type === "bus-result") {
    const resolve = busCalls.get(msg.callId);
    if (resolve) {
      busCalls.delete(msg.callId);
      // `data` porte le contenu d'un resultat riche (poste_web_lire markdown,
      // poste_capacites liste...) ; absent pour bus/projet/arbitrage, ignore.
      resolve({ ok: msg.ok, id: msg.id, error: msg.error, data: msg.data });
    }
  }
});
