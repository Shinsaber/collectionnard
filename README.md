# Collectionnard

Application de gestion de collections générique et dynamique.
Séries TV, DVD, livres, cartes à collectionner, vinyles… tout type de collection est supporté sans modification de code.

> **Documentation** : le document de conception, les modèles de données par domaine et les notes de phase sont
> rassemblés dans [docs/](docs/) ; voir la section [Documentation](#documentation) ci-dessous.

---

## Stack technique

| Composant           | Technologie                                                                                            | Version    |
| ------------------- | ------------------------------------------------------------------------------------------------------ | ---------- |
| **Backend**         | Go (chi 5.5, pgx 5.12, JWT 5.3)                                                                        | 1.27       |
| **Base de données** | PostgreSQL                                                                                             | 16         |
| **Frontend**        | Vue 3 + TypeScript                                                                                     | 3.5 / 6.0  |
| **UI**              | Element Plus (MIT) + Tailwind CSS (plugin Vite) ; identité « Étiquette », responsive (mobile → bureau) | 2.14 / 4.3 |
| **Graphes**         | Cytoscape.js                                                                                           | 3.35       |
| **Statistiques**    | Apache ECharts (Apache 2.0, chargé à la demande)                                                       | 6.1        |
| **Build**           | Vite (Rolldown) + vue-tsc 3, Pinia 4, vue-router 5                                                     | 8.3        |
| **Déploiement**     | Docker Compose                                                                                         | 4 services |

---

## Démarrage rapide

### Prérequis

- Docker & Docker Compose pour la stack complète ;
- ou **Nix** (avec `direnv` conseillé) pour le développement : `flake.nix` fournit Go, Node 26, PostgreSQL 16,
  golangci-lint et les commandes `pg-start` / `pg-stop` / `pg-reset`. Sans direnv : `nix develop`, ou préfixer
  chaque commande par `nix develop -c`. Les variables de dev (`DATABASE_URL`, `JWT_SECRET`, `UPLOAD_DIR`,
  `LOG_FORMAT=text`) sont exportées par le shell. Toutes les commandes de ce fichier sont données avec la variante
  `nix develop -c` quand elle s'applique.

### Lancer le projet

```bash
cp .env.example .env      # puis renseigner JWT_SECRET (openssl rand -base64 48), POSTGRES_PASSWORD et POSTGRES_APP_PASSWORD
docker compose up --build
```

Sans `.env`, `docker compose` refuse de démarrer : aucun secret n'a de valeur par défaut.

| Service        | URL                          | Description                                    |
| -------------- | ---------------------------- | ---------------------------------------------- |
| **Frontend**   | http://localhost:3000        | SPA Vue 3                                      |
| **API**        | http://localhost:8080/api/v1 | API REST                                       |
| **PostgreSQL** | localhost:5432               | BDD (user: `colec`, pass: `POSTGRES_PASSWORD`) |

### Utilisateur par défaut

Le fichier `db/seed.sql` crée deux comptes de développement (appliqué si `SEED_ON_EMPTY=true`) :

| Utilisateur | Mot de passe | Rôle  |
| ----------- | ------------ | ----- |
| `admin`     | `admin`      | admin |
| `shinsaber` | `shinsaber`  | user  |

Pour créer un compte : `colec-server create-user <nom> <email> [--admin|--contributor|--moderator]` (mot de passe demandé
sans écho, ou lu sur l'entrée standard ; 8 caractères minimum). Avec Docker :
`docker compose run --rm server colec-server create-user <nom> <email> --admin`. Les autres comptes se créent
ensuite depuis l'application, sur invitation (page « Utilisateurs », ou « Mon profil » si `MEMBER_INVITES=true`).

### Développement local (sans Docker)

Deux façons d'avoir les outils : entrer dans le shell Nix (`nix develop`, automatique avec direnv), ou préfixer chaque
commande par `nix develop -c`. Dans les deux cas `DATABASE_URL`, `JWT_SECRET` et `UPLOAD_DIR` sont déjà exportés avec des
valeurs de développement. Sans Nix, exporter ces variables à la main (voir le tableau ci-dessous).

**Avec Nix** (depuis la racine) :

```bash
nix develop -c pg-start                      # PostgreSQL local dans ./.pgdata, migrations + seed à la création (pg-stop, pg-reset)
nix develop -c sh -c 'cd server && go run .'  # API sur :8080
nix develop -c sh -c 'cd web && npm install && npm run dev'   # Vite sur :5173, proxy vers l'API
```

Dans le shell (`nix develop` une fois, puis les commandes nues) :

```bash
pg-start
(cd server && go run .)
(cd web && npm install && npm run dev)
```

**Sans Nix, backend** (Go 1.27 et PostgreSQL 16 installés par ailleurs) :

```bash
cd server
export DATABASE_URL="postgres://colec:colec@localhost:5432/colec?sslmode=disable"
export JWT_SECRET="dev-secret-dev-secret-dev-secret-0000"   # 32 caractères minimum ; refusé avec TRUSTED_PROXY=true
go run .
```

**Sans Nix, frontend** (Node 26, la version de l'image de build : un test de garde refuse une autre version majeure) :

```bash
cd web
npm install
npm run dev
```

### Variables d'environnement du serveur

| Variable                | Défaut                               | Rôle                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | **requis**                           | DSN PostgreSQL                                                                                                                                                                                                  |
| `POSTGRES_APP_PASSWORD` | —                                    | Lu par `colec-server migrate` : mot de passe donné au rôle `colec_app` (migration 041, audit S-021), ni superutilisateur ni propriétaire des tables, avec lequel le serveur se connecte ; vide : le rôle reste fermé |
| `JWT_SECRET`            | **requis**                           | Clé HS256 des access tokens, 32 caractères minimum ; un secret écrit dans le dépôt (shell Nix, exemple ci-dessus) est refusé avec `TRUSTED_PROXY=true` |
| `ACCESS_TOKEN_TTL`      | `15m`                                | Durée de vie des access tokens JWT (format Go) ; le compte est relu à chaque requête : désactivation, rôle et nouveau mot de passe agissent sans attendre l'échéance                                           |
| `REFRESH_TOKEN_TTL`     | `720h`                               | Durée de vie des refresh tokens (rotation à chaque utilisation)                                                                                                                                                 |
| `LOGIN_RATE_LIMIT`      | `10`                                 | Appels par minute et par IP sur `/auth/*`, en deux compteurs : identifiants et jetons à usage unique (`login`, `register`, `reset-password`, `invitation`) d'une part, session (`refresh`, `logout`) de l'autre ; à la connexion, autant d'essais par nom d'utilisateur en 15 minutes. Une IPv6 compte pour son /64 |
| `TRUSTED_PROXY`         | `false`                              | `true` derrière un reverse-proxy qui pose `X-Real-IP` (nginx du compose) ; sinon l'IP serait usurpable                                                                                                          |
| `GRAPH_MAX_NODES`       | `500`                                | Nombre max de nœuds renvoyés par `GET /items/{id}/graph` (au-delà : `truncated: true`)                                                                                                                          |
| `PORT`                  | `8080`                               | Port HTTP                                                                                                                                                                                                       |
| `UPLOAD_DIR`            | `uploads`                            | Dossier des images uploadées (vignettes générées dans `.thumbs/`)                                                                                                                                               |
| `MAX_UPLOAD_SIZE`       | `10485760`                           | Taille max d'un upload (octets) ; les corps JSON sont limités à 1 Mio ; une image de plus de 25 mégapixels est refusée (`image_too_large`)                                                                      |
| `UPLOAD_RATE_LIMIT`     | `60`                                 | Fichiers qu'un compte (hors admin) peut envoyer par heure (`429 upload_quota` au-delà)                                                                                                                          |
| `UPLOAD_RATE_BYTES`     | `314572800`                          | Octets qu'un compte (hors admin) peut envoyer par heure (300 Mio)                                                                                                                                               |
| `UPLOAD_STORAGE_QUOTA`  | `1073741824`                         | Octets qu'un compte (hors admin) peut stocker en tout (1 Gio) ; au-delà, 413 `storage_quota` (Phase 8)                 |
| `UPLOAD_PURGE_INTERVAL` | `24h`                                | Période de la purge automatique des images que rien ne référence (délai de grâce 24 h) ; `0` : seulement le bouton Administration → Images                                                                      |
| `MAX_IMPORT_SIZE`       | `20971520`                           | Taille max d'un fichier d'import du catalogue ou d'une collection (octets)                                                                                                                                      |
| `EXTERNAL_USER_AGENT`   | `Collectionnard/1.0 (+URL du dépôt)` | User-Agent envoyé à Wikidata, à la BnF, à MusicBrainz et à TVmaze (leurs règles demandent un nom et un contact)                                                                                                 |
| `PROPOSAL_QUOTA`        | `5`                                  | Propositions en attente par membre (+1 par proposition acceptée, plafond 50) ; contributeurs et admins sans quota                                                                                               |
| `MEMBER_INVITES`        | `false`                              | `true` : les membres peuvent aussi créer des invitations (sinon les admins seulement)                                                                                                                           |
| `CATALOG_LICENSE`       | vide                                 | Licence des contributions au catalogue, identifiant SPDX (`CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`), écrite dans l'export du catalogue ; celle des conditions d'utilisation et du texte « Sources et licences ». Vide : aucune |
| `LOG_FORMAT`            | `json`                               | `text` pour des logs lisibles en développement                                                                                                                                                                  |
| `LOG_LEVEL`             | `info`                               | `debug`, `info`, `warn` ou `error`                                                                                                                                                                              |
| `LOG_DIR`               | vide (production : `/var/log/colec`) | Dossier des journaux du serveur, un fichier par jour (`server-AAAA-MM-JJ.log`) ; vide : sortie standard. En production, le volume `logs`, où nginx écrit aussi son journal d'accès (`NGINX_ACCESS_LOG` du service `web`) |
| `LOG_RETENTION_DAYS`    | `183`                                | Jours de conservation des journaux de `LOG_DIR` (serveur et nginx) : la tâche de conservation efface les plus anciens (Phase 8, décision 7) |

Sous-commandes `migrate` et `seed` : `MIGRATIONS_DIR` (dossier des migrations ; défaut : le premier `db/migrations`
trouvé en remontant depuis le dossier courant), `SEED_ON_EMPTY` (`true` : `migrate` charge les seeds si la table `users`
est vide ; exigé aussi par `seed`, qui refuse sinon) et `SEED_FILE` (liste de fichiers séparés par des virgules, sinon les
seeds par défaut, voir ci-dessous).

### Vérifier avant un commit

Les mêmes étapes que la CI (`.github/workflows/ci.yml`), ici en variante `nix develop -c` ; dans le shell Nix, retirer le
préfixe.

```bash
# Backend (depuis server/)
nix develop -c gofmt -l .                 # ne doit rien afficher
nix develop -c go vet ./...
nix develop -c golangci-lint run ./...
nix develop -c go test -race -shuffle=on ./...                # tests unitaires et tests de garde
# SQL réel et couverture face aux planchers (coverage-floors.txt) : PostgreSQL requis (pg-start)
nix develop -c go test -tags integration -shuffle=on -coverpkg=./... -coverprofile=cover.out ./...
nix develop -c go run ./internal/tools/covercheck cover.out
nix develop -c govulncheck ./...

# Frontend (depuis web/)
nix develop -c npm run lint
nix develop -c npm run lint:openapi       # dès que api/openapi.yaml change
nix develop -c npm run format:check       # `npm run format` pour réécrire
nix develop -c npm run type-check
nix develop -c npm run test:coverage      # tests, tests de garde et planchers de couverture (`npm test` : sans couverture)
nix develop -c npm run build
nix develop -c npm run budget             # budget du bundle, après le build
nix develop -c npm audit --audit-level=high
nix develop -c npm audit signatures
# Mise en page dans un navigateur (Playwright, Chromium de nixpkgs) : pile jetable lancée et arrêtée par la commande
nix develop .#e2e -c npm run e2e
CAPTURES=avant nix develop .#e2e -c npm run e2e:captures   # images avant / après d'un changement visuel
```

Tout changement arrive avec ses tests, et la couverture ne baisse pas : la CI échoue sous un plancher
(`server/coverage-floors.txt`, `web/scripts/coverage-floors.mjs`), et 2 points au-dessus, tant qu'il n'est pas relevé. Un bug corrigé laisse un test de
non-régression. Les conventions vérifiables ont leurs tests de garde (routes testées, codes d'erreur traduits et déclarés,
rien de métier en dur, vues testées…), avec des listes d'exceptions qui ne font que diminuer. Les règles et la façon de
mesurer sont dans [docs/tests.md](docs/tests.md) ; le modèle de pull request en reprend la liste.

### Base de données et migrations

Le schéma est géré par des migrations SQL au format [tern](https://github.com/jackc/tern)
dans `db/migrations/` (`001_init.sql` = schéma complet). Elles sont appliquées par le binaire
lui-même :

```bash
cd server                             # préfixer par `nix develop -c` hors du shell Nix
go run . migrate                      # applique les migrations en attente (table schema_version)
SEED_ON_EMPTY=true go run . migrate   # idem, puis les seeds si la table users est vide
SEED_ON_EMPTY=true go run . seed      # applique les seeds sans condition (dev ; refusé sans la variable : admin/admin)
# Seeds : db/seed.sql, db/seed_bd_manga.sql, db/seed_music.sql, db/seed_video.sql puis db/seed_games.sql ; SEED_FILE=a.sql,b.sql pour une autre liste
go run . install-domain               # état des paquets de domaine ; --all ou <domaine> pour installer / mettre à jour
nix develop -c sh -c 'cd server && go run . migrate'          # la même chose, depuis la racine, sans entrer dans le shell
```

`pg-start` (shell Nix) et le service `migrate` de docker-compose les lancent automatiquement.
Pour changer le schéma : ajouter `db/migrations/NNN_description.sql`, ne jamais modifier une
migration déjà appliquée. Les types (séries TV, livres, musique…) ne sont pas dans les seeds : ce sont des
**paquets de domaine** embarqués dans le serveur, installés avant les seeds (voir « Mise en production »).

### Mise en production

`docker-compose.prod.yml` et `deploy/` sont **un exemple** de déploiement (un hôte, un reverse-proxy HTTPS devant, des
sauvegardes restic hors du serveur), à adapter à son hébergement ; les règles à tenir, quel que soit le déploiement,
sont dans [docs/exploitation.md](docs/exploitation.md) (sauvegardes : § 4, « Bonnes pratiques »).

La CI publie les images sur GitHub Container Registry (publiques, `linux/amd64` et `linux/arm64`),
après les vérifications : `ghcr.io/shinsaber/collectionnard-server` et `ghcr.io/shinsaber/collectionnard-web`.

| Déclencheur         | Étiquettes               |
| ------------------- | ------------------------ |
| tag `v1.2.0` poussé | `1.2.0`, `1.2`, `latest` |
| fusion dans `main`  | `main` (version de test) |
| tout push publié    | `sha-<commit>`           |

Sur le serveur, `docker-compose.prod.yml` utilise ces images (aucun build, aucun jeu de démonstration) :

```bash
cp .env.example .env              # JWT_SECRET, POSTGRES_PASSWORD, POSTGRES_APP_PASSWORD ; COLEC_VERSION, WEB_PORT
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
# premier compte (la base démarre vide) :
docker compose -f docker-compose.prod.yml run --rm server colec-server create-user <nom> <email> --admin
# types de collection (séries TV, livres…) : page Administration → Domaines, ou :
docker compose -f docker-compose.prod.yml run --rm server colec-server install-domain --all
```

Publier une version : `git tag v1.0.0 && git push origin v1.0.0`. Mettre à jour le serveur : `pull` puis `up -d`
(les migrations s'appliquent au démarrage). Après une mise à jour, la page « Domaines » signale les paquets
à mettre à jour ; la mise à jour **fusionne** : les types modifiés sur l'instance gardent leurs modifications, seuls
les ajouts du paquet (champs, valeurs, libellés) sont appliqués.

- Seul le service `web` (nginx, non-root) est publié, sur `127.0.0.1:3000` par défaut (`WEB_PORT`), pour le
  reverse-proxy de l'hôte ; `server` et `postgres` restent sur le réseau interne de compose. Docker publie ses ports
  avant les règles du pare-feu de l'hôte (ufw compris) : un port publié sur toutes les adresses répondrait en clair
  (audit S-020). Sa configuration, les sauvegardes et le reste de l'exploitation : [docs/exploitation.md](docs/exploitation.md). Placer devant un reverse-proxy qui termine TLS (Caddy,
  Traefik, nginx) : l'API suppose HTTPS pour les mots de passe et les tokens, et l'application
  installable (mode hors ligne) l'exige, comme l'accès à la caméra (photo de couverture, scanner de
  codes-barres ; `Permissions-Policy: camera=(self)` et CSP `'wasm-unsafe-eval'` dans `web/nginx-security-headers.conf`).
- La session tient dans un cookie `Secure` (`__Secure-colec_refresh`, Phase 8) : servie en HTTP, l'instance ne garde
  personne connecté. En développement, `localhost` et `127.0.0.1` comptent pour des origines sûres ; une adresse du
  réseau local (`http://192.168.…`), non. Les lectures publiques sont limitées par adresse IP dans nginx (zone
  `public_reads`, 10 requêtes par seconde, rafale de 40), et `mem_limit` borne chaque service (`POSTGRES_MEM_LIMIT`,
  `SERVER_MEM_LIMIT`, `WEB_MEM_LIMIT`).
- `REAL_IP_FROM` (`.env`) : adresse ou réseau CIDR du reverse-proxy (ex. `172.18.0.0/16`). Sans elle, nginx
  ne voit que l'adresse du proxy : le limiteur de débit par IP de `/auth/*` deviendrait global à l'instance
  et les journaux inutilisables. Avec elle, nginx relit l'adresse du client dans `X-Forwarded-For` (dernier
  saut non fiable) et la transmet au serveur en `X-Real-IP` (`web/nginx-real-ip.conf.template`).
- `.env` : `JWT_SECRET` aléatoire (≥ 32 caractères), `POSTGRES_PASSWORD` et `POSTGRES_APP_PASSWORD` aléatoires (le modèle
  `.env.example` ne fournit plus de valeur), `SEED_ON_EMPTY=false` avec `docker-compose.yml` (sinon le compte
  `admin/admin` est créé sur une base vide) ; `docker-compose.prod.yml` l'impose, et `colec-server seed` refuse de
  s'exécuter sans `SEED_ON_EMPTY=true`. `.gitignore` exclut tout `.env*` sauf `.env.example`.
- Les conteneurs tournent sans privilèges (uid 10001 pour l'API, 101 pour nginx, 70 pour PostgreSQL), sans aucune
  capacité ni moyen d'en gagner (`cap_drop: [ALL]`, `no-new-privileges`), journaux de Docker bornés à 30 Mo par
  service (audit S-028, S-030) ; le serveur se connecte à PostgreSQL avec le rôle `colec_app`, ni superutilisateur ni
  propriétaire des tables (audit S-021) ; `npm ci --ignore-scripts` n'exécute aucun script d'installation ; les images
  reçoivent à leur construction les correctifs d'Alpine parus depuis leur base (`apk upgrade`), et la CI les analyse
  (Trivy : aucune faille haute ou critique corrigée en amont) ; les images de base (lignes
  `FROM` de `server/Dockerfile` et `web/Dockerfile`, `postgres` des fichiers compose) et les actions de la CI sont
  épinglées par digest / SHA de commit, suivis par Dependabot (`.github/dependabot.yml`).
- Santé : `GET /api/v1/healthz` (utilisé par le healthcheck compose) ; logs JSON sur stdout
  (`LOG_FORMAT=text` pour du lisible, `LOG_LEVEL=debug|info|warn|error`). Le journal d'accès nginx
  n'écrit pas la query string (les jetons de partage et d'invitation y passent).
- **Journaux et conservation** (Phase 8, décision 7 : six mois) : avec `docker-compose.prod.yml`, le serveur et nginx
  écrivent un fichier par jour dans le volume `logs` (`server-AAAA-MM-JJ.log`, `nginx-access-AAAA-MM-JJ.log`) ; la
  tâche de conservation du serveur efface chaque jour ceux de plus de `LOG_RETENTION_DAYS` jours (183 par défaut),
  avec les données qui ont dépassé leur durée (traces d'identification : un an ; comptes fermés : cinq ans, leur mot de passe un an ; notifications,
  invitations, liens, signalements clos, journal de modération : voir `docs/phases/ouverture-publique.md` § 3).
  Docker ne garde que les messages de démarrage et d'erreur, par taille (`logging` : 3 × 10 Mo). **Hors Docker**,
  poser `LOG_DIR` sur un dossier où le serveur écrit (il y purge ses fichiers), et borner les autres journaux qui
  portent des adresses IP : `access_log` du nginx placé devant (logrotate : `daily`, `rotate 183`, `maxage 183`), ou
  journald (`MaxRetentionSec=6month` dans `/etc/systemd/journald.conf`).
- Pour accéder à PostgreSQL depuis l'hôte : `docker compose exec postgres psql -U colec colec`
  (ou publier le port dans un `docker-compose.override.yml` local, jamais commité).
- Si le build de `web` échoue sur « Cannot find native binding » (rolldown / Tailwind), une dépendance
  optionnelle npm n'a pas été téléchargée dans une couche mise en cache : `docker compose build --no-cache web`.

---

## Documentation

Tout est dans [docs/](docs/), sauf ce README et les fichiers `CLAUDE.md` (conventions pour Claude Code, lus à leur
emplacement).

| Document                                                                                     | Contenu                                                                                                                 |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [docs/conception.md](docs/conception.md)                                                     | Vision, modèle conceptuel, attributs dynamiques et extensions `x-*`, langues, permissions, **roadmap** (§ 8)            |
| [docs/domaines/livres.md](docs/domaines/livres.md)                                           | Livres : BD, manga, romans (paquet `books`), sources Wikidata / BnF, connecteurs `bd-manga` et `novels`                 |
| [docs/domaines/musique.md](docs/domaines/musique.md)                                         | Musique : albums, éditions (CD, vinyles), pistes, artistes, labels (paquet `music`, MusicBrainz)                        |
| [docs/domaines/video.md](docs/domaines/video.md)                                             | Vidéo : films, éditions vidéo (DVD, Blu-ray) partagées avec les séries, séries en vidéo (paquets `video`, `tv`)         |
| [docs/domaines/jeux-video.md](docs/domaines/jeux-video.md)                                   | Jeux vidéo : jeux, éditions, plateformes rattachées à leur constructeur (paquet `games`)                                |
| [docs/sources-externes.md](docs/sources-externes.md)                                         | Bases ouvertes : licences, accès, constats faits en codant chaque connecteur, sources écartées                          |
| [docs/phases/evolutions-socle.md](docs/phases/evolutions-socle.md)                           | Lots E1–E5 : identifiants insensibles à la casse, ordre des types, types d'item permis, images, hors ligne              |
| [docs/phases/social.md](docs/phases/social.md)                                               | Phase 4 : comptes et invitations, statistiques personnelles, visibilité et partage, contributions                       |
| [docs/phases/mobile.md](docs/phases/mobile.md)                                               | Phase 5 : photo de couverture, redressement et recadrage, scanner de codes-barres, page « Scanner », retours v0.4.0, lecture de texte (M6) |
| [docs/phases/interactions.md](docs/phases/interactions.md)                                   | Phase 6 (livrée en test) : avis à critères, modération et réactions, commentaires, articles, recommandations et blocage |
| [docs/phases/exemplaires.md](docs/phases/exemplaires.md)                                     | Phase 7 (close le 2026-11-08, P7-4b et P7-4c le 2026-11-10) : exemplaires multiples, amis, prêts, cadeaux réservés              |
| [docs/phases/correctifs-audit-2026-11.md](docs/phases/correctifs-audit-2026-11.md)           | Correctifs de l'audit du 2026-11-11 (lots 0 et A à G livrés) : décisions prises, lots 0 et A à G, test de chaque constat |
| [docs/phases/correctifs-ux-2026-11.md](docs/phases/correctifs-ux-2026-11.md)                 | Correctifs de l'audit d'ergonomie du 2026-11-14 (lots 0 à 7 livrés) : décisions prises, lots 0 à 7, test de chaque constat |
| [docs/phases/ouverture-publique.md](docs/phases/ouverture-publique.md) | Phase 8 (décisions prises les 2026-11-20 et 2026-11-23) : ouverture au public — état des lieux, obligations légales (traceurs, mentions légales, RGPD, DSA), décisions du mainteneur, lots 0 à 7 |
| [docs/exploitation.md](docs/exploitation.md) | Exploitation d'une instance publique : déploiement d'exemple (`docker-compose.prod.yml`, `deploy/`) et règles qui valent pour tout déploiement : TLS et HSTS, durcissement des conteneurs et rôle `colec_app`, sauvegardes (bonnes pratiques : 3-2-1-1-0, hors d'atteinte du serveur, durée totale) et restauration essayée, surveillance, mises à jour, réquisitions, demandes des membres, violation de données |
| [docs/modeles/](docs/modeles/) | Modèles des documents internes, à remplir hors du dépôt : registre des traitements, registre et notification des violations, réponses aux demandes, réquisitions, hébergeur, antériorité du nom |
| [docs/tests.md](docs/tests.md)                                                               | Politique de tests : niveaux, planchers de couverture, tests de non-régression, tests de garde                          |
| [docs/phases/version-1.md](docs/phases/version-1.md) | Version 1.0 (ouverte le 2026-12-22) : remise à plat des types, vocabulaire commun, ordres d'épisodes, ajout groupé, regroupement par parent, fusion de doublons, lots 0 à 10 |
| [docs/idées.md](docs/idées.md)                                                               | Pistes pour plus tard : comparaison de collections, suivi, collections à plusieurs…             |
| [docs/audits/suivi.md](docs/audits/suivi.md)                                                 | Audits récurrents (`/audit`, lecture seule) : suivi des constats à identifiant stable et rapports datés `AAAA-MM-DD.md` |
| [api/openapi.yaml](api/openapi.yaml)                                                         | Spécification OpenAPI 3.1, **source de vérité de l'API**                                                                |
| [db/migrations/001_init.sql](db/migrations/001_init.sql)                                     | Schéma de base de données commenté (les suivantes dans `db/migrations/`)                                                                 |
| [CLAUDE.md](CLAUDE.md), [server/CLAUDE.md](server/CLAUDE.md), [web/CLAUDE.md](web/CLAUDE.md) | Règles de travail, checklists et organisation du code (backend Go, frontend Vue)                                        |

---

## Structure du projet

```
collectionnard/
├── README.md               # Ce fichier
├── LICENSE                 # MIT
├── CLAUDE.md               # Contexte et règles de travail pour Claude Code (+ server/CLAUDE.md, web/CLAUDE.md)
├── docs/                   # Documentation (voir ci-dessus)
│   ├── conception.md       # Vision, modèle conceptuel, extensions x-*, roadmap (§ 8)
│   ├── sources-externes.md # Bases ouvertes : licences, accès, constats des connecteurs
│   ├── domaines/           # Modèles de données : livres, musique, video, jeux-video
│   ├── audits/             # Audits récurrents : suivi.md (constats) et rapports datés
│   ├── modeles/            # Modèles des documents internes de l'exploitant (registres, réponses), remplis hors du dépôt
│   └── phases/             # Notes de conception : evolutions-socle, social, mobile
├── docker-compose.yml      # Développement : 4 services (postgres, migrate, server, web)
├── docker-compose.prod.yml # Production : images ghcr.io, sans seed
├── deploy/                 # Exploitation : sauvegarde et restauration (restic), minuteur systemd (docs/exploitation.md)
├── .env.example            # Variables de déploiement (copier en .env)
├── flake.nix, flake.lock   # Environnement de développement Nix (+ .envrc pour direnv)
├── .github/workflows/      # CI : Go (fmt, vet, lint, tests, govulncheck, intégration PG), web (lint, OpenAPI, tests, build, audit), images Docker
├── .claude/                # Claude Code : commandes (/verif, /endpoint, /roadmap, /modele-vers-seed), skill /audit, agent « auditeur », permissions
├── api/
│   └── openapi.yaml        # Spécification OpenAPI 3.1 (référence API)
├── db/
│   ├── migrations/         # Migrations SQL tern (001_init.sql = schéma complet, puis une migration par évolution)
│   ├── seed.sql            # Démo : comptes de dev, Breaking Bad (séries TV, épisodes atteints par la saison et par le DVD)
│   ├── seed_bd_manga.sql   # Démo BD / Manga / Romans (Dragon Ball, Astérix, L'Étranger ; Wikidata / BnF)
│   ├── seed_music.sql      # Démo Musique (Discovery de Daft Punk ; MusicBrainz)
│   ├── seed_video.sql      # Démo Vidéo (Amélie, son Blu-ray ; Wikidata / BnF)
│   ├── seed_games.sql      # Démo Jeux vidéo (Mario Kart 8 Deluxe ; Wikidata / BnF)
│   └── queries_test.sql    # Requêtes SQL de test
├── server/                 # Backend Go
│   ├── main.go, cmd.go     # Serveur HTTP et sous-commandes (migrate, seed, create-user, install-domain)
│   ├── Dockerfile
│   ├── config/             # Configuration (variables d'environnement)
│   └── internal/
│       ├── handler/        # Handlers HTTP, un fichier par domaine ; toutes les routes dans handler.go
│       ├── middleware/     # Auth JWT, rôles, rate limiter, proxy de confiance, journal des requêtes
│       ├── model/          # Structs Go (tags JSON)
│       ├── store/          # Accès BDD (pgx), import / export, historique, propositions
│       ├── validator/      # Validation JSON Schema
│       ├── review/         # Règles d'un avis (critères, moyenne, seuil d'affichage)
│       ├── pow/            # Anti-robot sans tiers des signalements de visiteurs (preuve de travail signée)
│       ├── logfile/        # Journaux en fichiers quotidiens et leur purge
│       ├── guard/          # Support des tests de garde (listes d'exceptions et de déclarations)
│       ├── tools/          # Commandes de la CI et de l'image : covercheck (planchers), notices (licences)
│       ├── label/, identifier/, privacy/, collstats/, itemquery/, csvexport/
│       │                   # Extensions x-* (libellés, identifiants, champs privés, complétude), recherche, CSV
│       ├── domains/        # Paquets de domaine embarqués (packages/*.json) et fusion à trois versions
│       ├── external/       # Sources ouvertes : clients Wikidata, BnF (SRU), MusicBrainz, TVmaze ; connecteurs
│       ├── dbmigrate/      # Migrations (tern) + seeds
│       └── testutil/       # MockStore et serveur de test
└── web/                    # Frontend Vue 3
    ├── Dockerfile, nginx.conf, nginx-security-headers.conf
    ├── scripts/            # Construction et contrôles : budget du bundle, planchers et cliquet de couverture, notices des
    │                       # licences, fichiers de la lecture de texte, CSP de l'aperçu, fixtures des schémas des paquets
    ├── tests/              # Configuration Vitest, aides des tests (axe-core, gardes) et fixtures
    ├── e2e/                # Contrôles dans un navigateur (Playwright) : pile jetable, mise en page, parcours, captures
    └── src/
        ├── api/            # client.ts (axios, seul point d'appel HTTP), types.ts (miroir des models Go)
        ├── stores/         # Pinia : auth, metaTypes, notifications, offline
        ├── router/         # Routes Vue Router
        ├── i18n/           # vue-i18n : registre des langues, catalogues fr / en
        ├── legal/          # Modèles des textes légaux, par langue (publiés en base par un admin)
        ├── plugins/        # Element Plus, composant par composant
        ├── lib/            # Logique pure testée : schema, itemSearch, csv, barcode, perspective, images, lightbox…
        ├── composables/    # useLang, useTheme, useNotify, useCamera, usePagination…
        ├── views/          # Pages (catalogue, fiche, graphe, collections, statistiques, scanner, propositions, membres, prêts et cadeaux, recommandations, modération, profil), admin/, public/
        └── components/     # common/ (DynamicForm, SchemaBuilder, scanner, recadrage), item/, collection/, review/ (avis, commentaires, articles), moderation/, gifts/, loans/, account/, offline/, external/, sharing/, stats/, proposals/, layout/…
```

---

## Concepts clés

Le système repose sur un **pattern unique à 3 niveaux** : des méta-types définissent des JSON Schemas, et les instances portent les valeurs validées contre ces schémas.

| Méta-type          | Instances      | Exemple                                                       |
| ------------------ | -------------- | ------------------------------------------------------------- |
| **ItemType**       | Item           | "Series" → `{title, description, start_year…}`                |
| **RelationType**   | ItemRelation   | "includes_episode" → `{disc, track}`                          |
| **CollectionType** | CollectionItem | "Ownership" → `{condition, purchase_price, acquisition_date}` |
| **ReviewType**     | Review         | "ComicReview" → `{story, art}` : critères notés de 0 à 10     |

Les items forment un **graphe orienté libre** : un même épisode peut être atteint par sa saison et par un DVD. Voir l'endpoint `GET /items/{id}/graph`.

Les méta-types sont livrés par **paquets de domaine** (`collections`, `common`, `tv`, `books`, `music`, `video`, `games`),
installés depuis la page « Domaines » et mis à jour par fusion ; les connecteurs de la page « Sources externes » remplissent le
catalogue depuis des bases ouvertes (Wikidata, BnF, MusicBrainz, TVmaze).

---

## API

La spécification complète est dans [api/openapi.yaml](api/openapi.yaml). Quatre rôles : **admin**,
**contributeur** (écrit dans le catalogue, modère les propositions, ne supprime pas d'item), **modérateur** (avis,
commentaires et articles signalés, articles à valider) et **membre** ; les pages publiques et les liens de partage sont
lisibles sans compte.

### Endpoints principaux

| Domaine              | Endpoints                                                                                                                                                                                                                                                                                                           | Auth                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Santé                | `GET /healthz`                                                                                                                                                                                                                                                                                                      | Public                                                   |
| Textes légaux        | `GET /legal/{kind}` (mentions légales, conditions, confidentialité, sources et licences ; `?version=`) ; `POST /legal/{kind}` (admin, nouvelle version) | Public ; publication : JWT admin |
| Signaler un contenu  | `GET /notices/challenge` (défi anti-robot), `POST /notices`, `GET /notices/status` (suivi d'un signalement, jeton en en-tête `X-Token`) | Public, débit limité par adresse IP |
| Auth                 | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/invitation`, `POST /auth/register`, `POST /auth/reset-password` ; `GET /auth/me`                                                                                                                                                                    | Public (rate-limited) / JWT                              |
| Mon compte           | `PUT /me/profile`, `PUT /me/password`, `GET /me/stats`, `GET /me/offline` (copie hors ligne), `GET /me/notifications`, `POST /me/notifications/read`, `GET /me/export`, `PUT /me/email`, `DELETE /me` (Phase 8 : export, adresse, suppression), `POST /me/terms`, `GET /me/moderation/{kind}/{id}` (décision sur un de mes contenus), `POST …/appeal` (la contester)                                                                                                                                                                | JWT                                                      |
| Invitations, membres | `GET` / `POST /invitations`, `DELETE /invitations/{id}` ; `GET /members`                                                                                                                                                                                                                                            | JWT (invitations : admin, ou membre si `MEMBER_INVITES`) |
| Utilisateurs         | `GET /users`, `PUT /users/{id}`, `POST /users/{id}/reset-link`, `DELETE /users/{id}`, `DELETE /reserved-usernames/{username}`                                                                                                                                                                                                                                                      | Admin                                                    |
| Méta-types           | `GET /item-types`, `/relation-types`, `/collection-types` (+ `/{id}`) ; `POST` / `PUT` / `DELETE`                                                                                                                                                                                                                   | JWT (lecture) / Admin (écriture)                         |
| Items                | `GET /items` (plein texte, filtres et tri par attribut, `related_to`), `GET /items/{id}` (+ `/relations`, `/relations/collections`, `/graph`, `/collections`, `/history`), `GET /items/export` (CSV), `POST /items/duplicates` ; `POST /items`, `PUT /items/{id}`, `POST /items/{id}/revert` ; `DELETE /items/{id}` | JWT / Admin ou contributeur / Admin                      |
| Relations            | `GET /relations/{id}` ; `POST /relations`, `PUT` / `DELETE /relations/{id}`                                                                                                                                                                                                                                         | JWT / Admin ou contributeur                              |
| Collections          | CRUD `/collections`, `/collections/{id}/items`, `/export` (JSON, CSV), `POST /collections/import`, `/stats`, `/share-links`                                                                                                                                                                                         | JWT (propriétaire)                                       |
| Lots, prêts, cadeaux | `PUT` / `DELETE /collections/{id}/lots/{lotId}` (+ `/split`, `/merge`, `/loans`, `/reservations`) ; `PUT` / `DELETE /loans/{id}`, `GET /me/loans`, `/me/borrowings` ; `PUT` / `DELETE /reservations/{id}`, `/hand-over` ; `POST /collections/{id}/gifts/{id}/receive`, `/decline` ; `GET /me/gifts`, `/me/received-gifts`| JWT (propriétaire ; amis pour les réservations)          |
| Amis                 | `GET` / `POST /me/friends`, `DELETE /me/friends/{id}` ; `GET /me/friend-requests`, `POST …/{id}/accept` ; `GET` / `POST /me/friend-links`, `DELETE /me/friend-links/{id}` ; `GET /friend-links` (jeton dans l'en-tête `X-Token`), `POST /friend-links/accept`                                                                                | JWT                                                      |
| Avis                 | `GET /review-types` (+ `/{id}`) ; `GET /items/{id}/reviews` (+ `/summary`, `/mine`), `PUT` / `DELETE /items/{id}/reviews/mine`, `GET /me/reviews`, `GET /public/users/{username}/reviews` ; `PUT` / `DELETE /reviews/{id}/reactions/{kind}`                                                                         | JWT (types : écriture admin)                             |
| Commentaires, articles| `GET` / `POST /reviews/{id}/comments`, `/articles/{id}/comments` (+ `/close`, `/open`), `PUT` / `DELETE /comments/{id}` ; `GET` / `POST /items/{id}/articles`, `PUT` / `DELETE /articles/{id}`                                                                                                                      | JWT                                                      |
| Recommandations, blocages| `POST /items/{id}/recommendations` ; `GET /me/recommendations` (+ `/read`), `DELETE /me/recommendations/{id}` ; `GET` / `POST /me/blocks`, `DELETE /me/blocks/{id}`                                                                                                                                                 | JWT                                                      |
| Signalements, modération| `POST /reports` ; `GET /moderation/queue`, `/count`, `/log`, `/users/{id}/history`, `/articles`, `/notices` (signalements de visiteurs), `/appeals` (contestations) ; `POST /moderation/notices/{id}/decide`, `POST /moderation/appeals/{id}/decide`, `POST /moderation/reviews/{id}/hide`, `/restore`, `/dismiss` (de même pour `comments`, `articles` et `profiles`, Phase 8), `POST /moderation/articles/{id}/publish`, `/reject`                                                                                  | JWT / Admin ou modérateur                                |
| Pages publiques      | `GET /public/users/{username}` (+ `/collections`), `GET /public/collections/{id}` (+ `/items`, `/stats`), `GET /share` (+ `/items`, `/stats` ; jeton du lien en en-tête `X-Token`)                                                                                                                                                               | Anonyme ou JWT (selon la visibilité)                     |
| Propositions         | `GET` / `POST /proposals`, `/proposals/{id}` (`submit`, `withdraw`, `conflicts`, `comments`), `/proposals/quota`, `/proposals/review-count` ; `accept`, `reject`, `request-changes`                                                                                                                                 | JWT / modération : admin ou contributeur                 |
| Sources externes     | `GET /external/connectors`, `GET /external/{connector}/works`, `/editions`, `POST /preview`, `POST /propose` ; `POST /external/{connector}/import`                                                                                                                                                                  | JWT / Admin ou contributeur                              |
| Import / export      | `GET /export`, `POST /import` (catalogue JSON, simulation `dry_run`)                                                                                                                                                                                                                                                | Admin                                                    |
| Domaines             | `GET /domains`, `POST /domains/{id}/install`                                                                                                                                                                                                                                                                        | Admin                                                    |
| Tags, statistiques   | `GET /tags`, `GET /stats`                                                                                                                                                                                                                                                                                           | JWT                                                      |
| Uploads              | `POST /uploads` ; `GET /uploads/{filename}` (`?w=240` : vignette) ; `POST /uploads/purge`                                                                                                                                                                                                                           | JWT / Public / Admin                                     |

---

## Extensions JSON Schema

Le projet utilise des extensions custom dans les JSON Schemas pour piloter le frontend :

| Extension            | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `x-label`            | Gabarit du libellé des instances (`"{title}"`, `"{number}. {title}"`), ou liste de gabarits dont le premier complet s'applique ; repli `title` / `name` / `label`                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `x-order`            | Ordre d'affichage des champs (array de clés)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `x-labels`           | Libellés des champs par langue (`{fr: {champ: "Libellé"}, en: {…}}`) ; langue choisie dans l'en-tête                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `x-title`            | Nom affiché du type par langue (`{fr: "Série", en: "Series"}`) ; repli sur `name`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `x-description`      | Description du type par langue ; repli sur `description`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `x-enum-labels`      | (propriété) Libellés des valeurs d'enum par langue (`{fr: {tv: "Télévision"}, en: {tv: "TV"}}`)                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `x-widget`           | Widget spécifique : `image-gallery`, `i18n-text` (une chaîne par langue), `links` (liste de liens libellé + URL)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `x-private`          | (propriété, CollectionType) Champ caché aux autres lecteurs (prix payé) ; retiré par le serveur des pages publiques et liens de partage                                                                                                                                                                                                                                                                                                                                                                                                       |
| `x-identifier`       | (propriété, ItemType) Identifiant (ISBN, EAN, QID…) : doublons signalés avant l'enregistrement ; bouton « scanner un code-barres » (caméra) à côté du champ                                                                                                                                                                                                                                                                                                                                                                                   |
| `x-third-party`      | (propriété, ItemType) Texte d'un tiers (quatrième de couverture, texte d'un éditeur) : hors de la licence du catalogue, comme les images ; mention sous le champ et sur la fiche                                                                                                                                                                                                                                                                                                                                                              |
| `x-completeness`     | (racine, RelationType) Relation de composition : « 30 tomes sur 42 » dans les statistiques d'une collection                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `x-sort`             | (racine, RelationType) Rang des relations : une à trois propriétés numériques, dans l'ordre (`["disc", "track"]`) ; les relations se trient par elles, absentes en dernier, puis par date, et s'affichent avec leur rang (« #2.3 »). Clé absente ou non numérique refusée (422)                                                                                                                                                                                                                                                               |
| `x-unlisted` | (racine, ItemType) `true` masque ce type dans la liste du catalogue sans recherche ni filtre (saisons, tomes, éditions…) ; la recherche, le filtre par type et les fiches le montrent toujours (`GET /items?listed=true`) |
| `x-help` | (propriété) Aide d'un champ par langue (`{"fr": "…", "en": "…"}`), montrée sous le champ du formulaire |
| `x-lendable`         | (racine, CollectionType) Les lots des collections de ce type se prêtent, à un ami ou à un simple nom (Possession, P7-3)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `x-reservable`       | (racine, CollectionType) Liste de souhaits : les amis du propriétaire y réservent des cadeaux, sans qu'il le sache (Liste d'envies, P7-4)                                                                                                                                                                                                                                                                                                                                                                                                     |
| `x-image-categories` | Catégories d'images avec ratios (`{poster: {ratio: "2/3"}}`), libellé affiché par langue facultatif (`label: {fr: "Affiche", en: "Poster"}`, repli sur la clé) et contrôles facultatifs à l'envoi : `tolerance` (écart de ratio en %), `min_width` / `min_height` (px), `strict` (recadrage proposé plutôt qu'avertissement). Sur écran tactile, une photo peut être prise dans l'application (ou avec l'appareil du téléphone), redressée (bords détectés, coins ajustables avec loupe, rotation) puis recadrée au ratio ; les photos sont réduites à 2000 px. Les images s'ouvrent en grand (zoom, rotation) depuis la fiche et les vignettes |

Sans extension, le widget découle du schéma : `enum` → liste déroulante, `integer`/`number` avec `minimum`
**et** `maximum` → curseur, `format: date` / `uri` → champ dédié. Référence complète :
[docs/conception.md](docs/conception.md) § 3.

---

## Licence

[MIT](LICENSE)

Les notices des logiciels embarqués accompagnent ce qui est distribué : celles des bibliothèques du front sont produites
à la construction (`web/scripts/licenses.mjs`) et listées par la page « Sources et licences » de chaque instance ;
celles des modules Go et de la bibliothèque standard compilés dans le serveur sont dans son image, sous
`/usr/share/licenses/colec-server/` (`server/internal/tools/notices`).
