// Zone de saisie. Le seul verrou d'UI legitime : on ne laisse pas ecrire a un
// agent qui ne tourne pas (le message partirait dans le vide). Ce n'est pas une
// decision sur une metrique, c'est le reflet de l'etat de vie du process.
//
// FORME V7 (refonte, lot 2b, maquette `.ap-comp`) : un filet haut, une saisie
// soulignee qui passe a l'orange au focus, et Envoyer en plein. Les marges sont
// celles de la maquette (12 px sur 14) : a la largeur d'une fiche (480 px, lot
// 2a), les 48 px de marge de juillet coupaient le texte d'attente ("Relancez
// Claudette pour lui", recette du 2a). Le texte entier reste dans l'infobulle.
//
// PAS DE VOCAL NI DE PIECE JOINTE ICI, et ce n'est pas un oubli (arbitrage du
// 11/09, 15h27, sur mesure) : `chat.send` ne transmet que du texte, et aucun
// verbe ne transcrit un audio du bureau. Les deux sont au BACKLOG, chiffres.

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
  const texteAttente = placeholder ?? `Écrire à ${agentName}…`;

  return (
    <div className="rk-composeur flex-none">
      <div className="relative">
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
        {/* Desactivee, la saisie ne s'efface pas par une opacite globale (en
            mode clair, un texte a 50 % devient illisible sans avoir l'air
            desactive) : le filet passe en tirets et le texte d'attente dit
            pourquoi. */}
        <div className="flex items-end gap-2.5">
          <textarea
            ref={ref}
            rows={1}
            value={value}
            disabled={disabled}
            placeholder={texteAttente}
            title={texteAttente}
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
            className="rk-composeur-saisie max-h-40"
          />
          {/* Envoyer : geste primaire, donc encre pleine. Il passe a l'orange au
              survol - l'inversion suffit a marquer l'imminence du geste. */}
          <button
            type="button"
            onClick={submit}
            disabled={!canSend}
            aria-label="Envoyer"
            className="rk-btn rk-btn-mini flex-none"
          >
            Envoyer
          </button>
        </div>
      </div>
    </div>
  );
}
