// Aides des tests de garde (src/conventions.test.ts, docs/tests.md § 4) : les sources sont lues
// en texte, sans rien exécuter.

/** Retire les commentaires (`<!-- -->`, blocs, fin de ligne) en gardant les sauts de ligne. */
export function stripComments(src: string): string {
  const blank = (m: string) => m.replace(/[^\n]/g, "");
  return (
    src
      .replace(/<!--[\s\S]*?-->/g, blank)
      .replace(/\/\*[\s\S]*?\*\//g, blank)
      // `//` en début de ligne ou après un séparateur : `https://…` dans une chaîne reste.
      .replace(/(^|[\s;,{}()[\]])\/\/[^\n]*/g, "$1")
  );
}

/** Nombre de lignes, comme `wc -l`. */
export function lineCount(src: string): number {
  return src.split("\n").length - 1;
}

/** Numéro de ligne (à partir de 1) d'une position dans un source. */
export function lineAt(src: string, index: number): number {
  return src.slice(0, index).split("\n").length;
}

/** Chemin `src/…` d'un import relatif ou en `@/`, vu depuis le fichier qui l'écrit. */
export function resolveImport(from: string, spec: string): string | null {
  if (spec.startsWith("@/")) return "src/" + spec.slice(2);
  if (!spec.startsWith(".")) return null;
  const parts = from.split("/").slice(0, -1);
  for (const part of spec.split("/")) {
    if (part === "..") parts.pop();
    else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/**
 * Fichiers `.vue` importés par un source, en statique ou en dynamique. `vi.mock("….vue")`
 * n'en fait pas partie : un composant remplacé par un double n'est pas testé.
 */
export function importedVueFiles(file: string, src: string): string[] {
  const out: string[] = [];
  const re = /\b(?:from|import)\s*\(?\s*["']([^"']+\.vue)["']/g;
  for (const m of stripComments(src).matchAll(re)) {
    const path = resolveImport(file, m[1]!);
    if (path) out.push(path);
  }
  return out;
}

/**
 * Usages d'axios autres que `isAxiosError` (ligne de chacun) : import nommé d'autre chose qu'un
 * type, import dynamique, ou emploi de l'instance.
 */
export function axiosMisuses(src: string): number[] {
  const code = stripComments(src);
  const lines: number[] = [];
  const importRe = /import\s+(type\s+)?([^;]*?)\s+from\s+["']axios["']/g;
  let rest = code;
  for (const m of code.matchAll(importRe)) {
    rest = rest.replace(m[0], m[0].replace(/[^\n]/g, " "));
    if (m[1]) continue; // `import type … from "axios"`
    const named = /\{([^}]*)\}/.exec(m[2]!)?.[1] ?? "";
    const bad = named
      .split(",")
      .map((n) => n.trim())
      .filter((n) => n && !n.startsWith("type ") && n !== "isAxiosError");
    if (bad.length > 0) lines.push(lineAt(code, m.index));
  }
  const useRe = /\baxios\b(?!\.isAxiosError\b)/g;
  for (const m of rest.matchAll(useRe)) lines.push(lineAt(rest, m.index));
  return lines.sort((a, b) => a - b);
}

/** `<ElTable …>…</ElTable>` : attributs de la balise ouvrante (un `>` entre guillemets n'y met pas fin), puis contenu. */
const TABLE_RE =
  /<ElTable\b((?:[^>"']|"[^"]*"|'[^']*')*)>([\s\S]*?)<\/ElTable>/g;

/**
 * Tableaux qui choisissent une ligne (`@current-change`, `@row-click`) sans `RouterLink` dans leurs colonnes (ligne
 * de chacun) : Element Plus 2.14 ne donne pas le focus aux lignes, un tel choix ne se fait qu'à la souris (audit U-003).
 */
export function rowSelectingTables(src: string): number[] {
  const code = stripComments(src);
  return [...code.matchAll(TABLE_RE)]
    .filter(
      ([, attrs, body]) =>
        /@(?:current-change|row-click)\b/.test(attrs!) &&
        // `ItemTitle` n'est un lien que s'il reçoit une adresse.
        !/<RouterLink\b|<ItemTitle\b[^>]*\s:?to=/.test(body!),
    )
    .map((m) => lineAt(code, m.index));
}

/** Vignette d'un item posée sans `ItemLine` ni `ItemTitle` : son titre et son type sont alors écrits à la main. */
export function handmadeItemLine(src: string): boolean {
  const code = stripComments(src);
  return /<ItemCover\b/.test(code) && !/<Item(?:Line|Title)\b/.test(code);
}

/**
 * Liens d'action écrits à la main (ligne de chacun) : balise de lien ou de bouton à la couleur des liens. Un bouton
 * dessiné, au contenu centré dans sa propre forme, n'en est pas un ; un `hover:text-link` non plus.
 */
export function handmadeLinks(src: string): number[] {
  const code = stripComments(src);
  return [
    ...code.matchAll(/<(RouterLink|a|button)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g),
  ]
    .filter(([, tag, attrs]) => {
      const classes = /\sclass="([^"]*)"/.exec(attrs!)?.[1]?.split(/\s+/) ?? [];
      return (
        classes.includes("text-link") &&
        !(tag === "button" && classes.includes("justify-center"))
      );
    })
    .map((m) => lineAt(code, m.index));
}

/** Pastilles et petites capitales écrites à la main (ligne de chacune) : `AppBadge` et `label-caps` les remplacent. */
export function handmadeLabels(src: string): number[] {
  const code = stripComments(src);
  return [
    ...code.matchAll(
      /(?:<([\w-]+)\b(?:[^<>"']|"[^"]*"|'[^']*')*?\s)?class="([^"]*)"/g,
    ),
  ]
    .filter(([, tag, value]) => {
      const classes = value!.split(/\s+/);
      const pill =
        tag === "span" &&
        classes.some((c) => /^rounded-(?:full|sm|md)$/.test(c)) &&
        classes.some((c) => /^px-/.test(c));
      return (
        pill || (classes.includes("font-mono") && classes.includes("uppercase"))
      );
    })
    .map((m) => lineAt(code, m.index + m[0].lastIndexOf('class="')));
}

/** Cartes écrites à la main (ligne de chacune) : fond et ombre posés à part, que la classe `card` tient ensemble. */
export function handmadeCards(src: string): number[] {
  const code = stripComments(src);
  return [...code.matchAll(/(["'])([\w\s:./[\]()%-]*)\1/g)]
    .filter(([, , value]) => {
      const classes = value!.split(/\s+/);
      return classes.includes("bg-surface") && classes.includes("shadow-card");
    })
    .map((m) => lineAt(code, m.index));
}

/** Lignes des `ElSelect` qui déroulent une liste (`v-for`) sans passer par `ChoiceSelect` ; `remote` cherche au serveur. */
export function handmadeSelects(src: string): number[] {
  const code = stripComments(src);
  return [...code.matchAll(/<ElSelect\b[\s\S]*?<\/ElSelect>/g)]
    .filter(([tag]) => /<ElOption\b[^>]*\sv-for=/.test(tag))
    .filter(([tag]) => !/\sremote\s/.test(tag))
    .map((m) => lineAt(code, m.index));
}

/** Stockages du navigateur : `window.`, `globalThis.` ou `self.` devant, ou rien (ni membre, ni chaîne, ni clé d'objet). */
const STORAGE_RE =
  /(?:\b(?:window|globalThis|self)\.|(?<![\w$."'`]))(localStorage|sessionStorage|indexedDB|caches|cookieStore)\b|\bdocument\.(cookie)\b/g;

/**
 * Accès aux stockages du navigateur (API et ligne de chacun) : `localStorage`, `sessionStorage`, `indexedDB`,
 * `caches`, `cookieStore` et `document.cookie` (Phase 8, lot 0 : registre `lib/storage.ts`).
 */
export function storageAccesses(src: string): { api: string; line: number }[] {
  const code = stripComments(src);
  // `{ indexedDB: … }` : une clé d'objet (catalogue i18n), pas un accès ; la branche d'un ternaire en reste un.
  const isKey = (at: number, length: number) =>
    /[{,]\s*$/.test(code.slice(Math.max(0, at - 80), at)) &&
    /^\s*:/.test(code.slice(at + length));
  return [...code.matchAll(STORAGE_RE)]
    .filter((m) => !isKey(m.index, m[0].length))
    .map((m) => ({
      api: m[1] ?? "document.cookie",
      line: lineAt(code, m.index),
    }));
}

/** Nom de base ou de cache écrit en chaîne au lieu d'être pris dans le registre (ligne de chacun). */
export function literalStorageNames(src: string): number[] {
  const code = stripComments(src);
  const re =
    /\b(?:indexedDB\.(?:open|deleteDatabase)|caches\.(?:open|delete|has))\(\s*["'`]|\bcacheName\s*:\s*["'`]/g;
  return [...code.matchAll(re)].map((m) => lineAt(code, m.index));
}

// Balise ouvrante lue jusqu'au `>` hors guillemets, comme TABLE_RE.
const OPEN_TAG_RE = /<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

/**
 * Textes sous 11 px (ligne de chaque balise) : `text-[Npx]` avec N < 11, sauf sur une icône `<i>`. 12 px au moins
 * pour du contenu, 11 px pour les étiquettes en capitales de l'identité (audit U-044).
 */
export function tinyText(src: string): number[] {
  const code = stripComments(src);
  return [...code.matchAll(OPEN_TAG_RE)]
    .filter(
      ([, tag, attrs]) =>
        tag !== "i" &&
        [...attrs!.matchAll(/\btext-\[(\d+(?:\.\d+)?)px\]/g)].some(
          ([, px]) => Number(px) < 11,
        ),
    )
    .map((m) => lineAt(code, m.index));
}

/** Variables CSS en couleur hexadécimale du premier bloc `selecteur { … }` (en début de ligne) d'une feuille. */
export function cssColorTokens(
  css: string,
  selector: string,
): Record<string, string> {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const block = new RegExp(`^${escaped} \\{([\\s\\S]*?)^\\}`, "m").exec(css);
  const out: Record<string, string> = {};
  for (const m of (block?.[1] ?? "").matchAll(
    /(--[a-z0-9-]+):\s*(#[0-9a-f]{3,6})\s*;/gi,
  ))
    out[m[1]!] = m[2]!.toLowerCase();
  return out;
}

/** Luminance relative d'une couleur `#rgb` ou `#rrggbb` (WCAG 2.x). */
function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** Rapport de contraste de deux couleurs, de 1 à 21 (WCAG 2.x). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** Écarts absents de la liste d'exceptions, et entrées de la liste devenues inutiles. */
export function againstExceptions(
  found: Iterable<string>,
  exceptions: Record<string, unknown>,
): { unlisted: string[]; stale: string[] } {
  const set = new Set(found);
  return {
    unlisted: [...set].filter((f) => !(f in exceptions)).sort(),
    stale: Object.keys(exceptions)
      .filter((e) => !set.has(e))
      .sort(),
  };
}

/** Entrées d'une liste d'exceptions sans constat ni raison. */
export function withoutReason(exceptions: Record<string, unknown>): string[] {
  return Object.entries(exceptions)
    .filter(([, why]) => {
      const reason =
        typeof why === "string" ? why : (why as { reason?: unknown })?.reason;
      return typeof reason !== "string" || reason.trim() === "";
    })
    .map(([key]) => key);
}

/** Égalité de deux valeurs JSON, sans tenir compte de l'ordre des clés. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return (
    ka.length === kb.length &&
    ka.every(
      (k) =>
        k in b &&
        sameJson(
          (a as Record<string, unknown>)[k],
          (b as Record<string, unknown>)[k],
        ),
    )
  );
}

/** Dialogues où l'on saisit (formulaire généré, champ de texte ou de nombre) sans `:before-close`, par leur titre. */
export function unguardedDialogs(source: string): string[] {
  return [...source.matchAll(/<ElDialog\b[\s\S]*?<\/ElDialog>/g)]
    .map(([block]) => block)
    .filter((block) => {
      const fields = [
        ...block.matchAll(/<(?:DynamicForm|ElInput|ElInputNumber)\b[^>]*>/g),
      ].filter(([tag]) => !/\btype="password"/.test(tag));
      return fields.length > 0 && !/:before-close=/.test(block);
    })
    .map((block) => /:title="([^"]*)"/.exec(block)?.[1] ?? "sans titre");
}

/** Un texte long se rédige dans un `<form>` de la page (hors dialogue, que garde G18), sans `useLeaveGuard`. */
export function unguardedPageForm(source: string): boolean {
  const page = source.replace(/<ElDialog\b[\s\S]*?<\/ElDialog>/g, "");
  const writes = [...page.matchAll(/<form\b[\s\S]*?<\/form>/g)].some(([form]) =>
    /\btype="textarea"/.test(form),
  );
  return writes && !/\buseLeaveGuard\(/.test(source);
}

const linesOf = (src: string, re: RegExp) =>
  [...src.matchAll(re)].map((m) => lineAt(src, m.index));

/** `watch(() => [a, b])` : un tableau neuf à chaque dépendance touchée, donc un rappel pour rien (C-036). */
export function arrayGetterWatches(src: string): number[] {
  return linesOf(src, /\bwatch\(\s*\(\)\s*=>\s*\[/g);
}

/** Deux-points écrit entre un libellé et sa valeur, dans un gabarit ou une chaîne (Q-061). */
export function handmadeColons(src: string): number[] {
  return linesOf(src, /\} ?: \$\{|\}\}\s*:(?=[\s<])|>\s*: \{\{/g);
}

/** Liste demandée par 100, le maximum du serveur : elle se coupe là sans le dire (Q-058). */
export function truncatedLists(src: string): number[] {
  return linesOf(src, /\bper_page:\s*100\b/g);
}
