# Collectionnard — Contexte pour Claude

Application **générique** de gestion de collections (séries TV, films, livres, musique, jeux vidéo, cartes…).
Principe central : **aucun type de collection n'est codé en dur**. Tout passe par des méta-types qui portent un
**JSON Schema**, et des instances qui portent des valeurs JSONB validées contre ce schéma.

**Langues.** Le projet est en **français** : documentation, commits, échanges. Le socle de données est en **anglais**
snake_case ASCII : identifiants, clés JSON des attributs, noms de RelationTypes, valeurs d'enum. L'affichage traduit par
`x-labels`, `x-title`, `x-enum-labels` ; l'interface, par vue-i18n (`web/src/i18n/`). L'API renvoie des codes d'erreur
que le front traduit, avec un message technique en anglais. Changer une clé d'un type = nouvelle version du paquet de
domaine.

## Documents de référence (à lire selon le besoin, ne pas tout charger d'office)

La documentation vit dans `docs/`. À la racine ne restent que le README, `CHANGELOG.md`, `LICENSE` et ce fichier ;
`server/CLAUDE.md` et `web/CLAUDE.md` sont lus à leur emplacement. Un nouveau document va dans `docs/`, avec une ligne
dans le tableau du README et ici. Un document dit **l'état actuel** : l'histoire va dans `CHANGELOG.md`, une décision
qui dure dans `docs/decisions.md`.

| Fichier | Contenu |
| --- | --- |
| [docs/conception.md](docs/conception.md) | Vision, modèle conceptuel, extensions `x-*` et langues (§ 3), rôles (§ 5), roadmap (§ 8) |
| [docs/decisions.md](docs/decisions.md) | **Décisions du mainteneur et leurs raisons**, par thème ; points ouverts (§ 12), audits (§ 13), sens des codes de lots cités dans le code (§ 14) |
| [docs/domaines/commun.md](docs/domaines/commun.md) | Paquets `common` et `collections`, vocabulaire commun, modifier un paquet |
| [docs/domaines/livres.md](docs/domaines/livres.md) | Paquet `books` : BD, manga, romans |
| [docs/domaines/series.md](docs/domaines/series.md) | Paquet `tv` : séries, saisons, épisodes, diffuseurs |
| [docs/domaines/video.md](docs/domaines/video.md) | Paquet `video` : films, éditions vidéo, partagées avec les séries |
| [docs/domaines/musique.md](docs/domaines/musique.md) | Paquet `music` : albums, éditions, pistes |
| [docs/domaines/jeux-video.md](docs/domaines/jeux-video.md) | Paquet `games` : jeux, éditions, plateformes |
| [docs/sources-externes.md](docs/sources-externes.md) | Bases ouvertes : licences, accès, constats de chaque connecteur, sources écartées |
| [docs/tests.md](docs/tests.md) | **Politique de tests** : niveaux, planchers de couverture, tests de garde, ce qu'un changement apporte |
| [docs/cadre-legal.md](docs/cadre-legal.md) | Instance publique : obligations, durées de conservation, ce qui reste avant d'ouvrir |
| [docs/exploitation.md](docs/exploitation.md) | Exploitation : déploiement, sauvegardes, surveillance, mises à jour, réquisitions, violation de données |
| [docs/modeles/](docs/modeles/) | Modèles des documents internes de l'exploitant, remplis hors du dépôt (`prive/`, ignoré par git) |
| [CHANGELOG.md](CHANGELOG.md) | Journal des versions : l'histoire du projet s'y écrit, pas ici |
| [docs/idées.md](docs/idées.md) | Pistes pour plus tard |

Dans le code :

