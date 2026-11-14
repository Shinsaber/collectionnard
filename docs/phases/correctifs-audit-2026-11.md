# Correctifs de l'audit du 2026-11-11 — lots 0 et A à G

Branche `correctifs-audit-2026-11`, ouverte le 2026-11-11 depuis `main` (`6e3db72`). **Lots 0 et A à D livrés le
2026-11-11, lots E à G le 2026-11-13** : la branche est complète. Les décisions du mainteneur sont prises
(ci-dessous) ; les points « À trancher » des lots E à G ont reçu leur réponse le 2026-11-14 pour la plupart (« Après
la branche »), les autres attendent la sienne.

Source : le [rapport d'audit du 2026-11-11](../audits/2026-11-11.md), 37 constats ouverts (1 haut, 8 moyens, 28 bas),
nés pour la plupart des phases 6 et 7, jamais auditées. Le rapport dit ce qui ne va pas ; ce document dit dans quel ordre
on le corrige, quel correctif est retenu, et **quel test empêche chaque défaut de revenir**. Les règles de test
elles-mêmes (planchers de couverture, tests de non-régression, tests de garde) sont dans la
[politique de tests](../tests.md), écrite avec ce plan. Le résumé et les cases à cocher sont reportés dans
[`docs/conception.md`](../conception.md) § 8.

## Décisions du mainteneur

Prises le 2026-11-11. Les lots sont décrits selon elles ; plus rien n'attend.

| N° | Sujet | Décision | Écarté | Lot |
| --- | --- | --- | --- | --- |
| 1 | Blocage depuis un contenu anonyme (S-008) | **On ne bloque plus depuis un contenu qui ne nomme pas son auteur** : le bouton « Bloquer » y disparaît, « Signaler » suffit. Un blocage vise toujours un membre que le bloqueur sait nommer | Garder le blocage `anonymous` en le rendant sans effet sur le contenu signé ; le remplacer par un masquage du seul contenu (« Masquer cet avis ») | A |
| 2 | Clé `order` des relations (C-008) | **Extension `x-sort`** à la racine du RelationType | `order` documenté comme repli officiel | F |
| 3 | Version de Node (C-011) | **Node 26 partout** : flake, CI, image, `@types/node` | Retour à Node 22 dans l'image | D |
| 4 | Planchers de couverture | **Validés** : planchers et cibles de [tests.md](../tests.md) § 2 (Go 78 % puis 82 %, front 54 % de lignes puis 65 %) | — | 0 et E |
| 5 | Ce qu'un blocage masque (suite de la décision 1, après le lot 0) | **Les masquages ne s'appliquent qu'aux contenus dont l'auteur est nommé au lecteur** : un commentaire ou un article « Un membre » d'un bloqué n'est ni retiré ni marqué | Garder la limite acceptée en I-4 (ces contenus deviennent des traces) | A |
| 6 | Composants sans test propre, montés par le test d'un parent (G5, après le lot 0) | **Un composant sans fonctionnel peut être admis** ; un composant qui porte de la logique reçoit son test. Tri validé le 2026-11-13 à l'ouverture du lot E : sans fonctionnel = rend ses props, relaie des clics, sans état propre, sans appel d'API, sans valeur émise qu'il construit, et vraiment rendu par le test d'un parent (couverture) ; 22 admis sur 58 | Un test propre pour chacun, sans distinction | E |

La décision 1 n'est aucune des deux options proposées. Elle supprime le défaut au lieu de le contenir : sans blocage
anonyme, le bloqueur n'a plus rien à comparer avant et après. Ce qu'elle retire : un membre ne peut plus faire taire
lui-même l'auteur d'un contenu anonyme. Il le signale, et la modération tranche ; sur son propre avis ou son propre
article, il peut toujours fermer le fil. Le masquage par contenu reste une piste si le signalement ne suffit pas
(« Hors de cette branche »).

## Vue d'ensemble

| Lot | Contenu | Constats | Effort | Migration, paquets, API |
| --- | --- | --- | --- | --- |
| 0 | Filet : couverture mesurée en CI, tests de garde, dépendances | prépare tous les autres | moyen | — |
| A | Anonymat et blocage | S-008, S-011 | moyen | migration 028 (blocages anonymes supprimés, rupture) ; API : 422 sur un blocage depuis un contenu anonyme, sorte `friend_request`, 429 sur la création d'un prêt |
| B | Durcissement rapide | S-009, S-010, S-012, S-013, S-014 | petit | API : jeton d'un lien d'ami hors du chemin (rupture) |
| C | Modération et fiabilité | Q-013, Q-016, Q-017, Q-018, Q-019, Q-020, Q-023 | petit à moyen | migration 029 ; API : prêts d'un lot paginés (rupture) |
| D | Contrat | C-009, C-010, C-011, C-012, C-015, C-016, C-017 | petit | spec seule, sans rupture ; Node 26 (flake, `@types/node`) ; `TRUSTED_PROXY` retirée de `.env.example` |
| E | Tests | Q-005, Q-012, Q-024 | moyen | CI : intégration mélangée (`-shuffle=on`) ; planchers aux cibles ; `golang.org/x/crypto` 0.59.0 |
| F | Généricité | C-008, C-018, C-019, C-020, C-021, C-022 | moyen | migration 030 ; les sept paquets montent d'une version ; extension `x-sort` ; `label` des catégories d'images ; 422 déclaré sur `PUT /relation-types/{id}` |
| G | Documentation et dette | C-013, C-014, Q-014, Q-015, Q-021, Q-022, Q-025 | petit à moyen | API : `part_of` sur `GET /items/{id}/relations`, sans rupture ; CI : budget du bundle |

Ordre : le lot 0 d'abord, pour que chaque correctif suivant retire une entrée d'une liste d'exceptions au lieu de
reposer sur une relecture. Il est court et l'instance n'est pas ouverte au public : le constat haut (S-008) attend un lot,
pas une version. Le lot E (tests de `ModerationView`) précède le lot G (son découpage) : on teste avant de déplacer.
Les numéros de migration suivent l'ordre de livraison réel.

## Règles communes aux lots

1. **Le test d'abord.** Pour chaque constat : écrire le test de non-régression, le voir échouer, corriger
   ([tests.md](../tests.md) § 3). Le test porte un commentaire `// Audit S-008`.
2. **Les listes d'exceptions ne font que fondre.** Corriger un constat couvert par un garde, c'est retirer son entrée ;
   le garde échoue si elle reste.
3. **La couverture ne baisse pas.** Un lot qui fait monter une mesure de 2 points relève le plancher dans son commit.
4. **Un commit par lot** : `Lot A (audit 2026-11-11) : anonymat et blocage`. Contrat d'API d'abord quand une route change.
5. **Suivi.** Le commit du lot passe ses constats à `corrigé` dans [`docs/audits/suivi.md`](../audits/suivi.md) ; la
   colonne « Suite » nomme le lot et le test.
6. **Avant le dernier commit de la branche** : toute la CI, puis `govulncheck ./...` et `npm audit --audit-level=high`.

## Lot 0 — Filet : couverture mesurée, tests de garde

**Livré le 2026-11-11.** Aucun constat n'est corrigé ici. Le lot pose ce qui manquait pour que les phases 6 et 7
n'arrivent pas sans tests : une mesure qui fait échouer la CI, et des gardes qui démarrent avec la liste des écarts
connus.

**Dépendances** (rapport § 2, aucune imposée par un avis de sécurité)

- [x] Go : `go get -u ./... && go mod tidy` (`chi` 5.5.0, `pgx` 5.12.0, `x/image` 0.48, `x/term` 0.48, `x/text` 0.44),
      tests et intégration passés. `x/crypto` reste en 0.58 tant que GO-2026-5932 n'a pas de version étiquetée.
- [x] npm : `npm update` dans les plages déclarées (`vue` 3.5.45, `vite` 8.3.8, `vitest` 5.1.0, `pinia` 4.1.0,
      `vue-router` 5.5.0, `axios` 1.21.1, `element-plus` 2.14.8…). Les majeures (TypeScript 7, `vite-plugin-pwa` 2,
      `jsdom` 31) sont hors de cette branche ; `primeicons` 8 reste exclu pour sa licence.
- [x] La surcharge Go 1.27.4 de `flake.nix` reste tant que nixpkgs fournit 1.27.3.

**Couverture Go**

- [x] `server/internal/tools/covercheck` : programme Go sans dépendance, avec ses tests. Il lit un profil fusionné,
      dédoublonne les blocs, agrège par paquet, compare à `server/coverage-floors.txt`. Il échoue en listant périmètre,
      mesure et plancher ; il signale un plancher dépassé de 2 points ou plus, un paquet sans plancher et une ligne du
      fichier qui ne correspond plus à aucun paquet.
- [x] `server/coverage-floors.txt` : les planchers de [tests.md](../tests.md) § 2, une ligne par périmètre, la ligne
      `internal/...` valant pour tout nouveau paquet.
- [x] CI, job `go` : `go test -race -shuffle=on ./...`.
- [x] CI, job `go-integration` : `go test -tags integration -coverpkg=./... -coverprofile=cover.out ./...` puis
      `go run ./internal/tools/covercheck cover.out`. **Sans `-shuffle`** : voir « Écarts au plan ».

**Couverture front**

- [x] `@vitest/coverage-istanbul` en dépendance de développement, à la version de `vitest`. Pas le fournisseur v8 : il
      compte pour zéro les fichiers qu'aucun test ne charge (mesuré : 63,4 % au lieu de 53,9 %).
- [x] `vite.config.ts` : `test.coverage` avec `provider: "istanbul"`, `include: ["src/**/*.{ts,vue}"]`,
      `exclude: ["src/**/*.test.ts"]`, `thresholds` pour l'ensemble et pour `src/lib/**`.
- [x] Script `test:coverage` ; la CI le lance à la place de `npm test`. Dossier `coverage/` ignoré par git.

**Gardes côté Go** ([tests.md](../tests.md) § 4), listes d'exceptions `écart | constat` lues par `internal/guard`

- [x] **G1 — routes testées.** Les serveurs de test de `testutil` enregistrent méthode, motif chi et statut de chaque
      requête (`testutil/routes.go`). Le `TestMain` du paquet `handler_test` parcourt `Router()` (`chi.Walk`) après la
      suite et exige, pour chaque route, au moins un succès et un refus. Exceptions :
      `handler/testdata/untested_routes.txt`, **72 entrées** (33 routes sans aucun test, 12 sans succès, 27 sans refus).
      Sans effet quand `-run` filtre les tests ou qu'un test a échoué.
- [x] **G2 — codes d'erreur.** Relevé par `go/ast` des codes passés à `respondError`, à `writeError` et aux littéraux
      `model.APIError` (51 codes). Chaque code est une clé de `fr/errors.ts` et de `en/errors.ts`, et une valeur de
      l'`enum` du schéma `Error`, ajouté à la spec avec les 45 codes que sa description listait ; l'inverse aussi (un
      code traduit ou listé que le serveur n'émet plus échoue). Avec l'enregistrement de G1 : tout statut d'erreur
      répondu à un test est déclaré par l'opération. Exceptions : `handler/testdata/error_code_exceptions.txt`
      (**8 entrées**, les écarts de C-009) et `handler/testdata/undeclared_statuses.txt` (**6 entrées**, trouvées par le
      garde).
- [x] **G3 — rien en dur.** Un test de `internal/domains` charge les sept paquets, relève noms de types et UUID, et
      échoue si l'un apparaît en littéral dans le Go du serveur (hors `external/connectors`, `testutil` et tests) ou
      dans une migration postérieure à 013. **Aucun écart** : `domains/testdata/hard_coded.txt` est vide.
- [x] **G4 — paquets.** Pour chaque type : `x-title` et `x-description` en `fr` et `en`, `x-labels` de chaque propriété,
      `x-enum-labels` de chaque valeur d'enum d'une propriété du type, `x-order` complet, clés et valeurs d'enum en
      snake_case ASCII, préfixe d'UUID de sa sorte, unicité des noms. Exceptions :
      `domains/testdata/package_conventions.txt`, **22 entrées**, soit les onze RelationTypes de C-020.

**Gardes côté front** (`web/src/conventions.test.ts`, aides dans `web/tests/conventions.ts`, listes `web/tests/*.json`)

- [x] **G5 — vues et composants testés.** Tout `.vue` de `views/` et `components/` est importé directement par un
      `*.test.ts`. Exceptions : `tests/untested.json`, **108 entrées** (voir « Écarts au plan »).
- [x] **G6 — taille.** Aucun `.vue` au-dessus de 400 lignes. Exceptions avec leur taille, qui ne peut pas grandir :
      `tests/oversized.json`, `ModerationView` 550, `ItemDetailView` 460.
- [x] **G7 — points uniques.** `tests/single-points.json` : `v-html` dans les seuls fichiers listés (2 entrées, S-014) ;
      `axios` hors `api/client.ts` pour `isAxiosError` seulement (aucune) ; lecture directe d'une clé `x-*` dans
      `lib/schema.ts` et l'éditeur de schéma seulement (1 entrée : `lib/itemSearch.ts`, C-022) ; pendant de G3 sur
      `web/src`, hors catalogues i18n (aucune).
- [x] **G8 — fixtures.** `tests/fixtures/seed-schemas.json` comparé aux paquets lus sur disque. Exceptions :
      `tests/fixtures-missing.json`, les sept types d'avis (C-019).

**Outillage et documentation**

- [x] `.github/pull_request_template.md` : la liste « terminé » (tests de non-régression, planchers, gardes, docs,
      audits CVE).
- [x] Skill d'audit : `outils.sh` compare la couverture aux planchers (`go-couverture.txt`, `npm-test.txt`) et relève
      la taille de chaque liste d'exceptions ; `checklists/qualite.md` et `modele-rapport.md` les reprennent, pour suivre
      la tendance d'un audit à l'autre.
- [x] `CLAUDE.md` (règles 4 et 8, commandes), README « Vérifier avant un commit », `server/CLAUDE.md`, `web/CLAUDE.md` :
      les nouvelles commandes. [tests.md](../tests.md) : note « Mise en place » retirée, § 4 et § 7 à jour.

**Le lot est bon quand** — vérifié le 2026-11-11, chaque garde vu en échec puis remis en état :

- retirer la traduction de `not_lendable` dans `fr/errors.ts` fait échouer G2 ; un code inconnu aussi (trois écarts) ;
- retirer `health_test.go` fait échouer G1 (`GET /api/v1/healthz sans test`) ; une entrée inutile dans une liste aussi ;
- un littéral `"Series"`, un UUID de paquet ou une migration qui nomme un type font échouer G3 ; un libellé retiré d'un
  paquet fait échouer G4 ;
- une vue sans test fait échouer G5 ; un `.vue` de 401 lignes G6 ; `v-html`, `axios.get`, `s["x-order"]` ou
  `"Series"` hors des fichiers prévus G7 ; une fixture modifiée G8 ;
- un seuil relevé d'un point fait échouer `npm run test:coverage` ; `covercheck` échoue sous un plancher (ses tests).

**Mesures après le lot** : Go, ensemble 79,0 % (plancher 78), `handler` 73,9 %, `store` 76,1 % ; front
53,93 / 54,48 / 44,02 / 54,95 %, `src/lib/**` 85,19 / 82,46 / 85,95 / 86,85 %. Aucun plancher à relever.

**Écarts au plan**, à connaître pour les lots suivants :

1. **Pas de `-shuffle` sur l'intégration.** Mélangés, quatre tests du store échouent (`TestExportCatalog_Seed`,
   `TestImportCatalog_Idempotent`, `TestImportCatalog_RestoresEmptyDatabase`, `TestListItems_Filters`, graine
   `1794409739459888085`) : ils partagent une base et comptent sur l'état laissé par le seed. Les tests unitaires, eux,
   sont mélangés. Correction ajoutée au lot E.
2. **G1 voit plus large que Q-012.** Le rapport comptait 32 routes sans test et 7 à un seul cas, par lecture ; le garde
   en mesure 33 et 39 (dont `GET /items/{id}` et `GET /collections/{id}`, jamais testées en succès). Le lot E vide les
   72 entrées.
3. **G2 a trouvé six statuts non déclarés**, absents du rapport : 409 et 422 sur `PUT /item-types/{id}` et
   `PUT /collection-types/{id}`, 409 sur `POST /collections/{id}/items`, 404 sur `GET /external/{connector}/works`.
   Ajoutés au lot D. Les statuts de C-009 et C-010 (429 sur l'avis, 400 sur `/me/gifts`, 401 sur `/share*`) ne sont pas
   vus : aucun test ne les provoque encore.
4. **G5 démarre à 108 entrées, pas 33.** Les 33 de Q-005 ; 16 composants qu'aucun test ne charge, absents du rapport ;
   59 composants sans test propre, montés seulement par le test d'un parent. Décision 6 : ceux qui n'ont pas de
   fonctionnel peuvent être admis, le tri se fait à l'ouverture du lot E.
5. **`vue-tsc` épinglé en 3.3.13.** La 3.3.14 refuse du code valide (`ArticleSection.vue` : `auth.isAuthenticated`
   dans un gabarit). À réessayer à chaque audit.
6. **G4 ne demande un libellé qu'aux enums du premier niveau.** L'enum imbriqué `sources.source` (`bnf`, `wikidata`…)
   n'a de libellé dans aucun paquet ; il s'agit de noms propres de sources, hors du constat C-020.

## Lot A — Anonymat et blocage

**Livré le 2026-11-11.** Le seul constat haut. Décisions 1 et 5 : on ne bloque plus depuis un contenu qui ne nomme
pas son auteur, et un blocage ne masque que ce qui nomme le bloqué au lecteur. Migration `028`.

- [x] **S-008 — plus de blocage depuis un contenu anonyme.**
  - Règle, écrite dans [`interactions.md`](interactions.md) (paragraphe « Anonymat d'abord » d'I-4) et dans
    `server/CLAUDE.md` : un blocage vise un membre que le bloqueur sait nommer, et n'agit que sur ce qui nomme ce
    membre au bloqueur. Un contenu qui ne nomme pas son auteur — avis anonyme, commentaire ou article signé « Un
    membre », réponse « Auteur de l'avis » — se signale ; il ne se bloque pas, et aucun blocage ne le retire, ne le
    marque ni ne le refuse.
  - Serveur : `POST /me/blocks` depuis un tel contenu répond 422 `author_not_named`. `BlockUser` a perdu son paramètre
    `anonymous`, `model.Block` son champ. `user` reste absent de `/me/blocks` quand le profil du bloqué n'est plus
    visible du bloqueur.
  - Migration 028 : supprime les blocages `anonymous`, puis la colonne. Les convertir en blocages par nom nommerait
    l'auteur. **Rupture** : ces blocages sont perdus sans que le bloqueur soit prévenu (l'instance est en test) ;
    l'amitié et les recommandations qu'ils avaient supprimées ne reviennent pas.
  - Front : `BlockButton` n'est rendu que si la réponse nomme l'auteur (`author` présent) dans `ReviewCard`,
    `CommentThread` et `ArticleCard` ; « Signaler » ne change pas. `BlocksCard` garde « Un membre » pour un profil
    devenu invisible ; son texte d'aide dit la nouvelle règle.
  - Contrat : 422 `author_not_named` sur `POST /me/blocks` (spec, `enum` du schéma `Error`, `errors.ts` en `fr` et
    `en`) ; descriptions de `Block` et de `BlockCreate` réécrites.
  - **L'autre sens de la règle** (décision 5). Tout blocage étant nommé, ce qu'il masque désigne son auteur. Trois
    masquages ne s'appliquent donc plus qu'à ce qui nomme le bloqué au lecteur : la trace d'un commentaire
    (`shapeComments`), le retrait d'un article de la liste (`store/article.go`, prédicat SQL `profileNamed`), et la
    notification d'un fil retenue pour qui a bloqué l'émetteur (`notifyThread` : retenue seulement quand elle le
    nomme ; « Un membre a commenté » part à tous de la même façon). Ce troisième point n'était pas dans le plan : la
    notification qui manque aurait dit au bloqueur qui avait écrit.
  - Tests, écrits avant le correctif et vus en échec :
    - handler, `TestCreateBlock_OnlyFromNamedContent` (`block_test.go`) : cas tabulaires sur **toutes** les sortes de
      `content_kind` lues dans l'`enum` de la spec. Chacune a son cas « auteur non nommé » → 422, sans appel à
      `BlockUser`, ou est déclarée toujours nommée (recommandation, demande d'ami) ; une sorte ajoutée sans son cas
      échoue. C'est le garde « Blocage et anonymat » de [tests.md](../tests.md) § 4.
    - handler, `TestBlocked_CommentTraces` et `TestBlocked_UnnamedCommentNotifies` (`recommendation_test.go`) : le
      commentaire « Un membre » d'un bloqué n'est ni une trace ni nommé, et sa notification part.
    - intégration, `TestRecommendationsAndBlocks` : l'article d'un bloqué sort de la liste du bloqueur quand il le
      nomme, y reste quand le profil n'est plus visible ; `TestMigration028_DropsAnonymousBlocks`
      (`block_integration_test.go`) : base migrée jusqu'à 027, un blocage anonyme et un blocage par nom, puis 028 :
      seul le second reste, la colonne a disparu.
    - Vitest : `ReviewModeration.test.ts`, `CommentThread.test.ts`, et `ArticleCard.test.ts`, nouveau (son entrée
      quitte `tests/untested.json`, 107 entrées).
- [x] **S-011 — le blocage coupe aussi les prêts, les cadeaux et les demandes d'ami.**
  - Correctif : le rappel d'échéance n'est plus envoyé à l'emprunteur qui a bloqué le prêteur (`remindLoan`,
    `withoutBlockers`) ; modification et remise d'une réservation refusées (403 `blocked`) quand le propriétaire de la
    liste a bloqué l'offrant, à qui il reste l'annulation ; prêts à un membre limités à **120 par heure** et par compte
    (429 `rate_limited` ; un prêt sous un simple nom ne notifie personne et n'est pas compté) ; sorte `friend_request`
    acceptée par `POST /me/blocks` (`Store.GetFriendRequest` : le demandeur s'est nommé lui-même, comme l'expéditeur
    d'une recommandation), avec le bouton « Bloquer » sur une demande reçue (`FriendsPanel`).
  - La notification de remise n'a pas de filtre propre : la remise étant refusée, elle n'est jamais émise vers qui a
    bloqué l'offrant.
  - Contrat : `content_kind` gagne `friend_request` ; 429 sur la création d'un prêt ; 403 sur la modification et la
    remise d'une réservation. Le libellé du code `blocked` devient « Ce membre n'accepte pas vos interactions ».
  - Tests, écrits avant le correctif et vus en échec : `TestReservation_GiverBlockedByTheOwner` (`gift_test.go`),
    `TestReminders_BorrowerBlockedTheLender` et `TestRateLimit_Loans` (`loan_test.go`), le cas `friend_request` du
    tableau de `block_test.go`, `TestGetFriendRequest` (intégration), `FriendsPanel.test.ts` (blocage depuis une
    demande reçue).
  - Non traité, hors du correctif proposé par le rapport : un emprunteur ne peut toujours pas retirer une entrée de
    ses emprunts.

## Lot B — Durcissement rapide

**Livré le 2026-11-11.** Rupture d'API : les deux routes d'un lien d'ami (le front est le seul client).

- [x] **S-009 — une proposition ne porte que des items et des relations.**
  - Correctif : `checkPayload` suit `payloadRules`, qui classe chaque champ de `model.CatalogExport` par son nom JSON :
    gardé (`format`, `version`, `items`, `relations`), écarté (`exported_at`) ou refusé (les quatre méta-types, types
    d'avis compris : 422 `proposal_meta_types`). Un champ **absent du classement est refusé** : un champ ajouté à
    l'export ne passe plus par défaut. Une liste vide n'est pas un méta-type.
  - Le contrôle s'applique à la création, à la modification, et à l'acceptation quelle que soit l'origine de la
    charge : la correction du relecteur, ou la charge enregistrée (une proposition écrite avant le correctif).
  - Tests, vus en échec avant : `TestProposal_NoMetaTypeInPayload` (`proposal_test.go`) pour les quatre champs à la
    création, la correction du relecteur et la charge enregistrée, sans appel à `AcceptCatalogProposal`.
  - Garde : `TestPayloadRulesCoverCatalogExport` (`proposal_payload_test.go`) exige, par réflexion, que chaque champ
    de `model.CatalogExport` soit classé, et que seuls les quatre champs prévus soient gardés.
- [x] **S-010 — plus de jeton dans les journaux.**
  - Correctif : `"$http_referer"` retiré du `log_format colec` de `web/nginx.conf`. Le jeton d'un lien d'ami sort du
    chemin : `GET /friend-links?token=…` et `POST /friend-links/accept` (jeton dans le corps) remplacent les deux routes
    en `{token}` ; la page devient `/friend?token=…`.
  - `Referrer-Policy` passe de `strict-origin-when-cross-origin` à **`no-referrer`** (`nginx-security-headers.conf`).
    Hors du correctif prévu, voir la vérification ci-dessous : nginx écrit le `Referer` dans son journal d'erreurs
    quel que soit le format du journal d'accès. L'application ne lit le `Referer` nulle part.
  - L'ancienne page `/friend/:token` redirigeait vers la nouvelle, pour les liens déjà émis (7 jours) : tant
    qu'elle existait, ouvrir un ancien lien écrivait encore son jeton une fois dans le journal d'accès. **Retirée le
    2026-11-14**, avant tout déploiement, sur décision du mainteneur.
  - Gardes (`handler/guards_test.go`) : `TestNoSecretInPathNorLogs` — aucune route ne porte de jeton dans son chemin ;
    aucun `log_format` de `nginx.conf` n'écrit `$request`, `$request_uri`, `$args`, `$query_string`, `$http_referer`,
    `$http_authorization`, `$http_cookie` ni `$arg_*` ; tout `access_log` emploie un de ces formats (le format par
    défaut de nginx écrit la requête et le `Referer`). `TestReferrerPolicySendsNoPath` — la politique n'envoie jamais
    un chemin. Le premier garde protège aussi le correctif de S-003.
  - Tests, vus en échec avant : `TestFriendLinks` réécrit (jeton en paramètre et dans le corps, 400 sans jeton) ;
    côté front `friendLinks.test.ts`, `router/index.test.ts`, `FriendLinkView.test.ts`, `FriendLinksCard.test.ts`.
  - Vérification sur un vrai nginx (image `nginx-unprivileged`, configuration du dépôt, sans la stack complète pour
    ne pas toucher à une base existante), requêtes portant un jeton dans le `Referer` et dans la chaîne de requête :
    **journal d'accès**, 1 364 lignes sur 1 502 portaient un jeton avant le correctif, **aucune** après.
  - **Limite constatée, non corrigée** : sur une erreur vers le serveur (redémarrage, délai dépassé), nginx écrit dans
    son **journal d'erreurs** la requête complète, `request: "GET …?token=…"`, et le `Referer`. Ce format ne se règle
    pas. `no-referrer` supprime la part du `Referer` à la source ; reste le jeton d'un appel `?token=` (partage,
    invitation, lien d'ami) quand cet appel-là tombe en erreur. Le défaut existe depuis le correctif de S-003 et
    aucun audit ne l'a relevé. Deux pistes, à trancher par le mainteneur (« Hors de cette branche ») : abaisser le
    niveau d'`error_log` à `crit` (on perd le détail des pannes du serveur, le journal d'accès garde les 502), ou
    passer ces jetons dans un en-tête ou un corps plutôt que dans l'URL des appels d'API.
- [x] **S-012 — la copie hors ligne suit la session.**
  - Correctif : `redirectToLogin` (`api/client.ts`) efface la copie hors ligne et le cache des couvertures, comme la
    déconnexion volontaire, avant de quitter la page ; pas quand seul le réseau a manqué (`refreshAccessToken`
    distingue un refus du serveur d'une absence de réponse). `stores/offline.ts` ne relit la copie que si elle est
    celle du compte de la session (`accessTokenSubject()`), et efface celle d'un autre compte.
  - Aussi corrigé, même défaut hors du plan : une lecture publique rejouée en anonyme après un refus de session
    purgeait les jetons sans effacer la copie.
  - Tests, vus en échec avant : `sessionExpiry.test.ts` (401 non renouvelable, session révoquée, lecture publique
    rejouée), `offline.test.ts` (copie d'un autre compte, compte inconnu), `tokens.test.ts`. Deux cas gardent contre
    un effacement de trop : une coupure de réseau garde la copie, la copie du compte connecté est relue.
- [x] **S-013 — l'import d'une collection respecte les prêts.**
  - Correctif : dans l'import, même verrou et même contrôle que `UpdateCollectionItem` (ligne refusée sous les
    exemplaires prêtés) ; un lot prêté absent du fichier est une erreur (index −1, identifiant du lot), pas une
    suppression avec ses prêts ; `ReceiveGift` refuse de faire descendre le lot sous ses exemplaires prêtés
    (`ErrInvalidQuantity` → 422 `loan_exceeds_lot`, l'offrant n'est pas prévenu) ; motif de refus d'un article borné
    à 500 caractères (422).
  - Tests, vus en échec avant : intégration `TestImportCollection_KeepsLoans` (quantité sous les prêts, lot prêté
    absent, rien d'écrit ; quantité égale aux prêts acceptée) et `TestReceiveGift_KeepsLoans`
    (`loan_guards_integration_test.go`) ; handler `TestReceiveGift_CopiesOnLoan`, `TestRejectArticle_ReasonLength`.
  - Non traité, relevé par le rapport comme sans risque : l'import écrit `default_sort` sans le valider (il est
    revalidé à chaque lecture).
- [x] **S-014 — un seul `v-html`, et la décision le dit.**
  - Correctif : `review/MarkdownBody.vue`, seul gabarit à employer `v-html`, remplace ceux de `ReviewCard` et de
    `CommentThread` ; paragraphe « Jetons côté client » de [`conception.md`](../conception.md) § 5 et ligne de
    `web/CLAUDE.md` réécrits : le risque accepté repose sur markdown-it sans HTML, DOMPurify en liste blanche et la
    CSP. Le cookie `HttpOnly` reste à réévaluer avant l'ouverture publique.
  - Tests : `MarkdownBody.test.ts` ; `markdown.test.ts` gagne 31 entrées hostiles (balise `script`, attribut
    `onerror`, liens `javascript:`, HTML brut…). Elles passaient déjà, le rendu étant sûr ; vérifié par mutation
    (HTML brut activé : 3 échecs ; DOMPurify retiré : 5 ; les deux : 22).
  - Garde G7 : `MarkdownBody.vue` est l'emplacement prévu de `v-html`, la liste d'exceptions est vide.

**Mesures après le lot** : Go, ensemble 79,2 %, `handler` 74,5 %, `store` 76,2 % ; front 55,0 / 55,7 / 44,9 / 56,0 %,
`src/lib/**` 86,1 / 82,7 / 87,3 / 87,6 %. **Trois seuils du front relevés** (mesure supérieure de 2 points) :
instructions 53 → 55, lignes 54 → 56, fonctions de `src/lib` 85 → 87. La marge sur les instructions et les lignes est
mince (moins de 0,1 point) : tout code ajouté au front sans test fera échouer la CI. Listes d'exceptions : G5 106
(`FriendLinksCard` a son test), G7 1.

## Lot C — Modération et fiabilité

**Livré le 2026-11-11.** Migration `029` : clôture des signalements avec leur cible, six index. Rupture d'API : les
prêts d'un lot sont paginés (le front est le seul client).

- [x] **Q-013 — un signalement ne survit pas à sa cible.**
  - Correctif : déclencheurs `AFTER DELETE` sur `reviews`, `comments` et `item_articles` qui passent leurs signalements
    ouverts à `dismissed` (`handled_at = now()`, `handled_by` vide) ; ils couvrent les suppressions en cascade (item,
    fil supprimé avec son avis). Un quatrième déclencheur fait de même quand un commentaire devient une trace
    (`deleted_at`) : hors plan, même défaut. La migration ferme les orphelins existants.
  - `ModerationRecap` ne compte plus comme « classés sans suite » que les signalements fermés par un modérateur
    (`handled_by` renseigné) : sinon la clôture automatique aurait pesé sur le signaleur.
  - Test, vu en échec avant : intégration `TestReports_ClosedWithTheirTarget` (avis, article, commentaire effacé,
    commentaire devenu une trace, suppression de l'item ; rien chez le signaleur).
  - Limite écrite dans [`interactions.md`](interactions.md) : un auteur qui supprime son contenu signalé clôt le
    signalement sans décision. Garder une trace au journal de modération est une piste, hors lot.
- [x] **Q-017 — l'état d'une réservation est gardé en SQL.**
  - Correctif : `status = 'reserved'` dans l'`UPDATE` de la modification, `status <> 'received'` dans le `DELETE` de
    l'annulation, zéro ligne donnant `ErrConflict` (409 `gift_state`) ; `ReceiveGift` verrouille désormais le lot puis
    la réservation, comme `UpdateReservation`, qui verrouille le lot dans tous les cas.
  - Tests, vus en échec avant : intégration `TestReservations_StateGuardedInSQL` et
    `TestReservations_ConcurrentReceiveAndUpdate` (réception et modification lancées ensemble, vingt fois : la
    réception aboutit, la modification rend `ErrConflict`, rien d'autre) ; handler `TestReservation_StateChangedMeanwhile`.
  - Un test existant supprimait un cadeau reçu au niveau du store (« retrait de l'historique ») : il affirme
    maintenant le refus, conforme à P7-4c.
- [x] **Q-016 — le serveur attend la fin de `Shutdown`.**
  - Correctif : `runServer` (`main.go`) sert jusqu'au signal (`signal.NotifyContext`), cesse d'accepter, attend les
    requêtes en vol (10 s au plus), puis les tâches de fond (`sync.WaitGroup`), et rend alors la main.
  - Tests (`serve_test.go`) : une requête en vol est servie avant le retour et la tâche de fond est arrêtée ; passé le
    délai, le serveur renonce et le dit ; un serveur qui ne peut pas écouter le signale. Le premier échoue contre
    l'ancien comportement (vérifié par mutation : « returned while a request was still in flight »).
- [x] **Q-018 — un rappel en échec ne retient pas les autres.**
  - Correctif : `remindEach`, commune aux trois rappels : un envoi en échec est journalisé et laissé au passage
    suivant, chaque élément est marqué dès son rappel parti, un passage prend au plus 200 lignes (`reminderBatch`,
    `LIMIT` dans les trois requêtes, les plus anciennes d'abord). Pour un prêt, seul l'échec du rappel au prêteur
    compte : une fois celui-ci prévenu, le prêt est marqué.
  - Tests, vus en échec avant : handler `TestReminders_AFailureDoesNotHoldTheOthers`,
    `TestReminders_BorrowerFailureStillMarksTheLoan`, `TestGiftReminders_AFailureDoesNotHoldTheOthers` ; intégration
    `TestReminderQueries_AreBounded`.
- [x] **Q-019 — index des phases 6 et 7.**
  - Correctif : `friendships (requester_id)`, `gift_reservations (owner_id, status)`, `gift_reservations (item_id)`,
    `recommendations (item_id)`, `comments (author_id)`, `item_articles (author_id)`.
  - Vérifié sur une base peuplée (20 000 comptes, 60 000 amitiés) : `FriendIDs` passe d'un parcours séquentiel à un
    `BitmapOr` des deux index. `ListReceivedGifts` n'a pas été rejoué.
  - Garde, intégration : `TestForeignKeysAreIndexed` lit le catalogue PostgreSQL et exige, pour toute clé étrangère,
    un index dont elle est la première colonne. Exceptions : `store/testdata/unindexed_foreign_keys.txt`,
    **17 entrées** — douze références à un compte qui ne servent qu'à sa suppression (qui n'existe pas), quatre
    jonctions de méta-types de quelques dizaines de lignes, et `proposals.item_id`. À la pose, le garde relevait
    23 clés sans index.
- [x] **Q-020 — deux listes paginées.**
  - Correctif : `GET …/lots/{lotId}/loans` renvoie un `PaginatedResponse` (rupture) et `LotLoansDialog` pagine ;
    l'onglet des articles en attente est sorti de `ModerationView` dans `components/moderation/PendingArticles.vue`,
    paginé par 20. La vue ne pouvait pas grandir (garde G6) : elle passe de 550 à 446 lignes.
  - Tests, vus en échec avant : handler `TestListLotLoans_Paginated` et intégration du même nom ; Vitest
    `LotLoansDialog.test.ts`, `PendingArticles.test.ts` (dont `total: 150`, la page 2 se charge),
    `ModerationView.test.ts`. La route sort de la liste de G1 (71 entrées), `LotLoansDialog` et `ModerationView` de
    celle de G5 (104).
- [x] **Q-023 — `errors.Is` partout.**
  - Correctif : le linter `errorlint` (comparaisons et assertions de type) en a relevé **19**, pas six : dix-sept
    comparaisons par `==` ou `!=` dans dix fichiers du store et dans `handler/upload.go`, et les deux assertions de
    `store/helpers.go`. Toutes passent par `errors.Is` ou `errors.As`.
  - Garde : `errorlint` dans `.golangci.yml`.

**Mesures après le lot** : Go, ensemble 79,4 %, `handler` 74,8 %, `store` 76,3 % ; front 56,2 / 56,3 / 45,9 / 57,3 %. Seuils du front relevés : branches 54 → 56,
fonctions 43 → 45.

**À savoir pour le lot E** :

- `ModerationView.test.ts` ne couvre que l'onglet des articles (compteur, pagination). La file des signalements, le
  journal et l'historique restent à tester, et G5 ne le rappelle plus : la vue a quitté sa liste.
- Les nouveaux fichiers de tests d'intégration sont nommés pour passer après `integration_test.go`, dont
  `TestStatsAndTags` compte les collections du seed. C'est la dépendance à l'ordre déjà notée au lot 0.

## Lot D — Contrat

**Livré le 2026-11-11.** Décision 3 : Node 26 partout. La spec, des messages, la configuration et la CI : aucune
migration, aucune rupture d'API.

- [x] **C-009 — codes d'erreur des phases 6 et 7.** Traduction `fr` et `en` de `comments_closed` ; 429 déclaré sur
      `PUT /items/{id}/reviews/mine` ; `invalid_quantity` nommé sur l'ajout et la modification d'un lot ; 400 déclaré
      sur `GET /me/gifts` ; les six codes manquants ajoutés à l'`enum` du schéma `Error`.
      Tests écrits d'abord : `TestRateLimit_Reviews` (61e avis de l'heure) et `TestListMyGifts` (statut inconnu)
      provoquent les deux statuts que la spec taisait, et G2 les refuse tant qu'elle ne les déclare pas.
      `error_code_exceptions.txt` est vide.
- [x] **Statuts non déclarés, trouvés par G2 au lot 0.** 409 et 422 déclarés sur `PUT /item-types/{id}` et
      `PUT /collection-types/{id}` ; 404 sur `GET /external/{connector}/works`, et sur `…/editions` qui a la même
      cause (connecteur inconnu). Le 409 de `POST /collections/{id}/items` venait bien d'un test périmé : depuis la
      migration 020 (P7-1) deux lots du même item sont permis et le store ne renvoie plus ce conflit.
      `TestAddItemToCollection_Conflict` est retiré, et l'exemple du composant `Conflict` ne parle plus d'un item
      « déjà dans la collection ». `undeclared_statuses.txt` est vide.
- [x] **C-010 — réponses nommées des propositions.** Cinq composants de réponse (`ProposalState`, `ProposalQuota`,
      `ProposalInvalid`, `ProposalMetaTypes`, `OwnProposal`) pour les statuts qui ne portent qu'un code ; une
      description sur place là où un statut en porte deux (`proposal_state` et `proposal_conflict` à l'acceptation,
      `proposal_state` et `proposal_quota` à la soumission) : `proposal_conflict` n'a donc pas de composant à lui.
      `POST /external/{connector}/propose` nomme `connector_unavailable`, `proposal_quota` et `proposal_invalid`.
      401 déclaré sur les trois routes `/share*` ; 500 sur les quatre routes `/external/*` qui ne l'avaient pas.
- [x] **G2 étendu** (au-delà du plan). Le garde du lot 0 ne comparait que les statuts : une réponse 409 déclarée
      suffisait, quel que soit le code. Trois contrôles de plus, tous dans `handler/guards_test.go` :
  - tout **code** répondu à un test est nommé par la réponse de même statut — entre accents graves dans sa
    description, ou par son exemple (celui du composant pour une réponse partagée). Les serveurs de test
    enregistrent maintenant le code avec le statut (`testutil.Answer`). 24 écarts à la pose, tous corrigés dans la
    spec : `testdata/unnamed_codes.txt` naît vide ;
  - `TestSpecErrorResponsesNameACode` : toute réponse d'erreur au schéma `Error` nomme au moins un code de l'`enum`,
    qu'un test la provoque ou non. 25 écarts sur la spec d'avant, aucun après ;
  - `TestSpecDeclaresCommonErrors` : toute opération déclare 500, et 401 dès que le routeur y refuse un jeton
    invalide (le test envoie un jeton invalide à chaque route, hors des serveurs enregistrés pour ne pas fausser
    G1). Il retrouve seul les sept écarts de C-010.
- [x] **C-015 — `DomainInfo.review_types`.** Champ ajouté à `types.ts`, `required` dans la spec, nombre affiché sur la
      page « Domaines ». Test écrit d'abord : `DomainsView.test.ts`, « affiche le nombre de types d'avis d'un paquet ».
- [x] **C-016 — messages techniques.** `privacy.Visibilities` et `review.Visibilities` listent les visibilités ;
      `Valid`, `ValidVisibility` et les trois messages en sont construits, `friends` compris. Le plan nommait
      `privacy.Levels`, qui répond à une autre question (ce qu'un lecteur peut lire). « moderators only » devient
      « catalog editors only » (`respondEditorsOnly`) ; `isModerator` devient `canEditCatalog`. Pas de test de
      libellé ; `TestValid` couvre la liste.
- [x] **C-017 — spec.** Paramètre générique renommé `id` (54 usages) ; descriptions de `ConnectorUnavailable` (paquet
      de domaine du connecteur, `details.domain`) et de `TooManyRequests` (limite par IP de `/auth/*` et limites par
      compte des écritures sociales) réécrites. Vérifié par `npm run lint:openapi`.
- [x] **C-012 — `GRAPH_MAX_NODES` transmise.** Ligne ajoutée aux deux fichiers compose.
      Garde écrit d'abord, `config/deploy_test.go` : toute variable lue par le serveur (`config.go`, `main.go`) ou par
      ses sous-commandes (`cmd.go`) est posée par le service `server` ou `migrate` des deux fichiers compose, ou par
      l'image, et nommée dans le README ; toute variable de `.env.example` est lue par un fichier compose, et
      l'inverse. Pas de liste « internes » : `MIGRATIONS_DIR` et `SEED_FILE` sont reconnues par l'`ENV` du Dockerfile.
      Le garde a trouvé un second cas : `TRUSTED_PROXY`, proposée par `.env.example` alors que compose la fixe à
      `true`. Elle en est retirée (le README la décrit toujours pour un lancement sans compose).
- [x] **C-011 — Node 26 partout.** `nodejs_26` dans `flake.nix` (26.12.1, pris dans le cache binaire de nixpkgs),
      `@types/node` 26.6.6, README et `CLAUDE.md`. Toute la CI du front rejouée sous Node 26.
      Garde, dans `web/src/conventions.test.ts` plutôt que dans une étape de la CI, pour qu'il tourne aussi en
      local : l'image de build de `web/Dockerfile`, `@types/node` et le Node qui lance les tests (celui du flake)
      ont la même version majeure. Vu en échec sous Node 22. Job `images-build` : les deux images sont construites
      sur chaque pull request, sans publication, en `linux/amd64`.
      Effet de bord : npm 11 (livré avec Node 26) a réécrit des marques du verrou (`dev` retirée de 72 paquets,
      `devOptional` posée sur 9). Aucune version ne change hors `@types/node` et `undici-types` ; `npm ci` passe.

Mesures après le lot : Go 79,6 % (plancher 78), `handler` 75,3 % — **plancher relevé de 73 à 75** —, `store` 76,3 % ;
front inchangé (56,2 / 56,3 / 45,9 / 57,3 %). Listes d'exceptions : G1 70 (une de moins : `GET /me/gifts` a son
test), G2 vides.

## Lot E — Tests

**Livré le 2026-11-13.** Les listes d'exceptions de G1 et G5 fondent (70 → 0 et 104 → 22), les tests d'intégration
se mélangent, les planchers passent aux cibles. Les nouveaux tests ont trouvé cinq défauts, corrigés dans le lot
avec leur test de non-régression ; d'autres sont laissés au mainteneur (« À trancher » ci-dessous).

- [x] **Q-012 — les routes sans test.** Dix fichiers de cas tabulaires avec `runRouteCases`, un par domaine
      (`review_type_`, `me_`, `friend_link_`, `article_`, `moderation_`, `comment_`, `proposal_`, `catalog_`,
      `sharing_`, `account_routes_test.go`). Chaque succès vérifie ce que le handler passe au store (appelant, filtre,
      pagination, statut d'un article selon le rôle) ; quand la réponse dépend du lecteur, un cas par lecteur affirme
      ce qui est retiré, admin compris (nom d'un profil privé dans `/me/blocks`, auteur privé ou supprimé dans le fil
      d'un article, `owner` dans `/me/loans`, jeton et propriétaire dans `/me/friend-links`). `untested_routes.txt`
      est vide. G2 a trouvé un statut que la spec taisait : 400 sur `GET /collections` (`collection_type_id` qui
      n'est pas un UUID), déclaré.
- [x] **Tests d'intégration indépendants de leur ordre.** Huit tests échouaient une fois mélangés, et non quatre :
      `TestExportCatalog_Seed`, `TestImportCatalog_Idempotent`, `…_RestoresEmptyDatabase`, `…_ValidationErrors`,
      `TestCollectionType_AllowedItemTypes`, `TestListItems_Filters`, `TestStatsAndTags`, `TestLoans`. Tous comptaient
      ce que contient le seed dans une base où les autres tests écrivent : types (`TestBlocks`, `TestFriends`…),
      items, prêts en retard, et même des items devenus invalides après le changement de schéma de leur type (l'export
      ne se réimportait plus). Plutôt que de faire nettoyer chaque test qui écrit, le seed est préparé une fois dans
      une base modèle (`colec_test_seed`) ; la base partagée en est copiée (`CREATE DATABASE … TEMPLATE`), et chacun
      des huit prend sa propre copie, `seededStore(t, "colec_test_…")`. `createDatabase` sert aussi à `freshStore` et
      à l'import dans une base vide. `TestStatsAndTags` se resserre (8 items exactement, et non « au moins 8 ») ;
      `TestCollectionType_AllowedItemTypes` n'a plus à défaire sa restriction ; `collectionFile` prend le store en
      paramètre. Dix passes mélangées de suite, toutes vertes ; la CI ajoute `-shuffle=on` au job `go-integration`.
- [x] **Q-005 — vues et composants.** 83 fichiers de test : les 19 vues de la liste, `ModerationView` étendu à tous ses
      onglets (file, historique, articles à valider, journal ; 2 tests → 22, store `notifications` réel), les trois
      dialogues de lot montés pour de vrai, les 16 composants qu'aucun test ne chargeait, et les composants à logique.
      Seule frontière simulée, `@/api/client`, plus ce que jsdom n'a pas (presse-papiers, caméra, `indexedDB`,
      `createImageBitmap`, Cytoscape). ECharts n'est remplacé que dans les deux pages publiques (2 s de chargement de
      l'onglet Statistiques) ; aucun autre enfant n'est remplacé. Suite du front : 90 → 173 fichiers, 458 → 986 tests.
  - **Tri de la décision 6**, proposé à l'ouverture du lot et validé le 2026-11-13. Sans fonctionnel : le composant
    rend ses props (calculs d'affichage compris), relaie des clics, sans état propre, sans appel d'API, sans valeur
    émise qu'il construit. Il est admis s'il est vraiment rendu par le test d'un parent, ce que la couverture vérifie.
    24 proposés, **22 admis** : `PerspectiveToolbar` (9 % de ses lignes, jamais rendu) et `LoanFlag` (instancié, mais
    aucun test ne lui passait un lot prêté) ont reçu leur test, comme `ItemCollectionsCard`, remplacé par un bouchon
    dans le test d'`ItemDetailView`. `tests/untested.json` : 104 → 22 entrées, chacune « sans fonctionnel
    (décision 6) : monté par X.test.ts ».
  - **Données.** Schémas pris dans `tests/fixtures/seed-schemas.json`. La fixture n'a pas les types d'avis :
    `ReviewTypesView` et `ReviewForm` recopient `ComicReview` et `TrackReview` des paquets, avec leur origine.
- [x] **Store, au-delà du plan.** Dix requêtes n'avaient jamais tourné contre PostgreSQL (`SetPassword`,
      `CreateCollectionType`, `DeleteCollectionType`, `GetLoan`, `UpdateProposal`, `BlockedBy`,
      `DeleteRecommendation`, `UpdateRelation`, `ListReviewTypes`, `UpdateReviewType`). 26 tests d'intégration
      dans cinq fichiers (`metatype_`, `catalog_`, `social_`, `collections_`, `edges_integration_test.go`) : cas
      nominal et traduction des erreurs (introuvable, conflit, clé étrangère, contrainte), `fillModerationItem` pour
      les quatre sortes de cible, chaque cas de `describeDBError` à l'import. Noms uniques dans la base partagée,
      copie du seed pour ce qui compte toute la base ; cinq passes mélangées vertes.
- [x] **Q-024 — la redirection se vérifie.** `redirectToLogin` passe par `navigation.toLogin` (`api/client.ts`) ; les
      tests y posent un espion et affirment la redirection, ou son absence pour une lecture publique rejouée. Les
      assertions d'avant (`window.location.href` inchangé) ne prouvaient rien : jsdom ne navigue jamais. Les quatre
      lignes « navigation to another Document » disparaissent ; la sortie de `npm test` est propre.
- [x] **Défauts trouvés par les nouveaux tests**, corrigés avec un test vu en échec :
  - `ModerationView` : « Avis supprimé par son auteur » s'affichait sous un article signalé et sous un commentaire de
    son fil. La chaîne devient article, sinon avis, sinon message ; G6 tenu (446 lignes, comme avant) ;
  - `useTheme` lisait et écrivait `localStorage` sans garde (`useLang` en a une) : stockage refusé, l'import du
    module levait et l'application ne démarrait pas ; quota dépassé, la bascule changeait le libellé sans poser
    `html.dark`. `useTheme.test.ts` ;
  - `GraphView` : la légende des types n'apparaissait qu'au rendu suivant, les couleurs étant attribuées dans un
    objet non réactif pendant le dessin. `createTypeColors` reçoit l'objet réactif de la vue ;
  - `RecommendDialog` : un annuaire indisponible une fois restait en cache vide, plus aucune suggestion de toute la
    visite. Le test passait par fuite : la recherche différée d'`ElAutocomplete` (300 ms) d'un test précédent
    survivait au démontage ; `afterEach` la laisse tomber ;
  - `UpdateItem` (store) : des tags seuls sur un item inconnu butaient sur la clé étrangère de `item_tags`, et
    `PUT /items/{id}` répondait 500 au lieu de 404. `TestItem_WriteEdges`.
- [x] **Planchers.** Go : `handler` 75 → **82** (mesure 82,0 %), `store` 76 → **84** (84,2 %), ensemble 78 →
      **84** (84,3 %) ; les trois cibles (80, 80, 82) sont dépassées. Front : ensemble 55 / 56 / 45 / 56 →
      **82 / 79 / 72 / 83** (mesures 82,1 / 79,4 / 72,5 / 83,7 %), `src/lib` 85 / 82 / 87 / 86 → **90 / 85 / 92 / 92**
      (90,9 / 85,9 / 92,2 / 92,8 %). Restent à 0 % : `App.vue`, `main.ts`, `pwa.ts`.

Dépendance : `golang.org/x/crypto` 0.58.0 → 0.59.0 (GO-2026-5932, paru depuis le lot D ; le code ne l'atteignait pas).

**À trancher** (trouvé par les tests, laissé tel quel ; réponses du 2026-11-14 dans « Après la branche ») :

- `DynamicForm` : un `ElInputNumber` ramène à sa borne, dès le montage, une valeur enregistrée hors bornes (un prix
  négatif après un paquet qui resserre `minimum`) ; « Enregistrer » s'active sans saisie et 0 part à l'API sans
  avertissement. Le corriger touche au comportement du formulaire (garder la valeur et la signaler invalide) ;
- les libellés de confirmation et de succès de la modération parlent d'« avis » pour un commentaire ou un article
  (`moderation.confirm.dismiss`, `confirm.restore`, `done.hide`, `done.restore`) ;
- `PUT /me/password` répond 404 si la ligne du compte disparaît (chemin générique `handleStoreError`) ; la spec ne
  le déclare pas, la suppression de compte n'existant pas ;
- `BlockUser` vers un compte inconnu rend l'erreur brute de clé étrangère (le handler résout le compte avant :
  sans effet aujourd'hui) ;
- mineurs : `ProposalsView` lit le quota deux fois au chargement ; `MembersView` charge l'annuaire dès le montage,
  onglet « Amis » compris ; `ImageLightbox` ne s'ouvre que sur un changement de `visible` (ses trois appelants le
  montent fermé).

## Lot F — Généricité

**Livré le 2026-11-13.** Décision 2 : extension `x-sort`. Migration 030 ; chacun des sept paquets monte d'une version
(`collections` 8, `people` 5, `video` 7, `tv` 9, `books` 9, `music` 7, `games` 6). Les listes de G4, G7 et G8 sont vides.

- [x] **C-008 — extension `x-sort`.**
  - Serveur : `model.SortKeys` et `model.CheckSortKeys` (une à trois propriétés distinctes du schéma, `integer` ou
    `number`) ; refus 422 à la création et à la modification d'un type de relation, et à l'import du catalogue comme à
    l'installation d'un paquet (même importeur). Le tri SQL lit les clés dans le schéma du type de chaque ligne
    (`rt.attributes_schema -> 'x-sort' ->> i`), sans rien interpoler. La spec décrit `x-sort` ; G2 a fait déclarer le
    422 de `PUT /relation-types/{id}`, que la route répondait déjà pour un schéma invalide.
  - Front : `sortKeys`, `sortRank`, `compareRank` dans `lib/schema.ts`. Rang affiché : les valeurs jointes par un point
    (« #2.3 » pour disque 2, piste 3 ; « #3 » pour `["order"]`), le titre du badge nomme les clés (« Disque · Piste ») ;
    les clés du rang ne sont pas répétées en pastilles. `RelationTree` (tri et badge), `lib/relations.ts`
    (appartenance), `GraphView` (arêtes) ; « (n° 3) » passe par `t()` (`items.detail.partOfRank`). Saisie dans
    `SchemaRootCard` (liste à choix multiple des champs numériques, trois au plus) ; `SchemaBuilder` ne réémet que les
    clés encore numériques. La clé `order` n'apparaît plus dans le socle (Go hors connecteurs, TypeScript).
  - Paquets : `["order"]` sur `contains_saga`, `contains_work`, `contains_volume`, `contains_episode`, `released_as`,
    `credited` ; `["disc", "track"]` sur `includes_episode` ; `["disc", "position"]` sur `contains_track`, qui garde sa
    propriété `order` (numéro global de la piste), plus employée pour le tri.
  - **Migration 030, vérifié à l'ouverture du lot** : pour Merge3, `x-sort` est un tableau de scalaires. Posé sur le
    seul type local, la version suivante de `contains_track` aurait donné `["order", "disc", "position"]`. La
    migration pose donc `["order"]` sur le type **et** sur sa copie de référence (`meta_type_origins.base`) : le
    changement vient du socle, pas de l'instance, et la mise à jour remplace la valeur. Elle ne nomme aucun type.
  - Tests : `TestListItemRelations_SortKeys` (relations écrites dans le désordre, sorties par disque puis piste ; sans
    `x-sort`, l'ordre de création), `TestMigration030_SortByOrder`, `TestRelationType_SortKeys`, `TestCheckSortKeys`,
    l'import refusé dans `TestImportCatalog_RowErrors` ; G4 vérifie le `x-sort` des paquets ; Vitest : `lib`,
    `RelationTree`, `GraphView`, `ItemDetailView` (en anglais : « (no. 3) »), `SchemaRootCard`, `SchemaBuilder`.
    `migrationsBefore` sort de `TestMigration028` pour servir aux deux migrations.
- [x] **C-019 — l'éditeur de schéma ne perd rien.** `enum` et `x-enum-labels` d'un nombre réémis, `x-widget` inconnu
      gardé ; les sept types d'avis entrent dans `seed-fixtures.mjs` (54 schémas), G8 se vide. L'aller-retour compare
      désormais chaque schéma des paquets **en entier** (égalité profonde, avec les options de sa sorte comme
      `TypeEditorView`), plus les cas synthétiques `{type: "integer", enum: [3, 7, 12]}`, `x-widget: "color"`,
      `x-lendable`, `x-reservable`, `x-sort`. Il a trouvé trois écarts, aucun une perte : l'éditeur émettait un
      `x-order` vide pour les six types de relation sans propriété (il ne l'émet plus) ; la galerie `photos`
      d'`Ownership` était la seule des paquets sans `additionalProperties: false` (le paquet la ferme) ; `TrackReview`
      portait des `x-labels` et un `x-order` vides (retirés du paquet).
- [x] **C-020 — onze `x-description`**, en `fr` et `en`, dans `books` et `music`. G4 vide.
- [x] **C-021 — libellés des catégories d'images.** `label: {fr, en}` facultatif par catégorie, lu par
      `parseImageCategory`, affiché par `categoryLabel` (repli sur la clé) dans `ItemGallery`, `ImageGalleryField`, le
      recadrage et la caméra ; saisi dans `SchemaImageCategories` (une langue vidée part, puis le libellé) ; documenté.
      Les 36 catégories des paquets sont libellées, G4 l'exige. Le libellé suit le type : « Couverture » et
      « Quatrième de couverture » pour un tome, « Pochette » pour un album, « Jaquette » pour un jeu, « Face avant » et
      « Dos » pour une édition CD, DVD ou jeu. Test d'abord : `ItemGallery`, « Dos(1) » pour `back` d'une édition vidéo.
      `ImageGalleryField` reste à 400 lignes (G6).
- [x] **C-022 — une seule lecture des extensions.** `itemSearch.ts` passe par `orderedKeys` et `widgetOf` (G7 vide) ;
      `defaultImage` suit `x-order` (test : deux galeries). Le fichier de cas partagé
      `web/tests/fixtures/label-cases.json` (placé d'abord sous `server/`, déplacé le 2026-11-14 : voir « Après la branche ») est lu par `label_test.go` (rendu de `x-label`), `privacy_test.go` et
      `schema.test.ts` (ordre des clés). Il a montré l'écart attendu : hors `x-order`, le TypeScript gardait l'ordre de
      l'objet, qui pour un JSONB est celui de PostgreSQL ; il trie maintenant par clé, comme le Go. Deux tests figeaient
      l'ancien ordre (`attributeView`, `itemSearch`) et sont ajustés.
- [x] **C-018 — migration 013.** Exception consignée dans `CLAUDE.md` (règle 3) ; G3 interdit déjà qu'une migration
      postérieure nomme un type ou un UUID de paquet. La déclaration de retrait attend le premier retrait réel : le
      constat est `accepté` par le mainteneur le 2026-11-14.

Mesures après le lot : Go 84,3 % (`handler` 82,1, `store` 84,2, `model` 92,9) ; front 82,2 / 79,6 / 72,7 / 83,8 %.
Aucun plancher à relever. Listes d'exceptions : G4 22 → 0, G7 1 → 0, G8 7 → 0.

**À trancher** (à voir avec ceux du lot E, à la fin des lots ; réponses du 2026-11-14 dans « Après la branche ») :

- C-018 : passer le constat à `accepté`, ou concevoir maintenant la déclaration de retrait des paquets ;
- les libellés des catégories, en particulier les variantes par type (« Quatrième de couverture », « Pochette »,
  « Jaquette », « Face avant », « Dos ») ;
- le rang affiché « #2.3 » (valeurs jointes par un point) ;
- la galerie `photos` d'`Ownership` fermée (`additionalProperties: false`) : une clé autre qu'une catégorie ou
  `default_image` y serait désormais refusée ;
- trois lectures de `x-order` côté Go (`privacy.Properties`, `csvexport.Columns`, `collstats.fieldsOf`) suivent la même
  règle sans la partager.

## Lot G — Documentation et dette

**Livré le 2026-11-13.** Dernier lot de la branche. Une route reçoit un paramètre (`part_of`), sans rupture ; ni
migration, ni paquet. La liste de G6 est vide ; le garde du budget du bundle est en place.

- [x] **C-013, C-014 — documentation à jour.** README : phase 7 close, migrations et images de base renvoyées à leurs
      fichiers au lieu d'être recopiées, arborescence (dossiers `review/`, `moderation/`, `gifts/`, `loans/`…), quatre
      rôles, routes des phases 6 et 7 dans le tableau. `CLAUDE.md` : phase 7 close. `docs/conception.md` : la note quitte
      `Watching` et `CollectionItem` (§ 2 et § 4 : elle est un avis), tableau des types de collection réparé, rôle de
      modérateur complet (§ 5), « Phases 1 à 7 ». `server/CLAUDE.md` : six niveaux d'accès ; commentaire du paquet
      `handler` ; aide de `create-user` (`--contributor`, `--moderator`). `web/CLAUDE.md` : chemins `components/gifts/`
      et `components/loans/`, nouveaux composables et composants. Deux points du constat étaient déjà corrigés (les
      54 schémas au lot F, la liste des limites d'écriture). L'effet de `npm audit fix --force` a été vérifié à blanc :
      il rétrograderait six paquets annoncés majeurs, pas seulement eslint comme le disait le rapport.
      Garde, à l'audit : `outils.sh` écrit `docs.txt` (fichiers de `docs/` absents des deux tableaux, liens relatifs
      cassés, motifs périmés de C-013 et C-014), vu détecter un document et un lien posés pour l'essai.
- [x] **Q-014 — deux vues sous 400 lignes.** `ModerationView` 446 → 191 lignes : `ModerationTargetCard` (carte d'une
      cible signalée), `ModerationLog` (journal), `ModerationHistoryDialog` (historique d'un membre) dans
      `components/moderation/`, `useReasonPrompt` pour la saisie du motif, qui sert aussi `PendingArticles`.
      `ItemDetailView` 461 → 392 : `useItemReviews` (états des avis et des articles), `useRelationActions` (dialogues,
      suppression confirmée, pagination des relations), `components/review/lazy.ts`. Les 22 tests de `ModerationView` et
      ceux d'`ItemDetailView` passent sans modification ; 19 tests pour les nouveaux composants et le composable. G6 vide.
- [x] **Q-015 — file de modération en lots.** `fillModerationItems` charge commentaires, articles, avis, types d'avis,
      items, tags, signalements et récapitulatifs de la page par `= ANY($1)` : **111 requêtes → 10** pour une page de 20.
      Test d'abord, `TestModerationQueue_BatchedQueries` : un traceur pgx compte les requêtes (borne 12), et chaque entrée
      est comparée à l'ancien chargement cible par cible. `NewPgStoreFromConfig` pose le traceur. Changement voulu : une
      erreur de base que l'ancien code taisait (item, type d'avis, article d'un commentaire) fait échouer l'appel.
- [x] **Q-021 — poids de la fiche et du précache.** `ReviewSection` et `ArticleSection` par `defineAsyncComponent`
      (`components/review/lazy.ts`) : la fiche n'importe plus markdown-it ni DOMPurify. `globIgnores` retire la police SVG
      de primeicons du précache : 4 186 → 3 854 KiB. Garde `web/scripts/bundle-budget.mjs` (`npm run budget`, en CI après
      le build) : chargement initial ≤ 280 KiB gzip (mesure 255), précache ≤ 4 100 KiB, police SVG absente, fiche sans
      markdown-it. Vu échouer sur l'ancien montage (import statique, police précachée).
- [x] **Q-022 — appartenance au-delà de 100 relations.** `GET /items/{id}/relations?part_of=true` : les relations
      entrantes de composition seules (`ListPartOfPage`) ; la fiche les lit à part, quelle que soit la page où tombent
      les autres. Sous des sous-relations tronquées, `RelationTree` signale « … et n de plus, sur sa fiche », avec le
      lien. Tests d'abord : `TestListPartOfPage` (101 relations, l'appartenance créée en dernier),
      `TestListItemRelations_PartOf`, `ItemDetailView` (appartenance hors de la page), `RelationTree`. Le chargement des
      sous-relations sort dans `useSubRelations` (`RelationTree` 396 → 372 lignes). La spec décrivait encore le tri par
      `order` : corrigé (`x-sort`).
- [x] **Q-025 — `outils.sh` mesure juste.** Motif `from ['"]axios['"]`, hors tests : deux fichiers
      (`stores/auth.ts`, `stores/offline.ts`) ; colonne SchemaBuilder sur les huit fichiers de l'éditeur (`x-enum-labels`
      11, `x-widget` 8) ; `--name-status` complet ; repli « aucun » sur les deux sections muettes.
- [x] **Défaut trouvé par le découpage**, corrigé avec son test (vu en échec) : la dernière cible d'une page de la file
      traitée, la page rechargée était vide et le pager disparaissait ; la file revient à la page précédente, comme
      `PendingArticles`.

Mesures après le lot : Go 84,4 % (`handler` 82,1, `store` 84,3) ; front 82,4 / 79,7 / 72,8 / 84,0 % ; 1 053 tests du
front. Aucun plancher à relever. Listes d'exceptions : G6 2 → 0.

**À trancher** (avec ceux des lots E et F, à la fin des lots ; réponses du 2026-11-14 dans « Après la branche ») :

- textes de la modération : un article ou un commentaire supprimé depuis son signalement affiche « Avis supprimé par son
  auteur » ; un commentaire supprimé dont le fil existe encore montre le fil, sans bouton ni explication ;
- `NewPgStore` ne ferme pas le pool quand le premier ping échoue (antérieur au lot, laissé tel quel).

## Après la branche

- **2026-11-14 — l'image du front ne se construisait plus.** `docker compose up --build` échouait au
  `npm run build` (`vue-tsc -b` vérifie aussi les types des tests) : `schema.test.ts` importait le fichier de cas
  partagé du lot F depuis `server/internal/label/testdata/`, hors du contexte de l'image, qui est `web/` seul. Le
  fichier passe dans `web/tests/fixtures/label-cases.json` (les tests Go le lisent depuis là). Garde d'abord, vu en
  échec sur ce seul import : « Imports — rien hors de web/ » (`web/src/conventions.test.ts`), aucun import relatif de
  `src/` ne sort de `web/` (`import.meta.glob`, lu à l'exécution des tests seulement, n'est pas visé). Les deux
  images reconstruites. Leçon : reconstruire les images avant de clore un lot qui déplace des fixtures ou des imports
  (le job `images-build` ne tourne que sur une pull request).
- **2026-11-14 — points « À trancher » des lots E à G.** Réponses du mainteneur, appliquées avec leur test, vu en
  échec avant chaque correctif :
  - [x] **Textes de la modération** (lots E et G) : confirmations et messages de succès génériques (« Rétablir ce
        contenu ? », « Contenu masqué, auteur prévenu »…), valables pour un avis, un commentaire ou un article. Une
        cible supprimée depuis son signalement dit « Contenu supprimé depuis le signalement. », y compris un
        commentaire dont le fil reste affiché, qui n'avait ni décision ni explication. Le mainteneur proposait « Avis
        supprimé par la modération » : non retenu en attendant sa confirmation, car un modérateur ne supprime jamais
        (il masque, et le contenu masqué reste au journal avec « Rétablir ») ; seul l'auteur supprime, ou la cascade
        d'un item supprimé par un admin, et la migration 029 clôt alors les signalements : le message ne se voit plus
        que dans une course entre la lecture de la file et la suppression. Tests : `ModerationView.test.ts` (trois
        décisions sur un commentaire et un article), `ModerationTargetCard.test.ts` (trois sortes supprimées).
  - [x] **`PUT /me/password` répond 404** quand la ligne du compte a disparu : déclaré par la spec, vu par G2
        (`TestChangePassword_Refusals`).
  - [x] **Mineurs du front** : `ProposalsView` ne relit le quota qu'après un envoi (la carte le lit seule à son
        montage) ; `MembersView` charge l'annuaire à la première ouverture de son onglet, et réessaie après un échec ;
        `ImageLightbox` montée ouverte s'initialise (image demandée, défilement bloqué, focus). Tests dans les trois
        fichiers de test.
  - [x] **C-018** : `accepté` dans le suivi.
  - [x] **Lectures de `x-order` côté Go** : `label.PropertyKeys` est la seule ; `privacy.Properties` disparaît,
        `csvexport.Columns`, `collstats.fieldsOf`, `review.Rate` et le résumé des avis l'appellent. Cas partagés avec
        le TypeScript lus par `label_test.go` ; garde `TestXOrderReadByLabelOnly`, vu en échec sur `csvexport` et
        `collstats`.
  - [x] **`NewPgStore` ferme le pool quand le premier ping échoue** (`pingOrClose`) : sans effet visible jusqu'ici
        (chaque appelant quitte le processus sur cette erreur), le pool et sa goroutine de contrôle restaient
        ouverts. `TestPingOrClose_ClosesThePoolOnFailure`, sans PostgreSQL (port fermé).
  - **Estimé, non engagé** : l'enregistrement en deux étapes de `DynamicForm` (formulaire, puis liste des
    modifications, puis validation), demandé par le mainteneur pour la valeur hors bornes ramenée à sa borne.
  - [x] **`BlockUser` vers un compte inconnu** répond 404 (`ErrNotFound` sur la clé étrangère), et pas l'erreur
        brute de la base. Aucune énumération des comptes : un nom inconnu, un compte désactivé, un profil que le lecteur
        ne voit pas et un compte disparu depuis sa lecture donnent la même réponse, octet pour octet
        (`TestCreateBlock_SameAnswerForEveryUnreachableAccount`) ; `TestBlockUser_UnknownAccount`, vu en échec.
  - [x] **Redirection `/friend/:token` retirée** (lot B), avant tout déploiement : l'ancienne forme ne mène plus à
        aucune page (`router/index.test.ts`, vu en échec).
  - [x] **Majeures de Node ignorées par Dependabot**, comme celles de `postgres` : l'image `node` de `web/Dockerfile`
        est la seule que Dependabot voie (la CI prend le Node du shell Nix, npm est suivi à la main) ; une montée
        majeure se fait à la main aux trois endroits du garde de version.
  - [x] **Gardés tels quels**, sur proposition validée par le mainteneur : les libellés des catégories d'images, avec
        leurs variantes par type (« Quatrième de couverture », « Pochette », « Jaquette », « Face avant », « Dos ») ; le
        rang « #2.3 », que son infobulle explique déjà (« Disque · Piste ») ; la galerie `photos` d'`Ownership`
        fermée (`additionalProperties: false`), comme les 18 autres galeries des paquets, le formulaire n'y écrivant
        que les catégories et `default_image`.
  - **En attente d'une réponse** : la valeur hors bornes elle-même et les jetons dans le journal d'erreurs de nginx
    (« Hors de cette branche »).

## Constats sans test automatique

Six constats n'ont pas, ou pas entièrement, de test automatique :

- **S-010**, pour les journaux réels : le garde lit la configuration, pas la sortie des conteneurs. La vérification sur
  la stack se fait à la main, une fois.
- **C-013, C-014** : de la prose. Les motifs périmés sont relevés à chaque audit par `outils.sh`, pas en CI.
- **C-016** : un libellé technique ; le correctif le rend dérivé, donc sans objet de test.
- **C-017** : un renommage dans la spec, vérifié par `redocly lint`.
- **Q-025** : le script d'audit lui-même, vérifié en le relançant.

## Hors de cette branche

- **Jetons dans le journal d'erreurs de nginx** (constaté au lot B, S-010) : un appel `?token=` qui tombe en erreur
  côté serveur y est écrit en entier. À trancher : `error_log … crit`, ou jetons hors de l'URL des appels d'API
  (partage, invitation, réinitialisation, lien d'ami).
- **Masquage par contenu** (« Masquer cet avis », sans bloquer personne) : écarté par la décision 1. À reprendre si le
  signalement ne suffit pas face à un contenu anonyme.
- **Durcissement avant l'ouverture publique** (rapport § 7) : `limit_req` nginx sur les lectures publiques, plafond des
  notifications, journal de modération en ajout seul au niveau SQL, quotas d'envoi, `govulncheck -mode=binary` sur
  l'image. À traiter avec le cadre légal et le RGPD.
- **Outillage** : `MockStore` généré depuis l'interface `Store`, `types.ts` généré depuis la spec, catalogue i18n chargé
  à la demande, `article_count` dans le résumé des avis, sens des relations de contexte d'un avis.
- **Majeures npm** : TypeScript 7, `vite-plugin-pwa` 2, `jsdom` 31, un lot chacune.
- **`nix flake update`** : avec le retrait de la surcharge Go 1.27.4.
