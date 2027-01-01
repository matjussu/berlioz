// Les réglages : ceux de `berlioz.json`, écrits un par un, et le mode de la fenêtre.

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useHeureMinute } from "@/components/roster/Horloge";
import { useMode } from "@/hooks/useMode";
import { poserMode, type Mode } from "@/lib/mode";
import { nomDe } from "./agents";
import { adresse } from "./adresse";
import { Automatisations } from "./Automatisations";
import { Branchements } from "./Branchements";
import { ChampDossier } from "./ChampDossier";
import { court } from "./chemin";
import { focusPerdu } from "./clavier";
import { CreerAgent, type Neuf } from "./CreerAgent";
import { Icone } from "./Icone";
import { logoDe } from "./logos";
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
      <ChampDossier service={service} libelle="Projects folder" valeur={dossier} onValeur={setDossier} exemple="/home/you/projects">
        <button type="submit" disabled={!change} className="rk-btn-2">
          Save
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
    if (!adresse(complete)) return setRefus("This isn't a web address. It starts with https:// or http://.");
    if (await poser([...liens, { nom: nom.trim(), url: complete }])) {
      setNom("");
      setUrl("");
    }
  };
  return (
    <>
      {liens.length === 0 && <p className="v2-rien">No links.</p>}
      <ul ref={liste} className="v2-liens-regles">
        {liens.map((l, i) => (
          <li key={`${i} ${l.url}`} data-lien={l.nom}>
            <span className="v2-cadre-icone"><Icone nom={logoDe(l.url) ?? "lien"} taille={16} /></span>
            <span className="v2-lien-nom" title={l.nom}>{l.nom}</span>
            <span className="v2-lien-url" title={l.url}>
              {l.url.replace(/^https?:\/\//, "")}
            </span>
            <span className="v2-lien-gestes">
              <button type="button" aria-label={`Move up ${l.nom}`} disabled={i === 0} onClick={() => deplacer(i, -1)} className="v2-fleche">
                ↑
              </button>
              <button type="button" aria-label={`Move down ${l.nom}`} disabled={i === liens.length - 1} onClick={() => deplacer(i, 1)} className="v2-fleche">
                ↓
              </button>
              <button type="button" aria-label={`Remove ${l.nom}`} onClick={() => void poser(liens.filter((_, j) => j !== i), i)} className="v2-lien">
                remove
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void ajouter(e)} className="v2-champs v2-champs--lien">
        <label className="v2-reglage">
          <span className="v2-etiquette">Name</span>
          <input ref={champNom} data-champ="nom-lien" value={nom} onChange={(e) => setNom(e.target.value)} className="rk-champ" />
        </label>
        <label className="v2-reglage">
          <span className="v2-etiquette">Address</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} spellCheck={false} placeholder="github.com" className="rk-champ" />
        </label>
        <button type="submit" disabled={!nom.trim() || !url.trim()} className="rk-btn-2">
          Add
        </button>
        <Refus>{refus}</Refus>
      </form>
    </>
  );
}

/** Le service renvoie les fiches des agents arrêtés : leurs heures de reprise partent ou reviennent. */
function RepriseLimite({ active, onEcrire }: { active: boolean; onEcrire: Ecrire }) {
  const [refus, setRefus] = useState<string | null>(null);
  return (
    <>
      <p id="reprise-limite" className="v2-etiquette">Start again by itself</p>
      <div role="group" aria-labelledby="reprise-limite" data-champ="reprise-limite" className="v2-choix">
        {[true, false].map((oui) => (
          <button key={String(oui)} type="button" aria-pressed={active === oui} onClick={async () => active !== oui && setRefus(await onEcrire({ reprise_limite: oui }))}>
            {oui ? "On" : "Off"}
          </button>
        ))}
      </div>
      <Refus>{refus}</Refus>
    </>
  );
}

const MODES: { id: Mode; libelle: string }[] = [
  { id: "clair", libelle: "Light" },
  { id: "sombre", libelle: "Dark" },
];

type PropsGeneral = {
  service: Service;
  /** null : ils ne se lisent pas. undefined : pas encore lus. */
  reglages: Valeurs | null | undefined;
  agents: FicheAgent[];
  onEcrire: Ecrire;
  onCreerPrincipal: (p: Neuf) => Promise<string | null>;
};

const ONGLETS = [
  { id: null, libelle: "General" },
  { id: "automatisations", libelle: "Automations" },
  { id: "comptes", libelle: "Accounts" },
];

export function Reglages({ onglet, onOnglet, ...general }: PropsGeneral & {
  onglet: string | null;
  onOnglet: (id: string | null) => void;
}) {
  const lu = ONGLETS.find((o) => o.id === onglet)?.id ?? null;
  return (
    <main data-surface="reglages" className="v2-ecran">
      <header className="v2-ecran-tete">
        <h1 className="rk-libelle-fort">Settings</h1>
        <nav aria-label="Settings" className="v2-sous-pages">
          {ONGLETS.map((o) => (
            <button key={o.libelle} type="button" data-onglet={o.id ?? "general"} aria-current={o.id === lu ? "page" : undefined} onClick={() => onOnglet(o.id)}>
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
    <Groupe titre="Calendar and emails" aide="What the home page shows next to the clock, read only. The address and the password go to the system keychain. Berlioz never shows them again.">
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
          <Groupe titre="Projects" aide="Where your projects are kept. A folder becomes a project when you add it from the Projects page, whether it is here or elsewhere.">
            <DossierProjets key={reglages.dossier_projets ?? ""} actuel={reglages.dossier_projets ?? ""} service={service} onEcrire={onEcrire} />
          </Groupe>
          {principal ? (
            <Groupe titre="Main agent" aide="Rename it from its panel. Its folder can't change once it is created.">
              <dl className="v2-reperes v2-reperes--colonne">
                <div>
                  <dt>Name</dt>
                  <dd>{nomDe(principal)}</dd>
                </div>
                <div>
                  <dt>Folder</dt>
                  <dd title={principal.dossier}>{court(principal.dossier)}</dd>
                </div>
              </dl>
            </Groupe>
          ) : (
            <Groupe titre="Main agent" aide="The one that keeps the shared memory and follows the missions of the others. Its folder can't change once it is created.">
              <CreerAgent service={service} type="principal" depart={reglages.principal} onCreer={onCreerPrincipal} />
            </Groupe>
          )}
          <Groupe titre="Stopped by Claude" aide="When a usage limit or a Claude outage stops an agent, Berlioz starts it again: once the limit resets, or in up to three tries. Off, the agent waits for you.">
            <RepriseLimite active={reglages.reprise_limite !== false} onEcrire={onEcrire} />
          </Groupe>
          <Groupe titre="Links on the home page" aide="The bar under the clock, in this order.">
            <LiensAccueil liens={reglages.liens} onEcrire={onEcrire} />
          </Groupe>
        </>
      ) : (
        reglages === null && <p role="alert" className="v2-vide">The settings aren't available.</p>
      )}
      <Groupe titre="Appearance" aide="For this window only.">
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
