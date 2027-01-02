// Le disque d'un Mac ne distingue pas les majuscules : `Icone.tsx` et `icone.ts` s'y confondent des qu'on les importe
// sans extension, et le paquet ne se construit plus (02/01/2027). Sous Linux, rien ne se voit.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Les chemins, dossiers compris et sans extension, qui ne different que par la casse.
function confondus(fichiers) {
  const vus = new Map();
  for (const f of fichiers) {
    const morceaux = f.replace(/(?<=[^/])\.[^/.]+$/, "").split("/");
    for (let i = 1; i <= morceaux.length; i++) {
      const chemin = morceaux.slice(0, i).join("/");
      const cle = chemin.toLowerCase();
      vus.set(cle, (vus.get(cle) ?? new Set()).add(chemin));
    }
  }
  return [...vus.values()].filter((s) => s.size > 1).map((s) => [...s].sort());
}

test("fichiers du depot : aucun nom qu'un Mac confondrait avec un autre", () => {
  assert.deepEqual(confondus(["src/Icone.tsx", "src/icone.ts"]), [["src/Icone", "src/icone"]]);
  assert.deepEqual(confondus(["A/un.ts", "a/deux.ts"]), [["A", "a"]]);
  assert.deepEqual(confondus(["Cargo.toml", "Cargo.lock", "src/a.ts", "src/b.ts"]), []);
  const suivis = execFileSync("git", ["ls-files", "-z"], { cwd: fileURLToPath(new URL("../..", import.meta.url)), encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(suivis.length > 100, `${suivis.length} fichiers`);
  assert.deepEqual(confondus(suivis), []);
});
