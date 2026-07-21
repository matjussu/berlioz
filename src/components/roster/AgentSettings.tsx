// REGLAGES D'UN AGENT (design 5a). Panneau d'edition, ouvert depuis l'engrenage
// de l'en-tete.
//
// Trois verites que cet ecran doit dire, et qui viennent de mesures :
//
// 1. La personnalite editee est LE vrai CLAUDE.md de l'agent (lot B), pas une
//    copie. La planche annonce "personality.md" : on affiche le vrai nom et le
//    vrai chemin, parce qu'un fichier qu'on croit editer et qui n'existe pas
//    serait un mensonge de plus.
// 2. Une sauvegarde ne prend PAS effet a chaud. Mesure du 21/07 : le CLAUDE.md
//    est relu a la session suivante. On l'ecrit apres chaque enregistrement
//    quand l'agent tourne - une ecriture dont l'effet est differe sans le dire
//    serait un mensonge.
// 3. Les outils/skills "disponibles" sont une MESURE DE SESSION (system/init du
//    SDK), pas une configuration. Pour un agent arrete, ils decrivent la
//    DERNIERE session : on affiche donc leur date de mesure, jamais comme
//    l'etat courant de la config.

import { useEffect, useRef, useState } from "react";
import { agentHost, type AgentStatus, type ObservedState } from "@/lib/agentHost";
import type { ChannelView } from "@/hooks/useRoster";
import { formatRelative } from "@/lib/format";

// Modeles proposes par la planche 5a. Les identifiants sont ceux du SDK :
// ce qui est ecrit dans agent.json est ce qui sera passe a la session.
const MODELES = [
  { id: "claude-opus-4-8", nom: "Opus 4.8", note: "raisonnement profond" },
  { id: "claude-sonnet-5", nom: "Sonnet 5", note: "équilibré" },
  { id: "claude-haiku-4-5-20251001", nom: "Haiku 4.5", note: "rapide" },
];

// Palette de la planche 5a (six pastilles).
const COULEURS = ["#3fbfae", "#8b93f8", "#e08bc0", "#a3c96a", "#6ab0d8", "#c9a86a"];

interface Fichier {
  path: string;
  exists: boolean;
  text: string;
}

function Bloc({ titre, extra, children }: { titre: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <span className="text-[13px] font-semibold text-rk-strong">{titre}</span>
        {extra}
      </div>
      {children}
    </div>
  );
}

