// L'INTENDANCE - importer ou creer un projet, et REGARDER l'agent le faire.
//
// Ce composant ne fait pas d'import. Il ouvre une operation et il en rend le
// journal. Le travail est fait par un agent (arbitrage Matteo du 26/07 : une
// passerelle codee en dur casse des qu'un projet change de forme, et aucun
// code ne reconnaitra un backlog ecrit a la main dans un format libre).
//
// ------------------------------------------------------------------------
// CE QUE CET ECRAN DOIT DIRE, ET QUI N'EST PAS "CA A MARCHE"
//
// Un import est une operation longue, qui touche de vrais fichiers, et qui
// peut echouer A MOITIE. Un ecran binaire - reussi ou echoue - obligerait a
// aller lire le disque pour savoir ou on en est, c'est-a-dire a faire a la
// main exactement ce qu'on venait d'automatiser. On rend donc les QUATRE
// etats du moteur, et surtout la LISTE de ce qui a ete ecrit.
//
// L'etat est CALCULE par le moteur a partir de son journal, jamais annonce
// par cet ecran. Un ecran qui deciderait lui-meme qu'un import est reussi
// pourrait le dire pendant que le journal porte trois echecs.
//
// POUR VOIR L'AGENT TRAVAILLER, il n'y a pas de surface neuve : l'intendant
// EST un agent, donc c'est la fenetre d'agent qui le montre, avec son fil de
// conversation et sa trace d'outils. C'est la meme surface, deja verifiee.

import { useState } from "react";
import { agentHost, type OperationIntendance } from "@/lib/agentHost";
import { formatClock } from "@/lib/format";

const ETAT_LIBELLE: Record<string, string> = {
  "en-cours": "en cours",
  faite: "faite",
  partielle: "partielle",
  vaine: "sans effet",
};

