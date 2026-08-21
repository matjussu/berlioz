// PANNEAU AGENT - la fenetre d'agent, qui glisse depuis la droite.
//
// CE N'EST PAS UN COMPOSANT NEUF. La fenetre agent existe et elle est verifiee
// depuis deux lots : c'est `AgentPane`, et elle EST deja ce panneau, vue une
// fois ouverte. Il n'y a donc ici qu'un assemblage et une transition. Tout
// reecrire aurait fait perdre ce qui marche pour obtenir la meme chose.
//
// LA COLONNE REDUITE reste visible a gauche : avatars et indicateur
// d'activite, rien de plus. Elle sert a passer d'un agent a l'autre SANS
// fermer, parce que le geste reel n'est pas "consulter un agent" mais "faire
// le tour de mes agents".
//
// ------------------------------------------------------------------------
// LA TRANSITION, ET POURQUOI CES VALEURS
//
// Un tiroir se situe dans la fourchette 200-500 ms, mais une animation
// d'interface qui depasse 300 ms se met a paraitre lente. 240 ms a l'entree.
//
// La SORTIE est plus rapide que l'entree, 160 ms : on ralentit la ou
// l'utilisateur decide, on accelere la ou le systeme repond. Fermer est une
// reponse.
//
// La courbe est `cubic-bezier(0.32, 0.72, 0, 1)`, celle des tiroirs iOS :
// depart franc, arrivee longue et amortie. Surtout, PAS de `ease-in` - il
// retarde le premier mouvement, c'est-a-dire l'instant precis ou l'oeil
// regarde, et une meme duree parait alors plus lente.
//
// TRANSLATION SEULE, jamais d'echelle. Une carte a angles vifs qui grandit
// depuis 0,95 trahit le rayon zero : le systeme n'a ni ombre ni relief, une
// mise a l'echelle y ressemble a un defaut de rendu. `translateX(100%)` est en
// pourcentage, donc relatif a la largeur du panneau : il s'adapte sans valeur
// codee en dur.
//
// TRANSITION, PAS KEYFRAMES : cliquer un autre agent pendant l'ouverture doit
// retargeter le mouvement en cours, pas le rejouer depuis zero.
//
// MOUVEMENT REDUIT : le deplacement disparait, l'opacite reste. Moins de
// mouvement ne veut pas dire aucune animation - le fondu aide encore a
// comprendre qu'un panneau vient d'apparaitre.

import { useEffect, useState } from "react";
import type { AgentStatus, ApprovalEntry, ObservedState } from "@/lib/agentHost";
import type { ChatMessage, ChannelView } from "@/hooks/useRoster";
import { AgentAvatar } from "./AgentAvatar";
import { AgentPane } from "./AgentPane";

