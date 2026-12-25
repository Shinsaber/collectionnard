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
| [db/migrations/](db/migrations/)                                       | Migrations SQL (tern) ; `001_init.sql` = schéma complet commenté                                                                                                                                                          |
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
| [docs/phases/mobile.md](docs/phases/mobile.md)                         | Phase 5 (mobile) : cas d'usage et décisions — photo de couverture et recadrage, scanner de codes-barres, page « Scanner » ; lecture de texte (M6 : essai, décisions et livraison du 2026-12-21)                           |
| [docs/phases/interactions.md](docs/phases/interactions.md)             | Phase 6 (livrée en test) : avis à critères, modération et réactions, commentaires, articles, recommandations et blocage                                                                                                   |
| [docs/phases/exemplaires.md](docs/phases/exemplaires.md)               | Phase 7 (close le 2026-11-08, P7-4b et P7-4c le 2026-11-10) : exemplaires multiples, amis, prêts, cadeaux réservés                                                                                                                |
| [docs/exploitation.md](docs/exploitation.md) | Exploitation d'une instance publique (Phase 8, lot 7) : déploiement d'exemple (`docker-compose.prod.yml`, `deploy/`) et règles qui valent pour tout déploiement : TLS et HSTS, durcissement des conteneurs et rôle `colec_app`, sauvegardes (bonnes pratiques : 3-2-1-1-0, hors d'atteinte du serveur, durée totale) et restauration essayée, surveillance, mises à jour, réquisitions, demandes des membres, violation de données |
| [docs/modeles/](docs/modeles/) | Modèles des documents internes, remplis hors du dépôt (dossier `prive/` ignoré par git) : registre des traitements, registre et notification des violations, réponses aux demandes RGPD, réquisitions, hébergeur, antériorité du nom |
| [docs/tests.md](docs/tests.md)                                         | **Politique de tests** : niveaux, planchers de couverture et cliquet, tests de non-régression, tests de garde et listes d'exceptions, ce qu'un changement doit apporter comme tests                                       |
| [docs/phases/correctifs-audit-2026-11.md](docs/phases/correctifs-audit-2026-11.md) | Correctifs de l'audit du 2026-11-11 (lots 0 et A à G livrés) : décisions du mainteneur, lots 0 (filet : couverture en CI, gardes) et A à G, test de non-régression de chaque constat |
| [docs/phases/correctifs-ux-2026-11.md](docs/phases/correctifs-ux-2026-11.md) | Correctifs de l'audit d'ergonomie et d'accessibilité du 2026-11-14 (lots 0 à 7 livrés) : décisions du mainteneur, lots 0 à 7, test de chaque constat `U-` |
| [docs/phases/ouverture-publique.md](docs/phases/ouverture-publique.md) | Phase 8 (décisions prises les 2026-11-20 et 2026-11-23) : ouverture au public — état des lieux, obligations (traceurs : aucun bandeau tant qu'aucun tiers ni mesure d'audience, mentions légales LCEN, RGPD, DSA, conservation LCEN), décisions du mainteneur, lots 0 à 7 |
| [docs/phases/version-1.md](docs/phases/version-1.md) | Version 1.0 (ouverte le 2026-12-22) : remise à plat des types, vocabulaire commun, ordres d'épisodes, ajout groupé, regroupement par parent, fusion de doublons, lots 0 à 10 |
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
   `docker compose down -v` ne servent plus qu'à repartir d'une base vide.
3. **Types et seed** : les méta-types vivent dans les **paquets de domaine** (`server/internal/domains/packages/*.json`,
   format de l'import, UUID fixes) ; modifier un type = incrémenter `package_version` (la mise à jour fusionne,
   les modifications des instances sont gardées). Les seeds ne contiennent que des données de démonstration,
   chargées après l'installation des paquets. UUID lisibles par préfixe — `a…` users, `b…` item_types, `c…` relation_types,
   `d…` collection_types, `e…` items, `f0…` collections des seeds, `f1…` review_types. Garder ce schéma pour les nouveaux jeux de données
   (prendre des plages libres, ne pas renuméroter l'existant). Seule exception au « rien en dur » des migrations : la 013
   retire `rating` du type Watching par UUID et par clé (décision I-0) ; une migration postérieure ne nomme ni type ni
   UUID de paquet (garde G3). La mise à jour d'un paquet fusionne : retirer une propriété se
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
   quand une fonctionnalité de la roadmap est livrée.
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

Phase 1 (MVP) : terminée. Phase 1.5 (remise à niveau issue de l'audit, branche `remise-a-niveau`,
lots 0 à 11 livrés, voir `docs/conception.md` §8 ; documents d'audit retirés du dépôt) : terminée, fusionnée dans `main`.
Phase 2 livrée : multilingue, recherche avancée (lot 14), import/export (lot 12), refonte graphique responsive
(identité « Étiquette », lots R0–R8, branche `refonte-graphique`), domaine BD / Manga (lot 13,
`docs/domaines/livres.md`, sources Wikidata / BnF). Phase 3 (récupération automatique externe) terminée, branche `phase3-sources` fusionnée dans `main` : domaines installables (P3-0), connecteurs
BD / Manga, Romans, Musique, Films, Séries et Jeux vidéo (`server/internal/external/connectors`, profils `bd-manga` / `novels` / `music` / `films` / `series` / `games`, clients `wikidata`, `bnf`, `musicbrainz`, `tvmaze`, page admin « Sources externes ») ;
domaines P3-0 à P3-7 (jeux vidéo, V1 française) livrés et fusionnés dans `main`. Phase 4 (social) raffinée, branche `phase4-social` : lots P4-0 à P4-3 dans `docs/phases/social.md` ; P4-0 (comptes, invitations,
profils), P4-1 (statistiques personnelles), P4-2 (visibilité et partage) et P4-3 (historique, contributeur, propositions, modération,
notifications) livrés : Phase 4 terminée hors échanges (reportés). Phase 5 (mobile, `docs/phases/mobile.md`), branche `phase5-mobile` :
M1 (photo de couverture et recadrage), M2 (scanner de codes-barres), M3 (page « Scanner »), M4 (redressement de la
perspective) et M5 (photos de l'état d'un exemplaire, paquet `collections` v3) livrés ; M6 (lecture de texte, OCR) conçu
le 2026-12-21 après un essai sur photos réelles et livré le même jour (branche `lecture-de-texte` : tesseract.js dans le
navigateur, fichiers servis par l'application, champ `back_cover` marqué `x-third-party`, recadrage rendu à la
résolution de la photo, CSP de production sous Playwright ; fusionnée dans `main` le même jour, #28 ; reste la mesure sur téléphone) ; pistes
tracées pour plus tard
dans `docs/phases/mobile.md`. Retours de la v0.4.0 (branche `retours-mobile`, fusionnée, v0.4.1) : caméra dans
l'application, loupe et rotation au redressement, visionneuse maison, menus des relations et des collections, thème des
pages publiques. Documentation restructurée le 2026-11-01 : tout dans `docs/`, README seul à la racine, `LICENSE` (MIT).
Phase 6 (interactions, `docs/phases/interactions.md`), branche `phase6-interactions` : I-0 (avis et critères), I-1 (signalements, modération, réactions, rôle `moderator`) I-2 (commentaires), I-3 (articles validés par la modération) et I-4 (recommandations, blocage) livrés : Phase 6 close le 2026-11-07, livrée en test ; restent le cadre légal et le RGPD avant l'ouverture publique. Phase 7 (exemplaires multiples, amis, prêts, cadeaux réservés, `docs/phases/exemplaires.md`), branche `phase7-exemplaires` : conception tranchée le 2026-11-07 ; P7-1 (lots avec quantité, routes `/collections/{collectionId}/lots/{lotId}`, scission et fusion, paquet `collections` v5) livré le 2026-11-08, puis P7-1b (types d'item acceptés par une collection, collections spécialisées, tri par défaut, migration 021) et P7-2 (amis, visibilité `friends`, liens d'ami, migrations 022–023, onglets « Amis » / « Annuaire » de la page Membres), P7-3 (prêts, migration 024, `x-lendable`, paquet `collections` v6) et P7-4 (cadeaux réservés, durée limitée, migrations 025–026, `x-reservable`, paquet `collections` v7, page « Prêts et cadeaux ») : Phase 7 close le 2026-11-08, échanges reportés ; P7-4b (remise d'un cadeau confirmée par le propriétaire, migration 027) et P7-4c (onglet « Reçus », cadeaux reçus gardés des deux côtés) le 2026-11-10.
Audit du 2026-11-11 (`docs/audits/2026-11-11.md`, phases 6 et 7 relues pour la première fois : 37 constats ouverts, dont un haut, S-008) : branche `correctifs-audit-2026-11`, lots 0 (filet : couverture en CI, tests de garde) et A à G planifiés dans `docs/phases/correctifs-audit-2026-11.md` ; **lot 0 livré le 2026-11-11** (`covercheck` et planchers Go, couverture istanbul et seuils du front, gardes G1 à G8 avec leurs listes d'exceptions, `enum` du schéma `Error`, modèle de pull request, dépendances mineures ; `vue-tsc` épinglé en 3.3.13) et **lot A le même jour** (S-008, S-011 : un blocage vise un membre nommé et n'agit que sur ce qui le nomme au bloqueur, 422 `author_not_named` depuis un contenu anonyme, migration 028 ; le blocage coupe aussi prêts, cadeaux et demandes d'ami), puis **lot B** (S-009, S-010, S-012, S-013, S-014 : charge d'une proposition en liste blanche, jeton d'ami hors du chemin et `Referrer-Policy: no-referrer`, copie hors ligne effacée avec la session, import respectant les prêts, un seul `v-html` dans `MarkdownBody` ; redirection `/friend/:token`, retirée le 2026-11-14), puis **lot C** (Q-013, Q-016 à Q-020, Q-023 : signalements clos avec leur cible, migration 029 ; état des réservations gardé en SQL ; `runServer` attend les requêtes en vol ; `remindEach` ; index et garde des clés étrangères ; prêts d'un lot et articles en attente paginés ; `errorlint`), puis **lot D** (C-009 à C-012, C-015 à C-017 : codes d'erreur traduits et nommés par chaque réponse de la spec, garde G2 étendu, composants de réponse des propositions, `privacy.Visibilities`, `GRAPH_MAX_NODES` transmise et garde des variables d'environnement, Node 26 dans le flake avec son garde de version, job `images-build` sur les pull requests), puis **lot E** le 2026-11-13 (Q-005, Q-012, Q-024 : toutes les routes testées, G1 vide ; 83 fichiers de test du front, G5 réduit à 22 composants sans fonctionnel admis par la décision 6, tri validé le 2026-11-13 ; tests d'intégration mélangés, chaque test qui compte le seed sur sa copie `seededStore` ; `navigation.toLogin` ; cinq défauts trouvés par les tests et corrigés ; planchers Go 84 %, front 83 % de lignes), puis **lot F** le même jour (C-008, C-019 à C-022 : extension `x-sort` et migration 030, posée aussi sur la copie de référence des paquets ; éditeur de schéma sans perte sur les 54 schémas des paquets ; `x-description` complètes ; libellés des catégories d'images ; lectures des extensions dans `lib/schema.ts` et cas partagés Go / TypeScript ; les sept paquets montent d'une version ; G4, G7 et G8 vides ; C-018 consigné), puis **lot G** le même jour (C-013, C-014, Q-014, Q-015, Q-021, Q-022, Q-025 : documentation à jour et contrôlée par `outils.sh` ; `ModerationView` et `ItemDetailView` sous 400 lignes, G6 vide ; file de modération en dix requêtes ; avis et articles chargés à la demande, garde du budget du bundle en CI ; appartenance par `part_of=true`) : la branche est complète ; points « À trancher » des lots E à G tranchés le 2026-11-14 pour la plupart (textes génériques de la modération, 404 de `PUT /me/password` et de `BlockUser` vers un compte inconnu, `label.PropertyKeys` seule lecture de `x-order` côté Go, C-018 accepté, redirection `/friend/:token` retirée, majeures de Node ignorées par Dependabot…), les autres en attente (`docs/phases/correctifs-audit-2026-11.md`, « Après la branche ») ; décisions du mainteneur prises le 2026-11-11 : on ne bloque plus depuis un contenu qui ne nomme pas son auteur (le signalement suffit), extension `x-sort`, Node 26 partout, planchers de couverture validés. Politique de tests `docs/tests.md` adoptée le même jour.
Audit d'ergonomie et d'accessibilité du front du 2026-11-14 (`docs/audits/2026-11-14.md`, premier de cette dimension, hors `/audit` : 63 constats `U-`, dont 7 hauts ; les 5 des sources externes reportés à leur ouverture aux membres, décision du 2026-11-15) : lots 0 à 7 planifiés dans `docs/phases/correctifs-ux-2026-11.md` (branche `correctifs-ux-2026-11`, ouverte le 2026-11-15) ; décisions du mainteneur prises le 2026-11-15 : ajout d'un item revu en étapes (lot 3), axe-core dans Vitest et Playwright documenté (lot 0), cibles de 44 px au toucher et 24 px à la souris, bordure des champs à 3:1 validée sur captures avant et après, confirmation des actions qui détruisent ; dimension « ergonomie » de `/audit` et sorties d'une recherche d'ajout sans résultat notées dans `docs/idées.md`. U-004 (l'API renvoyait une liste vide en `null` : ajout d'un item et page « Scanner » cassés) est corrigé le 2026-11-15, avant le lot 0. **Lot 0 livré le même jour** : règle des lignes d'`ElTable` corrigée dans `web/CLAUDE.md`, gardes G9 (sélection par ligne de tableau), G10 (contrastes des jetons de `main.css`) et G11 (pagination affichée), axe-core dans les tests de montage (`web/tests/a11y.ts`), contrôles de mise en page dans un navigateur (`web/e2e/`, Playwright 1.64.1 et Chromium de nixpkgs, shell `nix develop .#e2e`, pile jetable, job CI `e2e`, écarts connus dans `web/e2e/connus.json` : U-002 et U-012 confirmés, U-008 et U-009 élargis), captures avant / après pour la bordure des champs. **Lot 1 livré le même jour** (U-001, U-002, U-005, U-006, U-017, U-020, U-021, U-038, U-039 : pagination de « Mes collections », place du bouton flottant, notifications en dialogue au focus géré, demandes d'ami, envoi d'image qui retient le formulaire, curseur vide, `common/DateField`, une action d'administration à la fois, clés de champ vérifiées ; règles « coupé » et « tronqué » de `web/e2e/mesures.ts`, qui confirment U-013 et trouvent U-064, onglets de la fiche cachés à 375 px, placé au lot 2 par le mainteneur). **Lot 2 livré le 2026-11-16** (U-008 à U-015, U-043 à U-045, U-059, U-064 : 44 px au toucher par le bloc `@media (pointer: coarse)` de `main.css` et la variante `pointer-coarse:`, radios qui passent à la ligne, en-tête public, colonne d'actions fixe, bordure des champs à 3:1 validée sur captures, déconnexion à part, `scroll-padding`, garde G12 des textes sous 11 px, onglets `tabs-wrap` ; `web/e2e/connus.json` et G10 vides ; scène Playwright du dialogue « Bien reçu » et règle « focus »). **Lot 3 livré le même jour** (U-003 : ajout d'un item en étapes Trouver / Exemplaires / Détails, résultats en cartes radio natives `collection/ItemSearchPicker`, focus sur chaque étape, fermeture confirmée par `useCloseGuard`, G9 sans `CollectionAddItemDialog`, page Playwright « ajout d'un item »). **Lot 4 livré le 2026-11-17** (U-026 à U-028, U-031 à U-033, U-056 : titre de page par route `layout.titles` et `usePageTitle`, focus sur `#contenu` à chaque page, `common/LoadError` aux onze emplacements d'un chargement, région `AnnounceRegion` et `useAnnounce`, visionneuse qui rend le focus et rend la page inerte, modération qui place le focus sur la cible suivante, graphe résumé et ses nœuds en liste `graph/GraphNodeList`). **Lot 5 livré le même jour** (U-016, U-018, U-019, U-022, U-024, U-025, U-042, U-049, U-053, U-054 : erreurs des formulaires générés reliées et marquées par la directive `v-control-aria`, focus sur la première par `validate()`, champs lus par `lib/formFields.ts` ; envoi d'image repris par « Réessayer » ; `useCloseGuard` sur la fiche, les propositions de texte et le lien montré une fois ; mot de passe trop court en toutes lettres ; boutons du cadre du recadrage et anneau de focus des coins ; avatar en vrai bouton ; nom d'un type refusé sous le champ ; exemple et position de l'erreur des champs JSON, pavé numérique ; scène Playwright « recadrage », étapes du recadrage à 44 px ; planchers du front relevés à 84 / 81 / 75 / 85 %). **Lot 6 livré le même jour** (U-023, U-029, U-030, U-040, U-041, U-051, U-052 : confirmations avant d'écarter une recommandation, de bloquer par nom, de révoquer un lien d'ami, de supprimer un champ du schéma — focus sur la carte voisine —, de changer un rôle sensible, de refuser une proposition — commentaire requis sous le champ — et de clore un prêt ; aide de test `tests/messageBox.ts` ; état des pages dans l'URL par `useQueryState` — collection, fiche, modération, listes de types et retour de l'éditeur ; codes du scanner gardés en `sessionStorage`, effacés à la déconnexion). **Lot 7 livré le même jour** (U-034 à U-037, U-046 à U-048, U-050, U-055, U-057, U-058 : noms accessibles — résumé des avis, « Plus », boutons répétés qui nomment leur objet, groupes —, sens des relations et retard d'un prêt en mots, courbes résumées sur leurs 12 derniers mois avec un tableau replié, un `h2` par panneau de la fiche, `aria-current` des sous-pages, réinitialisation sans jeton expliquée, journal vide, bloc `prefers-reduced-motion`, `theme-color` du thème choisi) : les 58 constats hors sources externes sont corrigés. Retours du mainteneur le 2026-11-18 : sélecteurs et grand bouton à la hauteur du champ voisin (`main.css`), règle `rangees` des contrôles Playwright, catalogue contrôlé, qui montre U-065 et U-066, corrigés ; l'avis picomatch (`npm audit`, élevé), dont le mainteneur acceptait le risque, est retiré par GitHub le même jour (`web/CLAUDE.md`) ; restent deux vérifications à la main (zone de sécurité de l'iPhone, date au clavier dans Firefox et Safari).
Phase 8 (ouverture au public, `docs/phases/ouverture-publique.md`), branche `ouverture-publique` ouverte le 2026-11-19,
fusionnée dans `main` le 2026-12-20 (#27) :
état des lieux (aucun cookie ni tiers appelé par le navigateur, donc aucun bandeau de consentement ; ni suppression ni
export du compte, ni pages légales, ni durées de conservation, signalement réservé aux membres), obligations (traceurs,
mentions légales LCEN, RGPD, DSA, conservation LCEN d'un an), lots 0 à 7 ; décisions du mainteneur prises le 2026-11-20 : éditeur anonyme (hébergeur
OVH seul nommé), inscription sur invitation pour la V1, 15 ans, suppression immédiate du compte avec choix d'effacer ou
d'anonymiser avis, commentaires et articles, traces LCEN d'un an en table dédiée, journaux à 6 mois, journal de
modération à 2 ans, textes légaux édités en base, signalement public avec lien de suivi, `noindex` jusqu'à l'inscription
libre, catalogue en CC BY-SA 4.0 (images exclues), refresh token en cookie `HttpOnly` et jeton d'accès en mémoire ;
lien vers le dépôt git remis à plus tard (réglage d'instance vide : l'historique porte le nom civil du mainteneur).
**Lot 0 livré le 2026-11-20** : registre des stockages du navigateur (`web/src/lib/storage.ts`, `readStored` / `writeStored`)
et gardes G13 à G16 (stockages, CSP sans tiers, cookies déclarés, carte des données personnelles par colonne).
**Lot 1a livré le même jour** : textes légaux versionnés (migration 031, `GET` public et `POST` admin `/legal/{kind}`,
`POST /me/terms`, `terms_version` à l'inscription, `pending_terms_version`), pages `/legal/*`, pied de page
`LegalFooter` dans les trois coquilles, écran `/accept-terms` imposé par le routeur, page admin « Textes légaux » et
modèles fr / en (`web/src/legal/templates/`), mode « document » de `lib/markdown.ts`. **Lot 1b** le même jour :
« Sources et licences », quatrième texte édité (décision du mainteneur, plutôt qu'une route `/about` qui aurait
demandé deux exceptions aux gardes ; migration 032), notices des logiciels produites par `web/scripts/licenses.mjs` à la
construction, lien depuis chaque fiche, `CATALOG_LICENSE` dans l'export du catalogue. **Lot 2 livré le 2026-11-21** : export du compte (`GET /me/export`,
`collectionnard.account`), `PUT /me/email`, suppression du compte (`DELETE /me` avec choix d'effacer ou d'anonymiser,
`DELETE /users/{id}` admin qui efface) ; contributions anonymisées rattachées au compte « membre supprimé »
(`users.ghost`, exclu de toute liste ou adresse de compte), identifiants gardés un an dans `closed_accounts`
(migration 033) ; carte « Mes données » du profil ; un contenu anonymisé se lit « Un membre » (retenu par le mainteneur le 2026-11-21). **Lot 3 livré le
même jour** : traces d'identification (`content_traces`, migration 034, `h.trace`), tâche `RunRetention` (durées de la
décision 7, `store.PurgeExpired`), journaux en fichiers quotidiens (`LOG_DIR`, `internal/logfile`, gabarit nginx
`NGINX_ACCESS_LOG`, volume `logs`) purgés à `LOG_RETENTION_DAYS`. **Lot 4a livré le même jour** : signalement d'un contenu illicite par
toute personne (`/report`, table `notices`, migration 035 ; lien de suivi à jeton `/report/status?token=…`), anti-robot
par preuve de travail sans tiers (`internal/pow`, `lib/pow.ts`, défi signé à usage unique), onglet « Visiteurs » de la
modération (`PublicNotices`, décision motivée lue par le notifiant), motif `illegal` en tête de la file ; puis le **lot 4b** : fondement d'un
masquage (`moderation_log.ground`, migration 036), page « Décision de modération » (`/decision/:kind/:id`, exposé des
motifs), contestation (`moderation_appeals`, onglet « Contestations », jamais par le modérateur qui a masqué sauf un
admin), motif d'une désactivation montré à la connexion (`users.disabled_reason`), puis le **lot 4c** : profil signalable (par son nom d'utilisateur), masqué par une mise à l'écart réversible
(`hidden_profiles`, migration 037) que son titulaire voit et corrige pendant le masquage ; le lot 4 est complet. **Lot 5a livré le
même jour** : lectures publiques limitées par adresse IP (zone nginx `public_reads`), jetons des liens publics dans
l'en-tête `X-Token`, plafond de 500 notifications par membre, journal de modération en ajout seul par déclencheur et
table `uploads` du plafond cumulé `UPLOAD_STORAGE_QUOTA` (migration 038), `mem_limit` en production, job CI `image-vuln`
(`govulncheck -mode=binary`), puis le **lot 5b** : refresh token dans le cookie
`__Secure-colec_refresh` (`HttpOnly`, `SameSite=Strict`, en-tête `X-Colec-Client` exigé, déclaré au garde G15), jeton
d'accès en mémoire (`api/session.ts`, `api/tokens.ts` retiré), renouvellements sérialisés entre onglets (Web Locks),
Playwright connecté à chaque contrôle ; le lot 5 est complet. **Lot 6 livré le même jour** : accueil des visiteurs
(`/welcome`, où mène « / » sans session), parcours Playwright de bout en bout (`web/e2e/parcours.spec.ts`, projet
`parcours` : inscription par invitation avec les conditions, collection, item, avis, export et suppression du compte ;
signalement par un visiteur et son suivi). **Lot 7a livré le 2026-11-23** : décret n° 2021-1362 relu sur sa publication au
Journal officiel, décisions du mainteneur du même jour (nom et e-mail d'un compte fermé cinq ans, empreinte du mot
de passe un an, migration 039 ; port source non relevé, exigé des seuls fournisseurs d'accès ; suppressions et
écritures du catalogue tracées avec leur nature, `content_traces.action`), notices des modules Go dans l'image du
serveur (`internal/tools/notices`) ; puis le **lot 7b** le même jour : `docs/exploitation.md` (TLS, sauvegardes, surveillance,
mises à jour, réquisitions, demandes, violation de données), sauvegarde et restauration par restic (`deploy/`, essayées
sur une pile jetable), modèles des documents internes (`docs/modeles/`, copies remplies dans `prive/` ignoré par git),
recherche d'antériorité préparée ; l'audit final suit.
Audit du 2026-12-21 (`/audit tout`, `docs/audits/2026-12-21.md`, commit audité `6f57c5d`) : aucun constat critique ni
haut, 34 nouveaux dont 10 moyens ; lots A à F proposés, branche `correctifs-audit-2026-12`. Décision du mainteneur le
2026-12-22 : le nom d'un compte supprimé est réservé un an pour tous, ancien titulaire compris, dans une table à part,
libéré par un admin (à réévaluer à l'ouverture de l'inscription à tous). **Lot A livré le même jour** (S-015, S-016,
S-017, S-023, S-025, Q-026 : en-tête `X-Colec-Client` exigé par les routes qui ouvrent une session, limiteurs par /64
en IPv6 (Go et nginx) et compteur par nom à la connexion, 10 vérifications du mot de passe par heure, colonnes de
modérateur hors de l'export du compte, noms réservés — migration 040, `DELETE /reserved-usernames/{username}`, carte
`account/ReservedNameCard` —, trace d'identification détachée de la requête). Décision du mainteneur le même jour
pour S-019 : documenter toutes les bonnes pratiques des sauvegardes, le déploiement fourni n'étant qu'un exemple.
**Lot B livré le même jour** (S-018 à S-021, S-028, S-030 : restauration à côté puis permutation, rien détruit avant
lecture ; « Bonnes pratiques » des sauvegardes dans `docs/exploitation.md` § 4 — 3-2-1-1-0, dépôt hors d'atteinte du
serveur, durée totale, secrets, exercice annuel —, `COLEC_PRUNE`, purge `--max-unused 0` ; `web` publié sur
`127.0.0.1` ; rôle `colec_app` du serveur, migration 041, `POSTGRES_APP_PASSWORD` obligatoire, purge du journal de
modération par une fonction ; journaux de Docker bornés, dossier des journaux en `2770` ; conteneurs sans capacité,
`npm ci --ignore-scripts`, `npm audit signatures`, Trivy et shellcheck en CI par le shell `.#ops` ; gardes
`config/deploy_hardening_test.go` et `config/deploy_scripts_test.go`). Décisions du mainteneur le même jour : un profil
signalé ou masqué reste rattaché à son compte le temps du journal, même après la suppression, et c'est écrit (C-024) ;
changements d'adresse électronique, l'ancienne gardée dans la trace, et de mot de passe tracés (C-026). **Lot C livré
le même jour** (C-023, C-024, C-026 : textes d'éditeurs exceptés de la licence des conditions, profil dans les mentions
légales, à republier par une instance en service ; carte des données renvoyée à `closed_accounts`, cibles polymorphes
vues par G16 et garde `TestClosedAccountColumnsReferToClosedAccounts` ; migration 042, `content_traces.previous_email`). Décisions du
mainteneur le même jour pour le lot D : compte relu à chaque requête et sessions coupées par un nouveau mot de passe
(S-022) ; écritures refusées côté serveur tant qu'une nouvelle version des conditions attend, départ possible (S-026) ;
10 signalements de visiteurs par jour et par adresse, sans plafond global (S-024). **Lot D livré le même jour**
(`Store.SessionState` lu par `Authenticate`, migration 043 `users.sessions_valid_after`, 403 `terms_pending` et garde
`TestSpecDeclaresTermsPending`, écran `/accept-terms` qui propose l'export et la suppression du compte,
`noticeDailyLimit`, défis d'avant le démarrage refusés). **Lot E livré le même jour** (Q-027 à Q-031, Q-033 à Q-035 : cliquet
des planchers du front `web/scripts/coverage-ratchet.mjs`, et `covercheck` qui échoue aussi sur un plancher à relever ;
export du compte écrit en flux (`store.AccountWriter`), historique sans instantanés, et quatorze sections qui sortaient en
listes de `null` depuis la Phase 8 corrigées ; purge qui passe outre une règle en échec ; envois d'images simultanés
(`uploadFiles`, plafond revérifié sous verrou) ; tests du store d'authentification et des relations de la fiche ; lecteur
de texte arrêté au démontage ; attentes fixes et avertissements des tests retirés). **Lot F livré le même jour**
(Q-032, Q-036, Q-037, S-027, S-029, C-025, C-027, C-028 : catalogue anglais chargé à la demande, `setLang` asynchrone,
chargement initial à 252 KiB et plafond resserré à 265 ; `safeRedirect` de `lib/navigation.ts` ; mesures d'`outils.sh`
redressées ; déconnexion sans réseau rejouée au retour du réseau, entrée `pendingLogout` du registre ; secrets du dépôt
refusés avec `TRUSTED_PROXY=true`, `config.PublicJWTSecrets` ; documentation alignée sur le code) : les 34 constats de
l'audit sont corrigés, la branche est complète.
Version 1.0 (`docs/phases/version-1.md`), branche `version-1` ouverte le 2026-12-22 : plan et vocabulaire commun (lot 0),
puis **lot 1 le même jour** (socle : `x-label` en liste de gabarits, rang suivant proposé à la création d'une relation
par `useNextRank`, `removals` des paquets — champ retiré du type et des instances, compté dans le rapport —, garde G17
du vocabulaire commun et ses 18 écarts à corriger par les lots 2 à 4), puis **lot 2 le 2026-12-23** (paquet `common` à la
place de `people` : Universe, Saga, Person, Publisher, `contains_work`, `credited`, `published_by`, `adapted_as` ouvertes à
tous les domaines ; livres : toujours un Volume, même pour un roman ; `anyOf` racine lu par `requiredOneOf`), puis **lot 2b
le même jour** (critères d'avis facultatifs ; types masqués par défaut dans le catalogue, `x-unlisted`), puis **lot 3 le même
jour** (séries et vidéo : `Broadcaster` partagé entre les séries, saisons sous la série, numéro d'un épisode sur le lien
seulement, autres ordres d'épisodes par `EpisodeOrder` et `arranges_episode` ; `VideoRelease` au vocabulaire commun ; tri d'un
texte par langue dans la langue du lecteur, en-tête `Accept-Language` ; Person masquée par défaut), puis **lot 4 le même
jour** (musique et jeux : `formats` multiples pour l'édition musicale et l'édition vidéo, `performed_by` et `credited` vers
Person ou Artist, rapprochés par identifiant dans les deux types, `soundtrack_of`, vinyles ; `Game.kind`, `extended_by`,
`reworked_as`, saga et équipe d'un jeu ; liste des écarts de G17 vide), puis **lot 5 le même jour** (ajout groupé :
`POST /collections/{id}/items/batch` et `/collections/{collectionId}/lots/batch/{update,move,remove}`, tout ou rien ; `BatchAddDialog` ouvert depuis la
fiche d'un parent, « Scanner » et la fin d'un import ; sélection de lots `useLotSelection`), puis **lot 6 le même jour** (regroupement par parent : `GET /collections/{id}/groups`
et ses pendants publics, paramètre `parent` des listes de lots, réglage `group_by` — migration 044 —, `CollectionGroups`,
manquants à compléter ou à souhaiter, montrés au seul propriétaire), puis **lot 7 le même jour** (fusion de doublons par un
admin : `POST /items/{id}/merge` et son aperçu `dry_run`, paquet `itemmerge`, migration 045 `item_merges`, 404 `item_merged`
qui mène à la fiche gardée, avis le plus récent gardé ; `ItemMergeDialog`), puis **lot 8 le 2026-12-24** (ergonomie : `lib/overlayBack.ts` — « retour » du
navigateur ferme la fenêtre ouverte, avec sa confirmation —, garde G18, `x-help`, U-007 et U-060 à U-063, toutes les pages et
axe-core dans les contrôles Playwright, U-067 à U-076), puis **lot 8b le 2026-12-25** (réimpressions et versions : `isbn` et
`barcode` en listes de textes, « Liste de valeurs » dans l'éditeur de type et `ValueListField` dans les formulaires ; un tome et
son collector, au même rang, comptent pour une place ; `variant` en enum, dans le `x-label` ; `printing` sur `Ownership`), puis **lot 8c le même jour**
(langues : `languages` en liste sur l'Édition, dans son `x-label` ; `x-widget: language`), puis **lot 8d le même jour**
(séries dérivées : l'œuvre de chaque édition se choisit dans l'aperçu d'un import BD / Manga, univers proposé ; `placements`, `universe`). Puis **lot 8e le même jour** (collections d'éditeur : `PublisherCollection` et `contains_publication` au paquet `common`, à la place de
`collection` et `collection_number` ; zone 410 de la BnF, `connectors/collections.go`). La 1.0 part d'une base
vide : perte de données acceptée.
