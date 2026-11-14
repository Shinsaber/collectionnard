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
| Front, montage | `*.test.ts` à côté de la vue ou du composant | Rendu nominal, une interaction, un cas d'erreur, avec les vrais composants Element Plus | `npm test` |
| Garde | § 4 | Une convention du projet, sur tout le code | avec les suites ci-dessus |

Choisir le niveau le plus bas **qui voit le défaut**. Un défaut de SQL ne se voit pas dans un test de handler : le
`MockStore` répond ce qu'on lui dit (le lot E1 l'a montré pour la casse des identifiants). Une règle de confidentialité
appliquée en Go se teste au handler ; appliquée en SQL, à l'intégration.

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
82,1 / 79,4 / 72,5 / 83,7 %), `src/lib/**` **90 / 85 / 92 / 92 %** (90,9 / 85,9 / 92,2 / 92,8 %).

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
  l'entier sous la mesure, dans le même commit. L'outil de contrôle le signale.
- **Où vivent les valeurs.** `server/coverage-floors.txt` (lu par `internal/tools/covercheck`) et
  `test.coverage.thresholds` de `web/vite.config.ts`. Les tableaux ci-dessus gardent le point de départ ; en cas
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
en nommant le périmètre, sa mesure et son plancher ; il signale aussi un plancher à relever, un paquet sans plancher et
une ligne du fichier qui ne correspond plus à rien. `go tool cover -func` compte tout le module, `main` et support de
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