/** Le journal d'une operation : ce que l'agent a REELLEMENT ecrit. */
export function JournalOperation({ operation }: { operation: OperationIntendance }) {
  const partielle = operation.etat === "partielle";
  return (
    <div data-surface="intendance-operation" className="flex flex-col gap-3">
      <div className="flex items-baseline gap-3">
        <span className="rk-libelle">{operation.genre === "import" ? "Import" : "Création"}</span>
        <span className="truncate text-[12px] text-rk-dim">{operation.cible}</span>
        {/* VERMILLON SUR "PARTIELLE", ET SUR RIEN D'AUTRE. Le vermillon marque
            ce sur quoi l'utilisateur doit agir. Une operation faite n'appelle
            aucun geste ; une operation partielle a laisse de vrais fichiers a
            moitie ranges et demande qu'on aille voir. "En cours" est passif :
            il n'y a rien a faire que d'attendre. */}
        <span
          className={[
            "flex-none px-2 py-0.5 text-[10px] tracking-[0.14em] uppercase",
            partielle ? "bg-rk-accent text-rk-accent-fg" : "rk-libelle-fin",
          ].join(" ")}
        >
          {ETAT_LIBELLE[operation.etat] ?? operation.etat}
        </span>
      </div>

      {partielle && (
        <p className="rk-prose rk-prose-fort">
          L’agent a écrit une partie de ce qu’il devait écrire, puis s’est arrêté. De vrais
          fichiers ont été touchés : la liste ci-dessous dit lesquels, pour que vous n’ayez
          pas à aller le vérifier sur le disque.
        </p>
      )}
      {operation.etat === "vaine" && (
        <p className="rk-prose rk-prose-fort">
          Rien n’a été écrit. Le dossier n’a pas été modifié.
        </p>
      )}
      {operation.raison && (
        <p className="rk-prose">{operation.raison}</p>
      )}

      {/* CE QU'IL A ECRIT, nommement. C'est la moitie de la demande de Matteo :
          on voit l'agent travailler, ET on sait ce qu'il a laisse derriere lui.
          Un compte seul ("3 ecritures") ne permettrait pas de reprendre. */}
      {operation.ecritures.length > 0 ? (
        <ul className="flex flex-col gap-1.5 border-l border-rk-line pl-4">
          {operation.ecritures.map((e, i) => (
            <li key={i} className="flex items-baseline gap-2.5 text-[12px]">
              {/* La FORME porte l'etat, pas la seule couleur : carre plein
                  pour ecrit, carre creux pour refuse. Meme idiome que la
                  trace d'outils du fil de conversation. */}
              <span
                className={[
                  "inline-block size-[7px] flex-none border",
                  e.ok ? "border-rk-dim bg-rk-dim" : "border-rk-accent bg-transparent",
                ].join(" ")}
              />
              <span className="rk-libelle-fin flex-none">{VERBE_COURT[e.verbe] ?? e.verbe}</span>
              <span className="min-w-0 flex-1 truncate text-rk-text">{e.cible}</span>
              {!e.ok && e.detail && (
                <span className="flex-none text-[11.5px] text-rk-accent-txt">{e.detail}</span>
              )}
              <span className="rk-libelle-fin flex-none tabular-nums">{formatClock(e.at)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rk-prose">
          {operation.etat === "en-cours"
            ? "L’agent lit le dossier. Rien n’a encore été écrit."
            : "Aucune écriture."}
        </p>
      )}
    </div>
  );
}

const VERBE_COURT: Record<string, string> = {
  "project.create": "projet",
  "project.chantier": "chantier",
  "project.decision": "décision",
  // project.asset.attach retire (chantier reflet-du-dossier, 27/08) : l'intendant
  // n'attache plus de documents, le dossier est scanne.
  // Marqueur d'une creation d'agent (brique 1) : l'intendant a redige un
  // brouillon de CLAUDE.md (le corps voyage hors journal, event transient).
  "agent.brouillon": "brouillon",
};

export function Intendance({
  operation,
  onOuvrirIntendant,
  onClose,
}: {
  /** L'operation suivie, poussee par le moteur via useRoster. On ne sonde
   *  pas : le moteur emet a chaque ecriture, et un ecran qui sonde a raison
   *  en moyenne. */
  operation: OperationIntendance | null;
  /** Ouvre la fenetre de l'agent : c'est la qu'on le VOIT travailler. */
  onOuvrirIntendant: (slug: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const [geste, setGeste] = useState<"import" | "creation">("import");
  const [source, setSource] = useState("");
  const [nom, setNom] = useState("");
  const [but, setBut] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  // LE SELECTEUR NATIF N'EXISTE PAS EN MODE NAVIGATEUR (vite dev, vecteurs).
  //
  // On le DETECTE au lieu de le supposer, et on offre alors la saisie. Ce
  // n'est pas un champ de confort qu'on aurait garde : c'est le repli d'un
  // environnement ou la porte principale n'existe pas. En application, seul
  // le selecteur est offert - c'est bien le champ de saisie de chemin que
  // l'ordre demande de retirer.
  //
  // Detecte, et non deduit d'un drapeau de build : un drapeau dirait ce qu'on
  // a compile, la detection dit ce qui repond.
  const [selecteurAbsent, setSelecteurAbsent] = useState(false);
  const [occupe, setOccupe] = useState(false);

  const parcourir = async () => {
    setErreur(null);
    try {
      // Import DYNAMIQUE : le module n'a aucun sens en mode navigateur, et
      // le charger d'office y ferait echouer la page entiere.
      const { open } = await import("@tauri-apps/plugin-dialog");
      const choix = await open({
        directory: true,
        multiple: false,
        title: "Choisir le dossier du projet à importer",
      });
      if (typeof choix === "string") setSource(choix);
    } catch {
      // On ne montre PAS l'erreur technique : elle dirait "plugin-dialog
      // introuvable", ce qui n'apprend rien a qui utilise l'application. On
      // ouvre la saisie, qui est ce dont la personne a besoin.
      setSelecteurAbsent(true);
    }
  };

  const lancer = async () => {
    setOccupe(true);
    setErreur(null);
    try {
      const r = await agentHost.request<{ agent: string }>(
        geste === "import" ? "intendance.importer" : "intendance.creer",
        geste === "import"
          ? { source: source.trim() }
          : { nom: nom.trim(), but: but.trim(), dossiers: source.trim() ? [source.trim()] : [] },
      );
      // ON OUVRE L'AGENT TOUT DE SUITE. Le geste ne rend pas un resultat : le
      // travail commence a peine, et le regarder se faire EST le retour.
      await onOuvrirIntendant(r.agent);
    } catch (e) {
      setErreur(String((e as Error)?.message ?? e));
    } finally {
      setOccupe(false);
    }
  };

  const pret = geste === "import" ? source.trim().length > 0 : nom.trim().length > 0;

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-rk-voile p-8">
      <div
        data-surface="intendance"
        className="flex w-[620px] flex-col overflow-hidden border border-rk-line bg-rk-panel"
      >
        <div className="flex items-center justify-between border-b border-rk-line px-6 py-4">
          <span className="text-[12px] font-bold tracking-[0.18em] text-rk-bright uppercase">
            Projet
          </span>
          <button
            type="button"
            aria-label="Fermer"
            onClick={onClose}
            className="text-[18px] leading-none text-rk-faint transition-colors hover:text-rk-bright"
          >
            ×
          </button>
        </div>

        <div className="flex flex-none border-b border-rk-line">
          {(["import", "creation"] as const).map((g) => (
            <button
              key={g}
              type="button"
              data-geste={g}
              onClick={() => setGeste(g)}
              className={[
                "flex-1 px-4 py-2.5 text-[11px] tracking-[0.12em] uppercase transition-colors",
                geste === g
                  ? "bg-rk-act text-rk-act-fg"
                  : "text-rk-dim hover:bg-rk-sel hover:text-rk-bright",
              ].join(" ")}
            >
              {g === "import" ? "Importer un dossier" : "Créer un projet"}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 px-6 py-5">
          {geste === "import" ? (
            <>
              <p className="rk-prose">
                Choisissez un dossier. Un agent le lit et remplit le tableau de bord : il
                retrouve les décisions, va chercher le backlog, fait remonter les fichiers
                d’instructions, et range les documents dans les assets. Il n’écrit rien dans
                le dossier source.
              </p>
              {/* PAS DE CHAMP DE SAISIE DE CHEMIN. On choisit un dossier, on
                  ne le tape pas : c'est un geste qu'on ne reussit pas du
                  premier coup, et une faute de frappe y produit une erreur
                  qui ressemble a un defaut du produit. Le chemin choisi reste
                  AFFICHE - on doit pouvoir verifier ce qu'on importe avant de
                  lancer un agent dessus. */}
              <div className="flex items-center gap-3">
                {selecteurAbsent ? (
                  <input
                    className="rk-champ flex-1"
                    value={source}
                    placeholder="dossier du projet"
                    aria-label="Dossier du projet à importer"
                    onChange={(e) => setSource(e.target.value)}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      className="rk-btn-3 flex-none"
                      onClick={parcourir}
                      aria-label="Choisir le dossier du projet à importer"
                    >
                      Choisir un dossier
                    </button>
                    <span
                      className="min-w-0 flex-1 truncate text-[12px] text-rk-dim"
                      data-dossier-source={source || undefined}
                      title={source || undefined}
                    >
                      {source || "aucun dossier choisi"}
                    </span>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <p className="rk-prose">
                Donnez un nom et un but. L’agent crée la structure, le fichier d’instructions
                s’il en faut un, et lit les dossiers liés que vous indiquez.
              </p>
              <input
                className="rk-champ"
                value={nom}
                placeholder="nom du projet"
                aria-label="Nom du projet"
                onChange={(e) => setNom(e.target.value)}
              />
              <input
                className="rk-champ"
                value={but}
                placeholder="son but, en une phrase"
                aria-label="But du projet"
                onChange={(e) => setBut(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  className="rk-btn-3 flex-none"
                  onClick={parcourir}
                  aria-label="Choisir un dossier lié"
                >
                  Choisir un dossier lié
                </button>
                <span className="min-w-0 flex-1 truncate text-[12px] text-rk-dim" title={source || undefined}>
                  {source || "aucun (facultatif)"}
                </span>
              </div>
            </>
          )}

          <button
            type="button"
            className="rk-btn self-start"
            disabled={!pret || occupe}
            onClick={lancer}
          >
            {occupe ? "…" : geste === "import" ? "Importer" : "Créer"}
          </button>
          {erreur && <div className="text-[12.5px] text-rk-accent-txt">{erreur}</div>}
        </div>

        {/* LE JOURNAL DE L'OPERATION. Il reste affiche APRES la fin : c'est
            precisement quand l'agent s'est arrete qu'on a besoin de savoir ce
            qu'il a ecrit. Un journal qui disparait a la cloture oblige a aller
            lire le disque, c'est-a-dire a faire a la main ce qu'on venait
            d'automatiser.
            */}
        {operation && (
          <div className="border-t border-rk-line px-6 py-5">
            <JournalOperation operation={operation} />
            <button
              type="button"
              className="rk-btn-3 mt-4"
              onClick={() => onOuvrirIntendant("intendance")}
            >
              Voir l’agent travailler
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
