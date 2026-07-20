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
  | { event: "agent.log"; params: { agent: string; stream: string; data: string } };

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
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Set<(msg: HostEvent) => void>();
  private buffer = "";

  onEvent(fn: (msg: HostEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async start(): Promise<void> {
    if (this.child || this.ws) return;
    if (isTauri()) {
      const cmd = Command.create("node", [__SIDECAR_PATH__]);
      cmd.stdout.on("data", (chunk: string) => this.onData(chunk));
      cmd.stderr.on("data", (chunk: string) =>
        console.warn("[agent-host stderr]", chunk)
      );
      cmd.on("close", () => {
        this.child = null;
        this.failPending("agent-host ferme");
      });
      this.child = await cmd.spawn();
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
          this.failPending("dev-bridge ferme");
        };
        ws.onerror = () =>
          reject(
            new Error(
              `dev-bridge injoignable (${BRIDGE_URL}). Lancer: node sidecar/src/dev-bridge.mjs`
            )
          );
      });
    }
  }

  private failPending(reason: string) {
    for (const p of this.pending.values()) p.reject(new Error(reason));
    this.pending.clear();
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
