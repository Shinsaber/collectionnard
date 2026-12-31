# Collectionnard

Application de gestion de collections générique et dynamique.
Séries TV, films, livres, musique, jeux vidéo, cartes… : tout type de collection se décrit par un schéma, sans
modification de code.

La documentation est dans [docs/](docs/) ; la section [Documentation](#documentation) en donne la liste.

---

## Stack technique

| Composant | Technologie | Version |
| --- | --- | --- |
| **Backend** | Go (chi 5.5, pgx 5.12, JWT 5.3) | 1.27 |
| **Base de données** | PostgreSQL | 16 |
| **Frontend** | Vue 3 + TypeScript | 3.5 / 6.0 |
| **UI** | Element Plus (MIT) + Tailwind CSS (plugin Vite), du mobile au bureau | 2.14 / 4.3 |
| **Graphes** | HTML et SVG, sans bibliothèque | — |
| **Statistiques** | Apache ECharts (Apache 2.0, chargé à la demande) | 6.1 |
| **Build** | Vite (Rolldown) + vue-tsc 3, Pinia 4, vue-router 5 | 8.3 |
| **Déploiement** | Docker Compose | 4 services |

### Architecture déployée

```mermaid
flowchart LR
    navigateur["Navigateur"]
    proxy["Reverse-proxy HTTPS de l'hôte, en production"]
    subgraph compose["Docker Compose"]
        web["web : nginx, application Vue"]
        server["server : API Go"]
        migrate["migrate : migrations, puis s'arrête"]
        postgres[("postgres : PostgreSQL 16")]
        images[("uploads : images envoyées")]
    end
    sources["Sources ouvertes : Wikidata, BnF, MusicBrainz, TVmaze"]

    navigateur --> proxy
    proxy --> web
    web -->|"/api"| server
    server --> postgres
    server --> images
    server --> sources
    migrate --> postgres
```

Seul `web` est publié. En développement, le navigateur l'atteint sans reverse-proxy. Le navigateur n'appelle aucun
service tiers : les recherches dans les sources ouvertes partent du serveur.

---

## Démarrage rapide

### Prérequis

- Docker et Docker Compose pour la stack complète ;
- ou **Nix** (avec `direnv` conseillé) pour le développement : `flake.nix` fournit Go, Node 26, PostgreSQL 16,
  golangci-lint et les commandes `pg-start`, `pg-stop`, `pg-reset`. Sans direnv, entrer dans le shell par
  `nix develop`, ou préfixer chaque commande par `nix develop -c`. Le shell exporte les variables de développement
  (`DATABASE_URL`, `JWT_SECRET`, `UPLOAD_DIR`, `LOG_FORMAT=text`).

### Lancer le projet avec Docker

```bash
cp .env.example .env      # puis renseigner JWT_SECRET, POSTGRES_PASSWORD et POSTGRES_APP_PASSWORD
docker compose up --build
```

Sans ces trois valeurs, `docker compose` refuse de démarrer : aucun secret n'a de valeur par défaut. `.env.example` dit
comment les générer.

| Accès | Adresse |
| --- | --- |
| **Application** | http://localhost:3000 |
| **API** | http://localhost:3000/api/v1, relayée par nginx |
| **PostgreSQL** | `docker compose exec postgres psql -U colec colec` |

L'API (port 8080) et PostgreSQL (port 5432) restent sur le réseau interne de compose. Pour les joindre depuis l'hôte,
publier leur port dans un `docker-compose.override.yml` local, jamais commité.

### Comptes de développement

`docker-compose.yml` charge les données de démonstration dans une base vide (`SEED_ON_EMPTY`, `true` par défaut dans ce
fichier). Elles créent deux comptes :

| Utilisateur | Mot de passe | Rôle |
| --- | --- | --- |
| `admin` | `admin` | admin |
| `shinsaber` | `shinsaber` | user |

Pour créer un autre compte : `colec-server create-user <nom> <email> [--admin|--contributor|--moderator]`. Le mot de
passe est demandé sans écho, ou lu sur l'entrée standard ; il fait 8 caractères au moins. Avec Docker :
`docker compose run --rm server colec-server create-user <nom> <email> --admin`. Les autres comptes se créent depuis
l'application, sur invitation (page « Utilisateurs », ou « Mon profil » si `MEMBER_INVITES=true`).

### Développement local, sans Docker

**Avec Nix**, depuis la racine :

```bash
nix develop -c pg-start                       # PostgreSQL local dans ./.pgdata ; migrations, et seed à la création
nix develop -c sh -c 'cd server && go run .'  # API sur :8080
nix develop -c sh -c 'cd web && npm install && npm run dev'   # Vite sur :5173, qui relaie /api vers l'API
```

Dans le shell Nix, retirer le préfixe `nix develop -c`.

**Sans Nix, backend** (Go 1.27 et PostgreSQL 16 installés par ailleurs, base `colec` et son rôle créés) :

```bash
cd server
export DATABASE_URL="postgres://colec:colec@localhost:5432/colec?sslmode=disable"
export JWT_SECRET="dev-secret-dev-secret-dev-secret-0000"   # 32 caractères minimum ; refusé avec TRUSTED_PROXY=true
SEED_ON_EMPTY=true go run . migrate   # schéma, types et données de démonstration
go run .
```

La première migration crée le rôle `colec_app` : le rôle de `DATABASE_URL` doit pouvoir créer un rôle (superutilisateur
ou `CREATEROLE`).

**Sans Nix, frontend** (Node 26, la version de l'image de build : un test de garde compare les deux) :

```bash
cd web
npm install
npm run dev
```

### Variables d'environnement du serveur

| Variable | Défaut | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | **requis** | DSN PostgreSQL |
| `JWT_SECRET` | **requis** | Clé HS256 des jetons d'accès, 32 caractères minimum ; un secret écrit dans le dépôt (shell Nix, exemple ci-dessus) est refusé avec `TRUSTED_PROXY=true` |
| `ACCESS_TOKEN_TTL` | `15m` | Durée de vie des jetons d'accès (format Go) ; le compte est relu à chaque requête : désactivation, rôle et nouveau mot de passe agissent sans attendre l'échéance |
| `REFRESH_TOKEN_TTL` | `720h` | Durée de vie d'un jeton de renouvellement, remplacé à chaque utilisation : une session se ferme après ce délai sans visite |
| `LOGIN_RATE_LIMIT` | `10` | Appels par minute et par adresse IP, en trois compteurs : identifiants et jetons à usage unique (`login`, `register`, `reset-password`, `invitation`), session (`refresh`, `logout`, six fois plus large), signalements de visiteurs (`/notices`). À la connexion, autant d'essais par nom d'utilisateur en 15 minutes. Une IPv6 compte pour son /64 |
| `TRUSTED_PROXY` | `false` | `true` derrière un reverse-proxy qui pose `X-Real-IP` (nginx des fichiers compose) ; sinon l'adresse serait usurpable |
| `GRAPH_MAX_NODES` | `500` | Nombre maximal de nœuds renvoyés par `GET /items/{id}/graph` (au-delà : `truncated: true`) |
| `PORT` | `8080` | Port HTTP |
| `UPLOAD_DIR` | `uploads` | Dossier des images envoyées (vignettes générées dans `.thumbs/`) |
| `MAX_UPLOAD_SIZE` | `10485760` | Taille maximale d'un envoi (octets) ; une image de plus de 25 mégapixels est refusée (`image_too_large`) ; les corps JSON sont limités à 1 Mio, imports exceptés |
| `UPLOAD_RATE_LIMIT` | `60` | Fichiers qu'un compte (hors admin) peut envoyer par heure (429 `upload_quota` au-delà) |
| `UPLOAD_RATE_BYTES` | `314572800` | Octets qu'un compte (hors admin) peut envoyer par heure (300 Mio) |
| `UPLOAD_STORAGE_QUOTA` | `1073741824` | Octets qu'un compte (hors admin) peut stocker en tout (1 Gio ; 413 `storage_quota` au-delà) |
| `UPLOAD_PURGE_INTERVAL` | `24h` | Période de la purge des images que rien ne référence (délai de grâce : 24 h) ; `0` : seulement le bouton Administration → Images |
| `MAX_IMPORT_SIZE` | `20971520` | Taille maximale d'un fichier d'import du catalogue ou d'une collection (octets) |
| `EXTERNAL_USER_AGENT` | `Collectionnard/1.0 (+URL du dépôt)` | User-Agent envoyé à Wikidata, à la BnF, à MusicBrainz et à TVmaze (Wikimedia et MusicBrainz demandent un nom et un contact, TVmaze le recommande) |
| `PROPOSAL_QUOTA` | `5` | Propositions en attente par membre (+1 par proposition acceptée, plafond 50) ; contributeurs et admins sans quota |
| `MEMBER_INVITES` | `false` | `true` : les membres peuvent aussi créer des invitations (sinon les admins seulement) |
| `CATALOG_LICENSE` | vide | Licence des contributions au catalogue, écrite dans l'export du catalogue ; elle doit être celle des textes légaux de l'instance. Seule `CC-BY-SA-4.0` est acceptée : c'est celle des données de TVmaze (partage à l'identique) |
| `LOG_FORMAT` | `json` | `text` pour des journaux lisibles en développement |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn` ou `error` |
| `LOG_DIR` | vide | Dossier des journaux du serveur, un fichier par jour (`server-AAAA-MM-JJ.log`) ; vide : sortie standard. `docker-compose.prod.yml` le règle sur `/var/log/colec`, dans le volume `logs` |
| `LOG_RETENTION_DAYS` | `183` | Jours de conservation des fichiers `.log` de `LOG_DIR` (serveur et nginx), effacés ensuite par le serveur |

Les sous-commandes du serveur sont `serve` (par défaut), `migrate`, `seed`, `install-domain`, `create-user` et
`hash-password` ; `colec-server help` les décrit. Quatre variables ne servent qu'à `migrate` et `seed` :

| Variable | Rôle |
| --- | --- |
| `MIGRATIONS_DIR` | Dossier des migrations ; à défaut, le premier trouvé parmi `db/migrations`, `../db/migrations` et `/app/db/migrations` |
| `SEED_ON_EMPTY` | `true` : `migrate` charge les seeds si la table `users` est vide. `seed` l'exige aussi, comme confirmation |
| `SEED_FILE` | Liste de fichiers séparés par des virgules ; à défaut, les seeds de `db/` |
| `POSTGRES_APP_PASSWORD` | Mot de passe que `migrate` donne au rôle `colec_app`, avec lequel le serveur se connecte sous Docker : ni superutilisateur ni propriétaire des tables. Vide : le rôle reste fermé |

### Vérifier avant un commit

La CI (`.github/workflows/ci.yml`) joue ces étapes :

```bash
# Backend (depuis server/)
nix develop -c gofmt -l .                 # ne doit rien afficher
nix develop -c go vet ./...
nix develop -c golangci-lint run ./...
nix develop -c go test -race -shuffle=on ./...      # tests unitaires et tests de garde
# SQL réel et couverture face aux planchers (coverage-floors.txt) : PostgreSQL requis (pg-start)
nix develop -c go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...
nix develop -c go run ./internal/tools/covercheck cover.out
nix develop -c govulncheck ./...

# Frontend (depuis web/)
nix develop -c npm run lint
nix develop -c npm run lint:openapi       # contrat de l'API
nix develop -c npm run format:check       # `npm run format` pour réécrire
nix develop -c npm run type-check
nix develop -c npm run test:coverage      # tests, tests de garde et planchers (`npm test` : sans couverture)
nix develop -c npm run build
nix develop -c npm run budget             # taille du bundle, après le build
nix develop -c npm audit --audit-level=high --include=dev
nix develop -c npm audit signatures
# Mise en page et parcours dans un navigateur : pile jetable, lancée et arrêtée par la commande
nix develop .#e2e -c npm run e2e

# Exploitation (depuis la racine) ; la CI analyse aussi les deux images construites (govulncheck, Trivy)
nix develop .#ops -c shellcheck deploy/*.sh web/e2e/stack.sh
```

`CAPTURES=avant nix develop .#e2e -c npm run e2e:captures` prend des captures d'écran, pour comparer avant et après un
changement visuel.

Tout changement arrive avec ses tests, et la couverture ne baisse pas. Les règles, les planchers et les tests de garde
sont décrits dans [docs/tests.md](docs/tests.md).

### Base de données et migrations

Le schéma est géré par des migrations SQL au format [tern](https://github.com/jackc/tern), dans `db/migrations/`. Le
binaire les applique lui-même :

```bash
cd server                             # préfixer par `nix develop -c` hors du shell Nix
go run . migrate                      # applique les migrations en attente (table schema_migrations)
SEED_ON_EMPTY=true go run . migrate   # idem, puis les seeds si la table users est vide
SEED_ON_EMPTY=true go run . seed      # applique les seeds sans condition (développement)
go run . install-domain               # état des paquets de domaine
go run . install-domain --all         # installe ou met à jour tous les paquets (ou <domaine>… ; --dry-run : simulation)
```

`pg-start` et le service `migrate` des fichiers compose appliquent les migrations. Pour changer le schéma, ajouter
`db/migrations/NNN_description.sql` ; ne jamais modifier une migration déjà appliquée.

Les types (séries TV, livres, musique…) ne sont pas dans les seeds : ce sont des **paquets de domaine** embarqués dans
le serveur, installés avant les seeds.

---

## Mise en production

`docker-compose.prod.yml` et `deploy/` sont **un exemple** de déploiement, à adapter à son hébergement : un hôte, un
reverse-proxy HTTPS devant, des sauvegardes restic hors du serveur. Les règles à tenir, quel que soit le déploiement,
sont dans [docs/exploitation.md](docs/exploitation.md) ; les obligations d'une instance publique, dans
[docs/cadre-legal.md](docs/cadre-legal.md).

### Images publiées

La CI publie `ghcr.io/shinsaber/collectionnard-server` et `ghcr.io/shinsaber/collectionnard-web` (`linux/amd64` et
`linux/arm64`), une fois ses vérifications passées :

| Déclencheur | Étiquettes |
| --- | --- |
| tag `v1.2.0` poussé | `1.2.0`, `1.2`, `latest` |
| fusion dans `main` | `main` (version de test) |
| tout push publié | `sha-<commit>` |

### Installer

```bash
cp .env.example .env              # JWT_SECRET, POSTGRES_PASSWORD, POSTGRES_APP_PASSWORD ; COLEC_VERSION, WEB_PORT
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
# premier compte (la base démarre vide) :
docker compose -f docker-compose.prod.yml run --rm server colec-server create-user <nom> <email> --admin
# types de collection : page Administration → Domaines, ou :
docker compose -f docker-compose.prod.yml run --rm server colec-server install-domain --all
```

### Mettre à jour

`pull` puis `up -d` : les migrations s'appliquent au démarrage. La page « Domaines » signale ensuite les paquets à
mettre à jour. Cette mise à jour **fusionne** : les types modifiés sur l'instance gardent leurs modifications.
**Une instance 0.x ne se met pas à jour en 1.0** : le serveur refuse sa base et demande de repartir d'une base vide
([docs/exploitation.md](docs/exploitation.md), § 6).

### À savoir

- **HTTPS est obligatoire.** La session tient dans un cookie `Secure` : servie en HTTP, l'instance ne garde personne
  connecté. L'application installable et la caméra l'exigent aussi. En développement, `localhost` compte pour une
  origine sûre ; une adresse du réseau local (`http://192.168.…`), non.
- **Un seul port publié.** `web` écoute sur `127.0.0.1:3000` (`WEB_PORT`), pour le reverse-proxy de l'hôte. Docker
  publie ses ports avant les règles du pare-feu : garder l'adresse locale.
- **Adresse des visiteurs.** `REAL_IP_FROM` nomme l'adresse ou le réseau du reverse-proxy (ex. `172.18.0.0/16`). Sans
  elle, nginx ne voit que l'adresse du proxy : la limite de débit devient commune à tous, et les journaux ne servent
  plus à rien.
- **Limites.** nginx limite les lectures publiques par adresse IP (10 requêtes par seconde, rafale de 40). Chaque
  service permanent a sa mémoire bornée (`POSTGRES_MEM_LIMIT`, `SERVER_MEM_LIMIT`, `WEB_MEM_LIMIT`). Relever celle du
  serveur demande de relever `SERVER_GOMEMLIMIT` (900MiB), un dixième en dessous. Ce que chaque compte peut faire par
  heure est fixé dans le code ([tableau des seuils](docs/decisions.md#seuils-à-revoir-quand-linstance-grandit)).
- **Données de démonstration.** `docker-compose.prod.yml` n'en charge jamais. Avec `docker-compose.yml`, poser
  `SEED_ON_EMPTY=false`, sinon le compte `admin` / `admin` est créé sur une base vide.
- **Conteneurs.** Ils tournent sans privilège ni capacité Linux, et leurs journaux Docker sont bornés. Les images de
  base et les actions de la CI sont épinglées par empreinte, suivies par Dependabot.
- **Santé.** `GET /api/v1/healthz` répond 200, ou 503 si la base est injoignable.
- **Journaux.** En production, le serveur et nginx écrivent un fichier par jour dans le volume `logs`
  (`server-AAAA-MM-JJ.log`, `nginx-access-AAAA-MM-JJ.log`), sans la chaîne de requête, où passent des jetons. Le serveur
  efface chaque jour ceux de plus de `LOG_RETENTION_DAYS` jours, avec les données qui ont dépassé leur durée
  ([docs/cadre-legal.md](docs/cadre-legal.md), § 3).
- **Hors Docker.** Poser `LOG_DIR` sur un dossier où le serveur écrit, et borner les autres journaux qui portent des
  adresses IP : `access_log` du nginx placé devant (logrotate : `daily`, `rotate 183`, `maxage 183`), ou journald
  (`MaxRetentionSec=6month` dans `/etc/systemd/journald.conf`).
- **Construction de `web`.** Si elle échoue sur « Binaire natif manquant » ou « Cannot find native binding », une
  dépendance optionnelle de npm n'a pas été téléchargée : `docker compose build --no-cache web`.

---

## Documentation

| Document | Contenu |
| --- | --- |
| [docs/conception.md](docs/conception.md) | Vision, modèle conceptuel, attributs dynamiques et extensions `x-*`, langues, permissions, roadmap |
| [docs/decisions.md](docs/decisions.md) | Décisions du projet et leurs raisons, par thème ; points ouverts et bilan des audits |
| [docs/domaines/commun.md](docs/domaines/commun.md) | Paquets `common` et `collections` : univers, sagas, personnes, éditeurs, types de collection, vocabulaire commun |
| [docs/domaines/livres.md](docs/domaines/livres.md) | Livres : BD, manga, romans (paquet `books`) |
| [docs/domaines/series.md](docs/domaines/series.md) | Séries : saisons, épisodes, ordres d'épisodes, diffuseurs (paquet `tv`) |
| [docs/domaines/video.md](docs/domaines/video.md) | Vidéo : films et éditions vidéo, partagées avec les séries (paquet `video`) |
| [docs/domaines/musique.md](docs/domaines/musique.md) | Musique : albums, éditions, pistes, artistes, labels (paquet `music`) |
| [docs/domaines/jeux-video.md](docs/domaines/jeux-video.md) | Jeux vidéo : jeux, éditions, plateformes (paquet `games`) |
| [docs/sources-externes.md](docs/sources-externes.md) | Bases ouvertes : licences, accès, constats de chaque connecteur, sources écartées |
| [docs/cadre-legal.md](docs/cadre-legal.md) | Instance publique : état des lieux, obligations légales, durées de conservation, vérifications avant d'ouvrir |
| [docs/exploitation.md](docs/exploitation.md) | Exploitation d'une instance publique : TLS, sauvegardes, surveillance, mises à jour, réquisitions, violation de données |
| [docs/modeles/](docs/modeles/) | Modèles des documents internes de l'exploitant (registres, réponses, notifications), à remplir hors du dépôt |
| [docs/tests.md](docs/tests.md) | Politique de tests : niveaux, planchers de couverture, tests de non-régression, tests de garde |
| [CHANGELOG.md](CHANGELOG.md) | Journal des versions : ce que chaque version a apporté |
| [docs/idées.md](docs/idées.md) | Pistes pour plus tard |
| [api/openapi.yaml](api/openapi.yaml) | Spécification OpenAPI 3.1, **source de vérité de l'API** |
| [db/migrations/001_init.sql](db/migrations/001_init.sql) | Schéma de la base de données, commenté |
| [CLAUDE.md](CLAUDE.md), [server/CLAUDE.md](server/CLAUDE.md), [web/CLAUDE.md](web/CLAUDE.md) | Règles de travail et organisation du code (backend Go, frontend Vue) |

---

## Structure du projet

```
collectionnard/
├── README.md               # Ce fichier
├── CHANGELOG.md            # Journal des versions
├── LICENSE                 # MIT
├── CLAUDE.md               # Contexte et règles de travail pour Claude Code
├── docs/
│   ├── conception.md       # Vision, modèle conceptuel, extensions x-*, roadmap
│   ├── decisions.md        # Décisions et raisons, par thème
│   ├── domaines/           # Modèles de données, un fichier par paquet
│   │   ├── commun.md       # Paquets common et collections
│   │   ├── livres.md
│   │   ├── series.md
│   │   ├── video.md
│   │   ├── musique.md
│   │   └── jeux-video.md
│   ├── sources-externes.md # Bases ouvertes et connecteurs
│   ├── cadre-legal.md      # Obligations d'une instance publique
│   ├── exploitation.md     # Exploitation d'une instance publique
│   ├── modeles/            # Modèles des documents internes de l'exploitant
│   ├── tests.md            # Politique de tests
│   └── idées.md            # Pistes pour plus tard
├── docker-compose.yml      # Développement : images construites sur place, données de démonstration
├── docker-compose.prod.yml # Production : images de ghcr.io, sans seed
├── deploy/                 # Sauvegarde et restauration (restic), unités systemd
├── .env.example            # Variables de déploiement (copier en .env)
├── flake.nix, flake.lock   # Environnement de développement Nix (+ .envrc pour direnv)
├── .github/                # CI, Dependabot, modèle de pull request
├── .claude/                # Claude Code : commandes, skill /audit, agent « auditeur »
├── api/
│   └── openapi.yaml        # Spécification OpenAPI 3.1
├── db/
│   ├── migrations/         # Migrations SQL (001_init.sql = schéma de la 1.0)
│   ├── seed.sql            # Démo : comptes de développement, Breaking Bad
│   ├── seed_bd_manga.sql   # Démo BD, manga et romans
│   ├── seed_music.sql      # Démo musique
│   ├── seed_video.sql      # Démo vidéo
│   ├── seed_games.sql      # Démo jeux vidéo
│   └── queries_test.sql    # Requêtes SQL de test
├── server/                 # Backend Go
│   ├── main.go, cmd.go     # Serveur HTTP et sous-commandes
│   ├── Dockerfile
│   ├── config/             # Configuration (variables d'environnement)
│   └── internal/
│       ├── handler/        # Handlers HTTP, un fichier par domaine ; toutes les routes dans handler.go
│       ├── middleware/     # Authentification, rôles, limites de débit, proxy de confiance, journal des requêtes
│       ├── model/          # Structs Go (tags JSON)
│       ├── store/          # Accès à la base (pgx), import et export, historique, propositions
│       ├── validator/      # Validation JSON Schema
│       ├── domains/        # Paquets de domaine embarqués (packages/*.json) et leur fusion
│       ├── external/       # Clients et connecteurs des sources ouvertes
│       ├── dbmigrate/      # Migrations (tern), seeds, rôle colec_app
│       ├── label/, identifier/, privacy/, collstats/   # Extensions x-*
│       ├── itemquery/, itemmerge/, csvexport/          # Recherche, fusion de doublons, export CSV
│       ├── review/         # Règles d'un avis (critères, moyenne, seuil d'affichage)
│       ├── pow/            # Anti-robot sans tiers des signalements de visiteurs
│       ├── logfile/        # Journaux en fichiers quotidiens et leur purge
│       ├── guard/, testutil/   # Support des tests
│       └── tools/          # covercheck (planchers de couverture), notices (licences)
└── web/                    # Frontend Vue 3
    ├── Dockerfile, nginx*  # Image et configuration de nginx
    ├── scripts/            # Construction et contrôles (budget, couverture, licences, fixtures)
    ├── tests/              # Aides des tests, listes des tests de garde, fixtures
    ├── e2e/                # Contrôles dans un navigateur (Playwright)
    └── src/
        ├── api/            # client.ts (seul point d'appel HTTP), session.ts, types.ts (miroir des modèles Go)
        ├── stores/         # Pinia : auth, metaTypes, notifications, offline
        ├── router/         # Routes
        ├── i18n/           # vue-i18n : registre des langues, catalogues fr et en
        ├── legal/          # Modèles des textes légaux, par langue
        ├── plugins/        # Element Plus, composant par composant
        ├── lib/            # Logique pure
        ├── composables/    # Logique partagée entre composants
        ├── views/          # Pages, dont admin/ et public/
        └── components/     # Composants, un dossier par sujet
```

---

## Concepts clés

Des **méta-types** portent un JSON Schema ; les **instances** portent des valeurs validées contre ce schéma.

| Méta-type | Instances | Exemple |
| --- | --- | --- |
| **ItemType** | Item | `Series` → `{title, description, start_year…}` |
| **RelationType** | ItemRelation | `includes_episode` → `{disc, track}` |
| **CollectionType** | CollectionItem | `Ownership` → `{condition, purchase_price, acquisition_date}` |
| **ReviewType** | Review | `ComicReview` → `{story, art}` : critères notés de 0 à 10 |

Les items forment un **graphe orienté libre** : un même épisode peut être atteint par sa saison et par un DVD
(`GET /items/{id}/graph`).

Les méta-types sont livrés par **paquets de domaine** (`collections`, `common`, `tv`, `books`, `music`, `video`,
`games`), installés depuis la page « Domaines ». Les connecteurs de la page « Sources externes » remplissent le
catalogue depuis des bases ouvertes. Le modèle complet est décrit dans [docs/conception.md](docs/conception.md).

---

## API

La spécification complète est dans [api/openapi.yaml](api/openapi.yaml). Les chemins ci-dessous sont relatifs à
`/api/v1`. Il y a quatre rôles :

- **admin** : gère les types, les comptes et l'instance ; écrit et supprime dans le catalogue ;
- **contributeur** (`contributor`) : écrit dans le catalogue, sans supprimer d'item, et décide des propositions ;
- **modérateur** (`moderator`) : traite les contenus signalés, les contestations et les articles à valider ;
- **membre** (`user`) : consulte le catalogue, tient ses collections, propose des modifications.

### Endpoints principaux

| Domaine | Endpoints | Accès |
| --- | --- | --- |
| Santé | `GET /healthz` | Public |
| Textes légaux | `GET /legal/{kind}` (`?version=`) ; `POST /legal/{kind}` (nouvelle version) | Public ; publication : admin |
| Signaler un contenu | `GET /notices/challenge` (défi anti-robot), `POST /notices`, `GET /notices/status` (suivi) | Public, débit limité |
| Authentification | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/register`, `/auth/reset-password`, `GET /auth/invitation` ; `GET /auth/me` | Public, débit limité ; `me` : connecté |
| Mon compte | `PUT /me/profile`, `/me/password`, `/me/email` ; `POST /me/terms` ; `GET /me/stats`, `/me/offline`, `/me/notifications` (`POST …/read`), `/me/export` ; `DELETE /me` | Connecté |
| Décision sur un de mes contenus | `GET /me/moderation/{kind}/{id}`, `POST …/appeal` (contester) | Connecté |
| Invitations, membres | `GET` / `POST /invitations`, `DELETE /invitations/{id}` ; `GET /members` | Connecté ; invitations : admin, ou membre si `MEMBER_INVITES` |
| Utilisateurs | `GET /users`, `PUT` / `DELETE /users/{id}`, `POST /users/{id}/reset-link`, `DELETE /reserved-usernames/{username}` | Admin |
| Méta-types | `GET /item-types`, `/relation-types`, `/collection-types`, `/review-types` (+ `/{id}`) ; `POST` / `PUT` / `DELETE` | Connecté ; écriture : admin |
| Items, lecture | `GET /items` (recherche, filtres et tri par attribut, `related_to`), `/items/{id}` (+ `/relations`, `/relations/collections`, `/graph`, `/collections`, `/history`), `/items/export` (CSV) ; `POST /items/duplicates`, `/items/collections` | Connecté |
| Items, écriture | `POST /items`, `PUT /items/{id}`, `POST /items/{id}/revert` ; `DELETE /items/{id}`, `POST /items/{id}/merge` (doublon) | Admin ou contributeur ; suppression et fusion : admin |
| Relations | `GET /relations/{id}` ; `POST /relations`, `PUT` / `DELETE /relations/{id}` | Connecté ; écriture : admin ou contributeur |
| Collections | CRUD `/collections` ; `/collections/{id}/items` (+ `/batch`), `/groups`, `/stats`, `/export` (JSON, CSV), `/share-links` ; `POST /collections/import` | Propriétaire |
| Lots | `PUT` / `DELETE /collections/{id}/lots/{lotId}` (+ `/split`, `/merge`) ; `POST /collections/{id}/lots/batch/update`, `/move`, `/remove` | Propriétaire |
| Prêts | `GET` / `POST /collections/{id}/lots/{lotId}/loans`, `PUT` / `DELETE /loans/{id}` ; `GET /me/loans`, `/me/borrowings` | Prêteur ; `borrowings` : emprunteur |
| Cadeaux | `POST /collections/{id}/lots/{lotId}/reservations`, `PUT` / `DELETE /reservations/{id}`, `POST …/hand-over` ; `POST /collections/{id}/gifts/{giftId}/receive`, `/decline` ; `GET /me/gifts`, `/me/received-gifts` | Réservations : amis du propriétaire ; réception : propriétaire |
| Amis | `GET` / `POST /me/friends`, `DELETE /me/friends/{id}` ; `GET /me/friend-requests`, `POST …/{id}/accept` ; `GET` / `POST /me/friend-links`, `DELETE …/{id}` ; `GET /friend-links`, `POST /friend-links/accept` | Connecté |
| Avis | `GET /items/{id}/reviews` (+ `/summary`), `GET /public/users/{username}/reviews` ; `GET` / `PUT` / `DELETE /items/{id}/reviews/mine`, `GET /me/reviews`, `PUT` / `DELETE /reviews/{id}/reactions/{kind}` | Lecture publique selon la visibilité ; le reste : connecté |
| Commentaires, articles | `GET` / `POST /reviews/{id}/comments`, `/articles/{id}/comments` (+ `/close`, `/open`), `PUT` / `DELETE /comments/{id}` ; `GET` / `POST /items/{id}/articles`, `PUT` / `DELETE /articles/{id}` | Lecture publique selon la visibilité ; écriture : connecté |
| Recommandations, blocages | `POST /items/{id}/recommendations` ; `GET /me/recommendations`, `POST …/read`, `DELETE …/{id}` ; `GET` / `POST /me/blocks`, `DELETE …/{id}` | Connecté |
| Signalements entre membres | `POST /reports` | Connecté |
| Modération | `GET /moderation/queue`, `/count`, `/log`, `/articles`, `/notices`, `/appeals`, `/users/{id}/history` ; `POST /moderation/{reviews,comments,articles,profiles}/{id}/hide`, `/restore`, `/dismiss` ; `POST /moderation/articles/{id}/publish`, `/reject` ; `POST /moderation/notices/{id}/decide`, `/moderation/appeals/{id}/decide` | Admin ou modérateur |
| Pages publiques | `GET /public/users/{username}` (+ `/collections`), `/public/collections/{id}` (+ `/items`, `/groups`, `/stats`), `/share` (+ `/items`, `/groups`, `/stats`) | Public, selon la visibilité ou le lien de partage |
| Propositions | `GET` / `POST /proposals`, `GET` / `PUT /proposals/{id}`, `POST …/submit`, `/withdraw`, `GET …/conflicts`, `GET` / `POST …/comments`, `GET /proposals/quota` ; `POST …/accept`, `/reject`, `/request-changes`, `GET /proposals/review-count` | Connecté ; décision : admin ou contributeur |
| Sources externes | `GET /external/connectors`, `GET /external/{connector}/works`, `/editions`, `POST …/preview`, `/propose` ; `POST …/import` | Connecté ; import : admin ou contributeur |
| Import et export du catalogue | `GET /export`, `POST /import` (JSON, simulation `dry_run`) | Admin |
| Domaines | `GET /domains`, `POST /domains/{id}/install` | Admin |
| Tags, statistiques | `GET /tags`, `GET /stats` | Connecté |
| Images | `POST /uploads` ; `GET /uploads/{filename}` (`?w=240` : vignette) ; `POST /uploads/purge` | Connecté ; lecture : public ; purge : admin |

Les jetons des liens (invitation, partage, ami, suivi d'un signalement) voyagent dans l'en-tête `X-Token` ou dans le
corps, jamais dans l'adresse d'un appel.

---

## Extensions JSON Schema

Des mots-clés `x-*` ajoutés aux JSON Schemas pilotent l'affichage et quelques règles du serveur. Leur référence complète
est dans [docs/conception.md](docs/conception.md), § 3.

| Extension | Niveau | Rôle |
| --- | --- | --- |
| `x-label` | racine | Gabarit du libellé des instances (`"{number}. {title}"`), ou liste de gabarits dont le premier complet s'applique |
| `x-order` | racine | Ordre d'affichage des champs |
| `x-labels` | racine | Libellés des champs par langue |
| `x-title` | racine | Nom affiché du type par langue ; repli sur `name` |
| `x-description` | racine | Description du type par langue ; repli sur `description` |
| `x-enum-labels` | propriété | Libellés des valeurs d'un `enum` par langue |
| `x-help` | propriété | Aide d'un champ par langue, montrée sous le champ |
| `x-widget` | propriété | Widget dédié : `image-gallery`, `i18n-text` (une chaîne par langue), `links` (liens avec libellé), `language` (langue choisie par son nom) |
| `x-image-categories` | propriété | Catégories d'une galerie : ratio, libellé, contrôles facultatifs à l'envoi (`tolerance`, `min_width`, `min_height`, `strict`) |
| `x-identifier` | propriété, ItemType | Identifiant (ISBN, EAN, QID…), texte ou liste de textes : doublons signalés avant l'enregistrement, saisie par code-barres |
| `x-third-party` | propriété, ItemType | Texte d'un tiers (quatrième de couverture) : hors de la licence du catalogue, dit sous le champ et sur la fiche |
| `x-private` | propriété, CollectionType | Champ caché par défaut aux autres lecteurs (prix payé), retiré par le serveur |
| `x-unlisted` | racine, ItemType | Type masqué dans la liste du catalogue sans recherche ni filtre (saisons, tomes…) |
| `x-completeness` | racine, RelationType | Relation de composition : « 30 tomes sur 42 » dans les statistiques d'une collection |
| `x-sort` | racine, RelationType | Une à trois propriétés numériques qui rangent les relations (`["disc", "track"]`) et font leur badge (« #2.3 ») |
| `x-lendable` | racine, CollectionType | Les lots des collections de ce type se prêtent (`Ownership`) |
| `x-reservable` | racine, CollectionType | Liste de souhaits où les amis réservent des cadeaux, à l'insu du propriétaire (`Wishlist`) |

Sans extension, le widget découle du schéma : `enum` donne une liste déroulante, un nombre avec `minimum` **et**
`maximum` un curseur, `format: date` ou `uri` un champ dédié.

---

## Licence

[MIT](LICENSE)

Les notices des logiciels embarqués accompagnent ce qui est distribué. Celles des bibliothèques du front sont produites
à la construction (`web/scripts/licenses.mjs`) et listées par la page « Sources et licences » de chaque instance. Celles
des modules Go et de la bibliothèque standard sont dans l'image du serveur, sous `/usr/share/licenses/colec-server/`.
