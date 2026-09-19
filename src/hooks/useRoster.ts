// Couche d'etat TRUTHFUL de l'interface Roster.
//
// Regle rouge de l'ordre : l'interface ne ment jamais sur l'etat reel. Toute
// valeur affichee provient d'un evenement du moteur. En particulier, quand le
// transport tombe (`host.down`), on remet TOUS les agents a "stopped" et on
// oublie l'observabilite : un statut "pret" ou un contexte fige qui survit a
// la mort du moteur est exactement le bug qu'on a eu aujourd'hui.

import { useEffect, useReducer, useRef, useState, type Dispatch } from "react";
import { uiSabotaged } from "@/lib/uiSabotage";
import {
  agentHost,
  type AgentStatus,
  type ChannelStatus,
  type HostEvent,
  type ObservedState,
  type ApprovalEntry,
  type ProjectDigest,
  type Unclassified,
  type QuotaView,
  type ActiviteView,
  type OrderView,
  type Rejets,
  type OperationIntendance,
  type Arbitrage,
  type PlanningLine,
  type LignePosteEcran,
} from "@/lib/agentHost";
import { STATUS } from "@/lib/status-agent.mjs";
import { inboundBubble, mergeInboundUpdate } from "@/lib/chat-inbound.mjs";
import { consigneBubble } from "@/lib/chat-consigne.mjs";
import { outboundBubble, mergeOutboundUpdate } from "@/lib/chat-outbound.mjs";
import { capterTrafic } from "@/lib/trafic-fil.mjs";
import { capterPulse, type Pulse } from "@/lib/pulse-graphe.mjs";
import { appliquerLifecycle } from "@/lib/etat-agent.mjs";
import { estCommandeClear } from "@/lib/palette-commandes.mjs";
import { materialiserTexteAssistant } from "@/lib/chat-stream-assistant.mjs";

export interface ChatMessage {
  role: "user" | "assistant" | "peer";
  text: string;
  done: boolean;
  at: string;
  // ENTRANTS DE CANAL (Telegram). Champs OPTIONNELS, retro-compatibles : une
  // bulle user locale (saisie dans l'app) n'a ni kind, ni source, ni key et
  // s'affiche exactement comme avant. `kind` absent = texte.
  kind?: "text" | "voice" | "photo" | "document";
  // MEDIA SORTANT (agent -> canal). `sortant` distingue une bulle de media
  // ENVOYE par l'agent d'une bulle recue : meme `kind`, meme `media`, mais
  // cote agent et jamais confondue par la fusion des updates.
  sortant?: boolean;
  // CONSIGNE INTEGRALE d'un tour pose par le moteur (option B, 10/09). `text`
  // porte le resume court qui se lit en tete de fil ; celui-ci porte ce qui est
  // REELLEMENT parti a l'agent, sous un depli. Absent quand il n'y a rien de
  // plus a montrer que le corps de la bulle.
  consigne?: string;
  // Provenance, pour le libelle "via Telegram". `via` = slug du connecteur.
  // Canal "moteur" (C6, 10/09) : la bulle n'a ete tapee par personne, elle a
  // ete composee par le moteur pour un geste (import, creation). `via` porte
  // alors le libelle deja resolu ("via l'intendance"), parce que le
  // vocabulaire des origines vit dans le module pur, pas dans le rendu.
  source?: { channel: "telegram" | "moteur"; via: string };
  // Cle de correlation `${connecteur}:${message_id}` : un update (transcription,
  // image) retrouve SA bulle par cette cle.
  key?: string;
  // VOCAL : la transcription arrive EN BLOC apres coup (pas de mot-a-mot). En
  // attente a la reception, puis "done" (texte) ou "error" (jamais un vide muet).
  transcription?: {
    state: "pending" | "done" | "error";
    text?: string;
    model?: string | null;
    corrections?: unknown[];
    error?: string;
  };
  // PHOTO : l'image arrive en data URI apres telechargement (jamais persistee).
  // "pending" = cadre de chargement, "ready" = image, "error" = indisponible.
  media?: { state: "pending" | "ready" | "error" | "sent"; dataUri?: string; nom?: string; taille?: number; mime?: string; erreur?: string };
  // TRAFIC AGENT->AGENT (Lot 7 ; corps ajoute lot A refonte chat 2026-09-17) :
  // une bulle "peer" projette un event bus.message dans le fil des deux agents
  // concernes. Le CORPS vient du payload de l'enveloppe (qui transite verbatim,
  // mesure au gate du 17/09) : `texte` (prose) + `image` (indicateur par ref,
  // ou rejet nomme). Les noms sont denormalises a la capture (verite
  // historique : le nom au moment de l'echange). `key` = env.id sert la
  // deduplication (bus at-least-once).
  peer?: {
    from: string;
    to: string;
    fromNom: string;
    toNom: string;
    direction: "emission" | "reception";
    type: string;
    texte: string;
    image?: { ref: string } | { error: string; detail?: string };
  };
}

export interface Project {
  slug: string;
  name: string;
  /** Une phrase, ecrite par l'agent qui a lu le dossier. Vide quand le dossier
   *  ne le dit pas : une description fabriquee est pire qu'une absente. */
  description?: string;
  /** Chemin de l'asset servant de logo, DERIVE par le moteur parmi les assets
   *  du projet. Il n'y a pas de champ "logo" a saisir. null = illustration
   *  generee. */
  logo?: string | null;
}

export interface ChannelView {
  connector: string;
  agent: string;
  running: boolean;
  down: boolean;
  reason: string | null;
  consecutive_errors: number;
  last_heartbeat: string | null;
}

