# Politique de tests

Ce document dit ce qu'un changement doit apporter comme tests, quels taux de couverture sont imposés, et ce qui le
vérifie. Sa raison d'être : deux phases entières ont un jour été livrées avec 32 routes et 20 vues sans test, et rien ne
l'avait signalé.

Les numéros de section et les noms des gardes ne changent pas : des commentaires du code et de la CI les citent.

| Section | Contenu |
| --- | --- |
| [§ 1](#1-niveaux-de-tests) | Quel niveau de test pour quel défaut ; axe-core ; Playwright |
| [§ 2](#2-planchers-de-couverture) | Planchers de couverture et cliquet ; comment mesurer |
| [§ 3](#3-tests-de-non-régression) | Ce que laisse un bug corrigé |
| [§ 4](#4-tests-de-garde) | Les gardes en place, G1 à G24 et les autres |
| [§ 5](#5-ce-quun-changement-apporte) | Les tests attendus, par sorte de changement |
| [§ 6](#6-écrire-un-test-qui-protège) | Comment écrire un test utile |
| [§ 7](#7-ce-que-la-ci-vérifie) | Les contrôles de la CI, job par job |
| [§ 8](#8-non-retenu-et-pourquoi) | Ce qui a été écarté |

## Les quatre règles

1. **La couverture ne baisse pas.** Chaque périmètre a un plancher, vérifié par la CI. Un plancher ne se baisse pas sans
   décision du mainteneur ; il se relève dès que la mesure le dépasse nettement (§ 2).
2. **Un bug corrigé laisse un test.** Le test est écrit avant le correctif et vu en échec (§ 3).
3. **Une règle du projet qui se vérifie mécaniquement a son test de garde** (§ 4) : un écart corrigé une fois ne doit
   pas revenir plus tard.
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
| Navigateur | `web/e2e/*.spec.ts` (Playwright), sur une pile jetable | La mise en page réelle à 375, 768 et 1 280 px ; axe-core sur la page rendue ; deux parcours de bout en bout | `nix develop .#e2e -c npm run e2e` |
| Garde | § 4 | Une convention du projet, sur tout le code | avec les suites ci-dessus |

Choisir le niveau le plus bas **qui voit le défaut**. Un défaut de SQL ne se voit pas dans un test de handler : le
`MockStore` répond ce qu'on lui dit. Une règle de confidentialité appliquée en Go se teste au handler ; appliquée en
SQL, à l'intégration. Une mise en page ne se voit que dans un navigateur : jsdom ne calcule ni taille ni position.

### Accessibilité dans les tests de montage (axe-core)

`expectAccessible(wrapper, "Sujet")` (`web/tests/a11y.ts`) lance axe-core sur un composant monté, ou sur `document.body`
pour un contenu téléporté (dialogue, popover). Il compare les violations à `web/tests/a11y-known.json` : une violation
inconnue fait échouer le test, une entrée devenue inutile aussi.

- **Règles coupées** : celles qui demandent une mise en page (contraste, taille des cibles, défilement) et `region`, qui
  juge la page entière. Le garde G10 et le niveau navigateur s'en chargent.
- **Limite** : axe ne voit pas tout. Un popover exposé en infobulle et dont le focus reste dehors (U-005) passe ; le
  test du composant garde ce comportement à part.

### Le niveau navigateur (Playwright)

Il voit ce que jsdom ne peut pas voir : un bouton flottant sur la pagination, un nom écrasé sur un téléphone, une cible
trop petite.

**Pages contrôlées.** La liste `PAGES` de `web/e2e/layout.spec.ts` fait foi. Une page peut ouvrir un dialogue (`ouvrir`)
et ne mesurer que lui (`racine`). Trois projets : `mobile` (375 × 812, tactile), `tablette` (768 × 1024, tactile) et
`bureau` (1 280 × 800, souris).

**Règles** (`web/e2e/mesures.ts`, la dernière dans `layout.spec.ts`) :

| Règle | Ce qui est exigé |
| --- | --- |
| défilement | Pas de défilement en largeur, ni de la page, ni du corps d'un dialogue |
| cible | Au moins 44 × 44 px au toucher (WCAG 2.5.5) et 24 × 24 px à la souris (WCAG 2.5.8, exception d'espacement comprise) ; un lien dans une phrase est exempté |
| masqué | Une cible amenée au centre de l'écran n'est pas sous un élément fixe (bouton flottant, barre) |
| focus | Une cible focalisée au clavier n'est pas sous un élément fixe (WCAG 2.4.11) |
| coupé | Aucune cible ne dépasse d'un ancêtre qui rogne son contenu (`overflow: hidden` ou `clip`) |
| tronqué | Les textes que la page désigne (`entiers`) se lisent en entier, sans points de suspension |
| décalé | Dans une rangée flex, deux boutons voisins ne sont séparés que par `gap`, sans la marge d'Element Plus |
| hauteurs égales | Champs, sélecteurs et boutons d'une même rangée (`rangees`) ont la même hauteur |

S'y ajoutent les règles d'**axe-core** sur la page réelle (`web/e2e/axe.ts`), contrastes rendus compris, sur téléphone
et au bureau ; deux scénarios du bouton « retour » du navigateur ; et un scénario de l'en-tête collant d'un groupe
déplié. Les transitions sont coupées (`reducedMotion`) : une couleur mesurée en route n'est pas celle que voit le
lecteur.

**Ce qu'il ne vérifie pas.** Un lecteur d'écran réel, Firefox et Safari. Hors des deux parcours ci-dessous, les
comportements restent au niveau des tests de montage.

**Écarts connus.** `web/e2e/connus.json`, par projet : `page · règle · cible` → constat. Mêmes règles que les autres
listes (§ 4). Une cible est nommée par son rôle et son nom accessible ; à partir de trois semblables, par la première
suivie de « et semblables ». Renommer un bouton change donc sa clé.

**Parcours de bout en bout** (`parcours.spec.ts`, projet `parcours`, au bureau) :

- un membre invité s'inscrit en acceptant les conditions, crée une collection, y range un item, donne son avis, exporte
  ses données puis supprime son compte ;
- un visiteur signale un contenu illicite depuis le pied d'une page publique, puis suit son signalement.

Ils affirment ce que voit la personne, pas la mise en page. Un contrôle connecté se connecte lui-même (`connecter`) : le
cookie de session ne sert qu'une fois. Une fonction nouvelle qui change un de ces parcours y ajoute son pas.

**La pile jetable.** `web/e2e/stack.sh` démarre un PostgreSQL dans un dossier temporaire (port 55440), applique
migrations, paquets et seed, puis lance le serveur (18080) avec le rôle `colec_app`. `vite preview` sert le bundle de
production (4180) et relaie `/api`. Le projet `données` (`donnees.setup.ts`) crée par l'API ce que le seed n'a pas. Tout
disparaît à l'arrêt ; rien ne touche `./.pgdata` ni la base de docker compose. `E2E_PG_PORT`, `E2E_API_PORT` et
`E2E_WEB_PORT` changent les ports.

**Le navigateur.** Chromium vient de nixpkgs (`nix develop .#e2e`), jamais de `npx playwright install`.

**Captures avant / après.** `CAPTURES=avant nix develop .#e2e -c npm run e2e:captures`, changer, puis
`CAPTURES=apres …`. Les scènes de la liste `SCENES` (`captures.spec.ts`) sont prises en clair et en sombre, à 375 et
1 280 px, dans `web/e2e/captures/<étiquette>/` (ignoré par git). Elles servent à faire valider un changement visuel et
ne vérifient rien.

**Quand ajouter un contrôle.** Un défaut de mise en page corrigé ajoute sa page à `PAGES` si aucune ne le montre, avec
les données qui le font apparaître dans `donnees.setup.ts`. Une règle nouvelle va dans `mesures.ts`, avec un cas qui la
voit échouer.

## 2. Planchers de couverture

Les fichiers lus par les outils font foi ; les tableaux ci-dessous les reprennent.

### Backend Go

Profil fusionné des tests unitaires et d'intégration, en instructions (`-tags integration -coverpkg=./...`). Un paquet
peut donc être couvert par les tests d'un autre : les clients `bnf` ou `wikidata` par ceux des connecteurs, le store par
l'intégration. Valeurs : `server/coverage-floors.txt`.

| Périmètre | Plancher |
| --- | --- |
| Ensemble | **86 %** |
| `internal/handler` | **84 %** |
| `internal/store` | **84 %** |
| `internal/external/connectors` | **89 %** |
| `internal/dbmigrate` | **75 %** |
| `config` | **71 %** |
| Chacun des autres paquets de `internal/`, un nouveau compris | **90 %** |

Hors mesure : `main` (câblage du serveur ; l'arrêt propre a son test, Q-016), `internal/testutil` et `connectorstest`
(support de test).

### Frontend

Fournisseur **istanbul** de Vitest, sur `src/**/*.{ts,vue}` hors `*.test.ts`. Valeurs :
`web/scripts/coverage-floors.mjs`, lu par `vite.config.ts` et par le cliquet.

| Périmètre | Instructions | Branches | Fonctions | Lignes |
| --- | --- | --- | --- | --- |
| Ensemble | **88 %** | **87 %** | **81 %** | **89 %** |
| `src/lib/**` (lecture des schémas, règles du front) | **96 %** | **91 %** | **96 %** | **96 %** |

**Pourquoi istanbul et pas v8.** Le fournisseur v8 compte pour zéro instruction un fichier qu'aucun test ne charge : une
vue ajoutée sans test ne ferait pas baisser le taux. Istanbul la compte à 0 %.

### Le cliquet

- **Un plancher ne baisse pas.** Seule exception : une décision du mainteneur, écrite à côté de la valeur avec la date
  et la raison (par exemple le retrait d'un code très testé).
- **Il se relève.** Dès que la mesure dépasse un plancher de 2 points, il passe à l'entier sous la mesure, dans le même
  commit. Les deux outils échouent tant qu'il ne l'est pas (Q-027) : un plancher en retard, seulement signalé, y reste.
  `covercheck` le vérifie côté Go, `web/scripts/coverage-ratchet.mjs` côté front, après Vitest. La valeur commune de
  90 % des autres paquets Go n'est pas concernée.
- **Marge.** Un plancher posé juste sous la mesure ne voit pas tout : un petit ajout sans test peut passer. Les gardes
  G1 et G5 voient le reste : une route ou un `.vue` sans test échoue quelle que soit sa taille.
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

- `covercheck` échoue en nommant le périmètre, sa mesure et son plancher. Il échoue aussi sur un paquet sans plancher et
  sur une ligne du fichier qui ne correspond plus à rien.
- `coverage-ratchet.mjs` échoue aussi sur un motif qui ne désigne aucun fichier.
- **Mémoire de la suite du front.** `vmMemoryLimit` (`web/vite.config.ts`) remplace un worker dont le tas dépasse
  800 Mo. Sans lui, la suite montait à plus de 6 Go : dans un conteneur plafonné, elle passait en swap et un test pris
  au hasard échouait en « timed out in 5000ms ». Devant cette erreur sur un test rapide, regarder la mémoire avant
  d'allonger le délai.
- `go tool cover -func` compte tout le module, `main` et support de test compris : son total diffère de celui de
  `covercheck`.

## 3. Tests de non-régression

Pour tout bug corrigé : constat d'audit, retour d'un utilisateur, défaut trouvé en développant.

1. Écrire le test qui reproduit le défaut, au niveau le plus bas qui le voit.
2. **Le voir échouer.** Un test jamais vu en échec ne prouve rien.
3. Corriger, relancer.
4. Livrer test et correctif dans le même commit.

- **Trace.** Le nom du test dit le comportement attendu ; un commentaire cite l'origine (`// Audit S-008`,
  `// Retour v0.4.1 : …`). `grep -rn 'Audit S-008'` retrouve le test. Le suivi de l'audit en cours le nomme quand le
  constat passe à `corrigé` ; pour un constat ancien, voir [decisions.md](decisions.md) § 13 et 14.
- **Le comportement, pas l'implémentation.** Pour une règle de confidentialité, le test affirme ce qui est **absent** de
  la réponse, pour le lecteur qui ne doit pas le voir, admin compris.
- **La classe, pas seulement le cas.** Si le défaut peut se reproduire ailleurs sous la même forme (un code d'erreur
  sans traduction, une variable d'environnement non transmise par compose, un jeton dans un chemin), le correctif ajoute
  ou étend un test de garde (§ 4) plutôt qu'un seul cas.

## 4. Tests de garde

Un test de garde parcourt tout le code, ou toute une configuration, pour vérifier une convention. Il échoue en nommant
le fichier fautif et la règle.

**Listes d'exceptions.** Un garde posé sur un code qui a déjà des écarts démarre avec une liste : une entrée par écart,
avec sa raison. Côté Go, des fichiers `écart | raison` lus par `internal/guard` (`server/internal/*/testdata/`) ; côté
front, des fichiers JSON (`web/tests/`). Deux règles les font fondre :

- une entrée devenue inutile, ou sans raison, fait échouer le garde : corriger un écart oblige à retirer son entrée ;
- ajouter une entrée est une décision du mainteneur, avec sa raison.

**Listes de déclarations.** Certains gardes ne listent pas des écarts, mais ce que le code a le droit de détenir :
stockages du navigateur (G13), cookies (G15), colonnes qui nomment un membre (G16). Mêmes règles : ce que le code
détient sans déclaration fait échouer le garde, une déclaration que rien ne justifie aussi. Ces listes ne fondent pas :
elles suivent ce que l'application garde des personnes ([cadre-legal.md](cadre-legal.md) § 2.1).

**Exceptions restantes.** Toutes les listes d'exceptions sont vides, sauf trois :

| Liste | Entrées | Ce qu'elles admettent |
| --- | --- | --- |
| `web/tests/untested.json` (G5) | 18 | Composants sans fonctionnel, rendus par le test d'un parent |
| `server/internal/store/testdata/unindexed_foreign_keys.txt` | 5 | Clés étrangères dont l'index ne servirait pas |
| `web/tests/a11y-known.json` | 1 | Deux navigations au même nom, jamais affichées ensemble hors de jsdom |

Dans les tableaux, les chemins Go partent de `server/internal/`, sauf mention contraire. Les gardes marqués
« intégration » demandent PostgreSQL.

### Contrat de l'API

| Garde | Règle protégée | Où |
| --- | --- | --- |
| Routes ↔ spec | Toute route est dans `api/openapi.yaml`, et l'inverse | `handler/routes_spec_test.go` |
| G1 — routes testées | Chaque route de `Router()` reçoit au moins un succès (statut < 400) et un refus dans les tests de handler. Les serveurs de test enregistrent chaque réponse, `TestMain` compare après la suite ; pas avec `-run`, `-skip` ni `-list`, ni après un échec | `handler/guards_test.go`, `testutil/routes.go` ; `handler/testdata/untested_routes.txt` |
| G2 — codes d'erreur | Tout code émis est traduit en `fr` et `en` et listé dans l'`enum` du schéma `Error`, et l'inverse. Tout statut d'erreur répondu à un test est déclaré par l'opération, et son code nommé par la réponse de ce statut. Toute réponse d'erreur nomme au moins un code. Toute opération déclare 500, et 401 quand elle refuse un jeton invalide. Toute écriture qu'arrêtent des conditions à accepter nomme `terms_pending` dans son 403 (S-026) | `handler/guards_test.go` (`TestErrorCodes`, `TestSpecErrorResponsesNameACode`, `TestSpecDeclaresCommonErrors`, `TestSpecDeclaresTermsPending`, `TestMain`) ; `error_code_exceptions.txt`, `undeclared_statuses.txt`, `unnamed_codes.txt` |
| Contenu de la spec | Un schéma de réponse déclare `required` tout champ que le serveur écrit toujours, et lui seul (C-032). Tout paramètre de requête lu par un handler est déclaré, et l'inverse (C-033). Les sortes de notification et les langues sont les mêmes dans la spec, en Go et dans le front (C-031, C-037) | `handler/spec_schemas_test.go` |
| Routes réservées à un rôle | Toute route dont la spec déclare un 403 `forbidden` est vue refuser par un test (C-033) | `handler/guards_test.go` (`TestMain`, comme G1) |
| Champs d'une proposition | Tout champ de `CatalogExport` est classé : gardé, écarté ou refusé dans une proposition (S-009) | `handler/proposal_payload_test.go` |
| Blocage et anonymat | Toute sorte de contenu acceptée par `POST /me/blocks` (lue dans l'`enum` de la spec) a son cas « auteur non nommé », ou est déclarée toujours nommée (S-008) | `handler/block_test.go` |

### Paquets de domaine et schémas

| Garde | Règle protégée | Où |
| --- | --- | --- |
| G3 — rien en dur | Aucun nom de type ni UUID des paquets en littéral dans le socle : Go hors connecteurs et support de test, migrations, TypeScript | `domains/guards_test.go` (`TestNothingHardCoded`), `hard_coded.txt` ; `web/src/conventions.test.ts` |
| G4 — paquets de domaine | `x-title` et `x-description` en `fr` et `en` ; `x-labels` de chaque propriété ; `x-enum-labels` de chaque valeur ; `x-order` complet ; clés et valeurs d'enum en snake_case ASCII ; forme et unicité des noms ; préfixe d'UUID de la sorte ; `x-sort` sur des propriétés numériques d'une relation ; libellés des catégories d'images ; `x-help` en `fr` et `en` et aucune `description` de premier niveau ; `x-third-party` sur un texte d'un type d'item | `domains/guards_test.go` (`TestPackageConventions`), `package_conventions.txt` |
| G17 — vocabulaire commun | Une notion porte la même clé et la même forme dans tous les paquets : clés remplacées (`synopsis`, `ean`…), `isbn` et `barcode` en listes, `title` et `description` en `i18n-text`, codes de langue et de pays, dates, années, `genres`, `status` ([domaines/commun.md](domaines/commun.md)) | `domains/vocabulary_test.go`, `vocabulary.txt` |
| Cohérence des paquets | Identifiants uniques, schémas valides, sources et cibles connues, paquets requis présents | `domains/domains_test.go` (`TestPackages`, `TestRequirements`) |
| G8 — fixtures | `web/tests/fixtures/seed-schemas.json` correspond aux paquets (60 schémas, types d'avis compris) | `web/src/conventions.test.ts` ; `fixtures-missing.json` |
| Libellés Go ↔ TypeScript | `internal/label` et `web/src/lib/schema.ts` rendent les mêmes libellés et le même ordre des clés, sur les cas de `web/tests/fixtures/label-cases.json` | `label/label_test.go`, `web/src/lib/schema.test.ts` |
| Lecture de `x-order` (Go) | Seul `label.PropertyKeys` lit `x-order` ; `privacy.StripSchema` n'en retire que les clés cachées | `label/label_test.go` (`TestXOrderReadByLabelOnly`) |
| Éditeur de schéma sans perte | Chaque schéma des paquets traverse `SchemaBuilder` et en ressort identique | `web/src/components/common/SchemaBuilder.test.ts` |

### Base de données et vie privée

| Garde | Règle protégée | Où |
| --- | --- | --- |
| Clés étrangères indexées (intégration) | Toute clé étrangère a un index dont elle est la première colonne (Q-019) | `store/schema_guards_integration_test.go` ; `unindexed_foreign_keys.txt` |
| Droits du rôle du serveur (intégration) | `colec_app` lit et écrit toute table, sauf `moderation_log` (`SELECT, INSERT`) et `schema_migrations` (`SELECT`). Il ne touche pas au schéma, ne vide pas une table et n'efface le journal que par `purge_moderation_log`, qui garde deux ans (S-021) | `store/app_role_integration_test.go` (`TestAppRoleGrants`, `TestAppRoleLimits`) |
| Références suivies par une fusion (intégration) | Toute colonne qui référence `items` est traitée par `MergeItems` et figure dans `MergedReferences` | `store/item_merge_integration_test.go` (`TestMergeCoversItemReferences`) |
| Auteur de l'historique | Toute transaction qui écrit `items` ou `item_relations`, même par une autre fonction, s'ouvre par `s.begin` : avec `pool.Begin`, l'historique n'a pas d'auteur (Q-045) | `store/actor_guard_test.go` (`TestCatalogWritesHaveAnAuthor`) |
| Requêtes de démonstration (intégration) | Chacune des dix requêtes de `db/queries_test.sql` trouve quelque chose dans le seed | `store/queries_integration_test.go` (`TestDemonstrationQueries`) |
| G13 — stockages du navigateur déclarés | Seuls `lib/storage.ts` (registre : clé, stockage, motif d'exemption, durée), `lib/offlineDb.ts` et `lib/offlineCovers.ts` touchent aux stockages, chacun à ses API. Aucun cookie posé par le script ; aucun nom de base ou de cache en dur ; chaque entrée du registre sert encore. La politique de confidentialité liste le registre | `web/src/conventions.test.ts` |
| G14 — aucune origine tierce | La `Content-Security-Policy` du front n'autorise que `'self'`, `'none'`, `'unsafe-inline'`, `'wasm-unsafe-eval'`, `data:` et `blob:`, et a un `default-src` ; `index.html` ne charge rien d'ailleurs. Un tiers obligerait à revoir le consentement ([cadre-legal.md](cadre-legal.md) § 2.1) | `handler/guards_test.go` (`TestCSPNamesNoThirdParty`) |
| G15 — cookies déclarés | Tout cookie posé par le serveur est un `http.Cookie` au nom littéral, déclaré avec sa finalité ; aucun en-tête `Set-Cookie` écrit à la main | `handler/guards_test.go` (`TestCookiesAreDeclared`) ; `cookies.txt` |
| G16 — carte des données personnelles (intégration) | Toute clé étrangère vers `users`, avec sa règle `ON DELETE`, et toute colonne de `users`, `closed_accounts`, `content_traces` et `reserved_usernames` sont déclarées, avec leur sort à la suppression du compte et leur présence dans l'export. De même les cibles sans clé étrangère (`target_id`, C-024). Une colonne copiée dans `closed_accounts` le dit | `store/schema_guards_integration_test.go` (`TestPersonalDataIsMapped`, `TestClosedAccountColumnsReferToClosedAccounts`) ; `personal_data.txt` |
| Export du compte ↔ carte | Toute table dont la carte déclare une colonne exportée a sa section dans `GET /me/export`, et l'inverse | `store/account_sections_test.go` (`TestAccountExportCoversPersonalData`) |

### Déploiement et sécurité

| Garde | Règle protégée | Où |
| --- | --- | --- |
| Pas de secret dans un chemin ni dans un journal | Aucune route ne porte de jeton dans son chemin, ni la spec en paramètre de requête. Le journal d'accès de nginx n'écrit ni `Referer` ni chaîne de requête. `Referrer-Policy` n'envoie jamais un chemin | `handler/guards_test.go` (`TestNoSecretInPathNorLogs`, `TestReferrerPolicySendsNoPath`) |
| Lectures publiques limitées par adresse | Les chemins publics (`/public`, `/share`, `/legal`, `/notices`) passent par la zone `public_reads` de nginx, les autres non ; une IPv6 y compte pour son /64 | `handler/guards_test.go` (`TestNginxLimitsPublicReads`) |
| Variables d'environnement | Toute variable lue par le serveur ou ses sous-commandes est posée par les deux fichiers compose, ou par l'image, et nommée dans le README. `.env.example` et compose nomment les mêmes | `server/config/deploy_test.go` |
| Secrets publiés | Tout `JWT_SECRET` écrit dans le dépôt est dans `PublicJWTSecrets`, que le serveur refuse derrière un proxy, et l'inverse (S-029) | `server/config/config_test.go` (`TestPublicSecretsListTheRepository`) |
| Déploiement d'exemple durci | `web` publié sur `127.0.0.1` seulement (S-020) ; serveur connecté avec `colec_app` (S-021) ; journaux bornés, leur dossier en `2770` (S-028) ; conteneurs sans capacité, une seule empreinte par action de la CI, `npm ci --ignore-scripts` (S-030) ; fichiers des images à root, lisibles par tous, sans `--chown` | `server/config/deploy_hardening_test.go` |
| Scripts de sauvegarde et de restauration | Les scripts de `deploy/`, rejoués par bash avec des doubles de restic et de compose. La restauration cherche ses instantanés avant tout, restaure à côté, défait ce qu'elle a restauré sur un échec, ne permute qu'après lecture ; l'essai efface sa copie ; la sauvegarde laisse la purge à une autre machine si on le demande (S-018, S-019) | `server/config/deploy_scripts_test.go` |
| Notices des modules Go | Tout module compilé dans le serveur a un fichier de licence, que la construction de l'image réunit | `tools/notices` (`TestEveryModuleOfTheServerHasALicence`) |
| Renvois aux décisions | Un fichier qui cite « décision N » dit de quelle section de [decisions.md](decisions.md) : § 9, 11 et 13 numérotent chacune depuis 1 (C-042) | `server/config/decision_refs_test.go` |
| Numéro de version | `CHANGELOG.md` (premier titre), `web/package.json`, `web/package-lock.json` et la spec annoncent la même version ; l'étiquette git donne celle des images | `server/config/version_test.go` |
| `errors.Is` | Aucune comparaison d'erreur par `==`, aucune assertion de type sur une erreur (Q-023) | `errorlint` dans `server/.golangci.yml` |

### Front

Sauf mention contraire, dans `web/src/conventions.test.ts`, avec des listes dans `web/tests/`.

| Garde | Règle protégée | Où |
| --- | --- | --- |
| G5 — vues et composants testés | Tout `.vue` de `views/` et `components/` est importé directement par un `*.test.ts`. Seule exception admise : un composant sans fonctionnel que le test d'un parent rend vraiment, l'entrée nommant ce test ([decisions.md](decisions.md) § 13, décision 6) | `untested.json` |
| G6 — taille | Aucun `.vue` au-dessus de 400 lignes ; un fichier en exception ne grandit pas | `oversized.json` |
| G7 — points uniques | `v-html` dans `review/MarkdownBody.vue` seul ; `axios` dans `api/client.ts` seul, hors `isAxiosError` ; clés `x-*` lues dans `lib/schema.ts` et l'éditeur de schéma seuls | `single-points.json` |
| G9 — sélection par ligne de tableau | Un `ElTable` qui choisit une ligne (`@current-change`, `@row-click`) porte un `RouterLink`, ou un `ItemTitle` avec son adresse : Element Plus ne donne le focus à aucune ligne (U-003) | `row-selection.json` |
| G10 — contrastes des jetons | Les couples déclarés atteignent 4,5:1 pour un texte, 3:1 pour un graphique ou un contour, dans les deux thèmes ; jetons lus dans `main.css` | `contrast-pairs.json` |
| G11 — pagination affichée | Un `.vue` qui appelle `usePagination` contient une `ElPagination` (U-001) | `pagination.json` |
| G12 — aucun texte sous 11 px | Aucun `text-[Npx]` sous 11 px hors d'une icône `<i>` : 12 px pour du contenu, 11 px pour une étiquette en capitales (U-044) | |
| G18 — fermeture confirmée | Un `ElDialog` qui contient une saisie porte `:before-close`, mots de passe exceptés : sans lui, une saisie se perd sans question (U-067) | |
| G19 — sortie de page confirmée | Un `<form>` hors dialogue qui contient une zone de texte appelle `useLeaveGuard` : sans lui, changer de page ou fermer l'onglet perd le texte sans question | |
| G20 — un item dans une liste | Un `.vue` qui pose une `ItemCover` compose la ligne par `ItemLine`, ou `ItemTitle` quand la vignette a sa colonne : titre, type et cible de 44 px ne se recopient plus | `item-lines.json` |
| G21 — un lien d'action | Un lien ou un bouton à la couleur des liens passe par `common/TextLink`, ou `common/BackLink` pour un retour : la zone de 44 px au toucher est comprise | aucune |
| G22 — pastilles et petites capitales | Une pastille passe par `common/AppBadge`, une étiquette en capitales par la classe `label-caps` : couleur, taille et graisse ne se recopient plus | `labels.json` |
| G23 — cartes | Fond de carte et ombre passent par la classe `card`, un message à la place d'une liste vide par `empty-note` | aucune |
| G24 — listes déroulantes | Un `ElSelect` qui déroule une liste (`v-for`) passe par `common/ChoiceSelect`, sauf une recherche au serveur (`remote`) et `LanguageField` : une longue liste se filtre en tapant, partout de la même façon | aucune |
| Sources d'un `watch` | Plusieurs sources passent en tableau, `watch([() => a, () => b])` : un getter qui rend un tableau en rend un neuf à chaque fois et rappelle pour rien (C-036) | |
| Deux-points | « libellé : valeur » vient de `common.labelled` ou `common.colon` : l'espace qui précède les deux-points est propre au français (Q-061) | |
| Listes entières | `lib/fetchAll.ts` est seul à demander 100 lignes à la fois : ailleurs, la liste s'arrêterait là sans le dire (Q-058) | |
| Imports hors de `web/` | Aucun import relatif de `web/src` ne sort de `web/`, seul contexte de l'image du front | |
| Version de Node | Même version majeure pour l'image (`web/Dockerfile`), `@types/node` et le Node qui lance les tests (C-011) | |
| Version de Playwright | `@playwright/test` est épinglé sur la version de nixpkgs, sinon il cherche un Chromium que le shell n'a pas | |
| Catalogues i18n | Mêmes clés en `fr` et en `en`, aucun texte vide ; chaque clé du catalogue français est citée par le code ; aucun texte à compte variable n'écrit « (s) » (Q-061) | `web/src/i18n/i18n.test.ts` |
| Composants Element Plus | La liste enregistrée correspond aux gabarits ; la directive `v-loading` reste installée tant qu'un gabarit l'emploie | `web/src/plugins/elementPlus.test.ts` |
| Titre de chaque page | Toute route nommée a son titre `layout.titles.<nom>` (U-026) | `web/src/router/index.test.ts` |
| Jetons des liens publics | Le client les envoie dans l'en-tête `X-Token`, ni dans le chemin ni dans la requête | `web/src/api/linkTokens.test.ts` |
| Accessibilité des composants | Les violations d'axe-core d'un composant passé à `expectAccessible` sont celles de `a11y-known.json` (§ 1) | `web/tests/a11y.ts` |
| Écarts de mise en page | Ceux que relève le navigateur sont ceux de `connus.json`, par projet (§ 1) | `web/e2e/layout.spec.ts` |
| Budget du bundle | Chargement initial (265 KiB gzip) et précache (3 000 KiB) sous leurs plafonds ; aucun fichier précaché deux fois ; police SVG de primeicons et morceaux de `web/scripts/precache-ignores.mjs` hors du précache, et toujours présents dans le bundle ; la fiche d'un item n'embarque pas markdown-it (Q-021, Q-032) | `web/scripts/bundle-budget.mjs` |

Un garde qui lit du code a lui-même des cas qui le voient échouer (« détection des gardes », `…FindsMisuses`) : un garde
qui ne trouve jamais rien ne protège pas.

## 5. Ce qu'un changement apporte

| Changement | Tests attendus |
| --- | --- |
| Nouvelle route | Cas tabulaires de handler (`runRouteCases`) : succès, 401 / 403, 404, 409 ou 422 selon le cas ; si la réponse dépend du lecteur, un cas par lecteur qui vérifie ce qui est retiré |
| Nouvelle requête SQL, verrou, déclencheur, migration | Test d'intégration du store ; pour un verrou, un test de concurrence |
| Nouvelle table | Index de ses clés étrangères ; ligne dans `personal_data.txt` si elle nomme un membre (G16) ; entrée dans `MergedReferences` si elle référence `items`. Une table en ajout seul retire ses droits à `colec_app` dans sa migration et entre dans `TestAppRoleGrants` ; une opération réservée au propriétaire passe par une fonction `SECURITY DEFINER`, avec son test sous le rôle |
| Nouveau code d'erreur | Code ajouté à l'`enum` du schéma `Error`, nommé par la réponse de même statut de chaque opération qui l'émet, traduit en `fr` et `en`, et provoqué par un test de handler (G2) |
| Nouvelle variable d'environnement | Transmise par les deux fichiers compose, présentée dans `.env.example` si l'exploitant la règle, décrite dans le README |
| Règle de visibilité ou de confidentialité | Test qui affirme l'absence, pour chaque lecteur non autorisé |
| Nouvelle vue, nouveau composant | Test de montage : rendu nominal, une interaction, un cas d'erreur (G5), et un appel d'`expectAccessible`. Un composant sans fonctionnel (rend ses props, relaie des clics, sans état, sans appel d'API, sans valeur émise qu'il construit) que le test d'un parent rend vraiment peut être admis dans `untested.json`, sur décision du mainteneur |
| Fonction de `lib/`, règle pure Go | Tests par cas, bornes comprises |
| Nouvelle extension `x-*` | Lecture testée en Go et en TypeScript, sur les mêmes cas quand les deux la lisent (`label-cases.json`) ; aller-retour sans perte dans `SchemaBuilder` |
| Type ajouté ou modifié dans un paquet | Gardes G4 et G17, fixtures régénérées (G8) |
| Tâche de fond | Test avec une horloge injectée, dont un échec partiel |
| Bug corrigé | Test de non-régression (§ 3) |

## 6. Écrire un test qui protège

- **Déterministe.** Pas de réseau (`connectorstest.NewSources(t)`), pas d'horloge réelle (injecter l'instant), pas
  d'attente fixe, pas d'ordre supposé entre tests : la CI lance les tests Go avec `-shuffle=on`, intégration comprise.
  Les tests d'intégration du store partagent une base où les autres écrivent : un test qui compte ce que contient le
  seed prend sa propre copie (`seededStore`, base tirée d'un modèle par `CREATE DATABASE … TEMPLATE`).
- **Concurrence.** La CI lance les tests unitaires Go avec `-race`. Tout ce qui repose sur un verrou (lots, prêts,
  réservations) a un test d'intégration qui lance les deux écritures en même temps.
- **Handlers.** Ne définir du `MockStore` que les champs `XxxFn` utiles au cas ; vérifier aussi ce que le handler passe
  au store quand une règle en dépend.
- **Front.** La seule frontière simulée est `api/client.ts`, plus ce que jsdom n'a pas (caméra, presse-papiers…). Un
  composant remplacé par un bouchon dans le test de son parent n'est pas testé pour autant : il lui faut son propre
  test.
- **Données réelles.** Utiliser les schémas des paquets (fixtures) plutôt que des schémas inventés pour le test.
- **Rien de désactivé.** Ni `t.Skip`, ni `it.skip`, ni `.only` dans un commit. Un test qui gêne se corrige ou se
  supprime, avec la raison dans le message de commit.
- **Pas de test de libellé.** On ne teste pas le texte d'un message technique ; on fait en sorte qu'il ne puisse pas
  diverger (liste construite depuis l'énumération).

## 7. Ce que la CI vérifie

Tout est dans `.github/workflows/ci.yml`, sauf l'analyse hebdomadaire des images publiées
(`.github/workflows/images-hebdo.yml`, Trivy).

| Job | Contrôles |
| --- | --- |
| `go` | `gofmt`, `go vet`, `golangci-lint` (dont `errorlint`), tests unitaires et leurs gardes (`go test -race -shuffle=on ./...`), `govulncheck` |
| `go-integration` | Tous les paquets avec PostgreSQL (`-tags integration`), dont G16 et les autres gardes marqués « intégration » ; planchers Go (`covercheck`) |
| `web` | `npm ci --ignore-scripts`, signatures des paquets (`npm audit signatures`), `lint`, `lint:openapi`, `format:check`, `type-check`, tests, gardes du front, axe-core et planchers (`test:coverage`), `build`, `budget`, `npm audit` à partir du niveau élevé |
| `e2e` | Mise en page, axe-core et parcours dans un navigateur (`npm run e2e`) |
| `image-vuln` | Construction des deux images, `govulncheck` sur le binaire, Trivy (niveaux élevé et critique), `shellcheck` des scripts |
| `images-build` | Sur une pull request : les deux images se construisent (`linux/amd64`), sans publication |
| `images` | Sur `main` et les étiquettes `v*`, après tous les jobs de contrôle : publication (`amd64` et `arm64`), l'étape finale reconstruite sans cache (S-037) |

Hors CI : le modèle de pull request (`.github/pull_request_template.md`) reprend la liste « terminé », et l'audit
(`/audit`) compare la couverture aux planchers et relève les listes d'exceptions, qui ne doivent que baisser.

## 8. Non retenu, et pourquoi

- **Couverture du seul diff par un service tiers** (Codecov et semblables) : une dépendance externe de plus. Le cliquet
  et les gardes G1 et G5 répondent au même besoin : un code nouveau sans test fait échouer la CI.
- **Tests de mutation** : coûteux à faire tourner à chaque commit. À essayer ponctuellement sur `privacy` et `review`,
  où une assertion manquante coûte le plus.
- **Viser 100 %** : `main`, les doubles de test et les appels de `client.ts` n'y gagneraient que des tests sans
  assertion.
