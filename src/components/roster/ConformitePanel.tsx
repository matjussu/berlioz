// PANNEAU CONFORMITE (pont declare-vs-reel, condition 3). Vue de VERIFICATION,
// distincte des Reglages qui EDITENT : ici on ne touche a rien, on MONTRE l'etat
// declare face au reel, dimension par dimension.
//
// L'honnetete est le socle, le poli la sert sans jamais la masquer :
//  1. Les QUATRE verdicts sont visuellement distincts par FORME + couleur +
//     libelle (a11y : jamais la couleur seule). Le gris "non mesure" (anneau
//     creux) ne peut pas passer pour le vert "match" (point plein) ; le rouge
//     "divergence" reste franc, jamais adouci.
//  2. La reconciliation est une MESURE A UN INSTANT, pas un flux : on horodate,
//     on ne rafraichit jamais en silence, seul le bouton re-mesure.
//  3. Tout le passage verdict -> rendu passe par UNE fonction, `verdictVisual`,
//     deny-by-default : une valeur inattendue tombe du cote honnete (non-mesure),
//     jamais du cote rassurant (match). C'est le seam de falsification : forcer
//     cette fonction a "match" doit faire apparaitre une divergence en vert et
//     donc faire ROUGIR le vecteur UI (cf docs/CONCEPTION section 5).

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  agentHost,
  type AgentStatus,
  type ObservedState,
  type Reconciliation,
  type DimensionVerdict,
  type Verdict,
  type Dimension,
  type Volet,
  type VerdictDetail,
} from "@/lib/agentHost";
import { formatRelative } from "@/lib/format";
import { STATUS } from "@/lib/status-agent.mjs";
import { NonMesure } from "./NonMesure";
import { uiSabotaged } from "@/lib/uiSabotage";

// Libelles francais des cinq dimensions, dans l'ORDRE du moteur. Table de NOMS
// uniquement : elle ne cree jamais de ligne, elle nomme celles que le moteur
// renvoie.
const LIBELLES_DIMENSION: Record<Dimension, string> = {
  modele: "Modèle",
  effort: "Effort",
  mcp: "MCP",
  outils: "Outils",
  "skills-plugins": "Skills / Plugins",
};

// ------------------------------------------------------------------ *
// SEAM UNIQUE verdict -> rendu. Toute couleur, forme, libelle et surface
// coloree d'un verdict sort d'ici, et de nulle part ailleurs. Deny-by-default :
// `non-mesure` ET toute valeur inconnue rendent l'anneau creux gris - jamais un
// point vert plein. C'est ce qui rend le rendu FALSIFIABLE : forcer cette
// fonction vers "match" doit peindre une vraie divergence en vert.
// ------------------------------------------------------------------ *
interface VerdictVisual {
  label: string;
  textClass: string;
  glyph: ReactNode;
  // Surface d'un bloc de detail porte par ce verdict (franc pour la divergence).
  blocClass: string;
  // Couleur d'un fautif nomme (MCP en trop, outil hors surface...).
  nomClass: string;
}

