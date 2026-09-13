// LE TIROIR FICHIERS - option B « planche » (conception §3, lot 4c).
//
// LA RECHERCHE VIT ICI, ET NULLE PART AILLEURS (arbitrage Matteo du 13/09). La
// fiche projet garde un APERCU non filtrable et une porte « Tout voir · N » ;
// taper ne se fait que dans ce tiroir. L'alternative - une recherche des deux
// cotes - a ete ecartee : deux champs sur la meme donnee posent tout de suite la
// question de savoir lequel commande l'autre, et la reponse honnete est qu'aucun
// ne le fait, ce qui donne deux listes qui se contredisent a l'ecran.
//
// LEVIER `assets-recherche-double` : ce n'est PAS ce composant qui le porte,
// c'est la fiche (ProjectDashboard). Un levier doit vivre la ou le defaut se
// commettrait, et le defaut ici serait de REMETTRE un champ dans la fiche.
//
// POURQUOI IL NE SE MONTE QU'A L'OUVERTURE. `AssetCard` demande son apercu au
// moteur a chaque montage (`project.asset.preview`, useEffect). Garder la grille
// montee en permanence ferait donc un appel par document a chaque ouverture de
// projet - 84 sur le dossier de la maquette - pour un tiroir que personne n'a
// ouvert. Deux effets de bord evites par la meme decision : les `data-testid`
// des vignettes n'existent pas en double pendant que la fiche est lue, et un
// `aria-hidden` sur un panneau plein d'elements focalisables n'existe jamais.
//
// CE QUE CETTE DECISION COUTE, NOMME PLUTOT QUE TU : l'animation de SORTIE. Le
// tiroir entre en glissant et disparait net. V7 anime les deux sens
// (`transform .3s`) parce que sa planche est un noeud statique sans donnees.
//
// LES VIGNETTES SONT CELLES DE LA FICHE, le meme `AssetCard`. Une seconde
// vignette « pour le tiroir » aurait diverge de la premiere, et c'est le nom du
// fichier qui les aurait departagees le jour ou l'une aurait cesse de le rendre
// comme l'autre.

import { useEffect, useMemo, useRef, useState } from "react";
import type { AssetEntry } from "@/lib/agentHost";
import {
  filtrerAssets,
  listerAssets,
  compterFamilles,
  resumerAssets,
  formatOctets,
} from "@/lib/assets-vue.mjs";
import type { LeviersAssets } from "@/lib/assets-vue.mjs";
import { AssetCard } from "./AssetCard";

const CHAMP_TIROIR =
  "min-w-0 flex-1 border-0 bg-rk-field px-[18px] py-[14px] text-[13px] text-rk-bright outline-none focus:bg-rk-bg";

export function TiroirFichiers({
  ouvert,
  onFermer,
  projectSlug,
  assets,
  scanTronque,
  leviers,
  onOpen,
}: {
  ouvert: boolean;
  onFermer: () => void;
  projectSlug: string;
  assets: AssetEntry[];
  /** La borne du scan a ete atteinte : le dossier contient PLUS que cette
   *  liste, et un plafond se dit (scan.mjs l.81-83). */
  scanTronque: boolean;
  leviers: LeviersAssets;
  onOpen: (asset: AssetEntry) => void;
}) {
  // L'UNIQUE etat de requete du produit pour cette donnee.
  const [requete, setRequete] = useState("");
  const champ = useRef<HTMLInputElement | null>(null);

  // LE FOCUS VA AU CHAMP A L'OUVERTURE. C'est ce qui fait qu'un tiroir ouvert au
  // clavier (Ctrl+K) est immediatement utilisable au clavier : sans lui, le
  // raccourci ouvrirait une surface qu'il faudrait ensuite atteindre a la
  // souris. La maquette le fait apres 300 ms, le temps de son glissement ; ici
  // le champ existe des le montage, il n'y a rien a attendre.
  useEffect(() => {
    if (ouvert) champ.current?.focus();
  }, [ouvert]);

  // Une recherche ne survit pas a la fermeture : rouvrir le tiroir montre le
  // dossier, pas le souvenir de ce qu'on cherchait la derniere fois.
  useEffect(() => {
    if (!ouvert) setRequete("");
  }, [ouvert]);

  const requeteNormalisee = requete.trim();
  const visibles = useMemo(
    () => listerAssets(filtrerAssets(assets, requete, leviers), leviers),
    [assets, requete, leviers],
  );
  // LE RESUME PORTE LE DOSSIER, PAS LA REQUETE : « 84 · 212 Mo » ne bouge pas
  // quand on tape. Ce que la frappe cache est dit separement, juste apres.
  const resume = useMemo(() => resumerAssets(assets), [assets]);
  const familles = useMemo(() => compterFamilles(assets, leviers), [assets, leviers]);

  if (!ouvert) return null;

  return (
    <aside
      data-surface="tiroir-fichiers"
      className="rk-fdrawer"
      role="dialog"
      aria-label="Fichiers du projet"
    >
      <div className="rk-fd-head">
        <span className="font-display text-[16px] leading-none text-rk-strong">FICHIERS</span>
        <span data-testid="tiroir-resume" className="text-[11px] text-rk-ghost tabular-nums">
          {resume.nombre} · {formatOctets(resume.octets)}
          {/* UN PLAFOND SE DIT. Sans cette mention, « 84 · 212 Mo » se lirait
              comme le dossier entier alors que le scan s'est arrete a sa borne
              (MAX_FICHIERS, scan.mjs l.84). Le moteur n'a aucun autre total a
              opposer a celui-ci : `counts.assets` est derive de cette meme
              liste (aggregate.mjs l.881). */}
          {scanTronque ? " · tronqué" : ""}
          {requeteNormalisee ? ` · ${visibles.length} affiché(s)` : ""}
        </span>
        <button
          type="button"
          onClick={onFermer}
          aria-label="Fermer les fichiers du projet"
          className="rk-btn-3 ml-auto flex-none"
        >
          Fermer
        </button>
      </div>

      <div className="rk-fd-search">
        <input
          ref={champ}
          type="search"
          data-testid="tiroir-recherche"
          className={CHAMP_TIROIR}
          value={requete}
          placeholder="Rechercher un fichier"
          aria-label="Rechercher un fichier par nom"
          onChange={(e) => setRequete(e.target.value)}
        />
        {/* LE RACCOURCI EST ECRIT, parce qu'un raccourci que rien n'annonce
            n'existe que pour qui l'a code. La porte visible reste « Tout voir »
            sur la fiche : ceci accelere, il ne remplace pas (invariant §2). */}
        <span className="rk-fd-raccourci">Ctrl K</span>
      </div>

      <div className="rk-fd-grille">
        {visibles.length === 0 ? (
          <p className="rk-fd-vide">
            {requeteNormalisee
              ? `Aucun fichier dont le nom contient « ${requeteNormalisee} ».`
              : "Aucun fichier dans ce dossier."}
          </p>
        ) : (
          visibles.map((a: AssetEntry) => (
            <AssetCard key={a.path} projectSlug={projectSlug} asset={a} onOpen={onOpen} />
          ))
        )}
      </div>

      {/* LE PIED : le compte par famille, REEL. Il porte le dossier entier et ne
          suit pas la frappe - c'est une carte du dossier, pas un resultat de
          recherche. Les familles a zero ne s'affichent pas (assets-vue.mjs). */}
      <div className="rk-fd-pied" data-testid="tiroir-familles">
        {familles.familles.map((f) => (
          <span key={f.cle}>
            {f.n} {f.titre}
          </span>
        ))}
      </div>
    </aside>
  );
}