/** Colonne reduite : passer d'un agent a l'autre sans fermer. */
function ColonneReduite({
  order,
  agents,
  approvals,
  selected,
  onSelect,
}: {
  order: string[];
  agents: Record<string, AgentStatus>;
  approvals: Record<string, ApprovalEntry[]>;
  selected: string;
  onSelect: (slug: string) => void;
}) {
  return (
    // A 1024 de large, la colonne reduite et le panneau ne cohabitent plus :
    // le panneau prend toute la fenetre et la colonne disparait. On ne la
    // comprime pas - une colonne d'avatars ecrasee ne sert plus a rien et vole
    // sa largeur au fil de conversation, qui est ce qu'on est venu lire. Le
    // passage d'un agent a l'autre repasse alors par l'accueil, en un geste
    // de plus, assume a cette taille.
    <div className="flex w-[64px] flex-none flex-col items-center gap-2 border-r border-rk-rule bg-rk-sidebar py-3 max-[1180px]:hidden">
      {order.map((slug) => {
        const a = agents[slug];
        if (!a) return null;
        const attente = (approvals[slug] ?? []).length > 0;
        const arrete = a.status === "stopped" || a.status === "error";
        return (
          <button
            key={slug}
            type="button"
            onClick={() => onSelect(slug)}
            aria-label={a.name}
            aria-current={slug === selected ? "true" : undefined}
            className={[
              "relative flex w-full justify-center py-1.5 transition-colors duration-100",
              slug === selected ? "bg-rk-sel" : "hover:bg-rk-sel",
            ].join(" ")}
          >
            {slug === selected && (
              <span className="absolute top-0 bottom-0 left-0 w-[3px] bg-rk-rule" />
            )}
            <AgentAvatar
              slug={slug}
              taille={34}
              etat={attente ? "attente" : arrete ? "arrete" : "actif"}
            />
            {/* Indicateur d'activite : le pouls quand il travaille, le
                vermillon quand il attend une decision. */}
            {attente ? (
              <span className="absolute top-1 right-1.5 size-2 bg-rk-accent" />
            ) : a.status === "working" ? (
              <span className="rk-rond rk-pulse absolute top-1.5 right-2 size-1.5 rounded-full bg-rk-rule" />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function PanneauAgent({
  ouvert,
  order,
  agents,
  agent,
  observed,
  channel,
  messages,
  approvals,
  toolTrace,
  onSelect,
  onFermer,
  onSend,
  onRestart,
  onEndormir,
  onReconnect,
  onDecide,
  onReglages,
  onConformite,
}: {
  ouvert: boolean;
  order: string[];
  agents: Record<string, AgentStatus>;
  agent: AgentStatus;
  observed: ObservedState | undefined;
  channel: ChannelView | undefined;
  messages: ChatMessage[];
  approvals: Record<string, ApprovalEntry[]>;
  toolTrace: { id: string; name: string; done: boolean }[];
  onSelect: (slug: string) => void;
  onFermer: () => void;
  onSend: (text: string) => void;
  onRestart: () => void;
  onEndormir: () => void;
  onReconnect?: () => void;
  onDecide: (id: string, decision: "approved" | "denied") => void;
  onReglages: () => void;
  onConformite: () => void;
}) {
  // MOUVEMENT REDUIT : le deplacement disparait, l'opacite reste. Moins de
  // mouvement ne veut pas dire aucune animation - le fondu aide encore a
  // comprendre qu'un panneau vient d'apparaitre, et c'est justement ce que la
  // preference demande de garder.
  const [sansMouvement] = useState(
    () =>
      typeof window !== "undefined" &&
      !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );

  // Monte a la position fermee, puis glisse : sans ce temps, le navigateur
  // peint directement l'etat final et il n'y a aucune transition a voir.
  const [entre, setEntre] = useState(false);
  useEffect(() => {
    if (!ouvert) {
      setEntre(false);
      return;
    }
    const id = requestAnimationFrame(() => setEntre(true));
    return () => cancelAnimationFrame(id);
  }, [ouvert]);

  // ECHAP FERME. Le geste de fermeture ne peut pas etre uniquement le bouton :
  // un panneau qui recouvre l'ecran doit se fermer par le reflexe le plus
  // courant. Le bouton reste, parce qu'aucune fonction ne doit dependre du
  // seul clavier.
  useEffect(() => {
    if (!ouvert) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFermer();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ouvert, onFermer]);

  if (!ouvert) return null;

  return (
    <div
      data-surface="panneau-agent"
      className="absolute inset-0 z-40 flex"
      role="dialog"
      aria-label={`Panneau de ${agent.name}`}
    >
      {/* Voile : il recule le fond sans le cacher, et il ferme au clic. */}
      <button
        type="button"
        aria-label="Fermer le panneau"
        onClick={onFermer}
        className="absolute inset-0 bg-rk-voile transition-opacity duration-200"
        style={{ opacity: entre ? 1 : 0 }}
      />
      <div
        className="relative ml-auto flex h-full w-[min(1120px,88%)] border-l border-rk-rule bg-rk-bg max-[1180px]:w-full max-[1180px]:border-l-0"
        style={{
          transform: sansMouvement || entre ? "translateX(0)" : "translateX(100%)",
          opacity: entre ? 1 : 0,
          transitionProperty: sansMouvement ? "opacity" : "transform, opacity",
          transitionDuration: entre ? "240ms" : "160ms",
          transitionTimingFunction: "cubic-bezier(0.32, 0.72, 0, 1)",
        }}
      >
        <ColonneReduite
          order={order}
          agents={agents}
          approvals={approvals}
          selected={agent.slug}
          onSelect={onSelect}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <AgentPane
            key={agent.slug}
            agent={agent}
            observed={observed}
            channel={channel}
            messages={messages}
            approvals={approvals[agent.slug] ?? []}
            toolTrace={toolTrace}
            onDecide={onDecide}
            onReglages={onReglages}
            onConformite={onConformite}
            onSend={onSend}
            onRestart={onRestart}
            onEndormir={onEndormir}
            onReconnect={onReconnect}
            onFermer={onFermer}
          />
        </div>
      </div>
    </div>
  );
}