export function verdictVisual(verdict: Verdict): VerdictVisual {
  // SEAM DE FALSIFICATION (verify uniquement, INERTE en prod). Une garantie de
  // rendu doit prouver qu'elle sait mentir : le levier `pont-ui-tout-vert` force
  // TOUT verdict a "match", ce qui peint une vraie divergence en vert -> le
  // vecteur verify (verify/pont-visibilite-ui.verif.mjs) DOIT alors rougir.
  // Actif seulement si le harnais a pose la cle localStorage ; jamais en prod.
  if (uiSabotaged("pont-ui-tout-vert")) verdict = "match";
  switch (verdict) {
    case "match":
      return {
        label: "match",
        textClass: "text-rk-ok",
        glyph: <span className="size-[10px] flex-none bg-rk-ok" />,
        blocClass: "border-rk-line border-l-[3px] border-l-rk-ok bg-rk-canvas text-rk-dim",
        nomClass: "text-rk-strong",
      };
    case "divergence":
      // Triangle plein rouge (border-trick, pas d'emoji). Le rouge ne se
      // negocie pas : franc, jamais adouci.
      return {
        label: "divergence",
        textClass: "text-rk-danger",
        glyph: (
          <span className="size-0 flex-none border-b-[11px] border-l-[6px] border-r-[6px] border-b-rk-danger border-l-transparent border-r-transparent" />
        ),
        blocClass: "border-rk-line border-l-[3px] border-l-rk-danger bg-rk-danger-bg text-rk-strong",
        nomClass: "text-rk-danger",
      };
    case "defaut":
      // Losange bleu-gris : le reel EST mesure, mais rien de declare a comparer.
      // Ni match aveugle, ni rouge - une categorie a part.
      return {
        label: "défaut",
        textClass: "text-rk-neutral",
        glyph: <span className="size-[9px] flex-none rotate-45 bg-rk-neutral" />,
        blocClass: "border-rk-line border-l-[3px] border-l-rk-neutral bg-rk-neutral-bg text-rk-mid",
        nomClass: "text-rk-strong",
      };
    case "non-mesure":
    default:
      // Carre HACHURE gris. Le creux hachure est le message : pas de reel a
      // comparer. Volontairement a l'oppose du carre plein, et volontairement
      // la MEME texture que le non-mesure du reste de l'application
      // (`.rk-nm-creux`, cf. NonMesure) : le non-mesure est un element du
      // systeme, pas un cas particulier de cet ecran. Toute valeur hors des
      // quatre etats connus atterrit ici (deny-by-default), jamais en match.
      return {
        label: "non mesuré",
        textClass: "text-rk-nm",
        glyph: <span className="rk-nm-creux size-[11px] flex-none p-0" />,
        blocClass: "border-rk-line border-l-[3px] border-l-rk-nm bg-rk-canvas text-rk-dim",
        nomClass: "text-rk-strong",
      };
  }
}

// ------------------------------------------------------------------ *
// Narrowing defensif des champs `declare`/`reel` (typés `unknown` au contrat :
// c'est le moteur qui les remplit, l'UI ne suppose jamais leur forme). On tire
// un resume court et SCANNABLE ; le detail complet vit dans la zone depliable,
// verbatim du moteur. Quand on ne sait pas narrower, on ne fabrique pas : on
// rend "—" plutot qu'une valeur inventee.
// ------------------------------------------------------------------ *
function nomDe(x: unknown): string | null {
  if (typeof x === "string") return x.trim() || null;
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    for (const k of ["name", "nom", "alias", "id", "label"]) {
      const v = o[k];
      if (typeof v === "string" && v) return v;
    }
  }
  return null;
}

function resumeGenerique(v: unknown): string | null {
  if (v == null) return null;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "oui" : "non";
  if (Array.isArray(v)) {
    if (v.length === 0) return "aucun";
    const noms = v.map(nomDe).filter((n): n is string => n != null);
    return noms.length ? noms.join(", ") : String(v.length);
  }
  return nomDe(v);
}

function compte(n: number, singulier: string, pluriel = `${singulier}s`): string {
  return `${n} ${n <= 1 ? singulier : pluriel}`;
}

// modele reel = { keys, primary } ; effort reel = { level }. outils/skills-plugins
// sont des ENSEMBLES : on en donne le DECOMPTE (une liste de 28 noms n'est pas un
// resume). Ailleurs : generique. Ces dimensions ne tombent JAMAIS a null quand le
// verdict est mesure - le decompte existe toujours (0 inclus).
function resumeReel(dim: Dimension, reel: unknown): string | null {
  if (reel == null) return null;
  if (dim === "modele" && typeof reel === "object" && !Array.isArray(reel)) {
    const o = reel as { keys?: unknown; primary?: unknown };
    if (typeof o.primary === "string" && o.primary) return o.primary;
    if (Array.isArray(o.keys)) {
      const ks = o.keys.filter((k): k is string => typeof k === "string");
      if (ks.length) return ks.join(" + ");
    }
    return null;
  }
  if (dim === "effort" && typeof reel === "object" && !Array.isArray(reel)) {
    const o = reel as { level?: unknown };
    return typeof o.level === "string" ? o.level : null;
  }
  if (dim === "outils" && Array.isArray(reel)) return compte(reel.length, "outil");
  if (dim === "skills-plugins" && typeof reel === "object" && !Array.isArray(reel)) {
    const o = reel as { skills?: unknown; plugins?: unknown };
    const ns = Array.isArray(o.skills) ? o.skills.length : 0;
    const np = Array.isArray(o.plugins) ? o.plugins.length : 0;
    return `${compte(ns, "skill")}, ${compte(np, "plugin")}`;
  }
  return resumeGenerique(reel);
}

