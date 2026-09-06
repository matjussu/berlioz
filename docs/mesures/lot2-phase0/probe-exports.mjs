// Sonde des exports REELS (regle 13 : la source installee, pas les noms de doc)
async function ex(mod) {
  try { const m = await import(mod); return Object.keys(m).sort(); }
  catch (e) { return "ERREUR: " + e.message.split("\n")[0]; }
}
const mods = [
  "platejs",
  "@platejs/markdown",
  "@platejs/basic-nodes",
  "@platejs/table",
  "@platejs/link",
  "@platejs/code-block",
  "@platejs/list-classic",
  "remark-gfm",
];
for (const m of mods) {
  const keys = await ex(m);
  console.log("\n### " + m);
  console.log(Array.isArray(keys) ? keys.filter(k => /Plugin|create|deserialize|serialize|Editor|Md/i.test(k)).join(", ") : keys);
}
