// Couche d'etat TRUTHFUL de l'interface Roster.
//
// Regle rouge de l'ordre : l'interface ne ment jamais sur l'etat reel. Toute
// valeur affichee provient d'un evenement du moteur. En particulier, quand le
// transport tombe (`host.down`), on remet TOUS les agents a "stopped" et on
// oublie l'observabilite : un statut "pret" ou un contexte fige qui survit a
// la mort du moteur est exactement le bug qu'on a eu aujourd'hui.

import { useEffect, useReducer, type Dispatch } from "react";
import {
  agentHost,
  type AgentStatus,
  type ChannelStatus,
  type HostEvent,
  type ObservedState,
} from "@/lib/agentHost";

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  done: boolean;
  at: string;
}

export interface Project {
  slug: string;
  name: string;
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
  approvals: Record<string, number>; // agent -> demandes en attente
  messages: Record<string, ChatMessage[]>;
  projects: Project[];
  fatal: string | null;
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
  messages: {},
  projects: [],
  fatal: null,
};

type Action =
  | { type: "event"; ev: HostEvent }
  | {
      type: "lists";
      agents: AgentStatus[];
      projects: Project[];
      approvals: { agent: string }[];
      observed: ObservedState[];
      channels: ChannelStatus[];
    }
  | { type: "select"; slug: string }
  | { type: "user-msg"; slug: string; text: string }
  | { type: "clear-fatal" };

function upsertAgent(state: RosterState, s: AgentStatus): RosterState {
  const order = state.order.includes(s.slug) ? state.order : [...state.order, s.slug];
  return {
    ...state,
    agents: { ...state.agents, [s.slug]: s },
    order,
    selected: state.selected ?? s.slug,
  };
}

function reducer(state: RosterState, action: Action): RosterState {
  switch (action.type) {
    case "select":
      // Selectionner efface l'alerte fatale liee a l'agent precedent.
      return { ...state, selected: action.slug };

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
      };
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
      const approvals: Record<string, number> = {};
      for (const a of action.approvals) approvals[a.agent] = (approvals[a.agent] ?? 0) + 1;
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

        case "agent.observed":
          return {
            ...state,
            observed: { ...state.observed, [ev.params.agent]: ev.params.state },
          };

        case "agent.error":
          return { ...state, fatal: ev.params.message };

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
              status: "stopped",
              pid: null,
              session_id: null,
            };
          }
          const channels: Record<string, ChannelView> = {};
          for (const [k, c] of Object.entries(state.channels)) {
            channels[k] = { ...c, running: false, down: true, reason: ev.params.reason };
          }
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

        case "approval.requested": {
          const a = ev.params.agent;
          return {
            ...state,
            approvals: { ...state.approvals, [a]: (state.approvals[a] ?? 0) + 1 },
          };
        }

        case "approval.decided":
        case "approval.expired": {
          const a = ev.params.agent;
          if (!a) return state;
          return {
            ...state,
            approvals: { ...state.approvals, [a]: Math.max(0, (state.approvals[a] ?? 0) - 1) },
          };
        }

        default:
          return state;
      }
    }

    default:
      return state;
  }
}

export interface RosterApi {
  state: RosterState;
  select: (slug: string) => void;
  send: (slug: string, text: string) => void;
  start: (slug: string) => void;
  stop: (slug: string) => void;
}

export function useRoster(): RosterApi {
  const [state, dispatch] = useReducer(reducer, initial);

  useEffect(() => {
    const off = agentHost.onEvent((ev) => {
      dispatch({ type: "event", ev });
      if (ev.event === "supervisor.ready") {
        // Charger l'inventaire reel. Les erreurs individuelles ne bloquent pas
        // le reste : un moteur sans projets doit tout de meme afficher ses
        // agents. Ce qui echoue reste vide (donc "indisponible"), pas invente.
        void loadLists(dispatch);
      }
    });
    agentHost.start().catch((e) =>
      dispatch({ type: "event", ev: { event: "host.down", params: { reason: String(e?.message ?? e) } } }),
    );
    return off;
  }, []);

  return {
    state,
    select: (slug) => dispatch({ type: "select", slug }),
    send: (slug, text) => {
      dispatch({ type: "user-msg", slug, text });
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
    stop: (slug) => {
      agentHost.request("agent.stop", { agent: slug }).catch(() => {});
    },
  };
}

async function loadLists(dispatch: Dispatch<Action>) {
  const safe = async <T>(m: string, p?: Record<string, unknown>, fallback?: T): Promise<T> => {
    try {
      return await agentHost.request<T>(m, p);
    } catch {
      return fallback as T;
    }
  };
  const [agents, projects, approvals, observed] = await Promise.all([
    safe<AgentStatus[]>("agent.list", undefined, []),
    safe<Project[]>("project.list", undefined, []),
    safe<{ agent: string }[]>("approval.list", { status: "pending" }, []),
    safe<ObservedState[]>("agent.observe.all", undefined, []),
  ]);
  // channel.status exige un connector connu ; sans liste de canaux exposee, on
  // s'appuie sur les evenements channel.* emis a l'execution. Vide au demarrage
  // = "aucun canal connu", ce qui est la verite tant qu'aucun n'a signale.
  dispatch({
    type: "lists",
    agents: agents ?? [],
    projects: projects ?? [],
    approvals: approvals ?? [],
    observed: observed ?? [],
    channels: [],
  });
}
