// Fil de conversation. Les messages viennent tous du moteur (chat.stream) ou de
// la saisie locale de l'utilisateur ; aucun message decoratif. L'apparition
// suit un "fini Apple" : montee douce, curseur clignotant pendant le stream.

import { useEffect, useRef } from "react";
import type { ChatMessage } from "@/hooks/useRoster";
import { formatRelative } from "@/lib/format";

export function Conversation({
  agentName,
  messages,
}: {
  agentName: string;
  messages: ChatMessage[];
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center px-12">
        <p className="max-w-sm text-center text-[13.5px] leading-relaxed text-rk-faint">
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
      <div className="mx-auto mt-auto flex w-full max-w-[760px] flex-col gap-[26px]">
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div
              key={i}
              className="rk-rise max-w-[62%] self-end rounded-2xl bg-rk-user px-[15px] py-[11px] text-[14px] leading-relaxed text-rk-strong"
            >
              {m.text}
            </div>
          ) : (
            <div key={i} className="rk-rise flex max-w-[74%] flex-col gap-2">
              <div className="flex items-baseline gap-[7px]">
                <span className="text-[12px] font-semibold text-rk-dim">{agentName}</span>
                <span className="text-[12px] text-rk-mute">{formatRelative(m.at)}</span>
              </div>
              <div className="text-[14.5px] leading-[1.6] whitespace-pre-wrap text-rk-text">
                {m.text}
                {!m.done && (
                  <span className="rk-blink ml-0.5 inline-block w-[2px] translate-y-[2px] text-rk-accent">
                    ▊
                  </span>
                )}
              </div>
            </div>
          ),
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}
