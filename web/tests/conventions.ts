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
