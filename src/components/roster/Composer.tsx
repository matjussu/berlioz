// Zone de saisie. Le seul verrou d'UI legitime : on ne laisse pas ecrire a un
// agent qui ne tourne pas (le message partirait dans le vide). Ce n'est pas une
// decision sur une metrique, c'est le reflet de l'etat de vie du process.

import { useRef, useState } from "react";
import { CommandPalette, type Commande } from "./CommandPalette";

export function Composer({
  agentName,
  disabled,
  placeholder,
  onSend,
  commandes = [],
  mesureAbsente = false,
}: {
  agentName: string;
  disabled: boolean;
  placeholder?: string;
  onSend: (text: string) => void;
  commandes?: Commande[];
  mesureAbsente?: boolean;
}) {
  const [value, setValue] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const submit = () => {
    const text = value.trim();
    if (!text || disabled) return;
    onSend(text);
    setValue("");
    if (ref.current) ref.current.style.height = "auto";
  };

  const canSend = value.trim().length > 0 && !disabled;
  // La palette s'ouvre des que la saisie commence par "/" et ne contient pas
  // encore d'espace : au-dela, l'utilisateur ecrit un argument, pas une
  // commande a choisir.
  const paletteOuverte = !disabled && /^\/[^\s]*$/.test(value);

  return (
    <div className="flex-none bg-rk-bg px-12 pt-3.5 pb-5">
      <div className="relative mx-auto max-w-[76ch]">
      {paletteOuverte && (
        <CommandPalette
          commandes={commandes}
          saisie={value}
          mesureAbsente={mesureAbsente}
          onExecuter={(nom) => {
            // La commande part comme un message : c'est le SDK qui
            // l'interprete (verdict NATIF-API mesure le 20/07).
            onSend(`/${nom}`);
            setValue("");
          }}
          onFermer={() => setValue("")}
        />
      )}
      {/* La saisie est un CHAMP CREUSE : filet 1 px, fond de Feuille, aucun
          rayon. Desactivee, elle ne s'efface pas par une opacite globale (en
          mode clair, un texte a 50 % devient illisible sans avoir l'air
          desactive) : le filet et le texte prennent des tons attenues francs,
          et le placeholder dit pourquoi. */}
      <div
        className={[
          "flex items-end gap-3 border px-[18px] py-3 transition-colors duration-150",
          disabled
            ? "border-rk-line bg-transparent"
            : "border-rk-line bg-rk-field focus-within:border-rk-rule",
        ].join(" ")}
      >
        <textarea
          ref={ref}
          rows={1}
          value={value}
          disabled={disabled}
          placeholder={placeholder ?? `Écrire à ${agentName}…`}
          onChange={(e) => {
            setValue(e.target.value);
            e.target.style.height = "auto";
            e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          className="max-h-40 flex-1 resize-none self-center bg-transparent text-[13.5px] leading-[1.7] text-rk-text placeholder:text-rk-mute focus:outline-none disabled:cursor-not-allowed disabled:text-rk-mute"
        />
        {/* Envoyer : geste primaire, donc encre pleine, carree. Elle passe au
            vermillon au survol - l'inversion suffit a marquer l'imminence du
            geste, sans ombre ni deplacement. */}
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="Envoyer"
          className="rk-btn flex size-[30px] flex-none items-center justify-center p-0 text-[14px] font-bold"
        >
          ↑
        </button>
      </div>
      </div>
    </div>
  );
}
