// Créer un agent que l'utilisateur garde : son nom, puis un dossier neuf ou un dossier qui
// existe. Un dossier existant se regarde avant d'ouvrir : ce que l'agent y chargera, et s'il
// n'y tourne pas déjà. Le même parcours sert à l'agent principal.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { nomDe } from "./agents";
import { ChampDossier } from "./ChampDossier";
import { court } from "./chemin";
import { moment } from "./mission";
import type { Examen, Reglages } from "./types";
import type { Service } from "./useService";

/** `dossier` vide : Berlioz choisit. */
export type Neuf = { nom: string; dossier: string };
type Sorte = "principal" | "persistant";

const TEXTES: Record<Sorte, { creer: string; exemple: string }> = {
  principal: { creer: "Create the main agent", exemple: "main" },
  persistant: { creer: "Create the agent", exemple: "Communication" },
};

const liste = (l: string[]) => (l.length ? l.join(", ") : <span className="v2-rien">None</span>);

/** Ce que le dossier contient, et ce qu'il faut savoir avant d'ouvrir. */
function Regard({ examen, nom, enCours, refus, creer, onOuvrir, onRegarder, onRetour }: {
  examen: Examen;
  nom: string;
  enCours: boolean;
  refus: string | null;
  creer: string;
  onOuvrir: () => void;
  onRegarder: () => void;
  onRetour: () => void;
}) {
  const [seul, setSeul] = useState(false);
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => titre.current?.focus(), []);
  const { sessions, confiance } = examen;
  const ouverte = sessions.length > 0;
  const voisins = examen.agents.filter((a) => a.type === "travail");
  return (
    <div data-examen={examen.refus ? "refus" : ouverte ? "ouverte" : "libre"} className="v2-regard">
      <h3 ref={titre} tabIndex={-1}>
        {nom || "The main agent"} in {court(examen.dossier)}
      </h3>
      {examen.refus ? (
        <p role="alert" className="v2-refus">{examen.refus}</p>
      ) : (
        <>
          {ouverte && (
            <p role="alert" className="v2-regard-alerte">
              {sessions.length > 1 ? `Claude Code is already open in this folder, ${sessions.length} times` : "Claude Code is already open in this folder"}
              {sessions.some((s) => s.nom || s.depuis) &&
                ` (${sessions.map((s) => [s.nom, s.depuis && `since ${moment(s.depuis, Date.now())}`].filter(Boolean).join(", ")).filter(Boolean).join("; ")})`}
              . Close it, then check again. Open twice, the agent would run its servers twice and read its messages twice.
            </p>
          )}
          <dl className="v2-charge">
            <div><dt>Rules</dt><dd>{liste(examen.regles.map((r) => court(r.chemin)))}</dd></div>
            <div><dt>Settings</dt><dd>{liste(examen.reglages.map(court))}</dd></div>
            <div><dt>Servers</dt><dd>{liste(examen.mcp.map((m) => m.nom))}</dd></div>
            <div><dt>Plugins</dt><dd>{/* « nom@catalogue » : le nom suffit. */ liste(examen.greffons.map((g) => g.split("@")[0]))}</dd></div>
          </dl>
          <ul className="v2-regard-notes">
            <li>Berlioz uses this folder as it is: nothing is copied or changed.</li>
            <li>The conversation starts from scratch. Options you typed to launch this agent by hand are not carried over.</li>
            {confiance && (
              <li>
                Claude Code will ask in the terminal if you trust {confiance === examen.dossier ? "this folder" : `the whole of ${court(confiance)}`}.
              </li>
            )}
            {voisins.length > 0 && (
              <li>{voisins.map(nomDe).join(", ")} {voisins.length > 1 ? "work" : "works"} in this folder too: they will share its files.</li>
            )}
          </ul>
          {!ouverte && (
            <label className="v2-coche">
              <input type="checkbox" checked={seul} onChange={(e) => setSeul(e.target.checked)} />
              <span>
                <strong>This agent isn't running anywhere else.</strong> Berlioz sees nothing open here, but it can't see everything. Running twice, the agent would start its servers twice and read its messages twice.
              </span>
            </label>
          )}
          {refus && <p role="alert" className="v2-refus">{refus}</p>}
        </>
      )}
      <div className="v2-regard-gestes">
        {!examen.refus &&
          (ouverte ? (
            <button type="button" data-action="reexaminer" disabled={enCours} onClick={onRegarder} className="rk-btn-2 v2-btn-plein">
              {enCours ? "Checking…" : "Check again"}
            </button>
          ) : (
            <button type="button" data-action="ouvrir-persistant" disabled={!seul || enCours} onClick={onOuvrir} className="rk-btn-2 v2-btn-plein">
              {enCours ? "Creating…" : creer}
            </button>
          ))}
        <button type="button" data-action="autre-dossier" disabled={enCours} onClick={onRetour} className="rk-btn-2">
          Back
        </button>
      </div>
    </div>
  );
}

