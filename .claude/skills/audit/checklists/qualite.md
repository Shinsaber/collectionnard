# Checklist — Qualité et tests

Lire le code réel, citer `fichier:ligne`, constaté / supposé. Les outils de la CI ont déjà tourné (`RESUME.md`) :
interpréter leurs sorties, chercher ce qu'ils ne voient pas.

## Résultats outillés à interpréter

- `go-test.txt` : échecs, paquets « no test files », couverture par paquet (`-cover`) ; les plus bas sont-ils des
  paquets à risque (store, handler, privacy, itemquery, external) ?
- `go-couverture.txt` : profil fusionné (unitaires + intégration) face aux planchers de `server/coverage-floors.txt`
  (`covercheck`). Un périmètre « SOUS LE PLANCHER » est un constat ; un plancher « à relever » aussi (le cliquet de
  `docs/tests.md` § 2 n'a pas été tourné). « code 1 » sans ligne de mesure : PostgreSQL absent, le dire en « Limites ».
  Reporter les mesures dans le § 2 du rapport et les comparer à celles de l'audit précédent.
- `golangci-lint.txt`, `go-vet.txt`, `gofmt.txt`, `npm-lint.txt`, `npm-type-check.txt`, `npm-format.txt` : tout écart
  est un constat (la CI devrait être rouge : expliquer pourquoi elle ne l'est pas).
- `npm-test.txt` : nombre de fichiers et de tests, durée, tests ignorés (`skip`, `todo`), couverture (fournisseur
  istanbul) face aux seuils de `web/vite.config.ts`.
- `npm-build.txt` : taille des chunks ; ECharts, zxing-wasm, cropperjs, Cytoscape doivent être dans des chunks chargés à
  la demande, pas dans l'entrée.
- `metriques.txt` : fichiers > 400 lignes (règle `web/CLAUDE.md`), `fmt.Sprintf` dans le store, `w.Write` direct,
  `pool.Begin`, `catch` vides, `axios` hors `client.ts`, `any`, TODO ; **taille de chaque liste d'exceptions des tests
  de garde**, à comparer au rapport précédent.

## Politique de tests (`docs/tests.md`)

- Listes d'exceptions des gardes (`server/internal/*/testdata/*.txt`, `web/tests/*.json`) : une liste qui a grandi
  depuis le dernier audit est un constat, sauf décision du mainteneur écrite dans le fichier (`git log -p` de la liste
  depuis `--depuis`). Une liste qui ne bouge pas d'un audit à l'autre alors qu'un lot devait la vider : le signaler.
- Planchers (`server/coverage-floors.txt`, `test.coverage.thresholds`) : une valeur baissée depuis `--depuis` sans date
  ni raison à côté est un constat. Exclusions de couverture ajoutées (`exclude`, `coverage.exclude`, commentaires
  `istanbul ignore`) : chacune se justifie par le § 2 de `docs/tests.md`.
- `t.Skip`, `it.skip`, `.only`, `describe.skip` commités : constat.
- Constats passés à `corrigé` depuis le dernier audit : leur test de non-régression existe-t-il
  (`grep -rn "Audit <id>" server web/src`) ? Un correctif sans test est un constat de qualité.
- Code arrivé depuis `--depuis` sans ses tests (route, requête SQL, vue, composant : tableau du § 5) : les gardes G1 et
  G5 le voient pour les routes et les `.vue` ; vérifier à la main les requêtes SQL nouvelles (intégration) et les
  fonctions de `lib/`.

## Architecture backend (`server/internal`)

- Couches respectées : handler → store (interface `Store`) → pgx ; pas de SQL dans les handlers, pas de HTTP dans le store.
- Erreurs : `store.ErrNotFound` / `ErrConflict` traduits par `handleStoreError` ; pas d'erreur avalée (`_ =`) ; contexte
  propagé partout (annulation client).
- Transactions : une par opération multi-table (import, proposition acceptée, inscription), `defer Rollback`, savepoints de
  l'import ; `s.begin` (acteur) sur toute écriture du catalogue.
- Duplication : connecteurs (`external/connectors/*.go`) — même code copié entre `films`, `series`, `games`, `novels` ?
  Handlers de listes ; conversion modèle ↔ ligne ; `scan` répétitifs.
- Performance : requêtes dans des boucles (N+1) dans le store ou les handlers (relations, jonctions, tags : « requêtes
  groupées » promises) ; index de `001_init.sql` et suivants vs `WHERE` / `ORDER BY` réels (`search_tsv`, GIN `attributes`,
  `item_relations(source, target, type)`, `collection_items`, `item_history`) ; `LIMIT` sur toutes les listes ; graphe en BFS
  borné.
- Concurrence : état partagé dans les handlers (cache des schémas compilés, rate limiter, cache HTTP externe) protégé ;
  fuites de goroutines ; `http.Client` avec délai.
- Configuration : valeurs par défaut sûres, erreurs explicites au démarrage, aucune lecture d'env hors `config` et `main`.

## Tests backend

- Règle : 100 % des handlers testés (`handler/*_test.go` via `MockStore`). Le garde G1 (`handler/guards_test.go`)
  exige un succès et un refus par route ; les routes qui n'y sont pas encore sont dans
  `handler/testdata/untested_routes.txt` : ne pas les relister, vérifier que la liste fond. Chercher ce que G1 ne voit
  pas : une route « testée » sans cas 403 d'un autre lecteur, sans 422 de validation, ou dont le test n'affirme rien
  de ce que la réponse retire (confidentialité).
- `testutil.MockStore` : méthodes ajoutées sans test correspondant ?
- Intégration (`store/integration_test.go`, `-tags integration`) : SQL récent couvert (visibilité, historique,
  propositions, notifications, hors ligne, statistiques, complétude) ? Déclencheurs d'historique testés ?
- Connecteurs : `connectorstest` avec réponses enregistrées ; chaque connecteur a un test d'aperçu et d'import ; réponses
  enregistrées datées (fraîcheur ?).
- Tests fragiles : dépendants de l'heure, de l'ordre des maps, du réseau, ou de l'ordre des tests (la CI lance les
  tests Go avec `-shuffle=on`, intégration comprise ; un test d'intégration qui compte ce que contient le seed doit
  prendre sa propre copie de la base, `seededStore`, et non la base partagée).

## Frontend (`web/src`)

- Taille et découpage : composants > 400 lignes, logique métier dans les vues plutôt que `lib/` (testable à part).
- Typage : `any`, `as` abusifs, `!` non nuls, `types.ts` en retard sur `model` (champs manquants ou en trop : comparer
  quelques structs récentes : propositions, notifications, partage).
- État : stores Pinia (`auth`, `metaTypes`, `notifications`, `offline`) — invalidation du cache des méta-types après
  écriture admin ; une seule requête partagée pour les notifications ; fuites d'écouteurs (`onUnmounted`).
- Erreurs : `notifyError` partout ; promesses non attendues ; `catch` vides.
- Accessibilité : `aria-label` sur boutons icône, `alt` sur images, `label for`, navigation clavier des listes, focus des
  dialogues, contraste des couleurs sémantiques en sombre.
- Performance : imports statiques lourds (`StatsChart`, `cytoscape`, `cropperjs`, ponyfill du scanner) chargés au
  démarrage ? listes longues sans pagination ; images sans vignette `?w=240` ; re-rendus (computed vs méthodes).
- Hors ligne : cohérence de la copie IndexedDB (schémas inclus), éviction des couvertures, bandeau et actions masquées.
- i18n : clés orphelines (présentes dans `locales/fr` sans usage) ou manquantes (`i18n.test.ts` les compare fr/en, mais pas
  l'usage) ; textes composés par concaténation (pluriels, ordre des mots).

## Tests frontend

- Composants critiques avec test : `DynamicForm`, `SchemaBuilder`, validation (`validateValue`), recherche
  (`itemSearch`), csv, barcode, perspective, lightbox, proposals, stats, offline ; vues : lesquelles n'ont aucun test ?
- Fixtures `tests/fixtures/seed-schemas.json` à jour par rapport aux paquets (47 schémas, régénération documentée).

## Base de données et migrations

- Migrations : numérotation continue, chaque fichier a un bloc « down » ou est explicitement irréversible ; aucune
  migration passée modifiée (`git.txt`) ; contraintes `CHECK` et `FOREIGN KEY … ON DELETE` cohérentes avec les cascades
  attendues (supprimer un item : collection items, relations, historique ?).
- Paquets de domaine : `package_version` incrémenté quand un type change (comparer `git log -p` des `packages/*.json`
  depuis `--depuis` : un changement sans incrément est un constat).

## Documentation technique du code

- Commentaires de paquet Go, godoc des exportés principaux ; README et `CLAUDE.md` à jour sur les commandes et variables
  réellement lues (`config.go`, `main.go`, `cmd.go`).
