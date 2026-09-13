// APERCU LEGER PLEIN-ECRAN, tous les types SAUF md (ordre 2026-09-10-1435).
//
// POURQUOI UNE VUE A PART, ET PAS DocumentView. DocumentView porte l'editeur
// Plate, les commentaires, la surveillance du fichier et le contrat d'ecriture
// (baseHash). Y greffer du binaire aurait mele une surface d'EDITION a une
// surface de LECTURE SEULE, avec le risque exact que l'ordre demandait d'eviter :
// faire regresser le rendu .md, qui marche. Ici, rien ne s'ecrit, rien ne se
// sauvegarde, et aucun hash n'entre - les verbes appeles n'en rendent pas.
//
// CE QUI EST ASSUME. L'apercu Office est LEGER, pas fidele : on montre le TEXTE
// d'un docx/pptx/xlsx, pas sa mise en page (choix Matteo, YAGNI). L'ecran le DIT
// plutot que de laisser croire a un rendu rate.
//
// PDF : on tente d'abord la webview elle-meme (<embed>), qui ne coute rien. Si
// elle ne sait pas rendre le PDF, il n'y a PAS de page blanche muette : le bloc
// porte un message et le bouton d'ouverture native. Mesure a faire en recette
// Windows (WebView2) - tant qu'elle n'est pas faite, la capacite est NON
// ETABLIE et l'ecran est ecrit pour que son absence se voie.
// Regle 11 : aucun emoji ni tiret long dans cette surface.

import { useEffect, useMemo, useState } from "react";
import { agentHost, type AssetEntry } from "@/lib/agentHost";
import { nomAsset } from "@/lib/assets-vue.mjs";
import { ouvrirAsset } from "@/lib/ouverture-asset.mjs";
import type { ReponseOuverture } from "@/lib/ouverture-asset.mjs";
import { uiSabotaged } from "@/lib/uiSabotage";

interface ApercuLeger {
  mode: "texte" | "office" | "none";
  kind?: string;
  size?: number;
  texte?: string;
  parties?: number;
  missing?: boolean;
  reason?: string;
}

interface Octets {
  mode: "octets" | "none";
  kind?: string;
  size?: number;
  mime?: string;
  base64?: string;
  missing?: boolean;
  too_large?: boolean;
  reason?: string;
}

// Ce que la webview sait afficher elle-meme a partir des octets.
const KINDS_OCTETS = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp", "svg"]);
const estImage = (k?: string) => Boolean(k) && k !== "pdf" && KINDS_OCTETS.has(k!);

/** Les octets deviennent une URL blob : une data: URL de plusieurs mega-octets
 *  traverse le DOM en entier a chaque rendu, la blob ne passe qu'une fois. */
function useBlobUrl(o: Octets | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (o?.mode !== "octets" || !o.base64) {
      setUrl(null);
      return;
    }
    const bin = atob(o.base64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const u = URL.createObjectURL(new Blob([buf], { type: o.mime ?? "application/octet-stream" }));
    setUrl(u);
    // Sans cette liberation, chaque ouverture laisse ses octets en memoire
    // jusqu'a la fermeture de l'app.
    return () => URL.revokeObjectURL(u);
  }, [o]);
  return url;
}

