// Les réglages : ceux de `berlioz.json`, écrits un par un, et le mode de la fenêtre.

import { useState, type FormEvent, type ReactNode } from "react";
import { useMode } from "@/hooks/useMode";
import { poserMode, type Mode } from "@/lib/mode";
import { adresse } from "./adresse";
import { Automatisations } from "./Automatisations";
import { court } from "./chemin";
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

/** Des champs et leur bouton, actif quand quelque chose a changé. La `key` posée par
 *  l'appelant reprend la valeur du service quand elle change ailleurs. */
function Champs({ champs, onEnregistrer }: {
  champs: { cle: string; libelle: string; valeur: string; exemple?: string }[];
  onEnregistrer: (v: Record<string, string>) => Promise<string | null>;
}) {
  const [v, setV] = useState(() => Object.fromEntries(champs.map((c) => [c.cle, c.valeur])));
  const [refus, setRefus] = useState<string | null>(null);
  const change = champs.some((c) => v[c.cle].trim() !== c.valeur);
  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    if (change) setRefus(await onEnregistrer(Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()]))));
  };
  return (
    <form onSubmit={(e) => void enregistrer(e)} className="v2-champs">
      {champs.map((c) => (
        <label key={c.cle} className="v2-reglage" data-champ={c.cle}>
          <span className="v2-etiquette">{c.libelle}</span>
          <input value={v[c.cle]} onChange={(e) => setV({ ...v, [c.cle]: e.target.value })} spellCheck={false} placeholder={c.exemple} className="rk-champ" />
        </label>
      ))}
      <button type="submit" disabled={!change} className="rk-btn-2">
        Enregistrer
      </button>
      <Refus>{refus}</Refus>
    </form>
  );
}

function LiensAccueil({ liens, onEcrire }: { liens: Lien[]; onEcrire: Ecrire }) {
  const [refus, setRefus] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [url, setUrl] = useState("");
  const poser = async (l: Lien[]) => {
    const r = await onEcrire({ liens: l });
    setRefus(r);
    return !r;
  };
  const deplacer = (i: number, sens: 1 | -1) => {
    const l = [...liens];
    [l[i], l[i + sens]] = [l[i + sens], l[i]];
    void poser(l);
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
      <ul className="v2-liens-regles">
        {liens.map((l, i) => (
          <li key={`${i} ${l.url}`} data-lien={l.nom}>
            <span className="v2-lien-nom">{l.nom}</span>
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
              <button type="button" aria-label={`Retirer ${l.nom}`} onClick={() => void poser(liens.filter((_, j) => j !== i))} className="rk-btn-2">
                Retirer
              </button>
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={(e) => void ajouter(e)} className="v2-champs v2-champs--lien">
        <label className="v2-reglage">
          <span className="v2-etiquette">Nom</span>
          <input value={nom} onChange={(e) => setNom(e.target.value)} className="rk-champ" />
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
  reglages: Valeurs | null;
  agents: FicheAgent[];
  onEcrire: Ecrire;
  onCreerPrincipal: (p: Principal) => Promise<string | null>;
};

const ONGLETS = [
  { id: null, libelle: "Général" },
  { id: "automatisations", libelle: "Automatisations" },
];

export function Reglages({ onglet, onOnglet, service, ...general }: PropsGeneral & {
  onglet: string | null;
  onOnglet: (id: string | null) => void;
  service: Service;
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
      {lu ? <Automatisations agents={general.agents} service={service} /> : <General {...general} />}
    </main>
  );
}

function General({ reglages, agents, onEcrire, onCreerPrincipal }: PropsGeneral) {
  const mode = useMode();
  const principal = agents.find((a) => a.type === "principal");
  return (
    <>
      {reglages ? (
        <>
          <Groupe titre="Projets" aide="Là où sont rangés tes projets. Un dossier devient un projet quand tu l'ajoutes depuis la page Projets, qu'il soit ici ou ailleurs.">
            <Champs
              key={reglages.dossier_projets ?? ""}
              champs={[{ cle: "dossier", libelle: "Dossier des projets", valeur: reglages.dossier_projets ?? "", exemple: "/home/toi/projets" }]}
              onEnregistrer={({ dossier }) => onEcrire({ dossier_projets: dossier || null })}
            />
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
              <CreerPrincipal principal={reglages.principal} onCreer={onCreerPrincipal} />
            </Groupe>
          )}
          <Groupe titre="Liens de l'accueil" aide="La barre sous l'horloge, dans cet ordre.">
            <LiensAccueil liens={reglages.liens} onEcrire={onEcrire} />
          </Groupe>
        </>
      ) : (
        <p className="v2-vide">Les réglages ne sont pas disponibles.</p>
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
      <Groupe titre="Agenda et emails" aide="Ce que l'accueil montrera à côté de l'horloge.">
        <dl className="v2-reperes v2-branchements">
          <div>
            <dt>Agenda</dt>
            <dd>non connecté</dd>
          </div>
          <div>
            <dt>Emails</dt>
            <dd>non connecté</dd>
          </div>
        </dl>
        <p className="v2-rien">Le branchement n'est pas encore possible d'ici.</p>
      </Groupe>
    </>
  );
}
