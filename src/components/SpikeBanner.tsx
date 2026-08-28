// TEMOIN DE SPIKE (JETABLE) - chemin B : app Windows WebView2 <-> moteur WSL en WS.
// N'existe QUE sur la branche spike/berlioz-windows-webview2-b. NE PAS MERGER.
//
// Autonome : ouvre SA PROPRE WebSocket vers le dev-bridge (WSL), independamment
// du reste de l'app. Il tranche les 2 mesures du spike a lui seul :
//   Mesure 1 (rendu WebView2) : ce bandeau (React + CSS inline) s'affiche dans
//     la fenetre Windows native -> WebView2 rend le front.
//   Mesure 2 (forwarding localhost WSL2->Windows) : il joint le moteur WSL en WS
//     et affiche une VRAIE donnee - l'evenement `supervisor.ready` rejoue par le
//     dev-bridge porte le pid + le workspace REELS du process WSL. Pas juste
//     "connecte" : une donnee que seul le vrai moteur peut produire.

import { useEffect, useState } from "react";

const WS_URL = "ws://localhost:8790";

type Etat = "connexion" | "connecte" | "echec";
type Msg = {
  id?: number;
  ok?: boolean;
  result?: unknown;
  event?: string;
  params?: { pid?: number; workspace?: string };
};

export function SpikeBanner() {
  const [etat, setEtat] = useState<Etat>("connexion");
  const [ready, setReady] = useState<{ pid: number; workspace: string } | null>(null);
  const [agents, setAgents] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(WS_URL);
    } catch (e) {
      setEtat("echec");
      setErreur(String((e as Error)?.message ?? e));
      return;
    }
    ws.onopen = () => {
      setEtat("connecte");
      // Une VRAIE requete RPC vers le moteur WSL (confirmation secondaire).
      ws.send(JSON.stringify({ id: 99, method: "agent.list" }));
    };
    ws.onmessage = (e) => {
      for (const ligne of String(e.data).split("\n")) {
        const l = ligne.trim();
        if (!l) continue;
        let m: Msg;
        try {
          m = JSON.parse(l) as Msg;
        } catch {
          continue;
        }
        if (m.event === "supervisor.ready" && m.params?.pid != null) {
          setReady({ pid: m.params.pid, workspace: m.params.workspace ?? "?" });
        }
        if (m.id === 99 && m.ok) {
          const r = m.result;
          setAgents(Array.isArray(r) ? r.length : r && typeof r === "object" ? Object.keys(r).length : 0);
        }
      }
    };
    ws.onerror = () => {
      setEtat("echec");
      setErreur(`WS injoignable (${WS_URL}). Le dev-bridge WSL tourne-t-il sur 8790 ?`);
    };
    ws.onclose = () => setEtat((prev) => (prev === "connecte" ? "connecte" : "echec"));
    return () => ws.close();
  }, []);

  const couleur = etat === "connecte" && ready ? "#0a7d28" : etat === "echec" ? "#a11722" : "#946200";
  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 99999,
        background: couleur,
        color: "white",
        padding: "8px 14px",
        fontFamily: "ui-monospace, monospace",
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      <div>
        <strong>SPIKE B - Windows WebView2 &lt;-&gt; moteur WSL (WS)</strong> | transport :{" "}
        {etat.toUpperCase()}
        {ready ? (
          <> | MOTEUR WSL JOINT : pid {ready.pid}, ws {ready.workspace}</>
        ) : (
          <> | en attente de supervisor.ready…</>
        )}
        {agents !== null && <> | agents recus : {agents}</>}
        {erreur && <> | {erreur}</>}
      </div>
      <div style={{ fontSize: 11, opacity: 0.85 }}>
        Mesure 1 (rendu WebView2) : vous LISEZ ce bandeau = OK. Mesure 2 (forwarding) : "MOTEUR WSL
        JOINT : pid …" en vert = OK.
      </div>
    </div>
  );
}
