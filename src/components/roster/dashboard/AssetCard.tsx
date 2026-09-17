// Vignette d'asset. "Un asset doit se VOIR, pas se lire" : l'apercu est le
// CONTENU REEL du fichier (octets pour une image, texte pour un md), lu via
// project.asset.preview - liste blanche cote moteur (ce que le scan surface).
//
// Depuis le chantier reflet-du-dossier (27/08), l'asset est un DOCUMENT DU
// DOSSIER reference en place : son libelle est son nom de fichier, sa date est
// sa derniere modification, il n'a plus d'agent ni de provenance.
//
// UN SEUL GESTE depuis l'ordre 2026-09-17-1700, sous-lot 3 : le clic pleine-carte OUVRE
// L'APERCU dans Berlioz (ApercuView, apercu leger tous types). L'ouverture dans
// l'application du systeme n'est PLUS un bouton de la vignette ; elle vit dans l'apercu
// (ApercuView, data-testid="apercu-ouvrir-systeme"), disponible meme pour un fichier sans
// apercu (mode none) - rien ne se perd. Avant (ordre 2026-09-10-1435), la vignette portait
// DEUX gestes : clic pleine-carte pour l'apercu, bouton dedie pour le systeme. Matteo a
// retire le second (recette du 17/09) : on passe toujours par l'apercu, et l'echec
// d'ouverture se DIT donc dans l'apercu, plus ici.
//
// Ce qui ne peut pas etre montre est DIT, jamais remplace par un joli faux :
// fichier disparu -> "introuvable" ; image trop lourde -> on l'annonce ;
// type sans apercu -> pastille de type.

import { useEffect, useState } from "react";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { nomAsset } from "@/lib/assets-vue.mjs";

interface Preview {
  mode: "image" | "text" | "none";
  kind?: string;
  data_url?: string;
  text?: string;
  missing?: boolean;
  too_large?: boolean;
  reason?: string;
}

// Le nom de fichier vient de `nomAsset` (lib/assets-vue.mjs) depuis le 10/09,
// il n'est plus redit ici : la recherche d'assets du tableau de bord filtre sur
// le nom que CETTE vignette affiche, et deux definitions du "nom" finiraient un
// jour par diverger - une recherche qui ne trouve pas ce qu'elle montre.

export function AssetCard({
  projectSlug,
  asset,
  onOpen,
}: {
  projectSlug: string;
  asset: AssetEntry;
  /** Ouvrir DANS Berlioz (apercu leger en grand). Fourni la ou une vue existe. */
  onOpen?: (asset: AssetEntry) => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const label = nomAsset(asset.path);

  useEffect(() => {
    let alive = true;
    // Un asset signale manquant par le moteur : on ne demande meme pas
    // l'apercu, et on affiche l'absence.
    if (asset.missing) {
      setPreview({ mode: "none", missing: true, reason: "fichier introuvable" });
      return;
    }
    agentHost
      .request<Preview>("project.asset.preview", { slug: projectSlug, path: asset.path })
      .then((p) => alive && setPreview(p))
      .catch((e) =>
        alive && setPreview({ mode: "none", reason: String(e?.message ?? e).slice(0, 80) }),
      );
    return () => {
      alive = false;
    };
  }, [projectSlug, asset.path, asset.missing]);

  return (
    <div className="rk-asset rk-fade flex min-w-0 flex-col">
      <button
        type="button"
        data-testid="asset-apercu"
        onClick={() => onOpen?.(asset)}
        disabled={!onOpen}
        title={onOpen ? `Ouvrir ${label} dans Berlioz` : label}
        className="flex min-w-0 flex-col text-left disabled:cursor-default"
      >
        {/* LE FEUILLET (V7 option B) : un rectangle 3:4 qui se lit comme une
            page. Le TYPE ET LA DATE vivent maintenant DANS son bandeau, et
            non plus sous le nom : c'est ce qui permet de les lire sans
            quitter la vignette, et c'est ce qui libere la ligne du nom. */}
        <div className="rk-feuillet">
          <div className="rk-feuillet-pv">
            {preview === null ? (
              <span className="rk-pulse-slow text-[11px] text-rk-ghost">chargement…</span>
            ) : preview.mode === "image" ? (
              <img
                src={preview.data_url}
                alt={label}
                className="max-h-full max-w-full object-contain"
              />
            ) : preview.mode === "text" ? (
              <pre className="h-full w-full overflow-hidden px-3 py-2.5 text-[9.5px] leading-[1.5] whitespace-pre-wrap text-rk-faint">
                {preview.text}
              </pre>
            ) : (
              // CE QUI NE PEUT PAS ETRE MONTRE EST DIT. La pastille de type
              // reste le repli - c'est elle que V7 remplace par un dessin
              // decoratif, et le dessin ne saurait pas dire « introuvable ».
              <div className="flex flex-col items-center gap-1.5 px-2">
                <span className="border border-rk-mute px-2 py-1 text-[9.5px] text-rk-faint uppercase">
                  {asset.kind || "fichier"}
                </span>
                {(preview.missing || preview.reason) && (
                  <span className="text-center text-[10px] leading-snug text-rk-accent-txt">
                    {preview.missing ? "fichier introuvable" : preview.reason}
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="rk-feuillet-ext">
            <span className="min-w-0 truncate">{asset.kind || "fichier"}</span>
            <span className="flex-none">{formatRelative(asset.mtime)}</span>
          </div>
        </div>
        {/* LE NOM SOUS LE FEUILLET, sur une seule ligne. La maquette le pose
            a 9 px ; il monte ici a 11,5 px parce que c'est le seul endroit
            ou le document se NOMME - le reste de la vignette ne porte qu'un
            type et une date, et un nom illisible rendrait la grille muette. */}
        {/* PORTE NOMMEE (lot 4c) : le nom a son propre `data-testid`. Sans lui,
            un vecteur qui veut lire « quel document est rendu » lit le
            `textContent` du bouton ENTIER - donc l'apercu du fichier, son type
            et sa date melanges au nom. Une assertion de recherche passerait
            alors sur le CONTENU d'un document quand elle croit juger son nom,
            et `filtrerAssets` filtre sur le nom (assets-vue.mjs). Mesure du
            13/09 : c'est exactement ce que faisait le premier jet du vecteur du
            tiroir, vert pour une raison fausse. */}
        <span
          data-testid="asset-nom"
          className="mt-[7px] block min-w-0 truncate text-[11.5px] text-rk-mid"
        >
          {label}
        </span>
      </button>
    </div>
  );
}
