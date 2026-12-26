# Collectionnard — Contexte pour Claude

Application **générique** de gestion de collections (séries TV, DVD, BD/manga, cartes…).
Principe central : **aucun type de collection n'est codé en dur**. Tout passe par des
méta-types qui portent un **JSON Schema**, et des instances qui portent des valeurs JSONB
validées contre ce schéma.

Langue du projet : **français** (docs, commits, échanges). Le socle de données est en **anglais**
snake_case ASCII : identifiants, clés JSON des attributs, noms de RelationTypes, valeurs d'enum ;
l'affichage traduit via `x-labels`, `x-title`, `x-enum-labels` (fr/en, sélecteur dans l'en-tête). L'interface passe par
vue-i18n (`web/src/i18n/`, registre des langues `langs.ts`) ; l'API renvoie des codes d'erreur traduits par le front et
des messages techniques en anglais. Ajouter une langue : `docs/conception.md` § 3 « Langues ». Les types suivent cette convention
(`title`, `start_year`, `broadcast_on`, `Ownership`…) ; un changement de clé = nouvelle version du paquet de domaine.

## Documents de référence (à lire selon le besoin, ne pas tout charger d'office)

Toute la documentation vit dans `docs/` (`conception.md`, `domaines/`, `phases/`, `sources-externes.md`) ; à la racine ne
restent que le README (index de la documentation), `LICENSE` et ce fichier (+ `server/CLAUDE.md`, `web/CLAUDE.md`, lus à
leur emplacement par Claude Code). Un nouveau document va dans `docs/`, avec une ligne dans le tableau du README et ici.

