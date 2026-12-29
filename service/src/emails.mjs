// La boite aux lettres, en lecture seule : le nombre de non lus et les derniers objets, jamais le
// corps. La boite est ouverte par EXAMINE : le serveur lui-meme refuse alors toute modification.
import { ImapFlow } from "imapflow";
import { local } from "./agenda.mjs";
import { heure } from "./fichiers.mjs";
import { ErreurRequete } from "./protocole.mjs";

const DELAI = 30_000;
const DERNIERS = 10;

function enClair(e) {
  if (e.authenticationFailed) return Object.assign(new ErreurRequete("identifiant ou mot de passe refusé (il faut un mot de passe d'application)"), { refuse: true });
  const code = e.code ?? e.cause?.code;
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return new ErreurRequete("serveur introuvable : vérifier son nom");
  if (["ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH", "ECONNRESET"].includes(code)) return new ErreurRequete("le serveur refuse la connexion : vérifier son nom et le port");
  if (/CERT|SSL|TLS|SELF_SIGNED/i.test(code ?? "")) return new ErreurRequete(`la connexion chiffrée a échoué (${code})`);
  if (/TIMEOUT/i.test(code ?? "") || e.message === "delai") return new ErreurRequete("le serveur n'a pas répondu à temps");
  return new ErreurRequete(`la boîte ne se lit pas (${code ?? "réponse inattendue du serveur"})`);
}

export async function lireBoite({ hote, port, identifiant, mot_de_passe }) {
  // Toujours chiffre, sauf vers cette machine.
  const secure = !local(hote) || port === 993;
  const client = new ImapFlow({
    host: hote, port, secure, ...(secure ? {} : { doSTARTTLS: false }), logger: false,
    auth: { user: identifiant, pass: mot_de_passe }, connectionTimeout: DELAI, greetingTimeout: DELAI, socketTimeout: DELAI,
  });
  client.on("error", () => {}); // deja rendu par l'appel en cours
  let minuterie;
  const lire = async () => {
    await client.connect();
    const etat = await client.status("INBOX", { unseen: true });
    const { exists } = await client.mailboxOpen("INBOX", { readOnly: true });
    const derniers = [];
    if (exists) {
      for await (const m of client.fetch(`${Math.max(1, exists - DERNIERS + 1)}:*`, { envelope: true, flags: true })) {
        const de = m.envelope.from?.[0];
        derniers.unshift({
          de: de?.name || de?.address || "(inconnu)", objet: m.envelope.subject || "(sans objet)",
          heure: m.envelope.date ? heure(new Date(m.envelope.date)) : null, lu: m.flags.has("\\Seen"),
        });
      }
    }
    return { non_lus: etat?.unseen ?? 0, derniers };
  };
  try {
    return await Promise.race([lire(), new Promise((_, non) => { minuterie = setTimeout(() => non(new Error("delai")), DELAI); })]);
  } catch (e) {
    throw enClair(e);
  } finally {
    clearTimeout(minuterie);
    client.logout().catch(() => {}).finally(() => client.close());
  }
}
