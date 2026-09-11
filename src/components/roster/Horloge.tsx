// L'HEURE, une fois, pour les deux endroits qui la montrent.
//
// La barre haute la porte en petit ; le rideau de chargement la porte en geant
// (lot 0b-2), et c'est la MEME heure : le rideau la lance, la barre la recoit.
// Deux horloges independantes se seraient decalees d'une minute pile au moment
// ou l'une vole vers l'autre.
//
// L'HEURE EST LA VRAIE HEURE. Elle passe par l'horloge epinglable
// (`lib/horloge.ts`) pour que les captures soient comparables, mais ce
// mecanisme est INERTE hors harnais : en usage, cet affichage est celui de la
// pendule du poste. Son caractere structurel est lui-meme falsifiable par le
// levier `horloge-epinglee-en-production`.

import { useEffect, useState } from "react";
import { maintenant } from "@/lib/horloge";

/** Heures et minutes du poste, remises a l'heure toutes les 20 s. `t` est
 *  l'instant de la derniere remise a l'heure : le ciel, la date et les creneaux
 *  de l'accueil le lisent, pour ne jamais avoir une seconde horloge a eux. */
export function useHeureMinute(): { hh: string; mm: string; t: number } {
  const [t, setT] = useState(() => maintenant());
  useEffect(() => {
    // Une pendule se remet a l'heure a la minute, pas a la seconde : afficher
    // les secondes obligerait a repeindre soixante fois plus souvent pour une
    // information que personne ne lit sur cet ecran.
    const id = setInterval(() => setT(maintenant()), 20_000);
    return () => clearInterval(id);
  }, []);
  const d = new Date(t);
  return {
    hh: String(d.getHours()).padStart(2, "0"),
    mm: String(d.getMinutes()).padStart(2, "0"),
    t,
  };
}

export function Horloge({ className = "" }: { className?: string }) {
  const { hh, mm } = useHeureMinute();
  return (
    // `data-horloge` : le SEUL element non deterministe de la barre. Il porte
    // une marque pour qu'une capture de reference puisse le masquer - sans
    // elle, toute baseline incluant la barre haute echouerait a la minute
    // suivante, et on prendrait l'habitude de la regenerer sans la lire. C'est
    // le defaut mesure le 01/08 sur la baseline du panneau « vue mobile ».
    <span
      data-horloge
      // `data-chiffre` : cet element porte un NOMBRE, donc il ne supporte pas
      // d'etre coupe au bord de la barre - "23:48" ampute se lit "23:4". Le
      // vecteur verify/theme-bascule.verif.mjs parcourt tous les porteurs de
      // cette marque a 1024 et exige que chacun soit entierement dedans ou
      // entierement dehors. Les LIBELLES, eux, ont le droit d'etre coupes : un
      // mot ampute se voit, un chiffre ampute se lit.
      data-chiffre="horloge"
      className={`text-[17px] font-bold tracking-[-0.03em] text-rk-bright tabular-nums ${className}`}
    >
      {hh}
      {/* Le deux-points en orange vient des planches comme de la maquette V7
          (`.clock-time .colon`) : c'est la seule etincelle de couleur de la
          barre. Il passe par l'orange de TEXTE (assombri pour le papier clair)
          et non par l'aplat : mesure du 26/07 refaite le 10/09, l'orange
          d'aplat en texte donne 2,85:1, sous le seuil AA. Garder l'intention de
          la planche sans garder son illisibilite. */}
      <span className="text-rk-accent-txt">:</span>
      {mm}
    </span>
  );
}