export interface RosterState {
  phase: "connecting" | "ready";
  workspace: string | null;
  hostDown: string | null;
  agents: Record<string, AgentStatus>;
  order: string[];
  selected: string | null;
  observed: Record<string, ObservedState>;
  channels: Record<string, ChannelView>; // par connector
  // Demandes en attente PAR AGENT, entrees completes : la carte 2c a besoin
  // de la commande exacte, du risque et du relais, pas d'un simple compteur.
  approvals: Record<string, ApprovalEntry[]>;
  // Outils reellement appelés pendant le tour en cours, dans l'ordre, tels
  // qu'ils passent dans chat.stream. Seule source honnete d'une trace :
  // l'observabilite ne garde que des compteurs.
  toolTrace: Record<string, { id: string; name: string; done: boolean }[]>;
  messages: Record<string, ChatMessage[]>;
  projects: Project[];
  fatal: string | null;
  // Vue projet : quand selectedProject est non nul, le panneau affiche le
  // tableau de bord au lieu de la conversation. digest === null signifie
  // "pas encore charge", jamais "vide" - la nuance est visible a l'ecran.
  selectedProject: string | null;
  digest: ProjectDigest | null;
  unclassified: Unclassified | null;
  rejets: Rejets | null;
  // QUOTA D'ABONNEMENT, GLOBAL. Il ne vit pas dans `observed` (qui est par
  // agent) parce que la valeur n'appartient a aucun agent : c'est celle du
  // compte, partagee. `null` = le moteur n'a pas encore repondu, ce qui est
  // encore une autre chose que son etat "non-mesure".
  quota: QuotaView | null;
  // L'OPERATION D'INTENDANCE suivie (import ou creation de projet par un
  // agent). Poussee par evenement : le moteur emet a chaque ecriture, donc
  // l'ecran n'a jamais a sonder. `null` = aucune operation depuis le
  // demarrage, ce qui n'est pas la meme chose qu'une operation sans effet.
  intendance: OperationIntendance | null;
  // JOURNAL D'ACTIVITE par agent. L'HISTORIQUE vient du disque (lu au
  // demarrage), le DIRECT vient des evenements. Les deux sont necessaires :
  // sans le disque, un rechargement de fenetre montre une bande vide apres
  // une heure de travail ; sans les evenements, il faudrait sonder.
  activite: Record<string, ActiviteView>;
  // TOUS les ordres du bus, toutes provenances. L'accueil et la matrice
  // raisonnent sur la FLOTTE : "qu'est-ce qui est bloque" ne se pose pas
  // projet par projet quand on ouvre l'application le matin.
  ordres: OrderView[];
  // LES ARBITRAGES, tous, sans filtre de rattachement. `null` = le moteur n'a
  // pas repondu, et ce n'est PAS une liste vide : sur la surface qui n'a pas
  // le droit d'avoir de trous, « rien n'attend » et « je n'ai pas su lire » ne
  // doivent jamais se rendre pareil. Le predicat de selection vit dans
  // `src/lib/arbitrage.mjs`, partage avec le telephone.
  arbitrages: Arbitrage[] | null;
  // LA PROJECTION VIVANTE DU PLANNING (RPC planning.projection) : une ligne par
  // agent qui a pousse son instantane de backlog (Lot A). Alimente la colonne
  // Backlog + les cartes du relais. Refraichie sur planning.instantane /
  // planning.retrait. `[]` = aucun agent n'a encore pousse.
  planning: PlanningLine[];
  // JOURNAL DU POSTE DE TRAVAIL (Lot 4) : les actions machine des agents (web,
  // fenetres, saisie, shell...), derivees du DISQUE (poste-journal.ndjson) et
  // reemises entieres a chaque action. `[]` = aucune action depuis le demarrage.
  posteJournal: LignePosteEcran[];
  // LES ARETES DU GRAPHE DE COMMUNICATION (page GRAPHE, RPC graphe.lire). `null`
  // = le moteur n'a pas repondu, ce qui n'est PAS « aucun lien » ; `[]` = mesure
  // vide = deny-by-default (personne ne se parle). Chaque arete est une paire
  // canonique [a,b] (source unique, jamais reconstruite ici). Refraichie sur
  // l'evenement graphe.modifie et au demarrage.
  graphe: [string, string][] | null;
  // BUFFER DES ECHANGES BRUTS (page GRAPHE, Lot 3). Chaque bus.message agent-agent
  // y depose une enveloppe {id,from,to,at} pour l'animation (point vermillon le
  // long de l'arete + arete pleine pendant la fenetre). SECONDE lecture de
  // bus.message, INDEPENDANTE de capterTrafic (le fil) : ni l'une ne derive
  // l'autre. Borne (les plus recents), dedupe par id. `[]` = aucun echange capte.
  busPulses: Pulse[];
}

const initial: RosterState = {
  phase: "connecting",
  workspace: null,
  hostDown: null,
  agents: {},
  order: [],
  selected: null,
  observed: {},
  channels: {},
  approvals: {},
  toolTrace: {},
  messages: {},
  projects: [],
  fatal: null,
  selectedProject: null,
  digest: null,
  unclassified: null,
  rejets: null,
  quota: null,
  intendance: null,
  activite: {},
  ordres: [],
  arbitrages: null,
  planning: [],
  posteJournal: [],
  graphe: null,
  busPulses: [],
};

type Action =
  | { type: "event"; ev: HostEvent }
  | {
      type: "lists";
      agents: AgentStatus[];
      projects: Project[];
      approvals: ApprovalEntry[];
      observed: ObservedState[];
      channels: ChannelStatus[];
    }
  | { type: "approvals"; entries: ApprovalEntry[] }
  | { type: "quota"; quota: QuotaView }
  | { type: "intendance"; operation: OperationIntendance }
  | { type: "activite"; par_agent: Record<string, ActiviteView> }
  | { type: "ordres"; ordres: OrderView[] }
  | { type: "arbitrages"; arbitrages: Arbitrage[] | null }
  | { type: "planning"; planning: PlanningLine[] }
  | { type: "graphe"; aretes: [string, string][] }
  | { type: "select"; slug: string }
  | { type: "select-project"; slug: string | null }
  | { type: "digest"; slug: string; digest: ProjectDigest | null; unclassified: Unclassified | null; rejets: Rejets | null }
  | { type: "user-msg"; slug: string; text: string }
  | { type: "clear-fatal" };

function upsertAgent(state: RosterState, s: AgentStatus): RosterState {
  const order = state.order.includes(s.slug) ? state.order : [...state.order, s.slug];
  // ÉTATS FINS (Lot 5) : suspendu/enFile sont dérivés d'events de cycle de vie.
  // On les CONSERVE tant que l'agent reste stopped (endormi / en file EXPLIQUENT
  // pourquoi il est stopped) ; on les efface dès qu'il redevient vivant
  // (starting/idle/working) : il tourne, il n'est plus ni endormi ni en attente
  // d'un créneau. Depuis le lot 1d, agent.status PORTE aussi le sommeil
  // (supervisor.mjs, agentStatus) : présent, il fait foi ; absent (moteur plus
  // ancien, ou levier "sommeil-non-relu"), on garde celui de l'event.
  const prev = state.agents[s.slug];
  const vivant = s.status !== STATUS.STOPPED && s.status !== STATUS.ERROR;
  const flags = vivant
    ? { suspendu: null, enFile: null, refusMemoire: null }
    : {
        suspendu: s.suspendu !== undefined ? s.suspendu : (prev?.suspendu ?? null),
        enFile: prev?.enFile ?? null,
        refusMemoire: prev?.refusMemoire ?? null,
      };
  return {
    ...state,
    agents: { ...state.agents, [s.slug]: { ...s, ...flags } },
    order,
    selected: state.selected ?? s.slug,
  };
}

