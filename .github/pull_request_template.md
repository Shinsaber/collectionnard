<!-- Ce que change la PR, en deux ou trois phrases ; le lot ou le constat concerné (docs/audits/suivi.md pendant un audit). -->

## Avant de fusionner

Politique de tests : `docs/tests.md`. Cocher, ou écrire « sans objet » et pourquoi.

- [ ] **Tests dans le même commit que le code** : route, requête SQL, vue, composant, code d'erreur, extension `x-*`,
      type de paquet (tableau du § 5).
- [ ] **Bug corrigé** : un test de non-régression, écrit avant le correctif et vu en échec, avec son commentaire
      d'origine (`// Audit S-008`).
- [ ] **Couverture** : aucun plancher baissé (`server/coverage-floors.txt`, `web/scripts/coverage-floors.mjs`) ; un
      plancher dépassé de 2 points est relevé (la CI échoue sinon).
- [ ] **Tests de garde** : aucune entrée ajoutée à une liste d'exceptions (`server/internal/*/testdata/*.txt`,
      `web/tests/*.json`) ; les entrées devenues inutiles sont retirées.
- [ ] Ni `t.Skip`, ni `it.skip`, ni `.only`.
- [ ] **Contrat d'abord** si une route change : `api/openapi.yaml`, puis modèle, store, handler, `types.ts`, `client.ts`.
- [ ] **Migration** : un nouveau fichier, jamais une migration appliquée modifiée ; toute rupture est signalée.
- [ ] **Documentation** : le document du sujet, `docs/decisions.md` si une décision est prise ou changée,
      `docs/versions.md`, `docs/conception.md` § 8 et les `CLAUDE.md` concernés.
- [ ] **Audits CVE** des deux côtés avant le dernier commit : `govulncheck ./...` et `npm audit --audit-level=high --include=dev`.
