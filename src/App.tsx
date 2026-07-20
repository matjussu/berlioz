import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { agentHost, type AgentStatus, type HostEvent } from "@/lib/agentHost";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  done: boolean;
}

const STATUS_LABEL: Record<AgentStatus["status"], string> = {
  stopped: "arrete",
  starting: "demarrage",
  idle: "pret",
  working: "en cours",
  error: "erreur",
};

function StatusBadge({ status }: { status: AgentStatus["status"] }) {
  const variant =
    status === "idle" ? "default" : status === "error" ? "destructive" : "secondary";
  return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>;
}

export default function App() {
  const [workspace, setWorkspace] = useState<string | null>(null);
  const [agent, setAgent] = useState<AgentStatus | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [fatal, setFatal] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const off = agentHost.onEvent((msg: HostEvent) => {
      if (msg.event === "supervisor.ready") {
        setWorkspace(msg.params.workspace);
        agentHost
          .request<AgentStatus>("agent.start", { agent: "main" })
          .then(setAgent)
          .catch((e) => setFatal(String(e.message ?? e)));
      } else if (msg.event === "agent.status") {
        setAgent(msg.params);
      } else if (msg.event === "host.down") {
        // L'agent ne tourne plus : on cesse IMMEDIATEMENT de l'annoncer
        // pret. Garder le dernier statut connu ferait croire a une session
        // vivante et laisserait le champ de saisie actif dans le vide.
        setAgent((prev) =>
          prev ? { ...prev, status: "stopped", pid: null, session_id: null } : prev
        );
        setFatal(msg.params.reason);
      } else if (msg.event === "agent.error") {
        setFatal(msg.params.message);
      } else if (msg.event === "chat.stream") {
        const p = msg.params.payload;
        if (
          p.type === "stream_event" &&
          p.event?.type === "content_block_delta" &&
          p.event.delta?.type === "text_delta" &&
          p.event.delta.text
        ) {
          const text = p.event.delta.text;
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            if (last && last.role === "assistant" && !last.done) {
              next[next.length - 1] = { ...last, text: last.text + text };
            } else {
              next.push({ role: "assistant", text, done: false });
            }
            return next;
          });
        } else if (p.type === "result") {
          setMessages((prev) =>
            prev.map((m, i) =>
              i === prev.length - 1 && m.role === "assistant"
                ? { ...m, done: true }
                : m
            )
          );
        }
      }
    });
    agentHost.start().catch((e) => setFatal(String(e.message ?? e)));
    return off;
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = useCallback(() => {
    const text = input.trim();
    if (!text || !agent || agent.status === "stopped") return;
    setMessages((prev) => [...prev, { role: "user", text, done: true }]);
    setInput("");
    agentHost
      .request("chat.send", { agent: "main", text })
      .catch((e) => setFatal(String(e.message ?? e)));
  }, [input, agent]);

  const busy = agent?.status === "working";
  const stopped = agent?.status === "stopped" || agent?.status === "error";

  const restart = useCallback(() => {
    setFatal(null);
    agentHost
      .request<AgentStatus>("agent.start", { agent: "main" })
      .then(setAgent)
      .catch((e) => setFatal(String(e.message ?? e)));
  }, []);

  return (
    <div className="flex h-screen bg-background text-foreground">
      <aside className="flex w-64 flex-col border-r">
        <div className="px-4 py-4">
          <h1 className="text-lg font-semibold tracking-tight">Roster</h1>
          <p className="text-xs text-muted-foreground">POC agent desk</p>
        </div>
        <Separator />
        <div className="flex-1 space-y-2 p-3">
          <Card className="py-3">
            <CardContent className="px-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Main</span>
                <StatusBadge status={agent?.status ?? "stopped"} />
              </div>
              <p className="mt-1 truncate text-xs text-muted-foreground">
                {agent?.session_id
                  ? `session ${agent.session_id.slice(0, 8)}`
                  : "aucune session"}
              </p>
            </CardContent>
          </Card>
        </div>
        <Separator />
        <p className="truncate px-4 py-3 text-xs text-muted-foreground">
          {workspace ?? "connexion au superviseur..."}
        </p>
      </aside>

      <main className="flex flex-1 flex-col">
        <header className="flex items-center gap-2 border-b px-6 py-3">
          <span className="text-sm font-medium">Agent Main</span>
          {busy && (
            <span className="text-xs text-muted-foreground">repond...</span>
          )}
          {stopped && (
            <Button size="sm" variant="outline" onClick={restart}>
              Relancer
            </Button>
          )}
        </header>

        <ScrollArea className="flex-1 px-6 py-4">
          <div className="mx-auto flex max-w-2xl flex-col gap-3">
            {messages.length === 0 && !fatal && (
              <p className="py-16 text-center text-sm text-muted-foreground">
                Envoie un message a Main pour demarrer la conversation.
              </p>
            )}
            {messages.map((m, i) => (
              <div
                key={i}
                className={
                  m.role === "user"
                    ? "self-end rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground"
                    : "self-start rounded-lg bg-muted px-4 py-2 text-sm whitespace-pre-wrap"
                }
              >
                {m.text}
                {m.role === "assistant" && !m.done && (
                  <span className="ml-1 animate-pulse">|</span>
                )}
              </div>
            ))}
            {fatal && (
              <p className="rounded-lg border border-destructive px-4 py-2 text-sm text-destructive">
                Erreur: {fatal}
              </p>
            )}
            <div ref={scrollRef} />
          </div>
        </ScrollArea>

        <div className="border-t px-6 py-4">
          <div className="mx-auto flex max-w-2xl items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Message pour Main..."
              className="min-h-10 resize-none"
              rows={1}
            />
            <Button onClick={send} disabled={!input.trim() || busy || !agent}>
              Envoyer
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