function reducer(state: RosterState, action: Action): RosterState {
  switch (action.type) {
    case "select":
      // Selectionner un agent quitte la vue projet.
      return { ...state, selected: action.slug, selectedProject: null };

    case "select-project":
      // digest remis a null : "en cours de chargement", pas "vide".
      return { ...state, selectedProject: action.slug, digest: null, unclassified: null, rejets: null };

    case "digest":
      // Reponse tardive d'un projet qu'on a quitte : on l'ignore, sinon on
      // afficherait le tableau d'un projet sous le titre d'un autre.
      if (state.selectedProject !== action.slug) return state;
      return { ...state, digest: action.digest, unclassified: action.unclassified, rejets: action.rejets };

    case "quota":
      return { ...state, quota: action.quota };

    case "intendance":
      return { ...state, intendance: action.operation };

    case "activite":
      return { ...state, activite: { ...state.activite, ...action.par_agent } };

    case "ordres":
      return { ...state, ordres: action.ordres };
    case "arbitrages":
      return { ...state, arbitrages: action.arbitrages };
    case "planning":
      return { ...state, planning: action.planning };
    case "graphe":
      return { ...state, graphe: action.aretes };

    case "clear-fatal":
      return { ...state, fatal: null };

    case "user-msg": {
      const list = state.messages[action.slug] ?? [];
      const msg: ChatMessage = {
        role: "user",
        text: action.text,
        done: true,
        at: new Date().toISOString(),
      };
      return {
        ...state,
        messages: { ...state.messages, [action.slug]: [...list, msg] },
        // nouveau tour : la trace d'outils du tour precedent est close
        toolTrace: { ...state.toolTrace, [action.slug]: [] },
      };
    }

    case "approvals": {
      const approvals: Record<string, ApprovalEntry[]> = {};
      for (const a of action.entries) (approvals[a.agent] ??= []).push(a);
      return { ...state, approvals };
    }

    case "lists": {
      const agents: Record<string, AgentStatus> = {};
      const order: string[] = [];
      for (const a of action.agents) {
        agents[a.slug] = a;
        order.push(a.slug);
      }
      const observed: Record<string, ObservedState> = {};
      for (const o of action.observed) observed[o.slug] = o;
      const channels: Record<string, ChannelView> = {};
      for (const c of action.channels) {
        channels[c.slug] = {
          connector: c.slug,
          agent: c.agent,
          running: c.running,
          down: !c.running || c.consecutive_errors > 0,
          reason: null,
          consecutive_errors: c.consecutive_errors,
          last_heartbeat: c.last_heartbeat,
        };
      }
      const approvals: Record<string, ApprovalEntry[]> = {};
      for (const a of action.approvals) (approvals[a.agent] ??= []).push(a);
      return {
        ...state,
        phase: "ready",
        agents,
        order,
        observed,
        channels,
        approvals,
        projects: action.projects,
        selected: state.selected ?? order[0] ?? null,
      };
    }

    case "event": {
      const { ev } = action;
      switch (ev.event) {
        case "supervisor.ready":
          return { ...state, workspace: ev.params.workspace, hostDown: null };

        case "agent.status":
          return upsertAgent(state, ev.params);

        // CYCLE DE VIE (Lot 5) : le moteur émet déjà ces events (supervisor.mjs),
        // on les câble aux drapeaux d'affichage (endormi vs arrêté, cold-start /
        // file d'attente). appliquerLifecycle est pur et testé (etat-agent.mjs).
        // Ils ne créent pas l'agent : un event pour un slug inconnu est ignoré.
        case "agent.suspendu":
        case "agent.reveille":
        case "agent.reveil-differe":
        case "agent.start-differe":
        case "agent.start-refuse":
        case "agent.arrete": {
          const slug = ev.params.agent;
          const agent = state.agents[slug];
          if (!agent) return state;
          return { ...state, agents: { ...state.agents, [slug]: appliquerLifecycle(agent, ev) } };
        }

        // TRAFIC AGENT->AGENT (Lot 7) : chaque event bus.message apparait en
        // bulle DISTINCTE dans le fil des deux agents concernes (emission chez
        // l'emetteur, reception chez le destinataire), avec le nom du pair. On
        // DERIVE une VUE, on ne re-route rien. Une enveloppe dont un bout n'est
        // pas un agent (connecteur tg:*, hub, entree humaine) a deja sa surface
        // (Conversation via chat.inbound) : capterTrafic l'ignore. Dedup sur
        // env.id (bus at-least-once). La logique + sa falsification (regle 9)
        // vivent dans trafic-fil.mjs, node-testables.
        //
        // FALSIFICATION (regle 9), deux leviers : sous "trafic-non-capte",
        // capterTrafic ne capte plus rien -> aucune bulle malgre un echange ;
        // sous "trafic-corps-vide", la bulle est projetee SANS corps malgre un
        // payload reel -> le vecteur "l'inter-agent affiche son contenu" rougit.
        // Sans levier, aucun effet (prod).
        case "bus.message": {
          const messages = capterTrafic(state.messages, state.agents, ev.params.envelope, {
            sabote: uiSabotaged("trafic-non-capte"),
            saboteCorps: uiSabotaged("trafic-corps-vide"),
          });
          // LOT 3 : on expose AUSSI l'enveloppe brute dans le buffer de pulses de
          // la page GRAPHE. Lecture INDEPENDANTE de capterTrafic - le fil de
          // conversation n'est pas touche, aucune des deux ne derive l'autre.
          const busPulses = capterPulse(state.busPulses, state.agents, ev.params.envelope, {});
          if (messages === state.messages && busPulses === state.busPulses) return state;
          return { ...state, messages, busPulses };
        }

        case "agent.observed":
          return {
            ...state,
            observed: { ...state.observed, [ev.params.agent]: ev.params.state },
          };

        case "agent.error":
          return { ...state, fatal: ev.params.message };

        case "quota.observed":
          return { ...state, quota: ev.params };

        // L'OPERATION ENTIERE, a chaque fois, et jamais un delta.
        //
        // Le moteur reemet l'operation complete plutot qu'un increment, et
        // l'ecran la remplace. Un ecran qui accumulerait les ecritures aurait
        // sa PROPRE regle de derivation d'etat, differente de celle du moteur,
        // et les deux divergeraient le jour ou un evenement se perd. Il ne
        // doit exister qu'une seule regle, et elle est cote moteur.
        case "intendance.operation":
          return { ...state, intendance: ev.params };

        // JOURNAL DU POSTE (Lot 4) : la vue ENTIERE, jamais un delta. Meme regle
        // que intendance.operation - l'ecran = le disque, derivation cote moteur.
        case "poste.journal":
          return { ...state, posteJournal: ev.params.lignes ?? [] };

        case "agent.activite": {
          const { agent, entrees } = ev.params;
          const avant = state.activite[agent];
          // Recevoir des entrees PROUVE que l'activite est mesuree pour cet
          // agent, meme si le disque n'avait pas encore ete lu.
          const fusion: ActiviteView = {
            mesure: true,
            depuis: avant?.depuis ?? null,
            entrees: [...(avant?.entrees ?? []), ...entrees].slice(-500),
          };
          return { ...state, activite: { ...state.activite, [agent]: fusion } };
        }

        // ENTRANT DE CANAL (Telegram) : ce que Matteo a ecrit a l'agent DEPUIS
        // Telegram, affiche comme bulle "Vous / via Telegram". Chemin distinct
        // de chat.stream (reponses agent) et de user-msg (saisie locale dans
        // l'app). La bulle est rangee par slug d'AGENT ; la cle sert la
        // correlation des updates, pas le rangement.
        case "chat.inbound": {
          const { agent } = ev.params;
          const list = state.messages[agent] ?? [];
          return {
            ...state,
            messages: { ...state.messages, [agent]: [...list, inboundBubble(ev.params)] },
          };
        }

        // Un travail asynchrone a abouti (transcription STT en bloc, image photo
        // en data URI) : il rejoint SA bulle par cle. Emis apres chat.inbound
        // par le meme connecteur, donc la bulle existe deja.
        case "chat.inbound.update": {
          const { agent } = ev.params;
          const list = state.messages[agent] ?? [];
          return {
            ...state,
            messages: { ...state.messages, [agent]: mergeInboundUpdate(list, ev.params) },
          };
        }

        // MEDIAS SORTANTS (09/09). Miroir exact de l'entrant ci-dessus : le
        // connecteur pose la bulle en attente au moment de l'envoi, puis son
        // issue - envoye OU refuse - la rejoint par cle. Le texte d'un agent
        // ne passe PAS par la : il est deja dans le fil par chat.stream.
        case "chat.outbound": {
          const { agent } = ev.params as { agent: string };
          const list = state.messages[agent] ?? [];
          return {
            ...state,
            messages: { ...state.messages, [agent]: [...list, outboundBubble(ev.params)] },
          };
        }

        case "chat.outbound.update": {
          const { agent } = ev.params as { agent: string };
          const list = state.messages[agent] ?? [];
          return {
            ...state,
            messages: { ...state.messages, [agent]: mergeOutboundUpdate(list, ev.params) },
          };
        }

        // CONSIGNE POSEE PAR LE MOTEUR (C6, 10/09). Meme rangement que
        // chat.inbound - une bulle user de plus dans le fil de l'agent - et
        // meme raison d'exister : le tour n'est parti d'aucune frappe, donc
        // aucune bulle optimiste n'a ete posee cote ecran.
        //
        // On ferme AUSSI la trace d'outils, exactement comme le case
        // "user-msg" : c'est un nouveau tour, et la trace du tour precedent
        // ne lui appartient pas. L'oublier ici aurait laisse les outils de
        // l'import s'empiler sur ceux d'avant.
        case "chat.consigne": {
          const { agent } = ev.params;
          const list = state.messages[agent] ?? [];
          return {
            ...state,
            messages: {
              ...state.messages,
              [agent]: [
                ...list,
                consigneBubble(ev.params, {
                  sansProvenance: uiSabotaged("consigne-sans-provenance"),
                  paveVerbatim: uiSabotaged("consigne-pave-verbatim"),
                  repliAbsent: uiSabotaged("consigne-repli-absent"),
                }),
              ],
            },
            toolTrace: { ...state.toolTrace, [agent]: [] },
          };
        }

        case "chat.stream": {
          const { agent, payload } = ev.params;
          const list = state.messages[agent] ?? [];
          const isDelta =
            payload.type === "stream_event" &&
            payload.event?.type === "content_block_delta" &&
            payload.event.delta?.type === "text_delta" &&
            !!payload.event.delta.text;
          if (isDelta) {
            const text = payload.event!.delta!.text!;
            const last = list[list.length - 1];
            let next: ChatMessage[];
            if (last && last.role === "assistant" && !last.done) {
              next = [...list.slice(0, -1), { ...last, text: last.text + text }];
            } else {
              next = [
                ...list,
                { role: "assistant", text, done: false, at: new Date().toISOString() },
              ];
            }
            return { ...state, messages: { ...state.messages, [agent]: next } };
          }
          // Trace d'outils : blocs tool_use REELS du tour, dans l'ordre, avec
          // leur nom reel. Les libelles lisibles du design sont de la mise en
          // scene de maquette - on n'en invente pas.
          if (payload.type === "assistant") {
            const uses = (payload.message?.content ?? []).filter(
              (c) => c.type === "tool_use" && c.name && c.id,
            );
            if (uses.length) {
              const prev = state.toolTrace[agent] ?? [];
              const next = [...prev];
              for (const u of uses) {
                if (!next.some((t) => t.id === u.id)) {
                  next.push({ id: u.id!, name: u.name!, done: false });
                }
              }
              return { ...state, toolTrace: { ...state.toolTrace, [agent]: next } };
            }
            // Texte d'un message assistant COMPLET (built-in synthetique : /context,
            // /model -> 0 text_delta, mesure Phase 0 sonde 2). Materialise dans le
            // fil SEULEMENT si le tour n'a produit aucun delta (anti-double-comptage :
            // un vrai tour a deja rempli sa bulle par les deltas). Sans ca, /context
            // et /model n'affichent RIEN dans le chat.
            const majTexte = materialiserTexteAssistant(list, payload, {
              sabote: uiSabotaged("assistant-complet-ignore"),
            });
            if (majTexte) return { ...state, messages: { ...state.messages, [agent]: majTexte } };
          }
          if (payload.type === "user") {
            const results = (payload.message?.content ?? []).filter(
              (c) => c.type === "tool_result" && c.tool_use_id,
            );
            if (results.length) {
              const prev = state.toolTrace[agent] ?? [];
              return {
                ...state,
                toolTrace: {
                  ...state.toolTrace,
                  [agent]: prev.map((t) =>
                    results.some((r) => r.tool_use_id === t.id) ? { ...t, done: true } : t,
                  ),
                },
              };
            }
          }
          if (payload.type === "result") {
            const next = list.map((m, i) =>
              i === list.length - 1 && m.role === "assistant" ? { ...m, done: true } : m,
            );
            return { ...state, messages: { ...state.messages, [agent]: next } };
          }
          return state;
        }

        case "host.down": {
          // Le moteur est mort : on cesse IMMEDIATEMENT d'annoncer quoi que ce
          // soit de vivant. Chaque agent repasse stopped, l'observabilite est
          // oubliee (un contexte fige mentirait), les canaux passent down. La
          // conversation, elle, est conservee : elle est deja arrivee.
          const agents: Record<string, AgentStatus> = {};
          for (const slug of state.order) {
            agents[slug] = {
              ...state.agents[slug],
              status: STATUS.STOPPED,
              pid: null,
              session_id: null,
              // Moteur mort = ARRÊTÉ, pas endormi ni en file : on efface les
              // drapeaux d'état fin (Lot 5). Un agent "endormi" sous un moteur
              // mort mentirait - c'est l'écran de secours C6 qui prend la main.
              suspendu: null,
              enFile: null,
              refusMemoire: null,
            };
          }
          const channels: Record<string, ChannelView> = {};
          for (const [k, c] of Object.entries(state.channels)) {
            channels[k] = { ...c, running: false, down: true, reason: ev.params.reason };
          }
          // Le quota N'EST PAS remis a zero ici, contrairement a
          // l'observabilite. Il decrit la consommation du COMPTE, pas l'etat
          // du moteur local : elle reste vraie quand le transport meurt. La
          // remettre a "non mesure" ferait disparaitre une valeur exacte.
          return {
            ...state,
            agents,
            channels,
            observed: {},
            hostDown: ev.params.reason,
            fatal: ev.params.reason,
          };
        }

        case "channel.status": {
          const c = ev.params;
          return {
            ...state,
            channels: {
              ...state.channels,
              [c.slug]: {
                connector: c.slug,
                agent: c.agent,
                running: c.running,
                down: !c.running || c.consecutive_errors > 0,
                reason: null,
                consecutive_errors: c.consecutive_errors,
                last_heartbeat: c.last_heartbeat,
              },
            },
          };
        }

        case "channel.down": {
          const prev = state.channels[ev.params.connector];
          const agent = ev.params.agent ?? prev?.agent ?? "";
          return {
            ...state,
            channels: {
              ...state.channels,
              [ev.params.connector]: {
                connector: ev.params.connector,
                agent,
                running: false,
                down: true,
                reason: ev.params.reason ?? "connexion perdue",
                consecutive_errors: prev?.consecutive_errors ?? 0,
                last_heartbeat: prev?.last_heartbeat ?? null,
              },
            },
          };
        }

        case "channel.recovered": {
          const prev = state.channels[ev.params.connector];
          if (!prev) return state;
          return {
            ...state,
            channels: {
              ...state.channels,
              [ev.params.connector]: { ...prev, running: true, down: false, reason: null },
            },
          };
        }

        // Les evenements d'approbation ne portent qu'un identifiant : la
        // liste complete est RELUE dans le hook, seule facon d'avoir la
        // commande exacte et le relais sans les deviner.
        case "approval.requested":
        case "approval.decided":
        case "approval.expired":
          return state;

        default:
          return state;
      }
    }

    default:
      return state;
  }
}

