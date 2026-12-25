# Politique de tests

Adoptée le 2026-11-11, à la suite de l'[audit du même jour](audits/2026-11-11.md) : deux phases entières avaient été
livrées avec 32 routes et 20 vues sans test, et rien ne l'avait signalé. Ce document dit ce qu'un changement doit apporter
comme tests, quels taux de couverture sont imposés, et ce qui le vérifie.

Les planchers et les gardes G1 à G8 sont vérifiés par la CI depuis le lot 0 de
[phases/correctifs-audit-2026-11.md](phases/correctifs-audit-2026-11.md), livré le 2026-11-11 (§ 7).

## Les quatre règles

1. **La couverture ne baisse pas.** Chaque périmètre a un plancher, vérifié par la CI. Un plancher ne se baisse pas sans
   décision du mainteneur ; il se relève dès que la mesure le dépasse nettement (§ 2).
2. **Un bug corrigé laisse un test.** Le test est écrit avant le correctif et vu en échec (§ 3).
3. **Une règle du projet qui se vérifie mécaniquement a son test de garde** (§ 4) : un écart corrigé une fois ne doit
   pas revenir à la phase suivante.
4. **Tout nouveau code arrive avec ses tests, dans le même commit** (§ 5).

Un taux n'est pas un but. Un test sans assertion utile monte le chiffre sans rien protéger : les règles 2 à 4 comptent
plus que le pourcentage, qui n'est là que pour signaler une dérive.

## 1. Niveaux de tests

| Niveau | Où | Ce qu'on y vérifie | Commande |
| --- | --- | --- | --- |
| Règles pures Go | `internal/{label,privacy,review,itemquery,collstats,identifier,validator,csvexport,…}` | Une règle, par cas tabulaires, sans base ni HTTP | `go test ./...` |
| Handlers | `internal/handler/*_test.go`, sur `MockStore` | Statuts, droits (401 / 403), validation (422), erreurs du store (404 / 409), et **ce que la réponse retire** (confidentialité) | `go test ./...` |
| Store, intégration | `internal/store/*_integration_test.go`, PostgreSQL réel | Le SQL : filtres, verrous, cascades, déclencheurs, contraintes, migrations | `go test -tags integration -shuffle=on ./internal/store/` |
| Front, logique | `web/src/lib/*.test.ts`, `stores/`, `composables/`, `api/` | Fonctions pures, lecture des schémas, états | `npm test` |
| Front, montage | `*.test.ts` à côté de la vue ou du composant | Rendu nominal, une interaction, un cas d'erreur, avec les vrais composants Element Plus ; noms, rôles et liaisons par axe-core (`expectAccessible`) | `npm test` |
| Navigateur | `web/e2e/*.spec.ts` (Playwright), sur une pile jetable | La mise en page réelle : défilement en largeur, taille des cibles, rien sous une barre fixe, à 375, 768 et 1 280 px ; deux parcours de bout en bout (Phase 8, lot 6) | `nix develop .#e2e -c npm run e2e` |
| Garde | § 4 | Une convention du projet, sur tout le code | avec les suites ci-dessus |

Choisir le niveau le plus bas **qui voit le défaut**. Un défaut de SQL ne se voit pas dans un test de handler : le
`MockStore` répond ce qu'on lui dit (le lot E1 l'a montré pour la casse des identifiants). Une règle de confidentialité
appliquée en Go se teste au handler ; appliquée en SQL, à l'intégration. Une mise en page ne se voit que dans un
navigateur : jsdom ne calcule ni taille ni position (audit d'ergonomie du 2026-11-14, U-002 et U-006).

### Accessibilité dans les tests de montage (axe-core)

Adopté le 2026-11-15 (décision 2 de l'[audit d'ergonomie](audits/2026-11-14.md)). `expectAccessible(wrapper, "Sujet")`
(`web/tests/a11y.ts`) lance axe-core sur un composant monté, ou sur `document.body` pour un contenu téléporté
(dialogue, popover), et compare ses violations à `web/tests/a11y-known.json` : une violation inconnue fait échouer le
test, une entrée devenue inutile aussi. Les règles qui demandent une mise en page (contraste, taille des cibles,
défilement, `region`) sont coupées : jsdom ne les calcule pas, le garde G10 et le niveau navigateur s'en chargent.
axe ne voit pas tout : un popover exposé en infobulle et dont le focus reste dehors (U-005) passe ; le test du composant
garde ce comportement à part. Tout composant touché par un lot de l'audit d'ergonomie gagne un appel.

### Le niveau navigateur (Playwright)