export function ApercuView({
  projectSlug,
  asset,
  onBack,
}: {
  projectSlug: string;
  asset: AssetEntry;
  onBack: () => void;
}) {
  const [apercu, setApercu] = useState<ApercuLeger | null>(null);
  const [octets, setOctets] = useState<Octets | null>(null);
  const [echecOuverture, setEchecOuverture] = useState<string | null>(null);
  const label = nomAsset(asset.path);
  const parOctets = useMemo(() => KINDS_OCTETS.has(asset.kind), [asset.kind]);
  const blobUrl = useBlobUrl(octets);

  useEffect(() => {
    let vivant = true;
    setApercu(null);
    setOctets(null);
    if (asset.missing) {
      setApercu({ mode: "none", missing: true });
      return;
    }
    const verbe = parOctets ? "project.asset.bytes" : "project.asset.apercu";
    agentHost
      .request<ApercuLeger & Octets>(verbe, { slug: projectSlug, path: asset.path })
      .then((r) => {
        if (!vivant) return;
        if (parOctets) setOctets(r as Octets);
        else setApercu(r as ApercuLeger);
      })
      .catch((e) => {
        if (!vivant) return;
        const reason = String(e?.message ?? e).slice(0, 160);
        if (parOctets) setOctets({ mode: "none", reason });
        else setApercu({ mode: "none", reason });
      });
    return () => {
      vivant = false;
    };
  }, [projectSlug, asset.path, asset.missing, parOctets]);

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

  const enCours = parOctets ? octets === null : apercu === null;
  const absent = (parOctets ? octets?.missing : apercu?.missing) === true;
  const raison = parOctets ? octets?.reason : apercu?.reason;

  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
      {/* LA MEME BARRE QUE LA VUE DOCUMENT (V7 .dbar), et c'est le point : ces
          deux ecrans s'ouvrent par le meme geste depuis la meme grille, donc
          ils doivent se poser pareil. Deux barres differentes se liraient comme
          deux endroits differents.

          Le geste d'ouverture native reste disponible MEME quand l'apercu
          echoue - c'est justement la qu'il sert le plus. */}
      <div className="rk-dbar">
        <button
          type="button"
          data-testid="retour"
          onClick={onBack}
          className="flex-none gap-2 text-[11px] font-bold tracking-[0.14em] text-rk-dim uppercase transition-colors hover:text-rk-bright"
          aria-label="Revenir au tableau de bord du projet"
        >
          ← Retour
        </button>
        <span className="min-w-0 flex-1 gap-3.5" title={asset.path}>
          <span className="min-w-0 truncate text-[13px] font-medium text-rk-strong">{label}</span>
          <span className="flex-none text-[10px] tracking-[0.12em] text-rk-faint uppercase">
            {asset.kind || "fichier"}
          </span>
        </span>
        <button
          type="button"
          data-testid="apercu-ouvrir-systeme"
          onClick={ouvrirDansSysteme}
          disabled={asset.missing === true}
          className="rk-mode flex-none disabled:opacity-25"
        >
          Ouvrir dans l'application
        </button>
      </div>

      {/* UN ECHEC D'OUVERTURE EST UNE ALERTE : bandeau a liseré ORANGE, parce
          qu'il appelle un geste (reessayer, ou ouvrir autrement). */}
      {echecOuverture && (
        <p data-testid="apercu-ouverture-echec" className="rk-band text-[12px] text-rk-accent-txt">
          {echecOuverture}
        </p>
      )}

      {/* L'apercu Office ne se fait pas passer pour un rendu fidele. Bandeau en
          variante --ro : c'est un ETAT du rendu, pas une alerte, donc liseré a
          l'encre - l'orange reste a ce qui appelle un geste. */}
      {apercu?.mode === "office" && (
        <p
          data-testid="apercu-office-avertissement"
          className="rk-band rk-band--ro text-[11.5px] text-rk-faint"
        >
          Apercu du texte seul, sans la mise en page
          {apercu.parties && apercu.parties > 1 ? ` (${apercu.parties} parties)` : ""}. Ouvrir dans
          l'application pour le document complet.
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        {enCours ? (
          <p className="rk-pulse-slow px-6 py-5 text-[12px] text-rk-ghost">chargement…</p>
        ) : absent ? (
          <p className="px-6 py-5 text-[13px] text-rk-accent-txt">Fichier introuvable.</p>
        ) : octets?.too_large ? (
          <p data-testid="apercu-trop-lourd" className="px-6 py-5 text-[13px] text-rk-faint">
            Fichier trop lourd pour l'apercu ({Math.round((octets.size ?? 0) / (1024 * 1024))} Mo).
            Ouvrir dans l'application.
          </p>
        ) : blobUrl && asset.kind === "pdf" ? (
          // La webview tente de rendre le PDF. Le message SOUS le cadre reste
          // visible : si le cadre est blanc, on sait quoi faire au lieu de
          // conclure que le fichier est vide.
          <div className="flex h-full min-h-0 flex-col">
            <embed data-testid="apercu-pdf" src={blobUrl} type="application/pdf" className="min-h-0 w-full flex-1" />
            <p className="flex-none px-4 py-1.5 text-[11px] text-rk-ghost">
              Cadre vide ? Cette webview ne rend pas les PDF : utiliser Ouvrir dans l'application.
            </p>
          </div>
        ) : blobUrl && estImage(asset.kind) ? (
          <div className="flex h-full items-center justify-center p-4">
            <img data-testid="apercu-image" src={blobUrl} alt={label} className="max-h-full max-w-full object-contain" />
          </div>
        ) : apercu?.mode === "texte" || apercu?.mode === "office" ? (
          <pre
            data-testid="apercu-texte"
            className="overflow-x-auto px-6 py-5 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-rk-bright"
          >
            {apercu.texte}
          </pre>
        ) : (
          // Pas d'apercu possible : on le DIT et on laisse le seul geste utile.
          <p data-testid="apercu-indisponible" className="px-6 py-5 text-[13px] text-rk-faint">
            Aucun apercu pour ce type de fichier{raison ? ` : ${raison}` : ""}. Ouvrir dans
            l'application pour le consulter.
          </p>
        )}
      </div>
    </div>
  );
}