export function AgentSettings({
  agent,
  observed,
  channel,
  onClose,
  onChanged,
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [fichier, setFichier] = useState<Fichier | null>(null);
  const [texte, setTexte] = useState("");
  const [etat, setEtat] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [etatModele, setEtatModele] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    let vivant = true;
    agentHost
      .request<Fichier>("agent.claude_md", { agent: agent.slug })
      .then((f) => {
        if (!vivant) return;
        setFichier(f);
        setTexte(f.text);
      })
      .catch((e) => vivant && setErreur(String((e as Error)?.message ?? e)));
    return () => {
      vivant = false;
    };
  }, [agent.slug]);

  // Enregistrement automatique (comme la planche), suivi de la mention de
  // prise d'effet MESUREE.
  const planifierSauvegarde = (valeur: string) => {
    if (timer.current) window.clearTimeout(timer.current);
    setEtat("modifié…");
    timer.current = window.setTimeout(() => {
      agentHost
        .request<{ effet: string; redemarrage_requis: boolean }>("agent.claude_md.write", {
          agent: agent.slug,
          text: valeur,
        })
        .then((r) =>
          setEtat(
            r.redemarrage_requis
              ? `Enregistré · prendra effet au prochain démarrage de ${agent.name}`
              : "Enregistré",
          ),
        )
        .catch((e) => setErreur(String((e as Error)?.message ?? e)));
    }, 700);
  };

  const majFiche = (champs: Record<string, unknown>) => {
    agentHost
      .request("agent.update", { agent: agent.slug, ...champs })
      .then(onChanged)
      .catch((e) => setErreur(String((e as Error)?.message ?? e)));
  };

  const t = observed?.tooling;
  const utilises = new Map((t?.tools_used ?? []).map((u) => [u.name, u.count]));
  const disponibles = t?.tools_available_names ?? [];
  const mcp = t?.mcp_servers ?? [];
  const skillsUtilises = new Set(t?.skills_used ?? []);
  const skillsDispo = t?.skills_available_names ?? [];

  // Une seule liste : outils, skills et MCP, chacun marque utilise ou non.
  const lignes = [
    ...disponibles.map((n) => ({ nom: n, type: "outil", fois: utilises.get(n) ?? 0 })),
    ...skillsDispo.map((n) => ({ nom: n, type: "skill", fois: skillsUtilises.has(n) ? 1 : 0 })),
    ...mcp.map((m) => ({ nom: m.name, type: "mcp", fois: m.called ? 1 : 0 })),
  ];
  const nbUtilises = lignes.filter((l) => l.fois > 0).length;

  return (
    <div className="rk-fade fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-8">
      <div className="rk-scale-in flex max-h-full w-[940px] flex-col overflow-hidden rounded-[14px] border border-[#2a2a2a] bg-rk-panel shadow-[0_24px_80px_rgba(0,0,0,.6)]">
        <div className="flex flex-none items-center justify-between border-b border-[#222] px-6 py-[18px]">
          <div className="flex items-center gap-2.5">
            <span className="size-2 rounded-full" style={{ background: agent.color }} />
            <span className="text-[15px] font-semibold text-rk-bright">
              Réglages de {agent.name}
            </span>
          </div>
          <div className="flex items-center gap-[18px]">
            {/* Le VRAI chemin du dossier de l'agent, pas une jolie approximation. */}
            {fichier && (
              <span className="font-mono text-[12px] text-rk-dim">
                {fichier.path.replace(/\/CLAUDE\.md$/, "")}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex size-6 items-center justify-center rounded-md border border-rk-line-soft text-[13px] text-rk-dim transition-colors hover:text-rk-bright"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-[1fr_300px] gap-7 overflow-y-auto p-6">
          {/* ---------- personnalite : LE vrai CLAUDE.md ---------- */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[13px] font-semibold text-rk-strong">Personnalité &amp; règles</span>
              {fichier && !fichier.exists && (
                <span className="text-[11.5px] text-rk-accent">fichier absent, il sera créé</span>
              )}
            </div>
            <textarea
              value={texte}
              spellCheck={false}
              onChange={(e) => {
                setTexte(e.target.value);
                planifierSauvegarde(e.target.value);
              }}
              className="min-h-[380px] flex-1 resize-none rounded-[10px] border border-[#232323] bg-[#0e0e0e] px-[18px] py-4 font-mono text-[12px] leading-[1.75] text-[#a8a6a3] focus:border-[#333] focus:outline-none"
            />
            <span className="text-[11.5px] text-rk-ghost">
              {etat ?? (fichier ? `Enregistré automatiquement dans ${fichier.path.split("/").pop()}` : "Lecture…")}
            </span>
          </div>

          {/* ---------- colonne de droite ---------- */}
          <div className="flex flex-col gap-[22px]">
            {/* MODELE. Cable jusqu'aux options de session (vecteur M1) : le
                choix a un effet reel. Comme il est lu AU DEMARRAGE de la
                session, changer de modele sur un agent qui tourne ne prend
                effet qu'au prochain demarrage - on le dit, exactement comme
                pour la personnalite. */}
            <Bloc titre="Modèle">
              <div className="flex flex-col overflow-hidden rounded-[10px] border border-[#232323]">
                {MODELES.map((m) => {
                  const actif = (agent.model ?? null) === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        majFiche({ model: m.id });
                        setEtatModele(
                          agent.status === "stopped"
                            ? `Modèle : ${m.nom}`
                            : `Modèle : ${m.nom} · prendra effet au prochain démarrage`,
                        );
                      }}
                      className={[
                        "flex items-center gap-2.5 border-t border-rk-line px-3.5 py-2.5 text-left transition-colors first:border-t-0",
                        actif ? "bg-[#1d1d1d]" : "hover:bg-white/[0.03]",
                      ].join(" ")}
                    >
                      <span
                        className={[
                          "flex size-3.5 flex-none items-center justify-center rounded-full border",
                          actif ? "border-rk-accent" : "border-[#3a3a3a]",
                        ].join(" ")}
                      >
                        {actif && <span className="size-1.5 rounded-full bg-rk-accent" />}
                      </span>
                      <span
                        className={`flex-1 text-[13px] ${actif ? "text-rk-bright" : "text-rk-mid"}`}
                      >
                        {m.nom}
                      </span>
                      <span className="text-[11px] text-rk-faint">{m.note}</span>
                    </button>
                  );
                })}
              </div>
              {/* Aucun choix enregistre : on le DIT, plutot que de cocher un
                  modele au hasard et laisser croire qu'il a ete choisi. */}
              <span className="mt-1.5 block text-[11px] text-rk-ghost">
                {etatModele ??
                  (agent.model
                    ? observed?.model && observed.model !== agent.model
                      ? `Session en cours sur ${observed.model}`
                      : ""
                    : "Aucun modèle choisi : le défaut du SDK s'applique.")}
              </span>
            </Bloc>

            <Bloc titre="Couleur d'identification">
              <div className="flex items-center gap-2.5">
                {COULEURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`couleur ${c}`}
                    onClick={() => majFiche({ color: c })}
                    className={[
                      "size-5 rounded-full transition-transform",
                      agent.color.toLowerCase() === c
                        ? "outline outline-2 outline-offset-2 outline-rk-bright"
                        : "hover:scale-110",
                    ].join(" ")}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </Bloc>

            {/* Canal : LECTURE SEULE. Rattacher un canal exige un jeton, donc
                une liste cliquable promettrait ce qu'elle ne peut pas faire. */}
            <Bloc titre="Canal">
              <div className="flex flex-col overflow-hidden rounded-[10px] border border-[#232323]">
                {channel ? (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                    <span
                      className={`size-1.5 rounded-full ${channel.down ? "bg-rk-accent" : "bg-[#58a86f]"}`}
                    />
                    <span className="flex-1 text-[13px] text-rk-bright">Telegram</span>
                    <span className="font-mono text-[11px] text-rk-dim">
                      {channel.connector.replace(/^tg:/, "@")}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5">
                    <span className="size-1.5 rounded-full bg-[#3a3a3a]" />
                    <span className="flex-1 text-[13px] text-rk-mid">Aucun canal rattaché</span>
                  </div>
                )}
              </div>
              <span className="mt-1.5 block text-[11px] text-rk-ghost">
                Le rattachement se fait à la création du canal (jeton requis).
              </span>
            </Bloc>

            {/* Outils, skills et MCP : UTILISE vs DISPONIBLE, compteurs reels. */}
            <Bloc
              titre="Outils, skills &amp; MCP"
              extra={
                lignes.length > 0 ? (
                  <span className="text-[11px] text-rk-faint">
                    {nbUtilises} utilisés / {lignes.length}
                  </span>
                ) : null
              }
            >
              {lignes.length === 0 ? (
                // Rien de MESURE : on le dit, on n'affiche pas une liste vide
                // comme si l'agent n'avait aucun outil.
                <p className="text-[12px] leading-relaxed text-rk-faint">
                  Rien de mesuré pour l'instant. La liste des outils disponibles est fournie par
                  la session elle-même : elle apparaîtra au premier démarrage de {agent.name}.
                </p>
              ) : (
                <>
                  <div className="flex max-h-56 flex-col overflow-y-auto rounded-[10px] border border-[#232323]">
                    {lignes.map((l) => (
                      <div
                        key={`${l.type}-${l.nom}`}
                        className="flex items-center gap-2.5 border-t border-rk-line px-3.5 py-2.5 first:border-t-0"
                      >
                        <span className="flex-1 truncate font-mono text-[12px] text-rk-strong">
                          {l.nom}
                        </span>
                        {l.fois > 0 ? (
                          <span className="flex-none text-[11px] text-rk-mid">
                            {l.type === "outil" ? `utilisé · ${l.fois} fois` : "utilisé"}
                          </span>
                        ) : (
                          <span className="flex-none text-[11px] text-rk-ghost">disponible</span>
                        )}
                      </div>
                    ))}
                  </div>
                  {/* PROVENANCE : c'est une mesure de session, pas la config. */}
                  <span className="mt-1.5 block text-[11px] text-rk-ghost">
                    Mesuré lors de la dernière session
                    {t?.measured_at ? ` · ${formatRelative(t.measured_at)}` : ""}
                  </span>
                </>
              )}
            </Bloc>

            {erreur && <div className="text-[12px] text-rk-accent">{erreur}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
