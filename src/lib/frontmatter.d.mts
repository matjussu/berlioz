// Declarations pour frontmatter.mjs (convention du dossier : chaque .mjs a son .d.mts).
export declare function splitFrontmatter(md: string): { frontmatter: string; body: string };
export declare function reattachFrontmatter(frontmatter: string, body: string): string;