| Fichier                                                                | Contenu                                                                                                                                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [docs/conception.md](docs/conception.md)                               | Vision, modèle conceptuel, extensions `x-*`, langues, rôles, **roadmap** (§ 8)                                                                                                                                            |
| [docs/domaines/livres.md](docs/domaines/livres.md)                     | Modèle de données livres : BD, manga, romans                                                                                                                                                                              |
| [docs/domaines/musique.md](docs/domaines/musique.md)                   | Modèle de données musique : albums, éditions (CD, vinyles), pistes                                                                                                                                                        |
| [docs/domaines/video.md](docs/domaines/video.md)                       | Modèle de données vidéo : films, éditions vidéo (DVD, Blu-ray, VHS), partagées avec les séries                                                                                                                            |
| [docs/domaines/jeux-video.md](docs/domaines/jeux-video.md)             | Modèle de données jeux vidéo : jeux, éditions, plateformes rattachées à leur constructeur                                                                                                                                 |
| [api/openapi.yaml](api/openapi.yaml)                                   | Spécification OpenAPI 3.1 — **source de vérité de l'API**                                                                                                                                                                 |
| [db/migrations/](db/migrations/)                                       | Migrations SQL (tern) ; `001_init.sql` = schéma complet de la 1.0, commenté                                                                                                                                                          |
| [server/internal/domains/packages/](server/internal/domains/packages/) | **Paquets de domaine** (types : `collections`, `common`, `tv`, `video`, `books`, `music`, `games` ; `requires` : paquets installés avant) — installés par la page « Domaines » ou `install-domain`, mis à jour par fusion |
| [db/seed.sql](db/seed.sql)                                             | Données de démo « Breaking Bad » (multi-chemin Saison + DVD) ; les types viennent des paquets                                                                                                                          |
| [db/seed_bd_manga.sql](db/seed_bd_manga.sql)                           | Données de démo BD / Manga (lot 13), chargé après `seed.sql`                                                                                                                                                              |
| [db/seed_music.sql](db/seed_music.sql)                                 | Données de démo Musique (P3-4, Discovery), chargé après `seed_bd_manga.sql`                                                                                                                                               |
| [db/seed_video.sql](db/seed_video.sql)                                 | Données de démo Vidéo (P3-5, Amélie et son Blu-ray), chargé après `seed_music.sql`                                                                                                                                        |
| [db/seed_games.sql](db/seed_games.sql)                                 | Données de démo Jeux vidéo (P3-7, Mario Kart 8 Deluxe), chargé après `seed_video.sql`                                                                                                                                     |
| [server/CLAUDE.md](server/CLAUDE.md)                                   | Conventions backend Go                                                                                                                                                                                                    |
| [web/CLAUDE.md](web/CLAUDE.md)                                         | Conventions frontend Vue                                                                                                                                                                                                  |
| [docs/sources-externes.md](docs/sources-externes.md)                   | Bases ouvertes par domaine (Wikidata, BnF, MusicBrainz, TVmaze retenues) : licences, accès, constats de chaque connecteur, sources écartées                                                                               |
| [docs/phases/evolutions-socle.md](docs/phases/evolutions-socle.md)     | Lots E1–E5 (socle, livrés) : identifiants sans casse, ordre des types, types d'item permis par collection, images (doublons, purge, contrôles), hors ligne                                                                |
| [docs/phases/social.md](docs/phases/social.md)                         | Phase 4 (social) : décisions, modèle et API visés — comptes et invitations, statistiques, visibilité, contributions                                                                                                       |
| [docs/audits/suivi.md](docs/audits/suivi.md)                           | Audits récurrents (`/audit`, skill `.claude/skills/audit/`, agent lecture seule `.claude/agents/auditeur.md`) : constats S-/Q-/C-/U-nnn, états, rapports datés — ne jamais y corriger le code, proposer un lot               |
| [docs/phases/mobile.md](docs/phases/mobile.md) | Phase 5 (mobile) : photo et recadrage, scanner de codes-barres, lecture de texte (M6), pistes pour plus tard |
| [docs/phases/interactions.md](docs/phases/interactions.md)             | Phase 6 (livrée en test) : avis à critères, modération et réactions, commentaires, articles, recommandations et blocage                                                                                                   |
| [docs/phases/exemplaires.md](docs/phases/exemplaires.md)               | Phase 7 (close le 2026-11-08, P7-4b et P7-4c le 2026-11-10) : exemplaires multiples, amis, prêts, cadeaux réservés                                                                                                                |
| [docs/exploitation.md](docs/exploitation.md) | Exploitation d'une instance publique (Phase 8, lot 7) : déploiement d'exemple (`docker-compose.prod.yml`, `deploy/`) et règles qui valent pour tout déploiement : TLS et HSTS, durcissement des conteneurs et rôle `colec_app`, sauvegardes (bonnes pratiques : 3-2-1-1-0, hors d'atteinte du serveur, durée totale) et restauration essayée, surveillance, mises à jour, réquisitions, demandes des membres, violation de données |
| [docs/modeles/](docs/modeles/) | Modèles des documents internes, remplis hors du dépôt (dossier `prive/` ignoré par git) : registre des traitements, registre et notification des violations, réponses aux demandes RGPD, réquisitions, hébergeur, antériorité du nom |
| [docs/tests.md](docs/tests.md)                                         | **Politique de tests** : niveaux, planchers de couverture et cliquet, tests de non-régression, tests de garde et listes d'exceptions, ce qu'un changement doit apporter comme tests                                       |
| [docs/phases/correctifs-audit-2026-11.md](docs/phases/correctifs-audit-2026-11.md) | Correctifs de l'audit du 2026-11-11 (livrés) : décisions du mainteneur et règles qui en restent |
| [docs/phases/correctifs-ux-2026-11.md](docs/phases/correctifs-ux-2026-11.md) | Correctifs de l'audit d'ergonomie du 2026-11-14 (livrés) : décisions du mainteneur et règles qui en restent |
| [docs/phases/ouverture-publique.md](docs/phases/ouverture-publique.md) | Phase 8, ouverture au public : obligations (traceurs, mentions légales LCEN, RGPD, DSA, conservation), décisions du mainteneur, durées de conservation, ce qui reste avant d'ouvrir |
| [docs/phases/version-1.md](docs/phases/version-1.md) | Version 1.0 (ouverte le 2026-12-22) : décisions, vocabulaire commun, modèle visé, lots 0 à 10 |
| [docs/versions.md](docs/versions.md) | **Journal des versions** : ce que chaque version a apporté, étiquette par étiquette ; l'historique du projet s'y écrit, pas ici |
| [docs/idées.md](docs/idées.md)                                         | Pistes pour plus tard : comparaison de collections, suivi, collections à plusieurs, échanges… (prêts et cadeaux retenus en Phase 7)                                                                                                            |

## Modèle en une table

| Méta-type        | Instance         | Le JSON Schema décrit…                                                                                                                                           |
| ---------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ItemType`       | `Item`           | les attributs de l'item (titre, année, ISBN…)                                                                                                                    |
| `RelationType`   | `ItemRelation`   | les attributs du lien (disque, piste, rôle…)                                                                                                                     |
| `CollectionType` | `CollectionItem` | les attributs user↔item (état, prix…)                                                                                                                            |
| `ReviewType`     | `Review`         | les critères notés d'un avis (scénario, dessin…), entiers de 0 à 10 ; le type déclare aussi les relations vers l'édition qu'un avis peut préciser (« Joué sur ») |

- Les items forment un **graphe orienté libre** : un même nœud peut être atteint par plusieurs
  chemins (ex. Épisode via Saison _et_ via DVD). Ne jamais modéliser en arbre strict.
- Un `CollectionType` peut limiter les types d'item de ses collections (`item_type_ids`, table
  `collection_type_item_types` ; vide = tous). Seuls les nouveaux ajouts sont contrôlés.
- Un `RelationType` a **plusieurs** types source et cible possibles (tables de jonction
  `relation_type_sources` / `relation_type_targets`, champs `source_item_type_ids` /
  `target_item_type_ids`). Le TODO « arrays » de `docs/domaines/livres.md` est donc déjà traité.
- Les données propres à un utilisateur (état, prix payé) vont sur `CollectionItem`, **jamais** sur `Item`. La note et
  l'avis sur une œuvre vont sur `Review` (un par utilisateur et par item) ; un type d'item sans `review_type_id` n'ouvre
  pas les avis (Person).
- `docs/conception.md` parle d'`AttributeDefinition` : c'est le concept historique.
  **L'implémentation réelle est le JSON Schema** (`attributes_schema` JSONB).

### Extensions JSON Schema maison (pilotent le front)

`x-label` (gabarit du libellé d'une instance : `"{number}. {title}"`, ou liste de gabarits, le premier aux clés toutes remplies s'applique, une valeur d'enum par son libellé — Go `internal/label`, TS
`web/src/lib/schema.ts`, à garder alignés : cas partagés dans `web/tests/fixtures/label-cases.json`, lus par les
deux (dans `web/`, seul contexte de l'image du front), avec l'ordre des clés — `x-order` d'abord, puis les autres par ordre alphabétique), `x-order` (ordre des champs), `x-labels` (`{fr:{…}, en:{…}}`),
`x-widget` (`image-gallery`, `i18n-text`, `links` : tableau de `{label?, url}`, liens cliquables sur la fiche ; `language` : code ISO 639, ou liste de codes, choisi et affiché par son nom — TS `languageName`, Go `label.LanguageName`), `x-image-categories` (`{poster:{label?:{fr,en}, ratio:"2/3", tolerance?, min_width?, min_height?, strict?}}`, libellé affiché par `categoryLabel`, contrôles à l'envoi dans `ImageGalleryField` via `checkImage`), `x-title` / `x-description`
(nom et description affichés du méta-type par langue, repli sur `name` / `description`), `x-enum-labels` (propriété :
`{fr:{tv:"Télévision"}}`), `x-private` (propriété d'un CollectionType : caché aux autres lecteurs, retiré par le serveur — Go `internal/privacy`),
`x-identifier` (propriété d'un ItemType, texte ou liste de textes : ISBN, EAN, QID… — doublons signalés, Go `internal/identifier`),
`x-third-party` (propriété de texte d'un ItemType : texte d'un éditeur, hors de la licence du catalogue, dit sous le champ et sur
la fiche — TS `isThirdParty`, garde G4 ; lot M6),
`x-help` (propriété : aide d'un champ par langue, montrée sous le champ — TS `fieldHelp`, garde G4 : `fr` et `en`, et aucune
`description` de premier niveau dans les paquets),
`x-completeness` (racine d'un RelationType : relation de composition, compte « 30 tomes
sur 42 » dans les statistiques, les versions d'un même rang pour une seule place — Go `internal/collstats` et `store/stats.go`, TS `isCompleteness`),
`x-sort` (racine d'un RelationType : une à trois propriétés numériques qui rangent ses relations, `["disc", "track"]`, badge « #2.3 » — Go `model.SortKeys` / `CheckSortKeys` et `store/relation.go`, TS `sortKeys` / `sortRank` ; le socle ne connaît plus de clé `order`),
`x-unlisted` (racine d'un ItemType : masqué dans la liste du catalogue sans recherche ni filtre — paramètre `listed` de `GET /items`,
`store/item_search.go`, TS `isUnlisted`),
`x-lendable` (racine d'un CollectionType : ses lots se prêtent, P7-3 — Go `model.IsLendable`, TS `isLendable`),
`x-reservable` (racine d'un CollectionType : liste de souhaits où les amis réservent des cadeaux, jamais montrés au
propriétaire, P7-4 — Go `model.IsReservable`, TS `isReservable`). Pas de widget
`slider` : le curseur est automatique quand `minimum` **et** `maximum` sont définis.
Toute nouvelle extension doit être gérée dans `DynamicForm.vue` **et** `SchemaBuilder.vue` (qui conserve
les mots-clés qu'il ne connaît pas), lue via `lib/schema.ts`, et documentée dans le README et
`docs/conception.md` § 3.

## Stack

Go 1.27 (chi 5.5, pgx 5.12, golang-jwt 5.3, santhosh-tekuri/jsonschema v5) · PostgreSQL 16 ·
Vue 3.5 + TypeScript 6 · Element Plus 2 (MIT) + Tailwind 4 (plugin Vite, configuration dans `main.css`) · Cytoscape.js · Apache ECharts 6 · tesseract.js 7 (lecture de texte) · Vite 8 · Docker Compose.

## Environnement : Nix

Le développeur travaille sous **Nix**. Les outils (Go, Node 26, PostgreSQL 16, gopls) viennent
du `flake.nix` ; ils ne sont **pas** installés globalement.

- `flake.nix` et `flake.lock` **doivent rester suivis par git** : les flakes ignorent les fichiers non
  suivis (`error: Path … is not tracked by Git`). Après avoir ajouté un fichier référencé par le
  flake, le `git add` avant `nix develop` ; en secours, `nix develop path:$PWD -c …`.
- Si `direnv` est actif (`.envrc` → `use flake`), `go`, `node` et `psql` sont déjà dans le PATH.
- Sinon, ou si `go`/`npm` est introuvable : **préfixer chaque commande par `nix develop -c`**.
  Ne jamais proposer `apt`, `brew`, `go install` global ou `npm -g` pour installer un outil :
  l'ajouter à `packages` dans `flake.nix`.
- Le shell exporte `DATABASE_URL`, `JWT_SECRET` (≥ 32 caractères, exigé par le serveur), `UPLOAD_DIR`
  (valeurs de dev).

## Commandes

```bash
nix develop                     # entrer dans le shell (inutile avec direnv)
nix flake update                # mettre à jour nixpkgs (flake.lock)

# Base de données — au choix :
pg-start | pg-stop | pg-reset   # PostgreSQL local (./.pgdata) ; pg-start applique les migrations (+ seed à la création)
docker compose up postgres      # ou PostgreSQL via Docker (même port 5432 : n'en lancer qu'un)

# Backend (depuis server/)
nix develop -c go build ./...
nix develop -c gofmt -l .            # doit ne rien afficher
nix develop -c go vet ./...
nix develop -c golangci-lint run ./...
nix develop -c go test -race -shuffle=on ./...               # tests unitaires et gardes G1 à G4, G14, G15, comme la CI
nix develop -c go test -tags integration -shuffle=on ./internal/store/   # SQL réel : PostgreSQL requis (pg-start)
# Couverture face aux planchers (coverage-floors.txt) : profil fusionné unitaires + intégration, PostgreSQL requis
nix develop -c go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...
nix develop -c go run ./internal/tools/covercheck cover.out
nix develop -c govulncheck ./...
nix develop -c go run .

# Frontend (depuis web/)
nix develop -c npm install
nix develop -c npm run dev          # Vite
nix develop -c npm run type-check   # vue-tsc — à lancer après toute modif TS/Vue
nix develop -c npm run lint         # eslint (flat config) ; `lint:fix` pour corriger
nix develop -c npm run format:check # prettier ; `format` pour réécrire
nix develop -c npm test             # vitest (src/**/*.test.ts), gardes G5 à G13 et axe-core compris
nix develop -c npm run test:coverage # les mêmes tests + planchers de couverture (vite.config.ts), comme la CI
nix develop -c npm run build
nix develop -c npm run budget       # budget du bundle (chargement initial, précache), après le build
nix develop .#e2e -c npm run e2e    # mise en page dans un navigateur (Playwright, pile jetable : ports 55440, 18080, 4180)
CAPTURES=avant nix develop .#e2e -c npm run e2e:captures   # captures avant / après (e2e/captures/<étiquette>/)

# Exploitation (shell .#ops : trivy, shellcheck, restic), depuis la racine, comme le job CI image-vuln
nix develop .#ops -c shellcheck deploy/*.sh web/e2e/stack.sh
nix develop .#ops -c trivy image --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed colec-server:ci

# Stack complète conteneurisée (front :3000, API :8080/api/v1, PG :5432)
cp .env.example .env                 # une fois : JWT_SECRET (≥ 32 car.), POSTGRES_PASSWORD et POSTGRES_APP_PASSWORD obligatoires
docker compose up --build
docker compose down -v && docker compose up --build   # repart d'une base vide (migrations + seed rejoués)
(cd server && go run . migrate)     # appliquer les migrations à la main (SEED_ON_EMPTY=true pour le seed)
(cd server && go run . install-domain)   # état des paquets de domaine ; `--all` ou `<domaine>` pour installer / mettre à jour
```

Comptes de dev (seed) : `admin` / `admin` (rôle admin), `shinsaber` / `shinsaber` (rôle user).
Nouveau compte : `go run . create-user <nom> <email> [--admin|--contributor|--moderator]` (mot de passe demandé).
Production : images publiées par la CI sur ghcr.io (job `images`, tags `v*` et `main`), `docker-compose.prod.yml`
(sans seed) — voir README « Mise en production ».

## Règles de travail

1. **Contrat d'API d'abord** : toute modif d'endpoint met à jour, dans cet ordre,
   `api/openapi.yaml` → `server/internal/model` → store → handler (+ test) →
   `web/src/api/types.ts` + `client.ts` → vues.
2. **Schéma BDD** : ne jamais modifier une migration déjà appliquée ; ajouter
   `db/migrations/NNN_description.sql` (numéro suivant, format tern : SQL « up », puis optionnellement
   `---- create above / drop below ----` et le SQL « down »). Les migrations sont appliquées par
   `colec-server migrate` (`pg-start` et le service compose `migrate` le font automatiquement ;
   à la main : `cd server && go run . migrate`). Signaler toute modif cassante ; `pg-reset` /
   `docker compose down -v` ne servent qu'à repartir d'une base vide. Les 45 migrations des versions 0.x sont réunies dans
   `001_init.sql` : le serveur refuse une base d'avant la 1.0 (`dbmigrate.ErrBaseBefore1`, reconnue à sa table `schema_version`).
3. **Types et seed** : les méta-types vivent dans les **paquets de domaine** (`server/internal/domains/packages/*.json`,
   format de l'import, UUID fixes) ; modifier un type = incrémenter `package_version` (la mise à jour fusionne,
   les modifications des instances sont gardées). Les seeds ne contiennent que des données de démonstration,
   chargées après l'installation des paquets. UUID lisibles par préfixe — `a…` users, `b…` item_types, `c…` relation_types,
   `d…` collection_types, `e…` items, `f0…` collections des seeds, `f1…` review_types. Garder ce schéma pour les nouveaux jeux de données
   (prendre des plages libres, ne pas renuméroter l'existant). Une migration ne nomme
   ni type ni UUID de paquet (garde G3). La mise à jour d'un paquet fusionne : retirer une propriété se
   déclare dans `removals` (`{type, property, since}`, `since` = version qui la retire), qui l'ôte du type même modifié
   localement et efface ses valeurs des instances (constat C-018).
4. Avant de dire « terminé » : `gofmt -l .` + `go vet` + `golangci-lint run` + `go test -race -shuffle=on ./...` +
   couverture face aux planchers (`go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...` puis
   `go run ./internal/tools/covercheck cover.out`, PostgreSQL requis) côté server, `npm run lint` + `npm run lint:openapi`
   (dès que `api/openapi.yaml` change) + `npm run format:check` + `npm run type-check` + `npm run test:coverage` + `npm run build` + `npm run budget` côté web,
   plus `nix develop .#e2e -c npm run e2e` dès qu'une vue, un composant ou `main.css` change, selon ce qui a été touché (via `nix develop -c` si besoin). **Audits CVE avant le dernier commit, toujours
   des deux côtés** (de nouveaux avis paraissent sans que le code change) : `govulncheck ./...` dans `server/` et
   `npm audit --audit-level=high` dans `web/` ; corriger ce qui a un correctif non cassant (`npm audit fix`, `go get
-u <module>`), consigner dans `web/CLAUDE.md` ce qui est accepté. La CI (`.github/workflows/ci.yml`) rejoue
   exactement ces étapes.
5. Mettre à jour les cases à cocher de la section « Phases » de `docs/conception.md`
   quand une fonctionnalité de la roadmap est livrée, et `docs/versions.md` ; « Où en est le projet » ci-dessous reste court.
6. **Audits** : `/audit [securite|qualite|conformite|tout] [--depuis <ref>]` mesure (CI, govulncheck, npm audit, métriques) puis
   fait relire le code par des agents en lecture seule ; il n'écrit que `docs/audits/AAAA-MM-DD.md` et `docs/audits/suivi.md`.
   Les correctifs sont un lot à part, choisi par le mainteneur ; un constat accepté se marque `accepté` dans le suivi.
7. Ne jamais committer de secrets : `JWT_SECRET` et `POSTGRES_PASSWORD` viennent de `.env`
   (ignoré par git, modèle dans `.env.example`) ; le serveur refuse un `JWT_SECRET` < 32 caractères.
8. **Tests et couverture** (`docs/tests.md`, à lire avant d'écrire ou de corriger du code) :
   - **La couverture ne baisse pas.** Planchers par périmètre (au 2026-11-13, relevés au lot E — Go, profil fusionné
     unitaires + intégration : ensemble 86 %, `handler` 84 % (relevé au lot D de l'audit du 2026-12-21), `store` 84 %, `connectors` 85 % (relevés au lot 8d de la version 1.0), `dbmigrate` 75 % (relevé au lot B de l'audit du 2026-12-21), `config` 71 % (relevé au lot 5 de la Phase 8),
     tout autre paquet de `internal/` 90 % ; front, fournisseur istanbul : 87 % de lignes, `src/lib` 94 %, relevés au lot D de l'audit du 2026-12-21 ; détail au § 2). Un plancher se relève quand la mesure le dépasse de 2 points, dans le même commit : `covercheck` et
     `web/scripts/coverage-ratchet.mjs` échouent tant qu'il ne l'est pas (audit Q-027) ; il ne se baisse jamais sans décision
     du mainteneur.
   - **Un bug corrigé laisse un test** de non-régression, écrit avant le correctif et vu en échec, avec un commentaire
     d'origine (`// Audit S-008`).
   - **Une convention vérifiable a son test de garde** ; une liste d'exceptions ne fait que diminuer, y ajouter une
     entrée est une décision du mainteneur. Gardes en place (§ 4) : G1 routes testées, G2 codes et statuts d'erreur
     (tout code répondu à un test est nommé par la réponse de même statut de la spec, toute opération déclare 500, et
     401 si elle refuse un jeton ; `server/internal/handler/guards_test.go`, listes `handler/testdata/*.txt`), G3 rien
     en dur, G4 conventions des paquets (`server/internal/domains/guards_test.go`, `domains/testdata/*.txt`), G5 vues
     et composants testés, G6 taille des `.vue`, G7 `v-html` / `axios` / clés `x-*` aux endroits prévus, G8 fixtures,
     G9 sélection par ligne de tableau, G17 vocabulaire commun des paquets (`domains/vocabulary_test.go`, `domains/testdata/vocabulary.txt`), G18 fermeture confirmée des dialogues de saisie, G10 contrastes des jetons, G11 pagination affichée, G12 aucun texte sous 11 px, version majeure de Node,
     version de Playwright (`web/src/conventions.test.ts`, listes `web/tests/*.json`), violations d'axe-core
     (`web/tests/a11y-known.json`), écarts de mise en page dans le navigateur (`web/e2e/connus.json`), variables d'environnement
     transmises par compose et présentées par `.env.example` (`server/config/deploy_test.go`). Corriger un écart
     listé = retirer son entrée, le garde échoue sinon. Gardes de la vie privée (Phase 8, lot 0), à listes de
     **déclarations** (ce que le code détient, avec sa raison) : G13 stockages du navigateur passés par le registre
     `web/src/lib/storage.ts`, G14 aucune origine tierce dans la CSP ni dans `index.html`, G15 cookies déclarés
     (`handler/testdata/cookies.txt` : une déclaration, le refresh token du lot 5b), G16 carte des données personnelles (`store/testdata/personal_data.txt` :
     toute colonne qui nomme un membre, son sort à la suppression du compte et dans l'export).
   - **Tout nouveau code arrive avec ses tests dans le même commit** (route, requête SQL, vue, composant, code d'erreur,
     extension `x-*`, type de paquet : tableau du § 5). Ni `t.Skip`, ni `it.skip`, ni `.only` dans un commit.
   - La CI vérifie planchers et gardes depuis le lot 0 de `docs/phases/correctifs-audit-2026-11.md` (2026-11-11) :
     `server/coverage-floors.txt` lu par `covercheck`, `web/scripts/coverage-floors.mjs` (seuils de Vitest et cliquet). Les tests
     d'intégration du store sont mélangés (`-shuffle=on`) depuis le lot E : un test qui compte ce que contient le seed
     prend sa propre copie de la base (`seededStore`), jamais la base partagée.

## Où en est le projet

Historique : [docs/versions.md](docs/versions.md). Phases 1 à 8 livrées et fusionnées dans `main` ; dernière étiquette v0.9.0.

**Version 1.0** (branche `version-1`, [docs/phases/version-1.md](docs/phases/version-1.md)) : lots 0 à 9 livrés, le dernier le
2026-12-26. Reste le **lot 10** : audit complet (`/audit tout`), puis étiquette v1.0.0. La 1.0 part d'une base vide.

Encore ouverts, hors 1.0 :

- vérifications à la main : lecture de texte sur téléphone, zone de sécurité de l'iPhone, date au clavier dans Firefox et
  Safari ;
- avant d'ouvrir une instance au public : fin du § 4 de [docs/phases/ouverture-publique.md](docs/phases/ouverture-publique.md) ;
- lien vers le dépôt git depuis une instance : remis à plus tard par le mainteneur.