export function CreerAgent({ service, type, depart, onCreer, onAnnuler }: {
  service: Pick<Service, "client" | "liaison">;
  type: Sorte;
  /** Pour l'agent principal : ce que disent les réglages. */
  depart?: Reglages["principal"];
  /** Rend la raison d'un refus, ou null. */
  onCreer: (a: Neuf) => Promise<string | null>;
  onAnnuler?: () => void;
}) {
  const T = TEXTES[type];
  const [nom, setNom] = useState(depart?.nom ?? "");
  const [dossier, setDossier] = useState(depart?.dossier ?? "");
  const [existant, setExistant] = useState(!!depart?.dossier);
  const [examen, setExamen] = useState<Examen | null>(null);
  const [revenu, setRevenu] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const faire = async (geste: () => Promise<string | null>) => {
    if (enCours) return;
    setEnCours(true);
    setRefus(await geste());
    setEnCours(false);
  };
  const regarder = async (): Promise<Examen> => {
    const vu = await service.client.demander<Examen>("dossier.examiner", { chemin: dossier.trim() });
    setExamen(vu);
    return vu;
  };
  const examiner = () => faire(() => regarder().then(() => null, (e: Error) => e.message));
  const creer = () => faire(() => onCreer({ nom: nom.trim(), dossier: existant ? dossier.trim() : "" }));
  // Une session a pu s'ouvrir depuis qu'on a regardé.
  const ouvrir = () =>
    faire(async () => {
      try {
        const vu = await regarder();
        if (vu.refus || vu.sessions.length) return null;
      } catch (e) {
        return (e as Error).message;
      }
      return onCreer({ nom: nom.trim(), dossier: dossier.trim() });
    });

  if (examen) {
    return (
      <Regard
        examen={examen}
        nom={nom.trim()}
        enCours={enCours}
        refus={refus}
        creer={T.creer}
        onOuvrir={() => void ouvrir()}
        onRegarder={() => void examiner()}
        onRetour={() => {
          setExamen(null);
          setRefus(null);
          setRevenu(true);
        }}
      />
    );
  }

  const manque = type === "persistant" && !nom.trim();
  const gestes = (
    <>
      <button type="submit" disabled={enCours || manque || (existant && !dossier.trim())} className="rk-btn-2 v2-btn-plein">
        {existant ? (enCours ? "Checking…" : "Check this folder") : enCours ? "Creating…" : T.creer}
      </button>
      {onAnnuler && (
        <button type="button" onClick={onAnnuler} className="rk-btn-2">
          Cancel
        </button>
      )}
    </>
  );
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    if (!manque) void (existant ? examiner() : creer());
  };
  return (
    <form onSubmit={soumettre} data-creer={type} className="v2-champs v2-creer">
      <label className="v2-reglage" data-champ="nom">
        <span className="v2-etiquette">Name</span>
        <input autoFocus={!!onAnnuler && !revenu} value={nom} onChange={(e) => setNom(e.target.value)} spellCheck={false} placeholder={T.exemple} className="rk-champ" />
      </label>
      <div className="v2-reglage">
        <span className="v2-etiquette">Where it works</span>
        <div role="group" aria-label="Where it works" className="v2-choix">
          <button type="button" aria-pressed={!existant} onClick={() => setExistant(false)}>
            New folder
          </button>
          <button type="button" data-action="dossier-existant" aria-pressed={existant} onClick={() => setExistant(true)}>
            Existing folder
          </button>
        </div>
      </div>
      {existant ? (
        <>
          <p className="v2-aide">To bring in an agent you already have, choose the folder it works in.</p>
          <ChampDossier service={service} libelle="Its folder" valeur={dossier} onValeur={setDossier} exemple="/home/you/agents/communication" autoFocus={revenu}>
            {gestes}
          </ChampDossier>
        </>
      ) : (
        <>
          <p className="v2-aide">Berlioz makes a new folder for it, in the Berlioz folder. You can put files in it later.</p>
          {gestes}
        </>
      )}
      {refus && <p role="alert" className="v2-refus">{refus}</p>}
    </form>
  );
}
