// Types de scripts/licenses.mjs, pour son test (src/lib/thirdPartyLicenses.test.ts).
export interface ThirdPartyPackage {
  name: string;
  version: string;
  license: string;
  homepage?: string;
  /** Textes des fichiers LICENSE, COPYING ou NOTICE du paquet. */
  texts: string[];
}

/** `root` : dossier du package.json de l'application, `web/` par défaut. */
export function collectLicenses(root?: string): ThirdPartyPackage[];