/**
 * JALONS DU DEMARRAGE de cette fenetre (lot 0b-2) : l'entree du rideau de
 * chargement. Des FAITS PASSES, pas des etats presents - "le transport s'est
 * ouvert au moins une fois depuis l'ouverture de la fenetre". Ils ne se
 * remettent jamais a faux. L'etat PRESENT du moteur, c'est `state.hostDown`.
 */
export interface JalonsDemarrage {
  /** `agentHost.start()` a resolu : `ws.onopen` en chemin WS, spawn en stdio. */
  transport: boolean;
  /** `supervisor.ready` recu. */
  systeme: boolean;
  /** Premier `quota.observed` recu : le verdict du moteur, mesure ou aveu. */
  quota: boolean;
  /** Le transport a RENONCE : `agentHost.start()` a rejete. */
  abandon: boolean;
  /** Un `host.down` est arrive APRES l'ouverture du transport. */
  chute: boolean;
}

const JALONS_INITIAUX: JalonsDemarrage = {
  transport: false,
  systeme: false,
  quota: false,
  abandon: false,
  chute: false,
};

/** Pose un jalon, sans recreer l'objet s'il l'etait deja (pas de rendu pour rien). */
const constater =
  (cle: keyof JalonsDemarrage) =>
  (d: JalonsDemarrage): JalonsDemarrage =>
    d[cle] ? d : { ...d, [cle]: true };

