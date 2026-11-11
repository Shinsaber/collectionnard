# Politique de tests

Adoptée le 2026-11-11, à la suite de l'[audit du même jour](audits/2026-11-11.md) : deux phases entières avaient été
livrées avec 32 routes et 20 vues sans test, et rien ne l'avait signalé. Ce document dit ce qu'un changement doit apporter
comme tests, quels taux de couverture sont imposés, et ce qui le vérifie.

> **Mise en place.** Les contrôles automatiques décrits ici (planchers en CI, tests de garde G1 à G8) arrivent avec le
> lot 0 de [phases/correctifs-audit-2026-11.md](phases/correctifs-audit-2026-11.md). Tant qu'il n'est pas livré, les
> règles s'appliquent à la main, avec les commandes du § 2. Le tableau du § 7 dit ce qui est déjà automatique. Cette note
> est à retirer à la livraison du lot 0.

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
| Store, intégration | `internal/store/*_integration_test.go`, PostgreSQL réel | Le SQL : filtres, verrous, cascades, déclencheurs, contraintes, migrations | `go test -tags integration ./internal/store/` |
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
`connectorstest` (support de test). Un nouveau paquet de `internal/` entre dans la dernière ligne : 90 %.

`handler` et `store` portent les deux tiers des instructions : ce sont eux qui font l'ensemble.

### Frontend

Fournisseur **istanbul** de Vitest, sur `src/**/*.{ts,vue}` hors `*.test.ts`. Les quatre mesures sont, dans l'ordre :
instructions / branches / fonctions / lignes.

| Périmètre | Mesure | Plancher | Cible |
| --- | --- | --- | --- |
| Ensemble | 53,9 / 54,4 / 44,0 / 55,0 % | **53 / 54 / 43 / 54 %** | 65 % de lignes, 55 % de fonctions |
| `src/lib/**` (lecture des schémas, règles du front) | 85,2 / 82,5 / 85,9 / 86,8 % | **85 / 82 / 85 / 86 %** | 90 % de lignes |