| Garde | Règle protégée | Où | État |
| --- | --- | --- | --- |
| Routes ↔ spec | Toute route est dans `api/openapi.yaml`, et l'inverse | `handler/routes_spec_test.go` | en place |
| Catalogues i18n | Mêmes clés en `fr` et en `en` | `web/src/i18n/i18n.test.ts` | en place |
| Composants Element Plus | La liste enregistrée correspond aux gabarits | `web/src/plugins/elementPlus.test.ts` | en place |
| G1 — routes testées | Chaque route de `Router()` reçoit au moins un succès (statut < 400) et un refus dans les tests de handler ; les serveurs de test enregistrent chaque requête, `TestMain` compare après la suite (pas avec `-run`) | `handler/guards_test.go`, `testutil/routes.go` ; `testdata/untested_routes.txt` | en place (72 exceptions à la pose ; liste vide depuis le lot E) |
| G2 — codes d'erreur | Tout code émis (relevé dans le source par `go/ast`) est traduit en `fr` et `en` et listé dans l'`enum` du schéma `Error`, et l'inverse ; tout statut d'erreur répondu à un test est déclaré par l'opération, et son code nommé par la réponse de ce statut (entre accents graves dans la description, ou par l'exemple) ; toute réponse d'erreur au schéma `Error` nomme au moins un code ; toute opération déclare 500, et 401 quand le routeur y refuse un jeton invalide | `handler/guards_test.go` (`TestErrorCodes`, `TestSpecErrorResponsesNameACode`, `TestSpecDeclaresCommonErrors`, contrôles de `TestMain`), `testutil/routes.go` ; `testdata/error_code_exceptions.txt`, `undeclared_statuses.txt`, `unnamed_codes.txt` | en place (8 et 6 exceptions à la pose ; étendu au lot D, les trois listes sont vides) |
| G3 — rien en dur | Aucun nom de type ni UUID des paquets en littéral dans le socle (Go hors connecteurs, TypeScript hors catalogues i18n) ni dans une migration postérieure à 013 | `domains/guards_test.go` (`testdata/hard_coded.txt`), `web/src/conventions.test.ts` | en place (aucune exception) |
| G4 — paquets de domaine | `x-title` et `x-description` en `fr` et `en`, `x-labels` de chaque propriété, `x-enum-labels` de chaque valeur d'une propriété du type, `x-order` complet, clés et valeurs d'enum en snake_case ASCII, préfixe d'UUID de la sorte, noms uniques | `domains/guards_test.go` ; `testdata/package_conventions.txt` | en place (22 exceptions à la pose, 11 types ; étendu au lot F au `x-sort` et aux libellés des catégories d'images, liste vide) |
| G5 — vues et composants testés | Tout `.vue` de `views/` et `components/` est importé directement par un `*.test.ts` ; seule exception admise (décision 6) : un composant sans fonctionnel que le test d'un parent rend vraiment, l'entrée nommant ce test | `web/src/conventions.test.ts` ; `tests/untested.json` | en place (108 exceptions à la pose ; 22 depuis le lot E, toutes de la décision 6) |
| G6 — taille | Aucun `.vue` au-dessus de 400 lignes ; un fichier en exception ne grandit pas | idem ; `tests/oversized.json` | en place (2 exceptions à la pose ; vide depuis le lot G) |
| G7 — points uniques | `v-html`, `axios` (hors `isAxiosError`) et la lecture directe d'une clé `x-*` restent dans les fichiers prévus | idem ; `tests/single-points.json` | en place (3 exceptions à la pose ; vide depuis le lot F) |
| G8 — fixtures | `tests/fixtures/seed-schemas.json` correspond aux paquets | idem ; `tests/fixtures-missing.json` | en place (7 exceptions à la pose ; vide depuis le lot F : 54 schémas, types d'avis compris) |
| Blocage et anonymat | Toute sorte de contenu acceptée par `POST /me/blocks` (lue dans l'`enum` de la spec) a son cas « auteur non nommé » (422), ou est déclarée toujours nommée | `handler/block_test.go` | en place |
| Champs d'une proposition | Tout champ de `CatalogExport` est classé (gardé, écarté ou refusé) dans une proposition ; un champ non classé est refusé | `handler/proposal_payload_test.go` | en place |
| Pas de secret dans un chemin ni dans un journal | Aucune route ne porte de jeton dans son chemin ; le journal d'accès de nginx n'écrit ni `Referer` ni query string, et tout `access_log` emploie ce format ; `Referrer-Policy` n'envoie jamais un chemin | `handler/guards_test.go` (`TestNoSecretInPathNorLogs`, `TestReferrerPolicySendsNoPath`) | en place |
| Clés étrangères indexées | Toute clé étrangère a un index dont elle est la première colonne, sauf exception listée avec sa raison | `store/schema_guards_integration_test.go` ; `store/testdata/unindexed_foreign_keys.txt` | en place (17 exceptions à la pose) |
| `errors.Is` | Aucune comparaison d'erreur par `==`, aucune assertion de type sur une erreur | `errorlint` dans `.golangci.yml` | en place |
| Variables d'environnement | Toute variable lue par le serveur (`config.go`, `main.go`) ou par ses sous-commandes (`cmd.go`) est posée par le service `server` ou `migrate` des deux fichiers compose, ou par l'`ENV` de l'image, et nommée dans le README ; toute variable de `.env.example` est lue par un fichier compose, et l'inverse | `config/deploy_test.go` | en place |
| Version de Node | Même version majeure pour l'image de build (`web/Dockerfile`), `@types/node` et le Node qui lance les tests, celui du shell Nix | `web/src/conventions.test.ts` | en place |
| Imports hors de `web/` | Aucun import relatif de `web/src` ne sort de `web/`, seul contexte de l'image du front (`npm run build` vérifie aussi les types des tests) | `web/src/conventions.test.ts` | en place (2026-11-14, après la branche) |
| Lecture de `x-order` (Go) | Seul `label.PropertyKeys` lit `x-order` ; `privacy.StripSchema` n'en retire que les clés cachées | `label/label_test.go` (`TestXOrderReadByLabelOnly`) | en place (2026-11-14, point du lot F tranché) |
| Budget du bundle | Chargement initial (chunk d'entrée et ses imports statiques, gzip) et précache du service worker sous leurs plafonds ; la police SVG de primeicons hors du précache ; la fiche d'un item n'embarque pas markdown-it | `web/scripts/bundle-budget.mjs`, `npm run budget` après `npm run build` | en place (lot G : 255 KiB pour 280, 3 854 KiB pour 4 100) |

## 5. Ce qu'un changement apporte

| Changement | Tests attendus |
| --- | --- |
| Nouvelle route | Cas tabulaires de handler (`runRouteCases`) : succès, 401 / 403, 404, 409 ou 422 selon le cas ; si la réponse dépend du lecteur, un cas par lecteur qui vérifie ce qui est retiré |
| Nouvelle requête SQL, verrou, déclencheur, migration | Test d'intégration du store ; pour un verrou, un test de concurrence |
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
| Tests unitaires Go, gardes G1 à G4 | `go` | `go test -race -shuffle=on ./...` |
| Intégration et profil de couverture | `go-integration` | `go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...` (tous les paquets) |
| Planchers Go | `go-integration` | `go run ./internal/tools/covercheck cover.out` |
| Tests du front, gardes G5 à G8, version de Node, planchers | `web` | `npm run test:coverage` (seuils dans `vite.config.ts`) |
| Budget du bundle | `web` | `npm run budget` après `npm run build` |
| Les deux images se construisent | `images-build`, sur les pull requests | `docker/build-push-action`, sans publication, `linux/amd64` |

Les gardes des lots A à G tournent avec ces suites. Hors CI : le modèle de pull request
(`.github/pull_request_template.md`) reprend la liste « terminé », et l'audit (`/audit`) compare la couverture aux
planchers et relève la taille des listes d'exceptions.

## 8. Non retenu, et pourquoi

- **Couverture du seul diff par un service tiers** (Codecov et semblables) : une dépendance externe de plus. Le cliquet
  et les gardes G1 et G5 répondent au même besoin : un code nouveau sans test fait échouer la CI.
- **Tests de mutation** : coûteux à faire tourner à chaque commit. À essayer ponctuellement sur `privacy` et `review`,
  où une assertion manquante coûte le plus.
- **Tests de bout en bout dans un navigateur** : à reconsidérer pour un parcours (connexion, ajout à une collection)
  avant l'ouverture publique. Les trois niveaux actuels voient les défauts relevés par les deux audits.
- **Viser 100 %** : `main`, les doubles de test et les appels de `client.ts` n'y gagneraient que des tests sans
  assertion.