Adopté le 2026-11-15 (décision 3 de l'audit d'ergonomie) : l'audit a relevé des défauts que jsdom ne peut pas voir
(bouton flottant sur la pagination, nom d'un ami écrasé sur un téléphone, cibles trop petites).

- **Ce qu'il vérifie.** Les pages et dialogues de la liste `PAGES` de `web/e2e/layout.spec.ts`, qui fait foi (entre
  autres une collection de 25 lots, la fiche de Breaking Bad, une demande d'ami en attente, un dialogue ouvert par
  `ouvrir` et seul mesuré, `racine`, et depuis la Phase 8 et le lot M6 les pages des visiteurs et la lecture de texte),
  dans trois projets : `mobile` (375 × 812, tactile),
  `tablette` (768 × 1024, tactile), `bureau` (1 280 × 800, souris). Sept règles (`web/e2e/mesures.ts`) : pas de
  défilement en largeur, ni de la page ni du corps d'un dialogue ; toute cible active d'au moins **44 × 44 px au toucher** (`pointer: coarse` ; WCAG 2.5.5,
  guides d'Apple et de Google) et **24 × 24 px à la souris** (WCAG 2.5.8, exception d'espacement comprise), un lien
  dans une phrase exempté ; une cible amenée au centre de l'écran, ou au plus près en fin de page, n'est pas sous un
  élément fixe (bouton flottant, barre d'onglets, barre du haut) ; une cible focalisée dans l'ordre de la page, que le
  navigateur amène dans la vue (`scroll-padding` compris), n'est pas non plus sous un élément fixe (WCAG 2.4.11, lot
  2) ; aucune cible ne dépasse d'un ancêtre qui rogne son
  contenu (`overflow: hidden` ou `clip` : bouton sorti d'une carte, colonne hors de la partie visible d'un tableau,
  onglet derrière les flèches, depuis le lot 1) ; les textes qu'une page désigne (`entiers` dans `PAGES`) se lisent
  en entier, sans points de suspension (nom de l'expéditeur d'une demande d'ami, lot 1). Une cible répétée (ligne
  d'une liste) compte une fois. S'y ajoutent les règles d'**axe-core** sur la page réelle (`web/e2e/axe.ts`, version 1.0,
  lot 8), contrastes rendus compris, sur téléphone et au bureau, et deux scénarios du bouton « retour » du navigateur.
  Les transitions sont coupées (`reducedMotion`) : une couleur mesurée en route n'est pas celle que voit le lecteur.
- **Ce qu'il ne vérifie pas.** Un lecteur d'écran réel,
  Firefox et Safari, ni aucun parcours fonctionnel : les tests de montage restent le niveau des comportements.
- **Écarts connus.** `web/e2e/connus.json`, par projet : `page · règle · cible` → constat. Comme les autres listes
  (§ 4), un écart inconnu fait échouer, une entrée devenue inutile aussi ; en ajouter une est une décision du
  mainteneur. Une cible est nommée par son rôle et son nom accessible, et pour une cible répétée par sa première
  occurrence suivie de « et semblables » : renommer un bouton change sa clé.
- **La pile.** `web/e2e/stack.sh` démarre un PostgreSQL dans un dossier temporaire (port 55440), applique migrations,
  paquets et seed, compile et lance le serveur (port 18080) ; `vite preview` sert le bundle de production (port 4180)
  et relaie `/api` (`API_TARGET`). Le projet `données` (`donnees.setup.ts`) crée par l'API ce que le seed n'a pas,
  puis écrit les sessions de `admin` et `shinsaber`. Tout disparaît à l'arrêt : rien ne touche `./.pgdata`, la base
  de docker compose ni leurs ports (`E2E_PG_PORT`, `E2E_API_PORT`, `E2E_WEB_PORT` pour en changer).
- **Le navigateur.** Chromium vient de nixpkgs (`nix develop .#e2e`), jamais de `npx playwright install` ;
  `@playwright/test` est épinglé sur la version de Playwright de nixpkgs (garde « Playwright »).
- **Captures avant / après.** `CAPTURES=avant npm run e2e:captures`, changer, puis `CAPTURES=apres …` : cinq scènes
  (catalogue, collection, ajout d'un item, ajout depuis la fiche, modification d'une fiche) en clair et en sombre, à
  375 et 1 280 px, dans `web/e2e/captures/<étiquette>/` (ignoré par git). Sert à faire valider un changement visuel
  (décision 5 : bordure des champs).
- **Quand ajouter un contrôle.** Un défaut de mise en page corrigé ajoute sa page à `PAGES` (`layout.spec.ts`) si
  aucune ne le montre, avec les données qui le font apparaître dans `donnees.setup.ts` ; une règle nouvelle va dans
  `mesures.ts`, avec un cas qui la voit échouer.