| Fichier | Contenu |
| --- | --- |
| [api/openapi.yaml](api/openapi.yaml) | Spécification OpenAPI 3.1, **source de vérité de l'API** |
| [db/migrations/](db/migrations/) | Migrations SQL (tern) ; `001_init.sql` = schéma complet de la 1.0, commenté |
| [server/internal/domains/packages/](server/internal/domains/packages/) | **Paquets de domaine**, source de vérité des types : `collections`, `common`, `tv`, `video`, `books`, `music`, `games` |
| `db/seed.sql`, puis `seed_bd_manga`, `seed_music`, `seed_video`, `seed_games` | Données de démonstration, chargées dans cet ordre ; les types viennent des paquets |
| [server/CLAUDE.md](server/CLAUDE.md), [web/CLAUDE.md](web/CLAUDE.md) | Conventions du backend Go et du frontend Vue |

## Modèle en une table

| Méta-type | Instance | Le JSON Schema décrit… |
| --- | --- | --- |
| `ItemType` | `Item` | les attributs de l'item (titre, année, ISBN…) |
| `RelationType` | `ItemRelation` | les attributs du lien (disque, piste, rôle…) |
| `CollectionType` | `CollectionItem` | les attributs user↔item (état, prix…) |
| `ReviewType` | `Review` | les critères notés d'un avis (scénario, dessin…), entiers de 0 à 10 |

- Les items forment un **graphe orienté libre** : un même nœud peut être atteint par plusieurs chemins (épisode via sa
  saison _et_ via un DVD). Ne jamais modéliser en arbre strict.
- Un `RelationType` a **plusieurs** types source et cible possibles (`source_item_type_ids`, `target_item_type_ids`).
- Un `CollectionType` peut limiter les types d'item de ses collections (`item_type_ids` ; vide = tous).
- Les données propres à un utilisateur (état, prix payé) vont sur `CollectionItem`, **jamais** sur `Item`. La note et
  l'avis vont sur `Review`, un par utilisateur et par item. Un type d'item sans `review_type_id` n'ouvre pas les avis
  (Person).

### Extensions JSON Schema maison

Référence complète : `docs/conception.md` § 3. Le front les lit par `web/src/lib/schema.ts`. Certaines agissent aussi
côté serveur, et les deux côtés restent alignés :

| Extension | Serveur | Front |
| --- | --- | --- |
| `x-label`, `x-order`, `x-enum-labels` | `internal/label` | `lib/schema.ts` ; cas partagés dans `web/tests/fixtures/label-cases.json` |
| `x-private` | `internal/privacy` | `CollectionShareDialog` |
| `x-identifier` | `internal/identifier` | doublons, scanner |
| `x-completeness` | `internal/collstats`, `store/stats.go` | `isCompleteness` |
| `x-sort` | `model.SortKeys`, `model.CheckSortKeys`, `store/relation.go` | `sortKeys`, `sortRank` |
| `x-unlisted` | `store/item_search.go` (paramètre `listed`) | `isUnlisted` |
| `x-lendable`, `x-reservable` | `model.IsLendable`, `model.IsReservable` | `isLendable`, `isReservable` |

Toute nouvelle extension est gérée dans `DynamicForm.vue` **et** `SchemaBuilder.vue` (qui conserve les mots-clés qu'il
ne connaît pas), lue par `lib/schema.ts`, et documentée dans le README et `docs/conception.md` § 3. Pas de widget
`slider` : le curseur est automatique quand `minimum` **et** `maximum` sont définis.

## Stack

Go 1.27 (chi 5.5, pgx 5.12, golang-jwt 5.3, santhosh-tekuri/jsonschema v5) · PostgreSQL 16 · Vue 3.5 + TypeScript 6 ·
Element Plus 2 (MIT) + Tailwind 4 (plugin Vite, configuration dans `main.css`) · Apache ECharts 6 ·
tesseract.js 7 (lecture de texte) · Vite 8 · Docker Compose.

## Environnement : Nix

Les outils (Go, Node 26, PostgreSQL 16, gopls) viennent du `flake.nix` ; ils ne sont **pas** installés globalement.

- `flake.nix` et `flake.lock` **restent suivis par git** : un flake ignore les fichiers non suivis
  (`error: Path … is not tracked by Git`). Un fichier qu'il référence se `git add` avant `nix develop` ; en secours,
  `nix develop path:$PWD -c …`.