export interface RosterApi {
  state: RosterState;
  /** Jalons du demarrage, pour le rideau de chargement. */
  demarrage: JalonsDemarrage;
  select: (slug: string) => void;
  /** `null` revient a la vitrine des projets, qui est l'etat par defaut de
   *  l'onglet. On ne charge alors AUCUN digest : la vitrine ne montre pas
   *  d'information de suivi (decision de Matteo, backlog section 4.2). */
  selectProject: (slug: string | null) => void;
  refreshProject: (slug: string) => void;
  refreshAgents: () => void;
  decideApproval: (approvalId: string, decision: "approved" | "denied") => void;
  send: (slug: string, text: string) => void;
  start: (slug: string) => void;
  /** Redemarre le MOTEUR (supervisor) apres sa mort. A distinguer de `start`,
   *  qui demarre un AGENT. Geste explicite offert quand `state.hostDown` est
   *  pose - il n'y a pas de respawn automatique (anti-boucle sur OOM). */
  restartHost: () => void;
  stop: (slug: string) => void;
  /** Endort un AGENT (C4) : il rend sa RAM et se reveille au premier message.
   *  A distinguer de `stop`, qui l'arrete sans reveil automatique. */
  suspend: (slug: string) => void;
  clore: (order_id: string) => void;
  rouvrir: (order_id: string) => void;
  /** Repond a un arbitrage. Rend le MOTIF de l'echec, ou `null` si ca passe -
   *  « repondu deux fois » et « le moteur ne repond pas » demandent deux gestes
   *  differents a l'ecran, et un booleen ne les distingue pas. */
  repondreArbitrage: (
    id: string,
    reponse: string,
    projet: string | null,
  ) => Promise<string | null>;
}