Pour situer le reste (lignes) : `stores` 71 %, `components` 56 %, `composables` 53 %, `views/admin` 45 %, `views` 37 %,
`api` 28 % (`client.ts` est une suite d'appels que les tests remplacent par des doubles). 42 fichiers sont à 0 %.

**Pourquoi istanbul et pas v8.** Avec le fournisseur v8, la même suite affiche 63,4 % d'instructions : les 37 fichiers
qu'aucun test ne charge (dont 20 vues) y sont comptés pour zéro instruction, donc ne pèsent pas. Une vue ajoutée sans
test ne ferait pas baisser le taux. Istanbul les compte à 0 % (suite en 37 s contre 25 s sans couverture).

### Le cliquet

- **Un plancher ne baisse pas.** Seule exception : une décision du mainteneur, écrite à côté de la valeur avec la date
  et la raison (par exemple le retrait d'un code très testé).
- **Il se relève.** À la fin d'un lot, si la mesure dépasse un plancher de 2 points ou plus, le plancher passe à
  l'entier sous la mesure, dans le même commit. L'outil de contrôle le signale.
- **Où vivent les valeurs.** `server/coverage-floors.txt` et `test.coverage.thresholds` de `web/vite.config.ts` (lot 0).
  Les tableaux ci-dessus gardent le point de départ ; en cas d'écart, les fichiers font foi.
- **Pas d'exclusion de confort.** Ni fichier ajouté aux exclusions, ni commentaire `istanbul ignore`, pour passer un
  plancher. Les exclusions sont celles de ce document.

### Mesurer

```bash
# Backend (depuis server/ ; PostgreSQL démarré : `pg-start` depuis la racine du dépôt)
nix develop -c go test -tags integration -coverpkg=./... -coverprofile=/tmp/cover.out ./...
nix develop -c go tool cover -func=/tmp/cover.out | tail -1     # tout le module : 76,6 % le 2026-11-11
nix develop -c go tool cover -html=/tmp/cover.out               # ce qui n'est pas couvert, ligne par ligne

# Frontend (depuis web/) — à partir du lot 0, qui ajoute @vitest/coverage-istanbul et le script
nix develop -c npm run test:coverage
```

La dernière ligne de `go tool cover -func` compte tout le module ; le tableau exclut `main` et le support de test, d'où
78,7 % pour la même mesure. Le calcul par paquet est celui de `covercheck` (lot 0).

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

**Listes d'exceptions.** Un garde posé sur un code qui a déjà des écarts démarre avec une liste d'exceptions : un fichier
texte, une entrée par ligne, avec le constat ou la raison. Deux règles la font fondre :

- une entrée devenue inutile fait échouer le garde (corriger un écart oblige à retirer son entrée) ;
- ajouter une entrée est une décision du mainteneur, avec sa raison.

| Garde | Règle protégée | Où | État |
| --- | --- | --- | --- |
| Routes ↔ spec | Toute route est dans `api/openapi.yaml`, et l'inverse | `handler/routes_spec_test.go` | en place |
| Catalogues i18n | Mêmes clés en `fr` et en `en` | `web/src/i18n/i18n.test.ts` | en place |
| Composants Element Plus | La liste enregistrée correspond aux gabarits | `web/src/plugins/elementPlus.test.ts` | en place |
| G1 — routes testées | Chaque route reçoit au moins un succès et un refus dans les tests de handler | `handler`, enregistré par `testutil.NewTestServer` | lot 0 |
| G2 — codes d'erreur | Tout code émis est traduit en `fr` et `en`, listé dans le schéma `Error`, et son statut est déclaré par l'opération | `handler` | lot 0 |
| G3 — rien en dur | Aucun nom de type ni UUID des paquets dans le socle (Go, TypeScript) ni dans une migration postérieure à 013 | `internal/domains`, `web/src/conventions.test.ts` | lot 0 |
| G4 — paquets de domaine | Libellés `fr` et `en` complets, `x-order` complet, clés en snake_case ASCII, préfixes d'UUID, unicité | `internal/domains` | lot 0 |
| G5 — vues et composants testés | Tout `.vue` de `views/` et `components/` est importé par un test | `web/src/conventions.test.ts` | lot 0 |
| G6 — taille | Aucun `.vue` au-dessus de 400 lignes | idem | lot 0 |
| G7 — points uniques | `v-html`, `axios` et la lecture directe d'une clé `x-*` restent dans les fichiers prévus | idem | lot 0 |
| G8 — fixtures | `tests/fixtures/seed-schemas.json` correspond aux paquets | idem | lot 0 |
| Blocage et anonymat | Toute sorte de contenu acceptée par `POST /me/blocks` a son cas « auteur non nommé » (422), ou est déclarée toujours nommée | `handler` | lot A |
| Champs d'une proposition | Tout champ de `CatalogExport` est classé « admis » ou « refusé » dans une proposition | `handler` | lot B |
| Pas de secret dans un chemin | Aucune route ne porte de `{token}` ; le journal nginx n'écrit ni `Referer` ni query string | `handler`, `web/src/conventions.test.ts` | lot B |
| Clés étrangères indexées | Toute clé étrangère a un index, sauf exception listée | intégration du store | lot C |
| `errors.Is` | Aucune comparaison d'erreur par `==` | `errorlint` dans `.golangci.yml` | lot C |
| Variables d'environnement | Toute variable lue par `config` est dans `.env.example` et transmise par les deux fichiers compose, ou listée comme interne | `config` | lot D |
| Version de Node | Même version majeure dans `web/Dockerfile` et dans le shell Nix | étape de la CI | lot D |
| Budget du bundle | Taille du chunk d'entrée et du précache sous un plafond | script après `npm run build` | lot G |

## 5. Ce qu'un changement apporte

| Changement | Tests attendus |
| --- | --- |
| Nouvelle route | Cas tabulaires de handler (`runRouteCases`) : succès, 401 / 403, 404, 409 ou 422 selon le cas ; si la réponse dépend du lecteur, un cas par lecteur qui vérifie ce qui est retiré |
| Nouvelle requête SQL, verrou, déclencheur, migration | Test d'intégration du store ; pour un verrou, un test de concurrence |
| Nouveau code d'erreur | Réponse nommée dans la spec, traduction `fr` et `en` (garde G2) |
| Règle de visibilité ou de confidentialité | Test qui affirme l'absence, pour chaque lecteur non autorisé |
| Nouvelle vue, nouveau composant | Test de montage : rendu nominal, une interaction, un cas d'erreur (garde G5) |
| Fonction de `lib/`, règle pure Go | Tests par cas, bornes comprises |
| Nouvelle extension `x-*` | Lecture testée en Go et en TypeScript sur les mêmes cas ; aller-retour sans perte dans `SchemaBuilder` |
| Type ajouté ou modifié dans un paquet | Garde G4, fixtures régénérées (G8) |
| Tâche de fond | Test avec une horloge injectée, dont un échec partiel |
| Bug corrigé | Test de non-régression (§ 3) |

## 6. Écrire un test qui protège

- **Déterministe.** Pas de réseau (`connectorstest.NewSources(t)`), pas d'horloge réelle (injecter l'instant), pas
  d'attente fixe, pas d'ordre supposé entre tests : la CI lance Go avec `-shuffle=on`.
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

| Contrôle | Aujourd'hui | Avec le lot 0 |
| --- | --- | --- |
| Tests unitaires Go | `go test ./...` | `go test -race -shuffle=on ./...` |
| Intégration du store | `go test -tags integration ./internal/store/` | tous les paquets avec le tag, `-coverpkg=./...`, profil fusionné |
| Planchers Go | — | `covercheck` contre `server/coverage-floors.txt` |
| Tests du front | `npm test` | `npm run test:coverage`, seuils dans `vite.config.ts` |
| Gardes | routes ↔ spec, clés i18n, composants Element Plus | plus G1 à G8, puis ceux des lots B, C, D et G |
| Audit | relevé de la couverture par paquet | couverture comparée aux planchers, taille des listes d'exceptions |

## 8. Non retenu, et pourquoi

- **Couverture du seul diff par un service tiers** (Codecov et semblables) : une dépendance externe de plus. Le cliquet
  et les gardes G1 et G5 répondent au même besoin : un code nouveau sans test fait échouer la CI.
- **Tests de mutation** : coûteux à faire tourner à chaque commit. À essayer ponctuellement sur `privacy` et `review`,
  où une assertion manquante coûte le plus.
- **Tests de bout en bout dans un navigateur** : à reconsidérer pour un parcours (connexion, ajout à une collection)
  avant l'ouverture publique. Les trois niveaux actuels voient les défauts relevés par les deux audits.
- **Viser 100 %** : `main`, les doubles de test et les appels de `client.ts` n'y gagneraient que des tests sans
  assertion.
