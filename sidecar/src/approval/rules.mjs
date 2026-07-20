// Regles d'autorisation persistees, en SYNTAXE PERMISSION RULES CLAUDE CODE.
// On ne reinvente pas de langage : les power-users cibles la connaissent
// deja et elle mappe directement sur le SDK.
//
//   Bash(railway redeploy:*)   -> outil Bash, commande commencant par "..."
//   Bash(npm run test:*)       -> idem
//   Read(//home/matteo/**)     -> outil Read sur un chemin
//   WebFetch                   -> tout usage de l'outil (pas de specifier)
//
// Semantique du specifier reprise de Claude Code :
//   - "prefixe:*" = correspondance de prefixe sur la commande
//   - sinon = correspondance exacte
//   - "**" et "*" en glob pour les chemins

/** Parse "Tool(specifier)" -> {tool, specifier|null}. */
export function parseRule(rule) {
  const m = String(rule).trim().match(/^([A-Za-z_][\w-]*)(?:\((.*)\)\s*)?$/s);
  if (!m) throw new Error(`regle invalide: ${rule}`);
  return { tool: m[1], specifier: m[2] !== undefined ? m[2].trim() : null };
}

function globToRegex(glob) {
  let out = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*") {
      if (glob[i + 1] === "*") {
        out += ".*";
        i++;
        if (glob[i + 1] === "/") i++; // "**/" absorbe le separateur
      } else {
        out += "[^/]*";
      }
    } else if (c === "?") out += "[^/]";
    else out += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

/** Un specifier matche-t-il la cible (commande ou chemin) ? */
export function matchSpecifier(specifier, target) {
  if (specifier === null || specifier === "") return true; // regle sans specifier = tout l'outil
  const value = String(target ?? "");
  if (specifier.endsWith(":*")) {
    // prefixe de commande (semantique Claude Code)
    return value.startsWith(specifier.slice(0, -2));
  }
  if (specifier.includes("*") || specifier.includes("?")) {
    return globToRegex(specifier).test(value);
  }
  return value === specifier;
}

/**
 * Une regle autorise-t-elle cet appel ?
 * @param {string} rule ex "Bash(railway redeploy:*)"
 * @param {{tool: string, target?: string}} call
 */
export function ruleMatches(rule, call) {
  let parsed;
  try {
    parsed = parseRule(rule);
  } catch {
    return false; // une regle illisible n'autorise jamais rien
  }
  if (parsed.tool !== call.tool) return false;
  return matchSpecifier(parsed.specifier, call.target);
}

/** Premiere regle qui matche, sinon null. */
export function findMatchingRule(rules, call) {
  return (rules ?? []).find((r) => ruleMatches(r.rule ?? r, call)) ?? null;
}

/**
 * Une regle est-elle dangereusement large ? L'UI doit prevenir (spec section 4 :
 * pas de blanket "tout autoriser").
 */
export function isOverlyBroad(rule) {
  let parsed;
  try {
    parsed = parseRule(rule);
  } catch {
    return true;
  }
  const spec = parsed.specifier;
  if (spec === null || spec === "" || spec === "*" || spec === "**") return true;
  if (spec === ":*") return true;
  // un prefixe d'un seul caractere avant :* est trop permissif
  if (spec.endsWith(":*") && spec.slice(0, -2).trim().length < 3) return true;
  return false;
}

/** Suggestion de regle a partir d'une demande (scope_suggestion du payload). */
export function suggestRule({ tool, target }) {
  if (!target) return tool;
  const firstTwo = String(target).trim().split(/\s+/).slice(0, 2).join(" ");
  return `${tool}(${firstTwo}:*)`;
}
