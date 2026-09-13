// Vignette d'asset. "Un asset doit se VOIR, pas se lire" : l'apercu est le
// CONTENU REEL du fichier (octets pour une image, texte pour un md), lu via
// project.asset.preview - liste blanche cote moteur (ce que le scan surface).
//
// Depuis le chantier reflet-du-dossier (27/08), l'asset est un DOCUMENT DU
// DOSSIER reference en place : son libelle est son nom de fichier, sa date est
// sa derniere modification, il n'a plus d'agent ni de provenance.
//
// DEUX GESTES DISTINCTS depuis l'ordre 2026-09-10-1435, et c'est le point : le
// clic pleine-carte OUVRE DANS BERLIOZ (apercu leger, tous types), un BOUTON
// DEDIE ouvre dans l'application du systeme. Avant, un seul clic faisait l'un ou
// l'autre selon le type - on ne pouvait donc pas choisir, et rien ne disait
// lequel des deux allait se produire.
//
// Ce qui ne peut pas etre montre est DIT, jamais remplace par un joli faux :
// fichier disparu -> "introuvable" ; image trop lourde -> on l'annonce ;
// type sans apercu -> pastille de type ; ouverture qui echoue -> on le DIT
// (cf. lib/ouverture-asset.mjs : l'echec muet est le defaut qu'on repare).

import { useEffect, useState } from "react";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { nomAsset } from "@/lib/assets-vue.mjs";
import { ouvrirAsset } from "@/lib/ouverture-asset.mjs";
import type { ReponseOuverture } from "@/lib/ouverture-asset.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";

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
  // Message d'echec d'ouverture. null = rien a dire (jamais "rien ne s'est passe").
  const [echecOuverture, setEchecOuverture] = useState<string | null>(null);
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

  // OUVRIR DANS L'APPLICATION DU SYSTEME. La decision est prise par
  // lib/ouverture-asset.mjs (module pur, mesure sous node) ; ici on ne fait que
  // lui fournir son acces au moteur et AFFICHER ce qu'il rend.
  //
  // En mode NAVIGATEUR, le moteur repond quand meme : il ouvrira le fichier sur
  // le poste ou il tourne. Ce qui reste vrai partout, c'est que l'echec se DIT -
  // c'est le defaut d'origine, un `catch {}` vide qui rendait deux pannes
  // simultanees indistinguables d'un succes.
  const ouvrirDansSysteme = async () => {
    setEchecOuverture(null);
    const r = await ouvrirAsset(
      {
        // C'EST LE MOTEUR QUI OUVRE depuis le 10/09 : plus aucun appel a
        // `openPath` ici. Le scope du plugin Tauri refusait les chemins UNC de
        // WSL, et il ne sait pas exprimer « les racines de projets ».
        demanderOuverture: () =>
          agentHost.request<ReponseOuverture>("project.asset.open", {
            slug: projectSlug,
            path: asset.path,
          }),
      },
      { echecSilencieux: uiSabotaged("open-echec-silencieux") },
    );
    if (!r.ouvert) setEchecOuverture(r.message);
  };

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

      {/* Le geste "application du systeme" est un BOUTON A LUI, pas un clic
          pleine-carte ambigu : deux destinations differentes demandent deux
          cibles differentes. Un asset disparu n'est pas ouvrable. */}
      <div className="flex flex-none items-center justify-end border-t border-rk-line px-2 py-1.5">
        <button
          type="button"
          data-testid="asset-ouvrir-systeme"
          onClick={ouvrirDansSysteme}
          disabled={asset.missing === true}
          title={`Ouvrir ${label} dans l'application du systeme`}
          className="rk-btn-3 text-[11px] disabled:opacity-40"
        >
          {/* Le libelle nomme la DESTINATION, pas le geste. « Ouvrir » seul
              serait ambigu : le corps de la carte ouvre aussi, mais dans
              Berlioz - et c'est exactement l'ambiguite que ce lot retire. */}
          Ouvrir dans l'app
        </button>
      </div>

      {/* UN ECHEC D'OUVERTURE SE DIT. C'est tout le sujet de l'ordre : avant, un
          catch vide rendait cette panne indistinguable d'un succes. */}
      {echecOuverture && (
        <p
          data-testid="asset-ouverture-echec"
          className="flex-none border-t border-rk-accent bg-rk-field px-3 py-1.5 text-[10.5px] leading-snug text-rk-accent-txt"
        >
          {echecOuverture}
        </p>
      )}
    </div>
  );
}
