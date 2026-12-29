// Les réglages : ceux de `berlioz.json`, écrits un par un, et le mode de la fenêtre.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { useMode } from "@/hooks/useMode";
import { poserMode, type Mode } from "@/lib/mode";
import { adresse } from "./adresse";
import { Automatisations } from "./Automatisations";
import { Branchements } from "./Branchements";
import { ChampDossier } from "./ChampDossier";
import { court } from "./chemin";
import { focusPerdu } from "./clavier";
import { CreerPrincipal, type Principal } from "./CreerPrincipal";
import type { FicheAgent, Lien, Reglages as Valeurs } from "./types";
import type { Service } from "./useService";

type Ecrire = (cles: Partial<Valeurs>) => Promise<string | null>;

function Groupe({ titre, aide, children }: { titre: string; aide?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={titre} className="v2-groupe">
      <div>
        <h2>{titre}</h2>
        {aide && <p>{aide}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const Refus = ({ children }: { children: string | null }) => (children ? <p role="alert" className="v2-refus">{children}</p> : null);

/** La `key` posée par l'appelant reprend la valeur du service quand elle change ailleurs. */
function DossierProjets({ actuel, service, onEcrire }: { actuel: string; service: Service; onEcrire: Ecrire }) {
  const [dossier, setDossier] = useState(actuel);
  const [refus, setRefus] = useState<string | null>(null);
  const change = dossier.trim() !== actuel;
  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    if (change) setRefus(await onEcrire({ dossier_projets: dossier.trim() || null }));
  };
  return (
    <form onSubmit={(e) => void enregistrer(e)} className="v2-champs">
      <ChampDossier service={service} libelle="Dossier des projets" valeur={dossier} onValeur={setDossier} exemple="/home/toi/projets">
        <button type="submit" disabled={!change} className="rk-btn-2">
          Enregistrer
        </button>
      </ChampDossier>
      <Refus>{refus}</Refus>
    </form>
  );
}

function LiensAccueil({ liens, onEcrire }: { liens: Lien[]; onEcrire: Ecrire }) {
  const [refus, setRefus] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [url, setUrl] = useState("");
  // Déplacer ou retirer un lien redessine sa ligne : le focus suit le lien déplacé, ou passe au voisin.
  const liste = useRef<HTMLUListElement>(null);
  const viser = useRef<number | null>(null);
  useEffect(() => {
    const i = viser.current;
    viser.current = null;
    if (i === null || !focusPerdu()) return;
    const ligne = liste.current?.children[Math.min(i, liens.length - 1)];
    (ligne?.querySelector<HTMLElement>("button:not(:disabled)") ?? champNom.current)?.focus();
  }, [liens]);
  const champNom = useRef<HTMLInputElement>(null);
  const poser = async (l: Lien[], i: number | null = null) => {
    viser.current = i;
    const r = await onEcrire({ liens: l });
    setRefus(r);
    return !r;
  };
  const deplacer = (i: number, sens: 1 | -1) => {
    const l = [...liens];
    [l[i], l[i + sens]] = [l[i + sens], l[i]];
    void poser(l, i + sens);
  };
  const ajouter = async (e: FormEvent) => {
    e.preventDefault();
    // « github.com » suffit : c'est ce qu'on tape.
    const complete = /^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    if (!adresse(complete)) return setRefus("Cette adresse n'est pas une adresse web.");
    if (await poser([...liens, { nom: nom.trim(), url: complete }])) {
      setNom("");
      setUrl("");
    }
  };
  return (
    <>
      {liens.length === 0 && <p className="v2-rien">Aucun lien.</p>}
      <ul ref={liste} className="v2-liens-regles">
        {liens.map((l, i) => (
          <li key={`${i} ${l.url}`} data-lien={l.nom}>
            <span className="v2-lien-nom" title={l.nom}>{l.nom}</span>
            <span className="v2-lien-url" title={l.url}>
              {l.url.replace(/^https?:\/\//, "")}
            </span>
            <span className="v2-lien-gestes">
              <button type="button" aria-label={`Monter ${l.nom}`} disabled={i === 0} onClick={() => deplacer(i, -1)} className="rk-btn-2">
                ↑
              </button>
              <button type="button" aria-label={`Descendre ${l.nom}`} disabled={i === liens.length - 1} onClick={() => deplacer(i, 1)} className="rk-btn-2">
                ↓
              </button>
              <button type="button" aria-label={`Retirer ${l.nom}`} onClick={() => void poser(liens.filter((_, j) => j !== i), i)} className="rk-btn-2">
                Retirer
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void ajouter(e)} className="v2-champs v2-champs--lien">
        <label className="v2-reglage">
          <span className="v2-etiquette">Nom</span>
          <input ref={champNom} value={nom} onChange={(e) => setNom(e.target.value)} className="rk-champ" />
        </label>
        <label className="v2-reglage">
          <span className="v2-etiquette">Adresse</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} placeholder="github.com" className="rk-champ" />
        </label>
        <button type="submit" disabled={!nom.trim() || !url.trim()} className="rk-btn-2">
          Ajouter
        </button>
        <Refus>{refus}</Refus>
      </form>
    </>
  );
}

const MODES: { id: Mode; libelle: string }[] = [
  { id: "clair", libelle: "Clair" },
  { id: "sombre", libelle: "Sombre" },
];

type PropsGeneral = {
  service: Service;
  /** null : ils ne se lisent pas. undefined : pas encore lus. */
  reglages: Valeurs | null | undefined;
  agents: FicheAgent[];
  onEcrire: Ecrire;
  onCreerPrincipal: (p: Principal) => Promise<string | null>;
};

const ONGLETS = [
  { id: null, libelle: "Général" },
  { id: "automatisations", libelle: "Automatisations" },
  { id: "comptes", libelle: "Comptes" },
];

export function Reglages({ onglet, onOnglet, ...general }: PropsGeneral & {
  onglet: string | null;
  onOnglet: (id: string | null) => void;
}) {
  const lu = ONGLETS.find((o) => o.id === onglet)?.id ?? null;
  return (
    <main data-surface="reglages" className="v2-ecran">
      <header className="v2-ecran-tete">
        <h1 className="rk-libelle-fort">Réglages</h1>
        <nav aria-label="Réglages" className="v2-sous-pages">
          {ONGLETS.map((o) => (
            <button key={o.libelle} type="button" data-onglet={o.id ?? "general"} aria-current={o.id === lu ? "page" : undefined} onClick={() => onOnglet(o.id)} className="v2-page">
              {o.libelle}
            </button>
          ))}
        </nav>
      </header>
      {lu === "automatisations" ? (
        <Automatisations agents={general.agents} service={general.service} />
      ) : lu === "comptes" ? (
        <Comptes service={general.service} />
      ) : (
        <General {...general} />
      )}
    </main>
  );
}

function Comptes({ service }: { service: Service }) {
  const { t } = useHeureMinute();
  return (
    <Groupe titre="Agenda et emails" aide="Ce que l'accueil montre à côté de l'horloge, en lecture seule. Adresse et mot de passe vont dans le trousseau de l'ordinateur ; Berlioz ne les réaffiche jamais.">
      <Branchements service={service} t={t} />
    </Groupe>
  );
}

function General({ service, reglages, agents, onEcrire, onCreerPrincipal }: PropsGeneral) {
  const mode = useMode();
  const principal = agents.find((a) => a.type === "principal");
  return (
    <>
      {reglages ? (
        <>
          <Groupe titre="Projets" aide="Là où sont rangés tes projets. Un dossier devient un projet quand tu l'ajoutes depuis la page Projets, qu'il soit ici ou ailleurs.">
            <DossierProjets key={reglages.dossier_projets ?? ""} actuel={reglages.dossier_projets ?? ""} service={service} onEcrire={onEcrire} />
          </Groupe>
          {principal ? (
            <Groupe titre="Agent principal" aide="Son nom et son dossier se choisissent avant sa création : ils ne changent plus ensuite.">
              <dl className="v2-reperes v2-reperes--colonne">
                <div>
                  <dt>Nom</dt>
                  <dd>{principal.nom}</dd>
                </div>
                <div>
                  <dt>Dossier</dt>
                  <dd title={principal.dossier}>{court(principal.dossier)}</dd>
                </div>
              </dl>
            </Groupe>
          ) : (
            <Groupe titre="Agent principal" aide="Celui qui tient la mémoire partagée et suit les missions des autres. Son nom et son dossier ne changent plus une fois créé.">
              <CreerPrincipal service={service} principal={reglages.principal} onCreer={onCreerPrincipal} />
            </Groupe>
          )}
          <Groupe titre="Liens de l'accueil" aide="La barre sous l'horloge, dans cet ordre.">
            <LiensAccueil liens={reglages.liens} onEcrire={onEcrire} />
          </Groupe>
        </>
      ) : (
        reglages === null && <p role="alert" className="v2-vide">Les réglages ne sont pas disponibles.</p>
      )}
      <Groupe titre="Apparence" aide="Pour cette fenêtre seulement.">
        <div role="group" aria-label="Mode" className="v2-choix">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => poserMode(m.id)}>
              {m.libelle}
            </button>
          ))}
        </div>
      </Groupe>
    </>
  );
}