async function loadDigest(dispatch: Dispatch<Action>, slug: string) {
  const [digest, unclassified, rejets] = await Promise.all([
    agentHost
      .request<ProjectDigest>("project.digest", { slug, refresh: true })
      .catch(() => null),
    agentHost.request<Unclassified>("project.unclassified").catch(() => null),
    // Ce que l'agregation a jete. Verbe distinct, liste distincte : un ordre
    // sans projet et un retour perdu ne sont pas le meme probleme.
    agentHost.request<Rejets>("order.rejets").catch(() => null),
  ]);
  dispatch({ type: "digest", slug, digest, unclassified, rejets });
}

export function useRoster(): RosterApi {
  const [state, dispatch] = useReducer(reducer, initial);
  // Projet courant lu par les gestionnaires d'evenements sans les recreer.
  const currentProject = useRef<string | null>(null);
  currentProject.current = state.selectedProject;

  // LES JALONS DU DEMARRAGE vivent HORS du reducteur, a dessein. La spec de la
  // refonte (§2, invariants techniques) fige le reducteur : ses 24 champs et sa
  // remise a zero sur host.down ne bougent pas pendant le chantier. Et ces
  // booleens ne decrivent pas le moteur, ils racontent cette fenetre.
  //
  // `quota` n'est PAS `state.quota !== null`. Le reducteur y range aussi la
  // reponse de `quota.get` a loadLists, qui rend "non mesure" aussi bien AVANT
  // la premiere tentative de mesure qu'APRES un echec : ce "non mesure"-la ne
  // dit pas si le moteur a deja rendu son verdict. Le jalon ne retient donc que
  // `quota.observed` (usage-oauth.mjs l'emet meme sur un echec) ; RosterWindow
  // y ajoute une reponse de quota.get qui porte DEJA une mesure, seul cas ou
  // elle vaut verdict.
  const [demarrage, setDemarrage] = useState<JalonsDemarrage>(JALONS_INITIAUX);
  // Le transport s'est-il deja ouvert ? Lu par l'ecouteur au moment ou un
  // host.down arrive : un ref, parce que l'ecouteur n'est pose qu'une fois.
  const transportOuvert = useRef(false);

  useEffect(() => {
    const off = agentHost.onEvent((ev) => {
      dispatch({ type: "event", ev });
      // Jalons du rideau : un fait constate une fois reste constate.
      if (ev.event === "supervisor.ready") setDemarrage(constater("systeme"));
      if (ev.event === "quota.observed") setDemarrage(constater("quota"));
      // UNE CHUTE NE COMPTE QUE SI LE TRANSPORT S'ETAIT OUVERT. Au reveil de WSL
      // (chemin WS natif), chaque tentative de connexion ratee emet un host.down
      // "transport ferme" : l'onclose de #connecterWs appelle failPending meme
      // sur une socket jamais ouverte, et WebView2 declenche bien ce close
      // (agentHost.ts, mesure citee dans #connecterAvecBackoff). Pendant ce
      // temps le transport RETENTE : ce n'est pas une panne, c'est une attente.
      // La panne, le transport la dit en renoncant (`abandon`, plus bas).
      if (ev.event === "host.down" && transportOuvert.current) setDemarrage(constater("chute"));
      // Le tableau de bord se rafraichit sur des EVENEMENTS reels du moteur,
      // il ne sonde pas en boucle : un chiffre affiche correspond donc a un
      // fait qui vient de se produire.
      if (
        ev.event === "approval.requested" ||
        ev.event === "approval.decided" ||
        ev.event === "approval.expired"
      ) {
        void agentHost
          .request<ApprovalEntry[]>("approval.list", { status: "pending" })
          .then((entries) => dispatch({ type: "approvals", entries: entries ?? [] }))
          .catch(() => {});
      }
      const p = currentProject.current;
      if (
        p &&
        (ev.event === "project.changed" ||
          ev.event === "approval.requested" ||
          ev.event === "approval.decided" ||
          ev.event === "approval.expired")
      ) {
        void loadDigest(dispatch, p);
      }
      if (
        ev.event === "project.changed" ||
        ev.event === "approval.decided" ||
        ev.event === "approval.requested"
      ) {
        // Les ordres se relisent sur un EVENEMENT reel, jamais en sondage :
        // un chiffre affiche correspond donc a un fait qui vient de se
        // produire, et non a la derniere fois qu'on a pense a demander.
        void agentHost
          .request<OrderView[]>("order.list")
          .then((o) => dispatch({ type: "ordres", ordres: o ?? [] }))
          .catch(() => {});
      }
      // UN ARBITRAGE POSE SE VOIT TOUT DE SUITE. Il n'y a pas de sondage :
      // le moteur emet a la pose, donc ce que l'ecran montre correspond a un
      // fait qui vient d'avoir lieu. Sans ce relais, un arbitrage n'atteindrait
      // l'accueil qu'au prochain redemarrage de la fenetre - c'est-a-dire, en
      // pratique, jamais pendant la journee ou il compte.
      if (ev.event === "arbitrage.pose") {
        void loadArbitrages(dispatch);
      }
      // LA PROJECTION DU PLANNING SE RELIT sur un evenement reel : un agent qui
      // pousse son instantane (planning.instantane) ou dont les cartes sont
      // retirees a son /clear (planning.retrait, Lot B). Pas de sondage.
      if (ev.event === "planning.instantane" || ev.event === "planning.retrait") {
        void loadPlanning(dispatch);
      }
      // LE GRAPHE DE COMMUNICATION SE RELIT sur graphe.modifie (emis par
      // agent.pairs quand un humain edite la topologie dans les reglages). Pas de
      // sondage : la page GRAPHE reflete une modification qui vient d'avoir lieu.
      if (ev.event === "graphe.modifie") {
        void loadGraphe(dispatch);
      }
      if (ev.event === "supervisor.ready") {
        // Charger l'inventaire reel. Les erreurs individuelles ne bloquent pas
        // le reste : un moteur sans projets doit tout de meme afficher ses
        // agents. Ce qui echoue reste vide (donc "indisponible"), pas invente.
        void loadLists(dispatch);
      }
    });
    agentHost
      .start()
      .then(() => {
        transportOuvert.current = true;
        setDemarrage(constater("transport"));
      })
      .catch((e) => {
        // Le transport a RENONCE : en natif apres le backoff de reveil, en
        // navigateur des le premier refus.
        setDemarrage(constater("abandon"));
        dispatch({ type: "event", ev: { event: "host.down", params: { reason: String(e?.message ?? e) } } });
      });
    return off;
  }, []);

  return {
    state,
    demarrage,
    select: (slug) => dispatch({ type: "select", slug }),
    selectProject: (slug) => {
      dispatch({ type: "select-project", slug });
      if (slug) void loadDigest(dispatch, slug);
    },
    refreshProject: (slug) => void loadDigest(dispatch, slug),
    refreshAgents: () => void loadLists(dispatch),
    decideApproval: (approvalId, decision) => {
      agentHost
        .request("approval.decide", {
          approval_id: approvalId,
          decision,
          by: "ui",
          // Toujours "once" : la naissance de regles durables (scope "always")
          // a ete retiree cote UI. hub.decide applique "once" par defaut.
        })
        .then(() => {
          const p = currentProject.current;
          if (p) void loadDigest(dispatch, p);
        })
        .catch((e) =>
          dispatch({
            type: "event",
            ev: { event: "agent.error", params: { agent: "", message: String(e?.message ?? e) } },
          }),
        );
    },
    send: (slug, text) => {
      dispatch({ type: "user-msg", slug, text });
      // "/clear" natif (Lot 0) : clear + reboot via agent.clear-reboot, PAS un
      // chat.send brut - sinon l'agent serait vide sans etre relance (amnesique).
      if (estCommandeClear(text)) {
        agentHost.request("agent.clear-reboot", { agent: slug }).catch((e) =>
          dispatch({ type: "event", ev: { event: "agent.error", params: { agent: slug, message: String(e?.message ?? e) } } }),
        );
        return;
      }
      agentHost.request("chat.send", { agent: slug, text }).catch((e) =>
        dispatch({ type: "event", ev: { event: "agent.error", params: { agent: slug, message: String(e?.message ?? e) } } }),
      );
    },
    start: (slug) => {
      dispatch({ type: "clear-fatal" });
      agentHost.request<AgentStatus>("agent.start", { agent: slug }).catch((e) =>
        dispatch({ type: "event", ev: { event: "agent.error", params: { agent: slug, message: String(e?.message ?? e) } } }),
      );
    },
    // REDEMARRER LE MOTEUR apres sa mort (OOM/crash). agentHost.start() est
    // idempotent (doStart sort si un transport vit) et RESPAWN quand il n'y en
    // a plus : `starting` est remis a null sur host.down. Le trou d'avant : rien
    // ne rappelait start() apres la mort, donc l'ecran restait "injoignable" et
    // agent.start throwait "agent-host non demarre". On NE respawn PAS en
    // automatique : sur une cause persistante (OOM qui revient) ce serait une
    // boucle. C'est un geste humain explicite, comme le dit l'ecran.
    restartHost: () => {
      dispatch({ type: "clear-fatal" });
      agentHost
        .start()
        .then(() => loadLists(dispatch))
        .catch((e) =>
          dispatch({ type: "event", ev: { event: "host.down", params: { reason: String(e?.message ?? e) } } }),
        );
    },
    stop: (slug) => {
      agentHost.request("agent.stop", { agent: slug }).catch(() => {});
    },
    // ENDORMIR (C4) : distinct de stop. Un agent endormi rend sa RAM ET se
    // reveille au premier message ; un agent arrete reste arrete. Le statut passe
    // a "arrete" (l'enfant part), la difference vit dans l'evenement agent.suspendu
    // et le fait que le prochain message le rallume.
    suspend: (slug) => {
      agentHost.request("agent.suspend", { agent: slug }).catch(() => {});
    },
    // RETIRE au Lot D (26/08) : la saisie manuelle de chantiers NON ATTRIBUES
    // (couche 1 de la spec 2.3) est remplacee par le backlog PAR AGENT que
    // chaque agent pousse via son instantane (planning.projection). Un chantier
    // pas encore confie vit desormais dans le backlog de Jarvis. Le verbe moteur
    // project.chantier + l'outil MCP projet_chantier restent (agents/mobile) ;
    // seule la porte du BUREAU non-attribuee disparait.
    clore: (order_id) => {
      agentHost
        .request("order.clore", { order_id })
        .then(() => loadOrdres(dispatch))
        .catch(() => {});
    },
    /**
     * REPONDRE A UN ARBITRAGE. Rend le MOTIF de l'echec, jamais un booleen :
     * « repondu deux fois » et « le moteur ne repond pas » demandent deux
     * gestes differents a l'ecran, et un faux ne les distingue pas.
     */
    repondreArbitrage: async (
      id: string,
      reponse: string,
      projet: string | null,
    ): Promise<string | null> => {
      try {
        await agentHost.request("arbitrage.repondre", {
          id,
          reponse,
          ...(projet ? { projet } : {}),
        });
        await loadArbitrages(dispatch);
        return null;
      } catch (e) {
        return String((e as Error)?.message ?? e);
      }
    },
    rouvrir: (order_id) => {
      agentHost
        .request("order.rouvrir", { order_id })
        .then(() => loadOrdres(dispatch))
        .catch(() => {});
    },
  };
}

