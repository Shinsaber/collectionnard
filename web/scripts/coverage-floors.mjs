// Planchers de couverture du front (docs/tests.md § 2), en pourcentage : le seuil `test.coverage.thresholds` de
// vite.config.ts et la référence de scripts/coverage-ratchet.mjs, qui échoue quand une mesure dépasse son plancher de
// 2 points (audit Q-027). Un plancher ne baisse pas sans décision du mainteneur (date et raison à côté de la valeur) ;
// il se relève à l'entier sous la mesure, dans le même commit.
//
// Relevés (correctifs de l'audit du 2026-11-11) : lot B, instructions 53 → 55, lignes 54 → 56, fonctions de src/lib
// 85 → 87 ; lot C, branches 54 → 56, fonctions 43 → 45 ; lot E (tests de 83 vues et composants), cibles dépassées :
// ensemble 82 / 79 / 72 / 83, src/lib 90 / 85 / 92 / 92. Lot 5 de l'audit d'ergonomie (2026-11-17) : ensemble
// 84 / 81 / 75 / 85, branches de src/lib 87. Lot D de l'audit du 2026-12-21 (2026-12-22) : branches 83, lignes 87,
// src/lib instructions 92 et lignes 94 ; lot E (tests du store d'authentification et des relations de la fiche) :
// instructions 86, fonctions 77. Version 1.0, lot 5 (2026-12-23) : branches de src/lib 89, fonctions 94 ;
// lot 8b (2026-12-25) : branches 85 ; lot 8c (même jour) : fonctions 79. Chargements en échec (2026-12-26) : lignes 89.
// Lot E de l'audit du 2026-12-28 (même jour) : instructions 88, src/lib 94 / 91 / 94 / 96.
// Lot G (même jour) : fonctions de src/lib 96.
// Version 1.1, graphe redessiné (2026-12-30) : branches 87, fonctions 81.
// Version 1.1, graphe d'une proposition (même jour) : instructions de src/lib 96.
export const coverageFloors = {
  statements: 88,
  branches: 87,
  functions: 81,
  lines: 89,
  "src/lib/**": {
    statements: 96,
    branches: 91,
    functions: 96,
    lines: 96,
  },
};