// Cote declare : outils = liste (courte) d'allowed_tools ; skills-plugins =
// { skills, plugins } -> decompte, pour ne pas afficher "—" sur un ensemble vide
// mais bien "0 skill, 0 plugin" (un vide MESURE, pas une absence de mesure).
function resumeDeclare(dim: Dimension, declare: unknown): string | null {
  if (dim === "skills-plugins" && declare && typeof declare === "object" && !Array.isArray(declare)) {
    const o = declare as { skills?: unknown; plugins?: unknown };
    const ns = Array.isArray(o.skills) ? o.skills.length : 0;
    const np = Array.isArray(o.plugins) ? o.plugins.length : 0;
    return `${compte(ns, "skill")}, ${compte(np, "plugin")}`;
  }
  return resumeGenerique(declare);
}

function detailTexte(detail: VerdictDetail | undefined): string | null {
  return typeof detail === "string" ? detail.trim() || null : null;
}

function detailItems(
  detail: VerdictDetail | undefined,
): { mcp?: string; probleme: string }[] | null {
  return Array.isArray(detail) && detail.length ? detail : null;
}

// Une dimension a-t-elle de quoi remplir un panneau deplie ?
function aUnPanneau(d: DimensionVerdict): boolean {
  if (d.volets) return true;
  if (detailItems(d.detail)) return true;
  if (d.verdict === "divergence" && detailTexte(d.detail)) return true;
  return false;
}

// Une divergence ne demande jamais un clic pour exister : elle s'ouvre seule,
// le fautif est a l'ecran sans interaction.
function autoOuvert(d: DimensionVerdict): boolean {
  if (d.verdict === "divergence") return true;
  if (d.volets) {
    return (
      d.volets.declare_mort.verdict === "divergence" ||
      d.volets.surface_non_declaree.verdict === "divergence"
    );
  }
  return false;
}

function Mono({ children }: { children: ReactNode }) {
  return <span className=" text-[11.5px] text-rk-strong">{children}</span>;
}

// Resume d'une ligne : declare X · reel Y quand les deux se narrowent ; sinon la
// RAISON honnete (pourquoi il n'y a pas de reel, ou pas de declaration). Pour
// MCP, le resume vient des DEUX volets - le coeur de l'honnetete D3.
function sommaireDimension(d: DimensionVerdict): ReactNode {
  if (d.dimension === "mcp" && d.volets) {
    const dm = verdictVisual(d.volets.declare_mort.verdict).label;
    const su = verdictVisual(d.volets.surface_non_declaree.verdict).label;
    return (
      <span className="text-rk-mid">
        déclaré mort <span className="text-rk-dim">{dm}</span>
        <span className="text-rk-faint"> · </span>
        surface <span className="text-rk-dim">{su}</span>
      </span>
    );
  }

  const raison = detailTexte(d.detail);

  if (d.verdict === "non-mesure") {
    return <span className="text-rk-faint">{raison ?? "pas de réel mesuré"}</span>;
  }
  if (d.verdict === "defaut") {
    return <span className="text-rk-mid">{raison ?? "aucune déclaration à comparer"}</span>;
  }

  // On n'atteint ce point QUE pour match / divergence : le reel EST mesure. Si
  // le narrowing ne sait pas le resumer, on rend "—" (present, non resumable),
  // JAMAIS "non mesuré" - ce serait mentir sur une donnee bien mesuree.
  const decl = resumeDeclare(d.dimension, d.declare);
  const reel = resumeReel(d.dimension, d.reel);
  return (
    <span className="text-rk-mid">
      déclaré {decl ? <Mono>{decl}</Mono> : <NonMesure quoi="Déclaré" />}
      <span className="text-rk-faint"> · </span>
      réel {reel ? <Mono>{reel}</Mono> : <NonMesure quoi="Réel" />}
    </span>
  );
}