/**
 * LES ARBITRAGES, et l'echec est rendu comme un echec.
 *
 * On dispatche `null` quand le moteur ne repond pas, jamais `[]`. Une liste
 * vide dirait « aucun arbitrage n'attend », ce qui est exactement le mensonge
 * que ce chantier existe pour empecher : le seul ecran qui n'a pas le droit
 * d'avoir de trous ne peut pas se permettre de confondre un silence avec une
 * bonne nouvelle.
 */
async function loadArbitrages(dispatch: Dispatch<Action>) {
  try {
    const a = await agentHost.request<Arbitrage[]>("arbitrage.list");
    dispatch({ type: "arbitrages", arbitrages: a ?? [] });
  } catch {
    dispatch({ type: "arbitrages", arbitrages: null });
  }
}

async function loadOrdres(dispatch: Dispatch<Action>) {
  try {
    const o = await agentHost.request<OrderView[]>("order.list");
    dispatch({ type: "ordres", ordres: o ?? [] });
  } catch {
    /* le moteur n'a pas repondu : on garde ce qu'on avait, sans inventer */
  }
}

async function loadPlanning(dispatch: Dispatch<Action>) {
  try {
    const p = await agentHost.request<PlanningLine[]>("planning.projection");
    dispatch({ type: "planning", planning: p ?? [] });
  } catch {
    /* le moteur n'a pas repondu : on garde ce qu'on avait, sans inventer */
  }
}

