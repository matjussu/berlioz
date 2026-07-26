// Fil de conversation. Les messages viennent tous du moteur (chat.stream) ou de
// la saisie locale de l'utilisateur ; aucun message decoratif.
//
// C'EST LA PREMIERE DES TROIS ZONES DE PROSE LONGUE, et la plus lue. Le
// tout-monospace est un parti pris assume (arbitrage du 25/07), pris en
// connaissance de son cout : la mono fatigue sur la prose. La compensation
// n'est donc pas optionnelle ici - corps 13,5 px au lieu de 12, interligne 1,7,
// et colonne bloquee vers 70 caracteres. C'est la largeur de colonne qui compte
// le plus : une reponse d'agent qui court sur 1400 px de fenetre en monospace
// est illisible, quelle que soit la taille du texte.

import { useEffect, useRef, type ReactNode } from "react";
import type { ChatMessage } from "@/hooks/useRoster";
import { formatRelative } from "@/lib/format";

export function Conversation({
  agentName,
  messages,
  toolTrace = [],
  approvalCard = null,
}: {
  agentName: string;
  messages: ChatMessage[];
  toolTrace?: { id: string; name: string; done: boolean }[];
  approvalCard?: ReactNode;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Le defilement suit la PREFERENCE DE MOUVEMENT du poste. Quelqu'un qui a
    // demande moins d'animation ne veut pas d'un defilement glissant a chaque
    // message qui arrive, et c'est ici qu'il y en avait le plus.
    //
    // Effet second, mesure le 26/07 : un defilement anime n'atterrit pas au
    // meme pixel d'une execution a l'autre. C'est ce qui faisait bouger trois
    // captures a chaque run, apres meme l'epinglage de l'horloge. La
    // correction d'accessibilite et la reproductibilite tombent du meme cote,
    // ce qui est plutot bon signe.
    const doux =
      typeof window !== "undefined" &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    endRef.current?.scrollIntoView({ behavior: doux ? "smooth" : "auto" });
  }, [messages, approvalCard]);

  if (messages.length === 0 && !approvalCard) {
    return (
      <div className="flex flex-1 items-center justify-center px-12">
        <p className="rk-prose text-center">
          Écrivez à {agentName} pour démarrer la conversation.
        </p>
      </div>
    );
  }

  return (
    // ANCRAGE BAS (decision de design) : les messages se collent au composer,
    // le vide se met en HAUT. `mt-auto` sur la colonne interne le fait quand la
    // conversation est courte, et devient sans effet des qu'elle deborde - donc
    // le defilement reste normal quand elle est pleine. `justify-end` sur le
    // conteneur defilant, lui, rognerait le haut une fois deborde.
    <div className="flex flex-1 flex-col overflow-y-auto px-12 py-6">
      <div className="mx-auto mt-auto flex w-full max-w-[76ch] flex-col gap-6">
        {messages.map((m, i) =>
          m.role === "user" ? (
            // Ce que J'AI ecrit : encadre, aligne a droite, sur la surface de
            // puce. C'est le seul bloc que l'utilisateur reconnait comme sien,
            // et le filet suffit a le dire - pas besoin d'une bulle arrondie.
            <div key={i} className="rk-rise flex flex-col items-end gap-1.5">
              <span className="rk-libelle-fin">Vous</span>
              <div className="rk-prose rk-prose-fort max-w-[62ch] border border-rk-line bg-rk-user px-4 py-2.5">
                {m.text}
              </div>
            </div>
          ) : (
            <div key={i} className="rk-rise flex flex-col gap-1.5">
              <div className="flex items-baseline gap-3">
                <span className="rk-libelle-fin">{agentName}</span>
                <span className="rk-libelle-fin">{formatRelative(m.at)}</span>
              </div>
              <div className="rk-prose rk-prose-fort whitespace-pre-wrap">
                {m.text}
                {!m.done && (
                  // Curseur de flux : un carre plein qui bat, idiome du
                  // monospace. En encre : un agent qui ecrit n'attend rien de
                  // moi, donc pas de vermillon.
                  <span className="rk-blink ml-1 inline-block size-[9px] translate-y-[1px] bg-rk-rule" />
                )}
              </div>
            </div>
          ),
        )}
        {/* Trace des outils REELLEMENT appelés pendant le tour, noms reels.
            Les libelles lisibles du design sont de la mise en scene de
            maquette - on n'en invente pas. Le carre plein dit "termine", le
            carre creux dit "en cours" : la forme porte l'etat, pas la seule
            couleur. */}
        {toolTrace.length > 0 && (
          <div className="flex flex-col gap-2 border-l border-rk-line pl-4">
            {toolTrace.map((t) => (
              <div key={t.id} className="rk-fade flex items-center gap-2.5 text-[12px] text-rk-dim">
                <span
                  className={[
                    "inline-block size-[7px] flex-none border border-rk-dim",
                    t.done ? "bg-rk-dim" : "bg-transparent",
                  ].join(" ")}
                />
                <span>{t.name}</span>
                <span className="rk-libelle-fin">{t.done ? "terminé" : "en cours"}</span>
              </div>
            ))}
          </div>
        )}
        {approvalCard}
        <div ref={endRef} />
      </div>
    </div>
  );
}