- **Parcours de bout en bout** (Phase 8, lot 6 : `parcours.spec.ts`, projet `parcours`, au bureau, lancé par
  `npm run e2e`) : un membre invité s'inscrit en acceptant les conditions, crée une collection, y range un item en
  étapes, donne son avis, exporte ses données puis supprime son compte ; un visiteur signale un contenu illicite depuis le
  pied d'une page publique (preuve de travail résolue dans le navigateur) et suit son signalement. Ils affirment ce que
  voit la personne, pas la mise en page. Les contrôles connectés se connectent eux-mêmes (`connecter`, lot 5b : le
  cookie de session ne sert qu'une fois) et vérifient qu'ils ne retombent pas sur `/login`. Une fonction nouvelle qui
  change un de ces parcours y ajoute son pas.

## 2. Planchers de couverture

Mesures du 2026-11-11 sur le commit `6e3db72`. Le plancher est l'entier juste sous la mesure ; la cible est à atteindre
à la fin de la branche `correctifs-audit-2026-11` (lot E), après quoi le plancher la remplace. Planchers et cibles
validés par le mainteneur le 2026-11-11.

### Backend Go

Profil fusionné des tests unitaires et d'intégration, en instructions (`-tags integration -coverpkg=./...`). Le profil
fusionné compte un paquet couvert par les tests d'un autre : les clients `bnf` ou `wikidata` sont exercés par les tests
des connecteurs, le store par l'intégration.

| Périmètre | Mesure | Plancher | Cible |
| --- | --- | --- | --- |
| Ensemble, hors `main`, `testutil` et `connectorstest` | 78,7 % | **78 %** | 82 % |
| `internal/handler` | 73,9 % | **73 %** | 80 % |
| `internal/store` | 76,1 % | **76 %** | 80 % |
| `internal/external/connectors` | 82,7 % | **82 %** | 82 % |
| `internal/dbmigrate` | 70,0 % | **70 %** | 70 % |
| `config` | 66,3 % | **66 %** | 66 % |
| Chacun des autres paquets de `internal/` : `collstats`, `csvexport`, `identifier`, `itemquery`, `label`, `model`, `privacy`, `review`, `validator`, `middleware`, `domains`, `external` et ses clients `bnf`, `musicbrainz`, `tvmaze`, `wikidata` | de 90,0 à 100 % | **90 %** | 90 % |

Exemptés : `main` (câblage du serveur, 1,9 % ; l'arrêt propre a son test, constat Q-016), `testutil` et
`connectorstest` (support de test). Un nouveau paquet de `internal/` entre dans la dernière ligne : 90 %. `domains`
et `model` sont à 90,0 % : la moindre instruction ajoutée sans test y fait échouer la CI.

Après le lot 0 (2026-11-11) : ensemble 79,0 %, avec deux paquets de plus (`guard` 100 %, `tools/covercheck` 98,6 %) ;
les autres mesures n'ont pas bougé. Lot D : plancher de `handler` relevé à **75 %** (mesure 75,3 %) ; ensemble
79,6 %, `store` 76,3 %. Lot E (2026-11-13), les trois cibles dépassées : ensemble **84 %** (84,3 %), `handler`
**82 %** (82,0 %), `store` **84 %** (84,2 %). Les cibles sont atteintes : ce sont désormais les planchers qui comptent.
Lot B de l'audit du 2026-12-21 (2026-12-22) : `dbmigrate` relevé à **75 %** (75,9 %, tests du rôle applicatif). Lot D
de la même branche : `handler` relevé à **84 %** (84,2 %, compte relu à chaque requête) ; ensemble 85,2 %. Lot 8d de la version 1.0 (2026-12-25) : ensemble **86 %**
(86,0 %), `connectors` **85 %** (85,0 %).

`handler` et `store` portent les deux tiers des instructions : ce sont eux qui font l'ensemble.

### Frontend

Fournisseur **istanbul** de Vitest, sur `src/**/*.{ts,vue}` hors `*.test.ts`. Les quatre mesures sont, dans l'ordre :
instructions / branches / fonctions / lignes.

| Périmètre | Mesure | Plancher | Cible |
| --- | --- | --- | --- |
| Ensemble | 53,9 / 54,4 / 44,0 / 55,0 % | **53 / 54 / 43 / 54 %** | 65 % de lignes, 55 % de fonctions |
| `src/lib/**` (lecture des schémas, règles du front) | 85,2 / 82,5 / 85,9 / 86,8 % | **85 / 82 / 85 / 86 %** | 90 % de lignes |

Relevés quand la mesure dépasse le plancher de 2 points. Lot B (2026-11-11) : ensemble 55 / 54 / 43 / 56 %,
`src/lib/**` **85 / 82 / 87 / 86 %**. Lot C : ensemble **55 / 56 / 45 / 56 %** (mesures : 56,2 / 56,3 / 45,9 / 57,3 %).
Lot E (2026-11-13, tests de 83 vues et composants), cibles dépassées : ensemble **82 / 79 / 72 / 83 %** (mesures :
82,1 / 79,4 / 72,5 / 83,7 %), `src/lib/**` **90 / 85 / 92 / 92 %** (90,9 / 85,9 / 92,2 / 92,8 %). Lot 5 de
l'audit d'ergonomie (2026-11-17) : ensemble **84 / 81 / 75 / 85 %** (84,2 / 81,6 / 75,0 / 85,8 %), `src/lib/**`
**90 / 87 / 92 / 92 %** (91,5 / 87,2 / 92,6 / 93,3 %) ; le lot 4 aurait déjà dû relever les fonctions et les lignes
(74,2 et 85,1 %). Lot D de l'audit du 2026-12-21 (2026-12-22) : ensemble **84 / 83 / 75 / 87 %** (85,9 /
83,1 / 76,9 / 87,4 %), `src/lib/**` **92 / 87 / 92 / 94 %** (92,6 / 88,0 / 93,5 / 94,1 %) ; branches et lignes de l'ensemble,
instructions et lignes de `src/lib/**` dépassaient sans doute déjà leur plancher de 2 points aux lots précédents. Lot E de
la même branche, avec les tests du store d'authentification et des relations de la fiche : ensemble **86 / 83 / 77 / 87 %**
(86,2 / 83,4 / 77,1 / 87,7 %) ; le cliquet `scripts/coverage-ratchet.mjs` tient désormais ces planchers (audit Q-027).
Version 1.0, lot 5 (2026-12-23) : `src/lib/**` **92 / 89 / 94 / 94 %** (93,2 / 89,5 / 94,2 / 94,6 %), l'ensemble inchangé ;
lot 8b (2026-12-25) : branches de l'ensemble **85 %** (85,1 %).

Pour situer le reste (lignes, au lot C) : `stores` 71 %, `components` 56 %, `composables` 53 %, `views/admin` 45 %,
`views` 37 %, `api` 28 % (`client.ts` est une suite d'appels que les tests remplacent par des doubles). 42 fichiers
étaient à 0 % ; au lot E, trois : `App.vue`, `main.ts`, `pwa.ts` (câblage de l'application).

**Pourquoi istanbul et pas v8.** Avec le fournisseur v8, la même suite affiche 63,4 % d'instructions : les 37 fichiers
qu'aucun test ne charge (dont 20 vues) y sont comptés pour zéro instruction, donc ne pèsent pas. Une vue ajoutée sans
test ne ferait pas baisser le taux. Istanbul les compte à 0 % (suite en 37 s contre 25 s sans couverture).

### Le cliquet

- **Un plancher ne baisse pas.** Seule exception : une décision du mainteneur, écrite à côté de la valeur avec la date
  et la raison (par exemple le retrait d'un code très testé).
- **Il se relève.** À la fin d'un lot, si la mesure dépasse un plancher de 2 points ou plus, le plancher passe à
  l'entier sous la mesure, dans le même commit. Les deux outils de contrôle échouent tant qu'il n'est pas relevé
  (audit Q-027 : signalé sans échec, le plancher de `handler` est resté en retard plusieurs lots) : `covercheck` côté Go,
  `web/scripts/coverage-ratchet.mjs` côté front, que `npm run test:coverage` lance après Vitest.
- **Où vivent les valeurs.** `server/coverage-floors.txt` (lu par `internal/tools/covercheck`) et
  `web/scripts/coverage-floors.mjs` (seuils de `test.coverage.thresholds` dans `vite.config.ts`, lus aussi par le cliquet). Les tableaux ci-dessus gardent le point de départ ; en cas
  d'écart, les fichiers font foi.
- **Marge.** Un plancher posé juste sous la mesure ne voit pas tout : côté front, il faut environ 140 lignes
  exécutables sans test pour passer sous le plancher des lignes. Les gardes G1 et G5 voient le reste : une route ou un
  `.vue` sans test échoue quelle que soit sa taille.
- **Pas d'exclusion de confort.** Ni fichier ajouté aux exclusions, ni commentaire `istanbul ignore`, pour passer un
  plancher. Les exclusions sont celles de ce document.

### Mesurer

```bash
# Backend (depuis server/ ; PostgreSQL démarré : `pg-start` depuis la racine du dépôt)
nix develop -c go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...
nix develop -c go run ./internal/tools/covercheck cover.out     # chaque périmètre face à son plancher, comme la CI
nix develop -c go tool cover -html=cover.out                    # ce qui n'est pas couvert, ligne par ligne

# Frontend (depuis web/) : tests, gardes et seuils ; rapport détaillé dans coverage/index.html
nix develop -c npm run test:coverage
```

`covercheck` fusionne les blocs du profil (un bloc y figure une fois par binaire de test), agrège par paquet et échoue
en nommant le périmètre, sa mesure et son plancher ; il échoue aussi sur un plancher à relever, un paquet sans plancher
et une ligne du fichier qui ne correspond plus à rien. Côté front, `coverage-ratchet.mjs` lit `coverage-summary.json` :
l'ensemble sur tous les fichiers, comme Vitest, et chaque motif (`src/lib/**`) sur ses fichiers ; un motif qui ne désigne
aucun fichier le fait échouer. `go tool cover -func` compte tout le module, `main` et support de
test compris : 76,6 % le 2026-11-11 pour 78,7 % dans le tableau.

## 3. Tests de non-régression

Pour tout bug corrigé : constat d'audit, retour d'un utilisateur, défaut trouvé en développant.

1. Écrire le test qui reproduit le défaut, au niveau le plus bas qui le voit.
2. **Le voir échouer.** Un test jamais vu en échec ne prouve rien.
3. Corriger, relancer.
4. Livrer test et correctif dans le même commit.

- **Trace.** Le nom du test dit le comportement attendu ; un commentaire cite l'origine (`// Audit S-008`,
  `// Retour v0.4.1 : …`). `grep -rn 'Audit S-008'` retrouve le test ; la colonne « Suite » de
  [audits/suivi.md](audits/suivi.md) le nomme quand le constat passe à `corrigé`.
- **Le comportement, pas l'implémentation.** Pour une règle de confidentialité, le test affirme ce qui est **absent** de
  la réponse, pour le lecteur qui ne doit pas le voir, admin compris.
- **La classe, pas seulement le cas.** Si le défaut peut se reproduire ailleurs sous la même forme (un code d'erreur
  sans traduction, une variable d'environnement non transmise par compose, un jeton dans un chemin), le correctif ajoute
  ou étend un test de garde (§ 4) plutôt qu'un seul cas.

## 4. Tests de garde

Un test de garde parcourt tout le code, ou toute une configuration, pour vérifier une convention. Il échoue en nommant
le fichier fautif et la règle.

**Listes d'exceptions.** Un garde posé sur un code qui a déjà des écarts démarre avec une liste d'exceptions : une
entrée par écart, avec le constat ou la raison. Côté Go, des fichiers texte `écart | constat` lus par `internal/guard`
(`server/internal/handler/testdata/`, `server/internal/domains/testdata/`) ; côté front, des fichiers JSON
(`web/tests/*.json`). Deux règles la font fondre :

- une entrée devenue inutile, ou sans raison, fait échouer le garde (corriger un écart oblige à retirer son entrée) ;
- ajouter une entrée est une décision du mainteneur, avec sa raison.

L'audit relève la taille de chaque liste (`outils.sh`) : elle ne doit que baisser d'un audit à l'autre.

**Listes de déclarations.** Certains gardes ne listent pas des écarts mais ce que le code a le droit de détenir, avec
sa raison : les cookies posés (G15), les colonnes qui nomment un membre (G16), les stockages du navigateur (G13, dans le
registre `web/src/lib/storage.ts`). Même format côté Go (`chose | raison`, `guard.CheckDeclared`), mêmes règles : ce que
le code détient sans déclaration fait échouer le garde, une déclaration que plus rien ne justifie aussi, et en ajouter
une est une décision du mainteneur. Ces listes ne fondent pas : elles suivent ce que l'application garde des personnes.

| Garde | Règle protégée | Où | État |
| --- | --- | --- | --- |
| Routes ↔ spec | Toute route est dans `api/openapi.yaml`, et l'inverse | `handler/routes_spec_test.go` | en place |
| Catalogues i18n | Mêmes clés en `fr` et en `en` | `web/src/i18n/i18n.test.ts` | en place |
| Composants Element Plus | La liste enregistrée correspond aux gabarits | `web/src/plugins/elementPlus.test.ts` | en place |
| G1 — routes testées | Chaque route de `Router()` reçoit au moins un succès (statut < 400) et un refus dans les tests de handler ; les serveurs de test enregistrent chaque requête, `TestMain` compare après la suite (pas avec `-run`) | `handler/guards_test.go`, `testutil/routes.go` ; `testdata/untested_routes.txt` | en place (72 exceptions à la pose ; liste vide depuis le lot E) |
| G2 — codes d'erreur | Tout code émis (relevé dans le source par `go/ast`) est traduit en `fr` et `en` et listé dans l'`enum` du schéma `Error`, et l'inverse ; tout statut d'erreur répondu à un test est déclaré par l'opération, et son code nommé par la réponse de ce statut (entre accents graves dans la description, ou par l'exemple) ; toute réponse d'erreur au schéma `Error` nomme au moins un code ; toute opération déclare 500, et 401 quand le routeur y refuse un jeton invalide ; toute écriture que le routeur refuse à un membre qui doit accepter les conditions nomme `terms_pending` dans son 403 (audit S-026) | `handler/guards_test.go` (`TestErrorCodes`, `TestSpecErrorResponsesNameACode`, `TestSpecDeclaresCommonErrors`, `TestSpecDeclaresTermsPending`, contrôles de `TestMain`), `testutil/routes.go` ; `testdata/error_code_exceptions.txt`, `undeclared_statuses.txt`, `unnamed_codes.txt` | en place (8 et 6 exceptions à la pose ; étendu au lot D, les trois listes sont vides) |
| G3 — rien en dur | Aucun nom de type ni UUID des paquets en littéral dans le socle (Go hors connecteurs, TypeScript hors catalogues i18n) ni dans une migration postérieure à 013 | `domains/guards_test.go` (`testdata/hard_coded.txt`), `web/src/conventions.test.ts` | en place (aucune exception) |
| G4 — paquets de domaine | `x-title` et `x-description` en `fr` et `en`, `x-labels` de chaque propriété, `x-enum-labels` de chaque valeur d'une propriété du type, `x-order` complet, clés et valeurs d'enum en snake_case ASCII, préfixe d'UUID de la sorte, noms uniques | `domains/guards_test.go` ; `testdata/package_conventions.txt` | en place (22 exceptions à la pose, 11 types ; étendu au lot F au `x-sort` et aux libellés des catégories d'images, liste vide) |
| G5 — vues et composants testés | Tout `.vue` de `views/` et `components/` est importé directement par un `*.test.ts` ; seule exception admise (décision 6) : un composant sans fonctionnel que le test d'un parent rend vraiment, l'entrée nommant ce test | `web/src/conventions.test.ts` ; `tests/untested.json` | en place (108 exceptions à la pose ; 22 depuis le lot E, toutes de la décision 6 ; 21 depuis le lot 7 de l'audit d'ergonomie, `ReviewHeaderSummary` ayant son test ; 20 depuis le lot 1 de la version 1.0, `DomainReport` ayant le sien) |
| G6 — taille | Aucun `.vue` au-dessus de 400 lignes ; un fichier en exception ne grandit pas | idem ; `tests/oversized.json` | en place (2 exceptions à la pose ; vide depuis le lot G) |
| G7 — points uniques | `v-html`, `axios` (hors `isAxiosError`) et la lecture directe d'une clé `x-*` restent dans les fichiers prévus | idem ; `tests/single-points.json` | en place (3 exceptions à la pose ; vide depuis le lot F) |
| G8 — fixtures | `tests/fixtures/seed-schemas.json` correspond aux paquets | idem ; `tests/fixtures-missing.json` | en place (7 exceptions à la pose ; vide depuis le lot F : 54 schémas, types d'avis compris) |
| Blocage et anonymat | Toute sorte de contenu acceptée par `POST /me/blocks` (lue dans l'`enum` de la spec) a son cas « auteur non nommé » (422), ou est déclarée toujours nommée | `handler/block_test.go` | en place |
| Champs d'une proposition | Tout champ de `CatalogExport` est classé (gardé, écarté ou refusé) dans une proposition ; un champ non classé est refusé | `handler/proposal_payload_test.go` | en place |
| Pas de secret dans un chemin ni dans un journal | Aucune route ne porte de jeton dans son chemin, ni la spec en paramètre de requête (en-tête `X-Token`, Phase 8 lot 5) ; le journal d'accès de nginx n'écrit ni `Referer` ni query string, et tout `access_log` emploie ce format ; `Referrer-Policy` n'envoie jamais un chemin | `handler/guards_test.go` (`TestNoSecretInPathNorLogs`, `TestReferrerPolicySendsNoPath`) | en place |
| Lectures publiques limitées par adresse IP | Les chemins publics (`/public`, `/share`, `/legal`, `/notices`) passent par la zone `public_reads` de nginx, les autres non (Phase 8, lot 5) | `handler/guards_test.go` (`TestNginxLimitsPublicReads`) | en place (2026-11-21) |
| Clés étrangères indexées | Toute clé étrangère a un index dont elle est la première colonne, sauf exception listée avec sa raison | `store/schema_guards_integration_test.go` ; `store/testdata/unindexed_foreign_keys.txt` | en place (17 exceptions à la pose ; 5 depuis la Phase 8, lot 2 : les douze vers `users`, réservées à la suppression de compte, sont indexées) |
| `errors.Is` | Aucune comparaison d'erreur par `==`, aucune assertion de type sur une erreur | `errorlint` dans `.golangci.yml` | en place |
| Variables d'environnement | Toute variable lue par le serveur (`config.go`, `main.go`) ou par ses sous-commandes (`cmd.go`) est posée par le service `server` ou `migrate` des deux fichiers compose, ou par l'`ENV` de l'image, et nommée dans le README ; toute variable de `.env.example` est lue par un fichier compose, et l'inverse | `config/deploy_test.go` | en place |
| Déploiement d'exemple durci | En production, `web` n'est publié que sur `127.0.0.1` (S-020) ; dans les deux fichiers compose, le serveur se connecte avec `colec_app` et `migrate` reçoit son mot de passe (S-021) ; journaux de Docker bornés, dossier des journaux en `2770` au groupe `colec-logs`, jamais `0777` (S-028) ; aucun conteneur ne garde de capacité ni n'en gagne, une action de la CI n'a qu'une empreinte, tout `npm ci` porte `--ignore-scripts` (S-030) | `config/deploy_hardening_test.go` | en place (2026-12-22, audit du 2026-12-21, lot B) |
| Scripts de sauvegarde et de restauration | Les scripts de `deploy/`, rejoués par bash avec des doubles de restic et de compose : la restauration cherche ses instantanés avant tout, restaure à côté, défait ce qu'elle a restauré sur un échec, ne permute qu'après lecture, l'essai efface sa copie ; la sauvegarde purge sans rien tolérer d'inutilisé (`--max-unused 0`), ou laisse la purge à une autre machine (`COLEC_PRUNE=non`) (S-018, S-019) | `config/deploy_scripts_test.go` | en place (idem) |
| Droits du rôle du serveur | `colec_app` lit et écrit toute table, sauf `moderation_log` (`SELECT, INSERT`) et `schema_version` (`SELECT`) ; il ne peut ni toucher au schéma, ni vider une table, ni lancer un programme, ni effacer le journal hors de `purge_moderation_log`, qui garde deux ans ; la conservation, la suppression d'un compte et les notifications passent sous ce rôle (S-021) | `store/app_role_integration_test.go` (`TestAppRoleGrants`, `TestAppRoleLimits`, intégration) | en place (idem) |
| Version de Node | Même version majeure pour l'image de build (`web/Dockerfile`), `@types/node` et le Node qui lance les tests, celui du shell Nix | `web/src/conventions.test.ts` | en place |
| Imports hors de `web/` | Aucun import relatif de `web/src` ne sort de `web/`, seul contexte de l'image du front (`npm run build` vérifie aussi les types des tests) | `web/src/conventions.test.ts` | en place (2026-11-14, après la branche) |
| Lecture de `x-order` (Go) | Seul `label.PropertyKeys` lit `x-order` ; `privacy.StripSchema` n'en retire que les clés cachées | `label/label_test.go` (`TestXOrderReadByLabelOnly`) | en place (2026-11-14, point du lot F tranché) |
| Notices des modules Go | Tout module compilé dans le serveur (`go list -deps`) a un fichier de licence à sa racine, que la construction de l'image réunit dans `/usr/share/licenses/colec-server/` ; la bibliothèque standard aussi, vérifiée par la construction (le Go de Nix n'a pas son `LICENSE`) | `internal/tools/notices` (`TestEveryModuleOfTheServerHasALicence`), `server/Dockerfile` | en place (2026-11-23, Phase 8 lot 7) |
| Budget du bundle | Chargement initial (chunk d'entrée et ses imports statiques, gzip) et précache du service worker sous leurs plafonds ; la police SVG de primeicons hors du précache ; la fiche d'un item n'embarque pas markdown-it | `web/scripts/bundle-budget.mjs`, `npm run budget` après `npm run build` | en place (lot G : 255 KiB pour 280, 3 854 KiB pour 4 100 ; chargement initial resserré à 265 KiB le 2026-12-22, mesure 252, Q-032) |
| G9 — sélection par ligne de tableau | Un `ElTable` qui choisit une ligne (`@current-change`, `@row-click`) porte un `RouterLink` : Element Plus 2.14 ne donne le focus à aucune ligne (U-003) | `web/src/conventions.test.ts` ; `tests/row-selection.json` | en place (2026-11-15, 2 exceptions : U-003, U-007 ; vide depuis le 2026-12-24) |
| G10 — contrastes des jetons | Les couples de `tests/contrast-pairs.json` (textes, liens, boutons, étoiles, texte indicatif, contour des champs) atteignent 4,5:1 pour un texte, 3:1 pour un graphique ou un contour, dans les deux thèmes ; jetons lus dans `main.css` | idem ; exceptions dans `tests/contrast-pairs.json` | en place (2026-11-15, 7 exceptions : U-014, U-059 ; vide depuis le lot 2) |
| G11 — pagination affichée | Un `.vue` qui appelle `usePagination` contient une `ElPagination` (U-001) | idem ; `tests/pagination.json` | en place (2026-11-15, 1 exception : U-001 ; vide depuis le lot 1) |
| Titre de chaque page | Toute route nommée a son titre `layout.titles.<nom>` (U-026) | `web/src/router/index.test.ts` | en place (2026-11-17) |
| G12 — aucun texte sous 11 px | Aucun `text-[Npx]` sous 11 px hors d'une icône `<i>` : 12 px pour du contenu, 11 px pour une étiquette en capitales (U-044) | idem | en place (2026-11-16, sans exception) |
| Accessibilité des composants | Les violations d'axe-core d'un composant passé à `expectAccessible` sont celles de `tests/a11y-known.json` (§ 1) | `web/tests/a11y.ts`, appelé par les tests de montage | en place (2026-11-15, 1 exception propre à jsdom) |
| Écarts de mise en page | Ceux que relève le niveau navigateur sont ceux de `web/e2e/connus.json`, par projet (§ 1) | `web/e2e/layout.spec.ts` | en place (2026-11-15 : 44 exceptions à 375 px, 45 à 768 px, aucune à 1 280 px ; U-002, U-008, U-009, U-012 ; après le lot 1 : 42, 47 et 2, U-002 retiré, U-013 et U-064 vus par la règle « coupé » ; vide depuis le lot 2, le 2026-11-16) |
| Version de Playwright | `@playwright/test` est épinglé sur la version de Playwright de nixpkgs (`PLAYWRIGHT_DRIVER_VERSION`, exportée par le flake) : sinon il cherche une révision de Chromium que le shell n'a pas | `web/src/conventions.test.ts` | en place (2026-11-15) |
| G13 — stockages du navigateur déclarés | Seuls `lib/storage.ts` (registre : clé, stockage, motif d'exemption de consentement, durée), `lib/offlineDb.ts` et `lib/offlineCovers.ts` touchent à `localStorage`, `sessionStorage`, IndexedDB ou Cache Storage, chacun à ses API ; aucun `document.cookie` ni `cookieStore` ; aucun nom de base ou de cache en chaîne ; chaque entrée du registre sert encore, une seule par clé. La politique de confidentialité liste le registre (Phase 8) | `web/src/conventions.test.ts` | en place (2026-11-20, Phase 8 lot 0, sans exception) |
| G14 — aucune origine tierce | La `Content-Security-Policy` de `nginx-security-headers.conf`, seule du front, n'autorise que `'self'`, `'none'`, `'unsafe-inline'`, `'wasm-unsafe-eval'`, `data:` et `blob:`, et a un `default-src` ; `index.html` ne charge rien d'ailleurs. Un tiers appelé par le navigateur obligerait à revoir le consentement (`docs/phases/ouverture-publique.md` § 2.1) | `handler/guards_test.go` (`TestCSPNamesNoThirdParty`) | en place (2026-11-20, Phase 8 lot 0) |
| G15 — cookies déclarés | Tout cookie posé par le serveur (littéral `http.Cookie` au nom littéral ; aucun en-tête `Set-Cookie` écrit à la main) est déclaré avec sa finalité | `handler/guards_test.go` (`TestCookiesAreDeclared`) ; `testdata/cookies.txt` (déclarations, lues par `guard.CheckDeclared`) | en place (2026-11-20, Phase 8 lot 0 ; une déclaration depuis le lot 5b : le refresh token) |
| G16 — carte des données personnelles | Toute clé étrangère vers `users` (avec sa règle `ON DELETE`) et toute colonne de `users` et de `closed_accounts` et de `content_traces` sont déclarées avec leur sort à la suppression du compte et leur présence dans l'export, comme les cibles sans clé étrangère (`target_id` d'une table qui a `target_kind`, audit C-024) ; une colonne de `users` copiée dans `closed_accounts` le dit dans sa déclaration | `store/schema_guards_integration_test.go` (`TestPersonalDataIsMapped`, `TestClosedAccountColumnsReferToClosedAccounts`, intégration) ; `store/testdata/personal_data.txt` (déclarations) | en place (2026-11-20, Phase 8 lot 0 : 47 colonnes) |
| G17 — vocabulaire commun | Une notion porte la même clé et la même forme dans tous les paquets : clés remplacées (`synopsis`, `ean`…), `isbn` et `barcode` en listes, `title` et `description` en `i18n-text`, codes de langue et de pays, dates, années, `genres`, `status` ([`phases/version-1.md`](phases/version-1.md)) | `domains/vocabulary_test.go` ; `testdata/vocabulary.txt` | en place (2026-12-22, version 1.0 lot 1 : 18 écarts à la pose, corrigés par les lots 2 à 4 : liste vide depuis le 2026-12-23) |
| G18 — fermeture confirmée | Un `ElDialog` qui contient une saisie (`DynamicForm`, `ElInput`, `ElInputNumber`, mots de passe exceptés) porte `:before-close` : sans lui, une saisie se perd sans question (U-067) | `web/src/conventions.test.ts` | en place (2026-12-24, sans exception) |
| Export du compte ↔ carte | Toute table dont la carte des données personnelles déclare une colonne exportée a sa section dans `GET /me/export`, et toute section est une telle table (ou l'atteint par une collection, ou en est une moitié : emprunts, cadeaux reçus) | `store/account_sections_test.go` (`TestAccountExportCoversPersonalData`, unitaire) | en place (2026-11-21, Phase 8 lot 2) |

## 5. Ce qu'un changement apporte

| Changement | Tests attendus |
| --- | --- |
| Nouvelle route | Cas tabulaires de handler (`runRouteCases`) : succès, 401 / 403, 404, 409 ou 422 selon le cas ; si la réponse dépend du lecteur, un cas par lecteur qui vérifie ce qui est retiré |
| Nouvelle requête SQL, verrou, déclencheur, migration | Test d'intégration du store ; pour un verrou, un test de concurrence |
| Nouvelle table | Droits de `colec_app` reçus des privilèges par défaut (migration 041) ; une table en ajout seul retire les siens dans sa migration et entre dans `TestAppRoleGrants` ; une opération réservée au propriétaire passe par une fonction `SECURITY DEFINER`, avec son test sous le rôle |
| Nouveau code d'erreur | Code ajouté à l'`enum` du schéma `Error`, nommé par la réponse de même statut de chaque opération qui l'émet, traduit en `fr` et `en`, et provoqué par un test de handler (garde G2) |
| Nouvelle variable d'environnement | Transmise par les deux fichiers compose, présentée dans `.env.example` si l'exploitant la règle, décrite dans le README (garde `config/deploy_test.go`) |
| Règle de visibilité ou de confidentialité | Test qui affirme l'absence, pour chaque lecteur non autorisé |
| Nouvelle vue, nouveau composant | Test de montage : rendu nominal, une interaction, un cas d'erreur (garde G5). Un composant sans fonctionnel (rend ses props, relaie des clics, sans état, sans appel d'API, sans valeur émise qu'il construit) que le test d'un parent rend vraiment peut être admis dans `untested.json`, sur décision du mainteneur (décision 6) |
| Fonction de `lib/`, règle pure Go | Tests par cas, bornes comprises |
| Nouvelle extension `x-*` | Lecture testée en Go et en TypeScript sur les mêmes cas (fichier partagé : `web/tests/fixtures/label-cases.json`, dans `web/` : seul contexte de l'image du front, garde « Imports — rien hors de web/ ») ; aller-retour sans perte dans `SchemaBuilder` (égalité profonde sur les schémas des paquets) |
| Type ajouté ou modifié dans un paquet | Garde G4, fixtures régénérées (G8) |
| Tâche de fond | Test avec une horloge injectée, dont un échec partiel |
| Bug corrigé | Test de non-régression (§ 3) |

## 6. Écrire un test qui protège

- **Déterministe.** Pas de réseau (`connectorstest.NewSources(t)`), pas d'horloge réelle (injecter l'instant), pas
  d'attente fixe, pas d'ordre supposé entre tests : la CI lance les tests Go avec `-shuffle=on`, intégration
  comprise. Les tests d'intégration du store partagent une base où les autres écrivent : un test qui compte ce que
  contient le seed prend sa propre copie (`seededStore`, base tirée d'un modèle par `CREATE DATABASE … TEMPLATE`).
- **Concurrence.** La CI lance les tests unitaires Go avec `-race` (22 s pour `handler` au lieu de 3). Tout ce qui
  repose sur un verrou (lots, prêts, réservations) a un test d'intégration qui lance les deux écritures en même temps.
- **Handlers.** Ne définir du `MockStore` que les champs `XxxFn` utiles au cas ; vérifier aussi ce que le handler passe
  au store quand une règle en dépend.
- **Front.** La seule frontière simulée est `api/client.ts`. Un composant remplacé par un bouchon dans le test de son
  parent n'est pas testé pour autant : il lui faut son propre test (c'était le cas des trois dialogues de lot).
- **Données réelles.** Utiliser les schémas des paquets (fixtures) plutôt que des schémas inventés pour le test.
- **Rien de désactivé.** Ni `t.Skip`, ni `it.skip`, ni `.only` dans un commit. Un test qui gêne se corrige ou se
  supprime, avec la raison dans le message de commit.
- **Pas de test de libellé.** On ne teste pas le texte d'un message technique ; on fait en sorte qu'il ne puisse pas
  diverger (liste construite depuis l'énumération).

## 7. Ce que la CI vérifie

| Contrôle | Job | Commande |
| --- | --- | --- |
| Tests unitaires Go, gardes G1 à G4, G14, G15 et G17 | `go` | `go test -race -shuffle=on ./...` |
| Intégration et profil de couverture | `go-integration` | `go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...` (tous les paquets) |
| Planchers Go | `go-integration` | `go run ./internal/tools/covercheck cover.out` |
| Tests du front, gardes G5 à G13 et G18, axe-core, versions de Node et de Playwright, planchers | `web` | `npm run test:coverage` (seuils dans `scripts/coverage-floors.mjs`, puis le cliquet) |
| Budget du bundle | `web` | `npm run budget` après `npm run build` |
| Mise en page dans un navigateur, écarts connus | `e2e` | `nix develop .#e2e -c npm run e2e` (pile jetable, Chromium de nixpkgs) |
| Les deux images se construisent | `images-build`, sur les pull requests | `docker/build-push-action`, sans publication, `linux/amd64` |

Les gardes des lots A à G tournent avec ces suites. Hors CI : le modèle de pull request
(`.github/pull_request_template.md`) reprend la liste « terminé », et l'audit (`/audit`) compare la couverture aux
planchers et relève la taille des listes d'exceptions.

## 8. Non retenu, et pourquoi

- **Couverture du seul diff par un service tiers** (Codecov et semblables) : une dépendance externe de plus. Le cliquet
  et les gardes G1 et G5 répondent au même besoin : un code nouveau sans test fait échouer la CI.
- **Tests de mutation** : coûteux à faire tourner à chaque commit. À essayer ponctuellement sur `privacy` et `review`,
  où une assertion manquante coûte le plus.
- **Viser 100 %** : `main`, les doubles de test et les appels de `client.ts` n'y gagneraient que des tests sans
  assertion.
