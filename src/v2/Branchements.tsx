// Brancher l'agenda et la boîte aux lettres (contrat, section 11). Le service essaie, puis
// range le secret dans le trousseau du système : ici, rien ne le garde. Le champ se vide à
// l'envoi, réussi ou non.

import { useState, type FormEvent, type ReactNode } from "react";
import { surEchap, useRetour } from "./clavier";
import { DELAI_LONG } from "./client";
import { jour } from "./projets-lecture";
import type { Aujourdhui, SourceDuJour } from "./types";
import { useLecture } from "./useLecture";
import type { Service } from "./useService";

type Nom = keyof Aujourdhui;

function Formulaire({ nom, service, onFait, children }: { nom: Nom; service: Service; onFait: () => void; children: ReactNode }) {
  const [essai, setEssai] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const envoyer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formulaire = e.currentTarget;
    const { port, ...champs } = Object.fromEntries(new FormData(formulaire)) as Record<string, string>;
    formulaire.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach((i) => (i.value = ""));
    setEssai(true);
    setRefus(null);
    try {
      await service.client.demander(`${nom}.connecter`, port === undefined ? champs : { ...champs, port: Number(port) }, DELAI_LONG);
      onFait();
    } catch (x) {
      setRefus((x as Error).message);
      setEssai(false);
    }
  };
  return (
    <form data-connecter={nom} autoComplete="off" onSubmit={(e) => void envoyer(e)} className="v2-champs">
      {children}
      <button type="submit" disabled={essai} className="rk-btn-2">
        {essai ? "Essai en cours…" : "Connecter"}
      </button>
      {refus && <p role="alert" className="v2-refus">{refus}</p>}
    </form>
  );
}

function Branchement({ nom, titre, etat, detail, t, service, relire, children }: {
  nom: Nom;
  titre: string;
  etat: SourceDuJour;
  /** Ce que la source a rendu, en quelques mots. */
  detail: string | null;
  t: number;
  service: Service;
  relire: () => Promise<unknown>;
  /** Les champs à remplir. */
  children: ReactNode;
}) {
  const [geste, setGeste] = useState<"reconnecter" | "deconnecter" | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const debrancher = useRetour<HTMLButtonElement>(geste !== null || !etat.connecte);
  const fini = () => {
    setGeste(null);
    void relire();
  };
  const deconnecter = () =>
    service.client.demander(`${nom}.deconnecter`, {}, DELAI_LONG).then(
      () => {
        setRefus(null);
        fini();
      },
      (e: Error) => setRefus(e.message),
    );
  return (
    <section aria-label={titre} data-branchement={nom} data-connecte={etat.connecte} onKeyDown={geste ? surEchap(() => setGeste(null)) : undefined} className="v2-branchement">
      <div className="v2-branchement-tete">
        <h3>{titre}</h3>
        <p>
          {!etat.connecte ? "non connecté" : ["connecté", detail, etat.lu && `lu à ${jour(etat.lu, t)}`].filter(Boolean).join(" · ")}
        </p>
        {etat.connecte && (
          <div className="v2-automatisation-gestes">
            {geste === "deconnecter" ? (
              <>
                <span id={`oublier-${nom}`}>Berlioz oubliera ce branchement.</span>
                <button type="button" data-action="deconnecter-oui" onClick={() => void deconnecter()} className="v2-lien">
                  oui, déconnecter
                </button>
                <button type="button" autoFocus aria-describedby={`oublier-${nom}`} onClick={() => setGeste(null)} className="v2-lien">
                  non
                </button>
              </>
            ) : (
              <>
                {etat.erreur && (
                  <button type="button" data-action="reconnecter" onClick={() => setGeste("reconnecter")} className="v2-lien">
                    reconnecter
                  </button>
                )}
                <button ref={debrancher} type="button" data-action="deconnecter" onClick={() => setGeste("deconnecter")} className="v2-lien">
                  déconnecter
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {etat.connecte && etat.erreur && <p role="alert" className="v2-refus">{etat.erreur}</p>}
      {refus && <p role="alert" className="v2-refus">{refus}</p>}
      {(!etat.connecte || geste === "reconnecter") && (
        <Formulaire nom={nom} service={service} onFait={fini}>
          {children}
        </Formulaire>
      )}
    </section>
  );
}

const Champ = ({ libelle, ...champ }: { libelle: string; name: string; type?: string; placeholder?: string; defaultValue?: string; inputMode?: "numeric" }) => (
  <label className="v2-reglage" data-champ={champ.name}>
    <span className="v2-etiquette">{libelle}</span>
    <input required spellCheck={false} autoComplete="off" autoCapitalize="none" className="rk-champ" {...champ} />
  </label>
);

export function Branchements({ service, t }: { service: Service; t: number }) {
  const { valeur, avis, relire } = useLecture<Aujourdhui>(service, "aujourdhui.lire", "{}", "aujourdhui.change");
  const alerte = avis && <p role="alert" className="v2-refus">{avis}</p>;
  if (!valeur) return alerte;
  const { agenda, emails } = valeur;
  const commun = { t, service, relire };
  return (
    <>
      {alerte}
      <Branchement nom="agenda" titre="Agenda" etat={agenda} detail={null} {...commun}>
        <Champ libelle="Adresse privée du calendrier" name="adresse" type="password" placeholder="https://… .ics" />
        <p className="v2-aide">Dans Google Agenda : paramètres de l'agenda, « Adresse secrète au format iCal ».</p>
      </Branchement>
      <Branchement nom="emails" titre="Emails" etat={emails} detail={emails.connecte ? emails.compte : null} {...commun}>
        <Champ libelle="Serveur IMAP" name="hote" placeholder="imap.gmail.com" />
        <Champ libelle="Port" name="port" defaultValue="993" inputMode="numeric" />
        <Champ libelle="Identifiant" name="identifiant" placeholder="toi@exemple.fr" />
        <Champ libelle="Mot de passe d'application" name="mot_de_passe" type="password" />
        <p className="v2-aide">Pas ton mot de passe habituel : un mot de passe d'application, créé dans les réglages de sécurité de ta boîte.</p>
      </Branchement>
    </>
  );
}
