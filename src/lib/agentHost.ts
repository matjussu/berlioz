// Client du sidecar agent-host : spawn du supervisor Node via le plugin
// shell Tauri, protocole JSON-lines sur stdio (voir docs/SPEC-v0.md).

import { Command, type Child } from "@tauri-apps/plugin-shell";

declare const __SIDECAR_PATH__: string;

export interface AgentStatus {
  slug: string;
  status: "stopped" | "starting" | "idle" | "working" | "error";
  pid: number | null;
  session_id: string | null;
  started_at: string | null;
}

// Sous-ensemble des messages SDK que l'UI consomme.
export interface StreamPayload {
  type: string;
  subtype?: string;
  session_id?: string;
  model?: string;
  event?: {
    type: string;
    delta?: { type: string; text?: string };
  };
  duration_ms?: number;
  num_turns?: number;
  is_error?: boolean;
}

export type HostEvent =
  | { event: "supervisor.ready"; params: { workspace: string; pid: number } }
  | { event: "agent.status"; params: AgentStatus }
  | { event: "chat.stream"; params: { agent: string; payload: StreamPayload } }
  | { event: "agent.error"; params: { agent: string; message: string } }
  | { event: "agent.exit"; params: { agent: string; code: number | null } }
  | { event: "agent.log"; params: { agent: string; stream: string; data: string } }
  // Le transport est tombe. INDISPENSABLE : sans cet evenement, l'interface
  // conserve le dernier statut connu et continue d'afficher "pret" avec un
  // identifiant de session alors que plus aucun agent ne tourne. Un etat qui
  // survit a l'evenement qu'il decrit, et qui ment dans le sens rassurant.
  | { event: "host.down"; params: { reason: string } };

interface Pending {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
}

// Deux transports : shell Tauri (app native) ou WebSocket vers le
// dev-bridge (mode navigateur, `node sidecar/src/dev-bridge.mjs`).
const isTauri = () => "__TAURI_INTERNALS__" in window;
const BRIDGE_URL = "ws://localhost:8790";

export class AgentHost {
  private child: Child | null = null;
  private ws: WebSocket | null = null;
  // Demarrage en cours. RELACHE des que le transport tombe (echec ou
  // fermeture), sinon un demarrage rate resterait memorise pour toujours et
  // aucune relance ne serait plus possible : un etat qui survit a
  // l'evenement qu'il decrit.
  private starting: Promise<void> | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Set<(msg: HostEvent) => void>();
  private buffer = "";

  onEvent(fn: (msg: HostEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // Demarrage DEDUPLIQUE. Le garde ne peut pas etre `if (this.child)` :
  // `this.child` n'est affecte qu'APRES l'await du spawn, donc deux appels
  // concurrents le franchissent tous les deux. React StrictMode monte le
  // composant deux fois en developpement et declenche exactement ce cas.
  //
  // En natif, chaque spawn est un PROCESS distinct : le second superviseur
  // trouve le verrou de workspace deja pris, sort, et son `close` faisait
  // afficher "agent-host ferme" alors que le premier tournait tres bien.
  // Le mode navigateur ne pouvait pas le reveler - les deux appels y
  // partagent la meme connexion au dev-bridge. Ecart simule/reel.
  start(): Promise<void> {
    this.starting ??= this.doStart();
    return this.starting;
  }

  private async doStart(): Promise<void> {
    if (this.child || this.ws) return;
    if (isTauri()) {
      const cmd = Command.create("node", [__SIDECAR_PATH__]);
      cmd.stdout.on("data", (chunk: string) => this.onData(chunk));
      cmd.stderr.on("data", (chunk: string) =>
        console.warn("[agent-host stderr]", chunk)
      );
      cmd.on("close", () => {
        this.child = null;
        this.starting = null; // relance possible
        this.failPending("agent-host ferme");
      });
      try {
        this.child = await cmd.spawn();
      } catch (e) {
        this.starting = null; // un spawn rate ne doit pas condamner l'appli
        throw e;
      }
    } else {
      await new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(BRIDGE_URL);
        ws.onopen = () => {
          this.ws = ws;
          resolve();
        };
        ws.onmessage = (e) => this.onData(String(e.data) + "\n");
        ws.onclose = () => {
          this.ws = null;
          this.starting = null; // relance possible
          this.failPending("dev-bridge ferme");
        };
        ws.onerror = () => {
          this.starting = null;
          reject(
            new Error(
              `dev-bridge injoignable (${BRIDGE_URL}). Lancer: node sidecar/src/dev-bridge.mjs`
            )
          );
        };
      });
    }
  }

  // Rupture du transport : on rejette les requetes en vol ET on PREVIENT
  // l'interface. Rejeter seulement ne suffit pas - sans notification, un
  // ecran ouvert sans requete en cours garde son affichage "pret" intact.
  private failPending(reason: string) {
    for (const p of this.pending.values()) p.reject(new Error(reason));
    this.pending.clear();
    for (const fn of this.listeners) fn({ event: "host.down", params: { reason } });
  }

  async stop(): Promise<void> {
    await this.child?.kill();
    this.ws?.close();
    this.child = null;
    this.ws = null;
  }

  async request<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    if (!this.child && !this.ws) throw new Error("agent-host non demarre");
    const id = this.nextId++;
    const line = JSON.stringify({ id, method, params }) + "\n";
    const promise = new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    });
    if (this.child) await this.child.write(line);
    else this.ws!.send(line.trim());
    return promise;
  }

  private onData(chunk: string) {
    // Le plugin shell emet par ligne, mais on re-bufferise par securite.
    this.buffer += chunk;
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(line);
      } catch {
        console.warn("[agent-host] ligne non-JSON:", line.slice(0, 120));
        continue;
      }
      if (typeof msg.id === "number") {
        const p = this.pending.get(msg.id);
        if (!p) continue;
        this.pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else
          p.reject(
            new Error(
              (msg.error as { message?: string })?.message ?? "erreur agent-host"
            )
          );
      } else if (typeof msg.event === "string") {
        for (const fn of this.listeners) fn(msg as unknown as HostEvent);
      }
    }
  }
}

export const agentHost = new AgentHost();