// Liste de fautifs nommes. La couleur du nom sort du seam (nomClass) : sous le
// levier "tout-vert", elle vire au neutre, comme le reste - rien ne fuit.
function ListeFautifs({
  items,
  nomClass,
}: {
  items: { mcp?: string; probleme: string }[];
  nomClass: string;
}) {
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2">
          <span className="flex-none text-rk-faint">-</span>
          <span className="min-w-0">
            {it.mcp && <span className={` text-[11.5px] ${nomClass}`}>{it.mcp} </span>}
            <span>{it.probleme}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// Sous-ligne d'un volet D3. Son chip (forme + couleur + libelle) et la couleur
// de ses fautifs sortent du seam.
function VoletLigne({ label, volet }: { label: string; volet: Volet }) {
  const v = verdictVisual(volet.verdict);
  const items = detailItems(volet.detail);
  const texte = detailTexte(volet.detail);
  return (
    <div className="flex items-start gap-3 border-t border-rk-line py-[9px] first:border-t-0">
      <span className="w-[100px] flex-none pt-px text-[11.5px] text-rk-faint">{label}</span>
      <span
        className={`inline-flex w-[112px] flex-none items-center gap-[7px] pt-px text-[12px] ${v.textClass}`}
      >
        {v.glyph}
        {v.label}
      </span>
      <span className="min-w-0 flex-1 text-[12px] text-rk-dim">
        {items ? <ListeFautifs items={items} nomClass={v.nomClass} /> : (texte ?? <NonMesure quoi="Détail" />)}
      </span>
    </div>
  );
}

// Contenu deplie d'une dimension : les volets pour MCP, sinon le detail moteur
// (liste de fautifs, ou phrase verbatim dans un bloc dont la surface sort du
// seam - franc rouge pour une divergence).
function ContenuDetail({ d }: { d: DimensionVerdict }) {
  if (d.dimension === "mcp" && d.volets) {
    return (
      <div className="mt-1 border border-rk-line bg-rk-canvas px-3">
        <VoletLigne label="déclaré mort" volet={d.volets.declare_mort} />
        <VoletLigne label="surface" volet={d.volets.surface_non_declaree} />
      </div>
    );
  }

  const v = verdictVisual(d.verdict);
  const items = detailItems(d.detail);
  if (items) {
    return (
      <div className={`mt-1 border px-3.5 py-2.5 text-[12px] ${v.blocClass}`}>
        <ListeFautifs items={items} nomClass={v.nomClass} />
      </div>
    );
  }

  const texte = detailTexte(d.detail);
  if (texte) {
    return (
      <div
        className={`mt-1 border px-3.5 py-2.5 text-[12px] leading-relaxed ${v.blocClass}`}
      >
        {texte}
      </div>
    );
  }
  return null;
}

// Une ligne = une dimension. Chevron CSS (pas d'emoji) qui pivote a l'ouverture ;
// l'expansion anime grid-template-rows 0fr -> 1fr (composited, 60fps).
function DimensionRow({ d }: { d: DimensionVerdict }) {
  const expandable = aUnPanneau(d);
  const [ouvert, setOuvert] = useState(() => autoOuvert(d));
  const v = verdictVisual(d.verdict);
  const libelle = LIBELLES_DIMENSION[d.dimension] ?? d.dimension;

  const basculer = () => setOuvert((o) => !o);

  return (
    <div className="border-b border-rk-line last:border-b-0">
      <div
        className={`flex items-center gap-3 px-[18px] py-[11px] transition-colors ${
          expandable ? "cursor-pointer hover:bg-rk-sel" : ""
        }`}
        role={expandable ? "button" : undefined}
        tabIndex={expandable ? 0 : undefined}
        aria-expanded={expandable ? ouvert : undefined}
        onClick={expandable ? basculer : undefined}
        onKeyDown={
          expandable
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  basculer();
                }
              }
            : undefined
        }
      >
        <span className="w-[128px] flex-none text-[11px] font-semibold uppercase tracking-[0.04em] text-rk-dim">
          {libelle}
        </span>
        <span
          className={`inline-flex w-[112px] flex-none items-center gap-[7px] text-[12px] ${v.textClass}`}
        >
          {v.glyph}
          {v.label}
        </span>
        <span className="min-w-0 flex-1 text-[12.5px]">{sommaireDimension(d)}</span>
        {d.needsRemesure && (
          <span className="inline-flex flex-none items-center gap-1.5 text-[11px] text-rk-accent-txt">
            <span className="rk-pulse size-1.5 bg-rk-accent" />
            connexion en cours
          </span>
        )}
        {expandable && (
          <span
            className="flex-none transition-transform duration-200"
            style={{ transform: ouvert ? "rotate(90deg)" : "rotate(0deg)" }}
            aria-hidden
          >
            <span className="block size-0 border-y-[4px] border-l-[5px] border-y-transparent border-l-rk-faint" />
          </span>
        )}
      </div>

      {expandable && (
        <div
          className="grid transition-[grid-template-rows] duration-[260ms] ease-[cubic-bezier(.22,.61,.36,1)]"
          style={{ gridTemplateRows: ouvert ? "1fr" : "0fr" }}
        >
          <div className="overflow-hidden">
            <div
              className={`px-[18px] pb-3 transition-opacity duration-200 ${
                ouvert ? "opacity-100" : "opacity-0"
              }`}
            >
              <ContenuDetail d={d} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// Chargement honnete : un spinner, jamais une roue infinie (l'echec s'affiche).
function EtatChargement() {
  return (
    <div className="rk-fade flex flex-col items-center justify-center px-10 py-16 text-center">
      <span className="rk-blink mb-5 inline-block size-[10px] bg-rk-rule" />
      <div className="text-[12px] font-bold tracking-[0.16em] uppercase text-rk-bright">Réconciliation en cours…</div>
      <div className="mt-1.5 text-[12px] text-rk-faint">Mesure du déclaré face au réel.</div>
    </div>
  );
}

// Echec du moteur : sa phrase, mot pour mot. Jamais paraphrasee, jamais avalee.
function EtatErreur({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rk-fade flex flex-col items-center justify-center px-10 py-14 text-center">
      <span className="mb-4 flex size-[20px] items-center justify-center bg-rk-accent text-[12px] font-bold text-rk-accent-fg">
        !
      </span>
      <div className="text-[12px] font-bold tracking-[0.16em] uppercase text-rk-bright">La réconciliation a échoué</div>
      {/* Phrase du moteur, mot pour mot : zone de prose longue, donc colonne
          bloquee et interligne compense. */}
      <div className="rk-prose mt-2 text-left">{message}</div>
      <button
        type="button"
        onClick={onRetry}
        className="rk-btn mt-4"
      >
        Réessayer
      </button>
    </div>
  );
}

export function ConformitePanel({
  agent,
  observed,
  onClose,
}: {
  agent: AgentStatus;
  observed: ObservedState | undefined;
  onClose: () => void;
}) {
  const [recon, setRecon] = useState<Reconciliation | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  // Horodatage de la MESURE : stampe quand la reponse arrive (fallback : la
  // derniere mesure d'outillage connue). Jamais presente comme "la verite
  // courante permanente".
  const [mesureAt, setMesureAt] = useState<string | null>(observed?.tooling?.measured_at ?? null);
  // Horloge de l'age affiche. Ne RE-MESURE rien (pas d'auto-refresh silencieux) :
  // elle fait juste vieillir honnetement le "mesuré il y a X" plutot que de le
  // figer sur un "à l'instant" trompeur.
  const [maintenant, setMaintenant] = useState(() => Date.now());
  // Jeton monotone : ignore toute reponse d'une mesure supplantee par une plus
  // recente (ou par un demontage). Version robuste du garde `vivant`.
  const jetonRef = useRef(0);
  const monteRef = useRef(true);

  const reconcilier = useCallback(() => {
    const jeton = ++jetonRef.current;
    setChargement(true);
    setErreur(null);
    agentHost
      .request<Reconciliation>("agent.reconcilier", { agent: agent.slug })
      .then((r) => {
        if (!monteRef.current || jeton !== jetonRef.current) return;
        setRecon(r);
        setMesureAt(new Date().toISOString());
        setMaintenant(Date.now());
        setChargement(false);
      })
      .catch((e) => {
        if (!monteRef.current || jeton !== jetonRef.current) return;
        setErreur(String((e as Error)?.message ?? e));
        setChargement(false);
      });
  }, [agent.slug]);

  useEffect(() => {
    monteRef.current = true;
    reconcilier();
    return () => {
      monteRef.current = false;
    };
  }, [reconcilier]);

  // Fermeture au clavier (Echap), symetrique du clic sur le fond.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Horloge de l'age uniquement (30 s) : aucun appel moteur.
  useEffect(() => {
    const id = window.setInterval(() => setMaintenant(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const arrete = agent.status === STATUS.STOPPED;

  let corps: ReactNode;
  if (erreur) {
    corps = <EtatErreur message={erreur} onRetry={reconcilier} />;
  } else if (recon) {
    // On garde le dernier resultat visible pendant une re-mesure (le spinner du
    // bouton signale l'activite) : pas d'ecran blanc a chaque reconciliation.
    corps = (
      <div className="rk-fade">
        {recon.dimensions.map((d) => (
          <DimensionRow key={`${d.dimension}:${d.verdict}`} d={d} />
        ))}
      </div>
    );
  } else {
    corps = <EtatChargement />;
  }

  return (
    <div data-surface="conformite"
      className="rk-fade fixed inset-0 z-50 flex items-center justify-center bg-rk-voile p-8"
      onClick={onClose}
    >
      <div
        className="rk-scale-in flex max-h-full w-[620px] flex-col overflow-hidden border border-rk-line-soft bg-rk-panel"
        style={{ "--agent": agent.color } as CSSProperties}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Conformité de ${agent.name}`}
      >
        {/* En-tete : identite de l'agent, horodatage de mesure, re-mesure, fermer. */}
        <div className="flex flex-none items-center justify-between gap-4 border-b border-rk-line bg-rk-header px-[18px] py-[14px]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="h-4 w-[3px] flex-none"
              style={{ background: agent.color }}
            />
            <span className="truncate text-[12px] font-bold tracking-[0.18em] uppercase text-rk-bright">
              Conformité de {agent.name}
            </span>
            <span className="flex-none text-[12px] text-rk-faint">déclaré vs réel</span>
          </div>
          <div className="flex flex-none items-center gap-3">
            {mesureAt && !chargement && !erreur && (
              <span className="text-[11px] text-rk-ghost">
                mesuré {formatRelative(mesureAt, maintenant)}
              </span>
            )}
            <button
              type="button"
              onClick={reconcilier}
              disabled={chargement}
              className="inline-flex items-center gap-2 border border-rk-line-soft bg-rk-chip px-[11px] py-[5px] text-[12px] text-rk-mid transition-all duration-150 hover:text-rk-bright active:scale-[0.98] disabled:cursor-not-allowed disabled:text-rk-mute"
            >
              {chargement && (
                <span className="rk-spin size-3 border-[1.5px] border-rk-line-soft border-t-rk-accent" />
              )}
              Réconcilier
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="flex size-6 items-center justify-center border border-rk-line-soft text-[13px] text-rk-dim transition-colors hover:text-rk-bright"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Agent arrete : pas de session, donc pas de reel. On le DIT, on ne
            fabrique pas un ecran vide - le declare reste lisible en dessous. */}
        {arrete && (
          <div className="flex flex-none items-center gap-2.5 border-b border-rk-line bg-rk-warn-bg px-[18px] py-2.5">
            <span className="size-1.5 flex-none bg-rk-mute" />
            <span className="text-[12px] text-rk-dim">
              Agent arrêté - pas de session, dimensions non mesurées. Le déclaré reste lisible.
            </span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">{corps}</div>

        <div className="flex-none border-t border-rk-line bg-rk-header px-[18px] py-3 text-[11.5px] leading-relaxed text-rk-faint">
          Mesure à un instant, pas un flux. Réconcilier pour re-mesurer. Le modèle et l'effort se
          révèlent au tour et au tool-call.
        </div>
      </div>
    </div>
  );
}