- Avec `direnv` (`.envrc` → `use flake`), `go`, `node` et `psql` sont déjà dans le PATH. Sinon, **préfixer chaque
  commande par `nix develop -c`**.
- Ne jamais proposer `apt`, `brew`, `go install` global ou `npm -g` : ajouter l'outil à `packages` dans `flake.nix`.
- Le shell exporte `DATABASE_URL`, `JWT_SECRET` et `UPLOAD_DIR` (valeurs de développement).

## Commandes

```bash
nix develop                     # entrer dans le shell (inutile avec direnv)
pg-start | pg-stop | pg-reset   # PostgreSQL local (./.pgdata, port 5432) ; pg-start migre, et charge le seed à la création

# Backend (depuis server/)
nix develop -c go build ./...
nix develop -c gofmt -l .                                    # ne doit rien afficher
nix develop -c go vet ./...
nix develop -c golangci-lint run ./...
nix develop -c go test -race -shuffle=on ./...               # tests unitaires et de garde
nix develop -c go test -tags integration -shuffle=on ./internal/store/   # SQL réel : PostgreSQL requis (pg-start)
# Couverture face aux planchers (coverage-floors.txt) : PostgreSQL requis
nix develop -c go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...
nix develop -c go run ./internal/tools/covercheck cover.out
nix develop -c govulncheck ./...
nix develop -c go run .                                      # API sur :8080
nix develop -c go run . migrate                              # migrations à la main (SEED_ON_EMPTY=true : avec le seed)
nix develop -c go run . install-domain                       # état des paquets ; `--all` ou `<domaine>` pour installer

# Frontend (depuis web/)
nix develop -c npm install
nix develop -c npm run dev           # Vite, :5173
nix develop -c npm run type-check    # après toute modification TS ou Vue
nix develop -c npm run lint          # `lint:fix` pour corriger
nix develop -c npm run lint:openapi
nix develop -c npm run format:check  # `format` pour réécrire
nix develop -c npm test              # vitest, tests de garde et axe-core compris
nix develop -c npm run test:coverage # les mêmes, avec les planchers
nix develop -c npm run build
nix develop -c npm run budget        # taille du bundle, après le build
nix develop .#e2e -c npm run e2e     # mise en page dans un navigateur (pile jetable : ports 55440, 18080, 4180)
CAPTURES=avant nix develop .#e2e -c npm run e2e:captures   # captures avant / après

# Exploitation (depuis la racine)
nix develop .#ops -c shellcheck deploy/*.sh web/e2e/stack.sh

# Stack conteneurisée : seul le front est publié (:3000, qui relaie /api/v1)
cp .env.example .env                 # une fois : JWT_SECRET, POSTGRES_PASSWORD et POSTGRES_APP_PASSWORD obligatoires
docker compose up --build
docker compose down -v               # efface la base : le démarrage suivant rejoue migrations et seed
```

Comptes de développement (seed) : `admin` / `admin` (admin), `shinsaber` / `shinsaber` (user).
Nouveau compte : `go run . create-user <nom> <email> [--admin|--contributor|--moderator]` (mot de passe demandé).
Production : README « Mise en production ».

## Règles de travail

1. **Contrat d'API d'abord** : toute modification d'endpoint met à jour, dans cet ordre, `api/openapi.yaml` →
   `server/internal/model` → store → handler (+ test) → `web/src/api/types.ts` + `client.ts` → vues.
2. **Schéma BDD** : ne jamais modifier une migration déjà appliquée. Ajouter `db/migrations/NNN_description.sql` (numéro
   suivant, format tern : SQL « up », puis facultativement `---- create above / drop below ----` et le SQL « down »).
   Signaler toute modification cassante. Une base d'avant la 1.0 est refusée (`dbmigrate.ErrBaseBefore1`).