/**
 * LES ARETES DU GRAPHE DE COMMUNICATION (page GRAPHE). Un seul appel rend TOUTES
 * les aretes (source unique cote moteur : lireGraphe). On ne reconstruit rien ici.
 * En cas d'echec on garde l'etat precedent, sans inventer un « graphe vide » qui
 * mentirait (un `[]` du moteur, lui, est une vraie mesure = deny-by-default).
 */
async function loadGraphe(dispatch: Dispatch<Action>) {
  try {
    const g = await agentHost.request<{ aretes: [string, string][] }>("graphe.lire");
    dispatch({ type: "graphe", aretes: g?.aretes ?? [] });
  } catch {
    /* le moteur n'a pas repondu : on garde ce qu'on avait, sans inventer */
  }
}

async function loadLists(dispatch: Dispatch<Action>) {
  const safe = async <T>(m: string, p?: Record<string, unknown>, fallback?: T): Promise<T> => {
    try {
      return await agentHost.request<T>(m, p);
    } catch {
      return fallback as T;
    }
  };
  // Le quota se LIT au demarrage en plus d'etre pousse par evenement :
  // l'evenement SDK n'est emis qu'au CHANGEMENT, donc une fenetre ouverte
  // apres coup n'en verrait aucun et resterait aveugle sur une valeur que le
  // moteur connait deja.
  const [agents, projects, approvals, observed, quota] = await Promise.all([
    safe<AgentStatus[]>("agent.list", undefined, []),
    safe<Project[]>("project.list", undefined, []),
    safe<ApprovalEntry[]>("approval.list", { status: "pending" }, []),
    safe<ObservedState[]>("agent.observe.all", undefined, []),
    safe<QuotaView | null>("quota.get", undefined, null),
  ]);
  if (quota) dispatch({ type: "quota", quota });

  // Historique d'activite, lu sur le disque du moteur. Un agent SANS journal
  // rend `mesure:false`, ce qui n'est pas la meme chose qu'un journal vide :
  // sans cette nuance, un agent jamais demarre ressemblerait a un agent au
  // repos. On ne fabrique donc aucune entree par defaut.
  const journaux = await Promise.all(
    (agents ?? []).map(async (a) => [
      a.slug,
      await safe<ActiviteView>("agent.activite", { agent: a.slug }, {
        mesure: false,
        depuis: null,
        entrees: [],
      }),
    ] as const),
  );
  dispatch({ type: "activite", par_agent: Object.fromEntries(journaux) });

  const ordres = await safe<OrderView[]>("order.list", undefined, []);
  dispatch({ type: "ordres", ordres: ordres ?? [] });
  // La projection vivante du planning (Backlog par agent). Meme raison d'etre
  // que les ordres : lue au demarrage, puis refraichie sur planning.instantane /
  // planning.retrait.
  await loadPlanning(dispatch);
  // Les aretes du graphe de communication (page GRAPHE). Lues au demarrage, puis
  // refraichies sur graphe.modifie.
  await loadGraphe(dispatch);
  // Hors du `safe` ci-dessus a dessein : son repli rendrait une liste vide,
  // donc un ecran qui affirme qu'aucun arbitrage n'attend alors qu'il n'a rien
  // pu lire. `loadArbitrages` distingue les deux.
  await loadArbitrages(dispatch);
  // LES CANAUX AU DEMARRAGE (ordre 2026-09-18-1429, correctif « Aucun canal
  // rattaché »). Avant, cette liste etait VIDE au boot et ne se remplissait qu'au
  // premier evenement channel.down / channel.status - or channel.status n'est
  // JAMAIS emis en evenement (mesure : seul channel.heartbeat/down/error le sont),
  // donc un canal SAIN n'apparaissait jamais et la fiche affichait « Aucun canal
  // rattache » alors qu'il existait. On lit donc la liste des canaux (channel.list
  // = verite du disque : slug + agent + started) puis, pour chaque canal DEMARRE,
  // son etat mesure (channel.status -> etatCanal, meme forme que ChannelStatus).
  // Un canal non demarre est synthetise « coupe » sans appeler channel.status,
  // qui leverait (getConnector exige un connecteur en memoire). Les evenements
  // channel.* raffinent ensuite l'etat a l'execution.
  // Forme de channel.list (verite du disque) : slug du connecteur, agent lie,
  // et s'il est demarre. `unreadable` marque un connector.json illisible.
  const canaux = await safe<{ slug: string; agent: string | null; started?: boolean; unreadable?: boolean }[]>(
    "channel.list",
    undefined,
    [],
  );
  const channels = await Promise.all(
    (canaux ?? []).map((c) => {
      const coupe: ChannelStatus = {
        slug: c.slug,
        agent: c.agent ?? "",
        channel_id: "",
        running: false,
        last_heartbeat: null,
        consecutive_errors: 0,
      };
      return c.started
        ? safe<ChannelStatus>("channel.status", { connector: c.slug }, coupe)
        : Promise.resolve(coupe);
    }),
  );
  dispatch({
    type: "lists",
    agents: agents ?? [],
    projects: projects ?? [],
    approvals: approvals ?? [],
    observed: observed ?? [],
    channels,
  });
}
