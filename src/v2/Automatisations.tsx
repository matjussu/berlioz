// Les automatisations : j'écris une phrase, Berlioz montre ce qu'il a compris, je
// confirme ou je corrige. Rien ne se crée avant.

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { focusPerdu, surEchap, useRetour } from "./clavier";
import { DELAI_LONG } from "./client";
import { nomParmi } from "./agents";
import { JOURS, MINUTES_MIN, dernierPassage, enChamps, lireChamps, phraseDe, rendezVous, type Champs } from "./horaire";
import type { Automatisation, Cible, Compris, FicheAgent, Horaire, ResumeProjet } from "./types";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

type Prete = { horaire: Horaire; cible: Cible; texte: string };

/** Hors de l'alphabet d'un nom d'agent. */
const A_CHOISIR = "?";

const FORMES: { id: Horaire["type"]; libelle: string }[] = [
  { id: "daily", libelle: "Every day" },
  { id: "weekly", libelle: "Some days" },
  { id: "interval", libelle: "At intervals" },
];

function Correction({ depart, agents, projets, libelle, onValider, onAnnuler }: {
  depart: Champs;
  agents: FicheAgent[];
  projets: ResumeProjet[];
  libelle: string;
  /** Rend la raison d'un refus, ou null. */
  onValider: (a: Prete) => Promise<string | null>;
  onAnnuler: () => void;
}) {
  const [c, setC] = useState(depart);
  const [refus, setRefus] = useState<string | null>(null);
  const poser = (plus: Partial<Champs>) => setC({ ...c, ...plus });
  const noms = agents.filter((a) => a.type !== "equipier").map((a) => a.nom);
  const lu = lireChamps(c);
  const manque = "manque" in lu ? lu.manque : null;
  const cadre = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (focusPerdu()) cadre.current?.querySelector<HTMLElement>("button")?.focus();
  }, []);
  const valider = async (e: FormEvent) => {
    e.preventDefault();
    if (!("manque" in lu)) setRefus(await onValider(lu));
  };
  return (
    <form ref={cadre} noValidate onSubmit={(e) => void valider(e)} onKeyDown={surEchap(onAnnuler)} data-correction="" className="v2-correction">
      <fieldset>
        <legend className="v2-etiquette">When</legend>
        <div className="v2-correction-ligne">
          <div className="v2-choix">
            {FORMES.map((f) => (
              <button key={f.id} type="button" aria-pressed={c.type === f.id} onClick={() => poser({ type: f.id })}>
                {f.libelle}
              </button>
            ))}
          </div>
          {c.type === null ? null : c.type === "interval" ? (
            <label className="v2-correction-heure">
              every
              <input type="number" min={MINUTES_MIN} value={c.minutes} onChange={(e) => poser({ minutes: e.target.value })} className="rk-champ" />
              minutes
            </label>
          ) : (
            <label className="v2-correction-heure">
              at
              <input type="time" value={c.heure} onChange={(e) => poser({ heure: e.target.value })} className="rk-champ" />
            </label>
          )}
        </div>
        {c.type === "weekly" && (
          <div role="group" aria-label="Days" className="v2-choix v2-jours">
            {JOURS.map((j) => (
              <button
                key={j.id}
                type="button"
                aria-label={j.nom}
                aria-pressed={c.jours.includes(j.id)}
                onClick={() => poser({ jours: c.jours.includes(j.id) ? c.jours.filter((x) => x !== j.id) : [...c.jours, j.id] })}
              >
                {j.nom.slice(0, 3)}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      <div className="v2-champs">
        <label className="v2-reglage">
          <span className="v2-etiquette">Who gets it</span>
          <select data-champ="agent" value={c.agent ?? A_CHOISIR} onChange={(e) => poser({ agent: e.target.value })} className="rk-champ">
            {c.agent === null && (
              <option value={A_CHOISIR} disabled>
                Choose
              </option>
            )}
            <option value="">A new agent</option>
            {[...new Set(c.agent ? [c.agent, ...noms] : noms)].map((n) => (
              <option key={n} value={n}>{nomParmi(agents, n)}</option>
            ))}
          </select>
        </label>
        {c.agent === "" && (
          <label className="v2-reglage">
            <span className="v2-etiquette">On the project</span>
            <select data-champ="projet" value={c.projet} onChange={(e) => poser({ projet: e.target.value })} className="rk-champ">
              <option value="">No project</option>
              {[...new Set(c.projet ? [c.projet, ...projets.map((p) => p.nom)] : projets.map((p) => p.nom))].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label className="v2-reglage">
        <span className="v2-etiquette">Text to send</span>
        <textarea rows={3} value={c.texte} onChange={(e) => poser({ texte: e.target.value })} className="rk-champ" />
      </label>
      {refus && <p role="alert" className="v2-refus">{refus}</p>}
      <div className="v2-correction-ligne">
        <button type="submit" disabled={!!manque} className="rk-btn-2 v2-btn-plein">{libelle}</button>
        <button type="button" onClick={onAnnuler} className="rk-btn-2">
          Cancel
        </button>
        {manque && <span role="status" data-manque="" className="v2-rien">{manque}</span>}
      </div>
    </form>
  );
}

function Nouvelle({ agents, projets, service }: { agents: FicheAgent[]; projets: ResumeProjet[]; service: Service }) {
  const [phrase, setPhrase] = useState("");
  const [lecture, setLecture] = useState(false);
  const [compris, setCompris] = useState<Compris | null>(null);
  const [corrige, setCorrige] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const champ = useRetour<HTMLTextAreaElement>(lecture || !!compris);
  const lire = async (e: FormEvent) => {
    e.preventDefault();
    if (!phrase.trim() || lecture) return;
    setLecture(true);
    setRefus(null);
    setCompris(null);
    try {
      const c = await service.client.demander<Compris>("automatisations.interpreter", { phrase: phrase.trim() }, DELAI_LONG);
      setCompris(c);
      setCorrige(!c.horaire || !c.cible);
    } catch (e2) {
      setRefus((e2 as Error).message);
    }
    setLecture(false);
  };
  const creer = (a: Prete, dite: string) =>
    service.client.demander("automatisations.creer", { nom: compris?.nom, phrase: dite, ...a }).then(
      () => {
        setCompris(null);
        setPhrase("");
        setRefus(null);
        return null;
      },
      (e: Error) => e.message,
    );
  const prete = compris?.horaire && compris.cible ? { horaire: compris.horaire, cible: compris.cible, texte: compris.texte } : null;
  return (
    <section aria-label="New automation" className="v2-groupe">
      <div>
        <h2>New automation</h2>
        <p>Say when, to whom and what. Berlioz shows you what it understood before it creates anything.</p>
      </div>
      <div className="min-w-0">
        <form onSubmit={(e) => void lire(e)} className="v2-champs">
          <label className="v2-reglage v2-phrase">
            <span className="v2-etiquette">Your sentence</span>
            <textarea
              ref={champ}
              data-champ="phrase"
              rows={2}
              value={phrase}
              disabled={lecture || !!compris}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="Every weekday at 08:30, ask the main agent for a summary of the day before"
              className="rk-champ"
            />
          </label>
          {!compris && (
            <button type="submit" disabled={lecture || !phrase.trim()} className="rk-btn-2">
              {lecture ? "Reading…" : "Continue"}
            </button>
          )}
        </form>
        {refus && <p role="alert" className="v2-refus">{refus}</p>}
        {compris && (
          <div data-compris="" role="group" aria-labelledby="compris-titre" onKeyDown={surEchap(() => setCompris(null))} className="v2-proposition">
            <h3 id="compris-titre">What Berlioz understood</h3>
            {compris.problemes.map((p) => (
              <p key={p} className="v2-refus">{p}</p>
            ))}
            {corrige || !prete ? (
              <Correction
                depart={enChamps(compris.horaire, compris.cible, compris.texte)}
                agents={agents}
                projets={projets}
                libelle="Create"
                onValider={(a) => creer(a, phraseDe(a, (n) => nomParmi(agents, n)))}
                onAnnuler={() => setCompris(null)}
              />
            ) : (
              <>
                <p id="compris-dit" className="v2-compris">{compris.en_clair}</p>
                <div className="v2-correction-ligne">
                  <button type="button" autoFocus aria-describedby="compris-dit" data-action="confirmer" onClick={() => void creer(prete, compris.phrase).then(setRefus)} className="rk-btn-2 v2-btn-plein">
                    That's right, create
                  </button>
                  <button type="button" data-action="corriger" onClick={() => setCorrige(true)} className="rk-btn-2">
                    Correct
                  </button>
                  <button type="button" onClick={() => setCompris(null)} className="rk-btn-2">
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function Une({ a, t, agents, projets, service }: { a: Automatisation; t: number; agents: FicheAgent[]; projets: ResumeProjet[]; service: Service }) {
  const [geste, setGeste] = useState<"modifier" | "supprimer" | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const demander = (verbe: string, plus: object = {}) =>
    service.client.demander(`automatisations.${verbe}`, { slug: a.slug, ...plus }).then(
      () => null,
      (e: Error) => e.message,
    );
  const modifier = useRetour<HTMLButtonElement>(geste === "modifier");
  const supprimer = useRetour<HTMLButtonElement>(geste === "supprimer");
  const id = useId();
  const faire = (verbe: string, plus?: object) => void demander(verbe, plus).then(setRefus);
  const dernier = a.passages[a.passages.length - 1];
  return (
    <li data-automatisation={a.slug} data-active={a.active} className="v2-automatisation">
      <div className="v2-automatisation-tete">
        <p id={id} className="v2-automatisation-phrase">{a.phrase || phraseDe(a, (n) => nomParmi(agents, n))}</p>
        <button type="button" role="switch" aria-checked={a.active} aria-labelledby={id} onClick={() => faire("modifier", { active: !a.active })} className="v2-bascule">
          {a.active ? "Active" : "Paused"}
        </button>
      </div>
      {geste === "modifier" ? (
        <Correction
          depart={enChamps(a.horaire, a.cible, a.texte)}
          agents={agents}
          projets={projets}
          libelle="Save"
          onAnnuler={() => setGeste(null)}
          onValider={async (neuf) => {
            const r = await demander("modifier", { ...neuf, phrase: phraseDe(neuf, (n) => nomParmi(agents, n)) });
            if (!r) setGeste(null);
            return r;
          }}
        />
      ) : (
        <>
          <dl className="v2-passages">
            <div>
              <dt>Next</dt>
              <dd>{a.active && a.prochain ? rendezVous(a.prochain, t) : "none, paused"}</dd>
            </div>
            <div data-dernier={!dernier ? "jamais" : dernier.reussi === null ? "en-cours" : dernier.reussi ? "remis" : "abandonne"}>
              <dt>Last</dt>
              <dd>{dernierPassage(dernier, t, (n) => nomParmi(agents, n))}</dd>
            </div>
          </dl>
          {dernier?.reussi === false && dernier.pourquoi && <p className="v2-refus">{dernier.pourquoi}</p>}
          <p className="v2-automatisation-fait">{a.en_clair}</p>
          <div role="group" aria-labelledby={id} onKeyDown={geste ? surEchap(() => setGeste(null)) : undefined} className="v2-automatisation-gestes">
            {geste === "supprimer" ? (
              <>
                <span id={`${id}-sur`}>Delete it for good?</span>
                <button type="button" data-action="supprimer-oui" onClick={() => faire("supprimer")} className="v2-lien">
                  yes, delete
                </button>
                <button type="button" autoFocus aria-describedby={`${id}-sur`} onClick={() => setGeste(null)} className="v2-lien">
                  no
                </button>
              </>
            ) : (
              <>
                <button type="button" data-action="lancer" disabled={a.en_cours} onClick={() => faire("lancer")} className="v2-lien">
                  run now
                </button>
                <button ref={modifier} type="button" data-action="modifier" onClick={() => setGeste("modifier")} className="v2-lien">
                  edit
                </button>
                <button ref={supprimer} type="button" data-action="supprimer" onClick={() => setGeste("supprimer")} className="v2-lien">
                  delete
                </button>
              </>
            )}
          </div>
        </>
      )}
      {refus && <p role="alert" className="v2-refus">{refus}</p>}
    </li>
  );
}

export function Automatisations({ agents, service }: { agents: FicheAgent[]; service: Service }) {
  const { t } = useHeureMinute();
  const { valeur: liste, avis } = useLecture<Automatisation[]>(service, "automatisations.lister", "{}", "automatisations.change");
  const { valeur: projets = [], avis: avisProjets } = useLecture<ResumeProjet[]>(service, "projets.lister", "{}", "projets.change");
  const n = liste?.length ?? 0;
  const avant = useRef(n);
  useEffect(() => {
    if (n < avant.current && focusPerdu()) document.querySelector<HTMLElement>('[data-champ="phrase"]')?.focus();
    avant.current = n;
  }, [n]);
  const alerte = avis && <p role="alert" className="v2-vide">{avis}</p>;
  if (!liste) return alerte;
  return (
    <>
      {alerte}
      {avisProjets && <p role="alert" className="v2-vide">The list of projects may be out of date. {avisProjets}</p>}
      <Nouvelle agents={agents} projets={projets} service={service} />
      <section aria-label="Your automations" className="v2-groupe">
        <div>
          <h2>Your automations{liste.length > 0 && ` · ${liste.length}`}</h2>
          <p>After a break, only one missed run is made up.</p>
        </div>
        {liste.length === 0 ? (
          <p className="v2-rien">None yet.</p>
        ) : (
          <ul className="v2-automatisations">
            {liste.map((a) => (
              <Une key={a.slug} a={a} t={t} agents={agents} projets={projets} service={service} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