3. **Types et seeds** : les méta-types vivent dans les paquets de domaine (UUID fixes).
   - Modifier un type = incrémenter `package_version`. La mise à jour **fusionne** : les modifications d'une instance
     sont gardées.
   - Retirer une propriété se déclare dans `removals` (`{type, property, since}`) : elle est ôtée du type, même modifié
     localement, et ses valeurs sont effacées des instances.
   - Une migration ne nomme ni type ni UUID de paquet (garde G3). Les seeds ne contiennent que des données de
     démonstration.
   - UUID lisibles par préfixe : `a…` users, `b…` item_types, `c…` relation_types, `d…` collection_types, `e…` items,
     `f0…` collections des seeds, `f1…` review_types. Prendre des plages libres, ne pas renuméroter l'existant.
4. **Avant de dire « terminé »**, selon ce qui a été touché (commandes ci-dessus) :
   - `server/` : `gofmt`, `go vet`, `golangci-lint`, `go test -race`, couverture face aux planchers ;
   - `web/` : `lint`, `lint:openapi` si la spec change, `format:check`, `type-check`, `test:coverage`, `build`,
     `budget`, et `e2e` dès qu'une vue, un composant ou `main.css` change ;
   - avant le dernier commit, **audits CVE des deux côtés**, même sans changement de dépendance : `govulncheck ./...` et
     `npm audit --audit-level=high --include=dev`. Corriger ce qui a un correctif non cassant ; consigner dans
     `web/CLAUDE.md` ce qui est accepté.

   La CI (`.github/workflows/ci.yml`) rejoue ces étapes.
5. **Documentation** : une fonctionnalité livrée met à jour `CHANGELOG.md`, `docs/conception.md` § 8 et le document
   de son sujet, schémas mermaid compris. Une décision du mainteneur va dans `docs/decisions.md`, une fois, avec sa
   raison. Des commentaires du code citent « `docs/…` § N » et « décision N » : **ne renuméroter ni sections ni
   décisions**.
6. **Audits** : `/audit [securite|qualite|conformite|tout] [--depuis <ref>]` mesure puis fait relire le code par des
   agents en lecture seule. Il n'écrit que dans `docs/audits/`, dossier qui ne dure que le temps de l'audit et de ses
   correctifs. Les correctifs sont un lot à part, choisi par le mainteneur. À la clôture, ce qui dure rejoint
   `docs/decisions.md` (§ 13 pour les numéros et les constats acceptés).
7. **Secrets** : ne jamais en committer. Ils viennent de `.env` (ignoré par git, modèle dans `.env.example`) ; le
   serveur refuse un `JWT_SECRET` de moins de 32 caractères.
8. **Tests** (`docs/tests.md`, à lire avant d'écrire ou de corriger du code) :
   - **La couverture ne baisse pas.** Un plancher se relève quand la mesure le dépasse de 2 points, dans le même commit ;
     il ne se baisse jamais sans décision du mainteneur.
   - **Un bug corrigé laisse un test** de non-régression, écrit avant le correctif et vu en échec, avec un commentaire
     d'origine (`// Audit S-008`).
   - **Une convention vérifiable a son test de garde** (G1 à G24, § 4). Une liste d'exceptions ne fait que diminuer : y
     ajouter une entrée est une décision du mainteneur, corriger un écart listé retire son entrée. Les listes de
     **déclarations** (stockages du navigateur, cookies, données personnelles) disent ce que le code détient, avec sa
     raison.
   - **Tout nouveau code arrive avec ses tests dans le même commit** (tableau du § 5). Ni `t.Skip`, ni `it.skip`, ni
     `.only`.
   - Un test d'intégration qui compte ce que contient le seed prend sa propre copie de la base (`seededStore`).

## Où en est le projet

**Version 1.1.2** (2027-01-01) : menu latéral compact, listes déroulantes filtrables. La 1.1.1 (2026-12-31) a réuni les
composants génériques. La 1.1.0 (même jour) a redessiné le graphe et rendu l'import externe corrigible. La 1.0.0
(2026-12-28) a remis le socle à plat et part d'une base vide. Histoire :
[CHANGELOG.md](CHANGELOG.md).

Encore ouverts : [docs/decisions.md](docs/decisions.md) § 12 (vérifications à la main, reports) et
[docs/cadre-legal.md](docs/cadre-legal.md) § 4 (avant d'ouvrir une instance au public).
