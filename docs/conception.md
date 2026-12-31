# Conception

Ce document décrit Collectionnard tel qu'il est : son modèle, ses extensions de schéma, ses rôles et ses mécanismes. À
lire en premier quand on découvre le projet. Les raisons des choix sont dans [decisions.md](decisions.md).

| Pour… | Lire |
| --- | --- |
| Installer, lancer, vérifier | [README.md](../README.md) |
| Les types d'un domaine | [domaines/commun.md](domaines/commun.md), puis le document du domaine |
| Savoir pourquoi un choix a été fait | [decisions.md](decisions.md) |
| Écrire un test | [tests.md](tests.md) |
| L'API | [api/openapi.yaml](../api/openapi.yaml), source de vérité |
| La base | [db/migrations/001_init.sql](../db/migrations/001_init.sql), schéma complet et commenté |
| Le code | [server/CLAUDE.md](../server/CLAUDE.md), [web/CLAUDE.md](../web/CLAUDE.md) |

---

## 1. Vue d'ensemble

Collectionnard gère des collections de toutes sortes : livres, disques, films, séries, jeux, cartes… Son principe
central : **aucun type de collection n'est codé en dur**. Un admin crée des types d'items, de relations et de
collections, et leur donne des champs, sans modifier le code.

- **Des attributs dynamiques** : chaque type porte un JSON Schema, chaque instance des valeurs vérifiées contre lui.
- **Un graphe, pas un arbre** : un épisode s'atteint par sa saison et par son coffret DVD. C'est le même item.
- **Un catalogue partagé, des collections personnelles** : un item existe une fois ; chaque membre le lie à ses
  collections.
- **L'API d'abord** : une API REST décrite par OpenAPI. L'application web en est le client.
- **À héberger soi-même**, pour soi, entre amis ou en public.

---

## 2. Modèle conceptuel

### Un seul motif, quatre fois

Un **méta-type** définit un schéma. Ses **instances** portent les valeurs.

| Méta-type | Définit les champs… | Instance | Exemples de valeurs |
| --- | --- | --- | --- |
| **ItemType** | d'un item | **Item** | titre, année, ISBN |
| **RelationType** | d'un lien entre deux items, et les types permis à chaque bout | **ItemRelation** | disque, piste, rôle |
| **CollectionType** | du lien entre un membre et un item | **CollectionItem** | état, prix payé, date vue |
| **ReviewType** | des critères notés d'un avis | **Review** | scénario, dessin, jouabilité |

```mermaid
flowchart TB
    subgraph types["Méta-types : un JSON Schema chacun"]
        IT["ItemType"]
        RT["RelationType"]
        CT["CollectionType"]
        VT["ReviewType"]
    end
    subgraph valeurs["Instances : des valeurs JSONB"]
        I["Item"]
        R["ItemRelation"]
        L["CollectionItem, un lot"]
        V["Review"]
    end
    IT -->|"valide"| I
    RT -->|"valide"| R
    CT -->|"valide"| L
    VT -->|"valide"| V
```

### Les entités et leurs liens

```mermaid
erDiagram
    USER ||--o{ COLLECTION : "possède"
    COLLECTION_TYPE ||--o{ COLLECTION : "définit"
    COLLECTION ||--o{ COLLECTION_ITEM : contient
    ITEM ||--o{ COLLECTION_ITEM : "présent dans"
    ITEM_TYPE ||--o{ ITEM : "définit"
    ITEM ||--o{ ITEM_RELATION : source
    ITEM ||--o{ ITEM_RELATION : cible
    RELATION_TYPE ||--o{ ITEM_RELATION : "définit"
    USER ||--o{ REVIEW : "écrit"
    ITEM ||--o{ REVIEW : "reçoit"
    REVIEW_TYPE |o--o{ ITEM_TYPE : "ouvre les avis de"
    COLLECTION_ITEM ||--o{ LOAN : "prêté"
    COLLECTION_ITEM ||--o{ GIFT_RESERVATION : "réservé"
```

- **Item** : un nœud du graphe, unique dans l'instance. Une série, un tome, un DVD, mais aussi une personne ou un
  éditeur : il n'y a pas de table à part pour eux.
- **ItemRelation** : un lien orienté. Deux items ne sont liés qu'une fois par un même RelationType, et jamais à
  eux-mêmes.
- **RelationType** : il a **plusieurs** types source et cible possibles (tables `relation_type_sources` et
  `relation_type_targets`).
- **Collection** : elle appartient à un membre et suit un CollectionType. Elle peut se limiter à certains types d'item.
- **CollectionItem** : un **lot**, un ou plusieurs exemplaires identiques d'un item (`quantity`). Un même item peut
  former plusieurs lots.
- **Review** : un avis par membre et par item. Un ItemType sans `review_type_id` n'ouvre pas les avis.
- **Tag** : une étiquette libre sur un item.

### Où ranger une donnée ?

| La donnée… | Va sur |
| --- | --- |
| est vraie pour tout le monde (titre, ISBN) | l'`Item` |
| dépend du chemin (numéro d'un épisode, rôle d'une personne) | l'`ItemRelation` |
| est propre à mon exemplaire (état, prix payé) | le `CollectionItem`, **jamais** l'`Item` |
| est mon opinion (note, texte) | la `Review` |

### Exemple : deux chemins vers un épisode

```mermaid
flowchart LR
    bb["Breaking Bad, série"]
    amc["AMC, diffuseur"]
    s1["Saison 1"]
    dvd["Coffret Intégrale, édition vidéo"]
    ep["Chute libre, épisode"]
    lot["Lot : état neuf, 45 €"]
    col["Mes DVD, collection de Possession"]

    bb -->|"broadcast_on, 2008 à 2013"| amc
    bb -->|"contains_season, order 1"| s1
    bb -->|"released_as"| dvd
    s1 -->|"contains_episode, number 1"| ep
    dvd -->|"includes_episode, disc 1, track 1"| ep
    col --> lot
    lot --> dvd
```

L'épisode est un seul item. Son rang dépend du chemin, il est donc sur le lien. Le prix payé est sur le lot.

---

## 3. Attributs dynamiques

### Un JSON Schema par méta-type

Chaque méta-type porte un **JSON Schema** (draft 2020-12) dans sa colonne `attributes_schema`. Le serveur vérifie :

- le schéma lui-même à l'enregistrement du méta-type : racine `"type": "object"`, compilable, sans `$ref` externe ;
- les valeurs de l'instance **à chaque écriture**. Un écart répond 422.

```mermaid
flowchart LR
    schema["JSON Schema du type"]
    form["DynamicForm, formulaire"]
    api["API"]
    valid["Validation, 422 si écart"]
    base["PostgreSQL, JSONB"]
    fiche["Fiche, libellés, tri, filtres"]
    schema -->|"génère les champs"| form
    form -->|"valeurs"| api
    api --> valid
    schema -->|"contrôle"| valid
    valid --> base
    base --> fiche
    schema -->|"pilote l'affichage"| fiche
```

Mots-clés employés : `type`, `properties`, `required`, `enum`, `format` (`date`, `uri`), `minimum` et `maximum`,
`minLength`, `maxLength`, `pattern`, `items`, `uniqueItems`, `default`, `additionalProperties`. Un `anyOf` à la racine
dit « au moins un de ces champs ».

Le formulaire se déduit du schéma : un nombre borné des deux côtés devient un curseur, un `enum` une liste déroulante,
une date ou une adresse le champ adapté.

### Extensions `x-*`

Elles pilotent l'affichage et quelques comportements du serveur, sans que le code nomme jamais un type.

**À la racine d'un schéma**

| Extension | Types | Rôle |
| --- | --- | --- |
| `x-title`, `x-description` | tous | Nom et description affichés, par langue : `{"fr": "Série", "en": "Series"}`. Repli sur `name` et `description` |
| `x-labels` | tous | Libellés des champs : `{"fr": {"title": "Titre"}, "en": {"title": "Title"}}` |
| `x-order` | tous | Ordre des champs. Les clés absentes suivent, par ordre alphabétique |
| `x-label` | ItemType | Libellé d'une instance : un gabarit (`"{first_name} {last_name}"`), ou une liste dont le premier aux clés toutes remplies s'applique (`["{number}. {title}", "{title}", "#{number}"]`). Une valeur d'`enum` y est rendue par son libellé. Sans gabarit, ou si aucun n'a toutes ses clés : le premier rempli de `title`, `name`, `label`, `titre`, `nom`, `number`, `numero`, sinon le début de l'identifiant |
| `x-unlisted` | ItemType | `true` masque ce type dans la liste du catalogue, sans recherche ni filtre |
| `x-completeness` | RelationType | `true` marque une composition : la cible fait partie de la source. Compte « 30 tomes sur 42 ». Les cibles d'un même type au même rang complet sont des versions d'une même place |
| `x-sort` | RelationType | Une à trois propriétés numériques qui rangent les liens : `["disc", "track"]`, affiché « #2.3 ». Absentes en dernier, puis par date de création. Une clé absente, non numérique ou répétée est refusée (422) |
| `x-lendable` | CollectionType | `true` ouvre les prêts des lots ; refusés ailleurs (422 `not_lendable`) |
| `x-reservable` | CollectionType | `true` ouvre la réservation de cadeaux par les amis, jamais montrée au propriétaire |

**Sur une propriété**

| Extension | Types | Rôle |
| --- | --- | --- |
| `x-enum-labels` | tous | Libellés des valeurs d'un `enum`, par langue. Repli sur la valeur brute |
| `x-help` | tous | Aide du champ, par langue, montrée sous lui. La `description` du JSON Schema n'est pas affichée |
| `x-widget` | tous | `i18n-text` (un texte par langue), `image-gallery` (images par catégorie), `links` (liste de liens `{label?, url}`), `language` (code ISO 639, choisi et lu par son nom, ou liste de codes) |
| `x-image-categories` | galerie | Catégories et leurs contrôles à l'envoi : `{"poster": {"label": {…}, "ratio": "2/3", "tolerance": 5, "min_width": 600, "min_height": 900, "strict": true}}`. `strict` retient l'image et propose le recadrage ; sinon, simple avertissement |
| `x-identifier` | ItemType | Identifiant (ISBN, EAN, QID…), texte ou liste de textes. Une valeur commune avec un item du même type signale un doublon possible. Un champ de premier niveau reçoit le bouton du scanner |
| `x-third-party` | ItemType | Texte appartenant à un tiers (quatrième de couverture), hors de la licence du catalogue. La mention s'affiche sous le champ et sur la fiche |
| `x-private` | CollectionType | Champ caché par défaut aux autres lecteurs (prix payé), **retiré par le serveur**, statistiques et admins compris. Le propriétaire peut remplacer ce défaut (`hidden_fields`) |

**Ajouter une extension** : la lire par `web/src/lib/schema.ts`, la gérer dans `DynamicForm.vue` **et**
`SchemaBuilder.vue`, puis la décrire ici et dans le README. L'éditeur conserve les mots-clés qu'il ne connaît pas. La
lecture des libellés et de l'ordre des champs existe aussi en Go (`server/internal/label`) : les cas de
`web/tests/fixtures/label-cases.json` tiennent les deux côtés alignés.

### Langues

L'interface et les données suivent la même langue : celle choisie dans l'en-tête, sinon celle du navigateur, sinon le
français. Une valeur multilingue se lit avec un repli : langue demandée, puis `fr`, puis les autres langues connues,
puis toute autre clé.

L'API renvoie des codes d'erreur stables (`error`), traduits par le front. Son `message` est un texte technique en
anglais.

**Ajouter une langue**, par exemple `de` :

1. l'ajouter à `LANGS` et `LANG_NAMES` (`web/src/i18n/langs.ts`), à `Langs` (`server/internal/label/label.go`), que
   suivent les avis, les articles et les textes légaux, et à chaque `enum` de langue d'`api/openapi.yaml` :
   `TestLanguagesMatchEverywhere` compare les trois ;
2. créer `web/src/i18n/locales/de/`, de même forme que `fr` : le compilateur et `i18n.test.ts` l'imposent ;
3. brancher son catalogue et sa locale Element Plus dans `web/src/i18n/index.ts` ;
4. écrire les quatre modèles de textes légaux dans `web/src/legal/templates/de/`, et leurs formules dans
   `web/src/lib/legal.test.ts` ;
5. donner son modèle à la lecture de texte : dépendance `@tesseract.js-data/<code>` et entrée dans `OCR_MODELS`.

Les schémas existants ne migrent pas : un texte `i18n-text` accepte déjà d'autres langues. Les traductions des types se
complètent dans l'éditeur de schéma.

---

## 4. Domaines et paquets

Les types ne sont pas dans le code ni dans les migrations : ils viennent de **paquets de domaine**, des fichiers JSON
embarqués dans le serveur. Un admin les installe depuis la page « Domaines », ou en ligne de commande
(`install-domain`).

| Paquet | Contenu | Modèle |
| --- | --- | --- |
| `common`, `collections` | Univers, personnes, sociétés ; possession, visionnage, envies | [commun.md](domaines/commun.md) |
| `books` | BD, mangas, romans | [livres.md](domaines/livres.md) |
| `tv` | Séries, saisons, épisodes | [series.md](domaines/series.md) |
| `video` | Films, éditions vidéo | [video.md](domaines/video.md) |
| `music` | Albums, éditions, pistes | [musique.md](domaines/musique.md) |
| `games` | Jeux vidéo, éditions, plateformes | [jeux-video.md](domaines/jeux-video.md) |

- **Une mise à jour fusionne** : les modifications locales sont gardées, les conflits signalés.
- **Un type installé reste modifiable** : c'est un type comme un autre. On peut aussi en créer sans paquet.
- **Les connecteurs** remplissent le catalogue depuis des sources ouvertes ([sources-externes.md](sources-externes.md)).

---

## 5. Permissions et rôles

Chaque compte a un seul rôle.

| Rôle | Droits |
| --- | --- |
| **Visiteur** | Sans compte. Lit les profils et collections publics, et ce qu'ouvre un lien de partage. Peut signaler un contenu |
| **Membre** (`user`) | Crée ses collections, consulte le catalogue, propose des créations ou des corrections, écrit des avis et des commentaires, prête, réserve, signale. Invite si `MEMBER_INVITES` |
| **Contributeur** (`contributor`) | Écrit directement dans le catalogue, sans supprimer d'item. Importe depuis les sources externes. Modère les propositions des autres |
| **Modérateur** (`moderator`) | Traite les signalements, valide les articles, lit le journal de modération. N'écrit pas dans le catalogue |
| **Admin** (`admin`) | Tout ce qui précède. Gère les types, les paquets, les comptes, les imports, les images et les textes légaux. Supprime et fusionne des items |

**La visibilité** d'une collection et d'un profil se règle sur quatre niveaux : `private`, `friends`, `members`,
`public`. Le serveur filtre, jamais l'interface, et un admin est un lecteur comme un autre ([decisions.md](decisions.md)
§ 5).

### Mécanismes de sécurité

**Session.** Deux jetons : l'un court, en mémoire ; l'autre long, hors de portée des scripts.

```mermaid
sequenceDiagram
    participant N as Navigateur
    participant S as Serveur
    participant B as Base
    N->>S: POST /auth/login
    S-->>N: jeton d'accès (15 min) et cookie HttpOnly (30 jours)
    N->>S: requête avec le jeton d'accès
    S->>B: relit le compte : rôle, désactivation, conditions
    S-->>N: réponse
    Note over N: rechargement, le jeton en mémoire est perdu
    N->>S: POST /auth/refresh avec le cookie et X-Colec-Client
    S-->>N: nouveau jeton et nouveau cookie, l'ancien est consommé
```

- **Le jeton d'accès** vit en mémoire (`web/src/api/session.ts`). **Le refresh token** vit dans le cookie
  `__Secure-colec_refresh` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`), à usage unique. Les renouvellements
  sont coordonnés entre onglets (Web Locks).
- **Le compte est relu à chaque requête**, sans cache. Le jeton dit qui, la base dit ce que ce compte peut faire
  maintenant. Une désactivation, un changement de rôle ou de mot de passe agissent dès la requête suivante.
- **Un membre qui n'a pas accepté les dernières conditions n'écrit plus** (403 `terms_pending`), quel que soit son rôle.
  Il peut lire, accepter, exporter ses données ou supprimer son compte.

**Contenus.** La CSP n'autorise que les scripts de l'application (`script-src 'self' 'wasm-unsafe-eval'`). Les liens
externes sont limités à `http(s)`. Un seul composant emploie `v-html`, `MarkdownBody.vue` : il n'injecte que la sortie
de `lib/markdown.ts`, produite par markdown-it sans HTML brut, puis assainie par DOMPurify en liste blanche.

**Jetons des liens** (partage, invitation, réinitialisation, ami). Ils sont dans la chaîne de requête de la page, jamais
dans un chemin. Les appels d'API les passent dans l'en-tête `X-Token` ou dans le corps. Les journaux n'écrivent ni la
chaîne de requête ni le `Referer`.

**Images.** `/api/v1/uploads/<sha256>.<ext>` est public et mis en cache un an. La protection tient au nom, non
devinable. Une adresse divulguée reste valable jusqu'à la purge de l'image : c'est une limite acceptée, photos
d'exemplaires comprises. Piste si nécessaire : servir les photos des exemplaires par une route authentifiée.

---

## 6. Performance

- **Une seule table d'items**, attributs en JSONB. Des index GIN servent la recherche par attribut (`@>`) et le plein
  texte.
- **Le graphe se parcourt en largeur**, borné par `GRAPH_MAX_NODES`, une profondeur maximale et un délai.
- Un `statement_timeout` protège le pool de connexions.
- **Côté navigateur**, les bibliothèques lourdes (graphiques, scanner, lecture de texte) se chargent à la
  demande, sous un budget contrôlé par la CI.
- _Piste_ : des vues matérialisées par ItemType, si des requêtes fréquentes l'exigent.

---

## 7. Fonctionnalités

| Domaine | Ce que l'application fait |
| --- | --- |
| **Catalogue** | Recherche plein texte sans accents, filtres et tris déduits du schéma, graphe des relations, étiquettes, historique et retour à une version, fusion de doublons |
| **Collections** | Lots avec quantité, ajout et actions groupés, regroupement par parent avec les manquants, statistiques et complétude |
| **Import et export** | Catalogue en JSON (tout ou rien, avec simulation), collection en JSON ou CSV, items d'un type en CSV. L'import CSV n'existe pas |
| **Sources externes** | Six connecteurs : BD et manga, romans, films, séries, musique, jeux vidéo ; ce qui bloque un import se voit et se corrige dans le graphe des relations |
| **Contributions** | Propositions modérées, signalement d'une fiche, notifications |
| **Partage** | Profils et collections visibles par niveau, liens de partage révocables, champs sensibles retirés |
| **Avis** | Note globale ou par critère, texte en Markdown restreint, commentaires, réactions, articles |
| **Entre membres** | Amis, prêts avec rappel, cadeaux réservés en secret, recommandations, blocage |
| **Mobile** | Application installable, caméra et recadrage, redressement, scanner de codes-barres, lecture de texte, consultation hors ligne |
| **Modération** | Signalements des membres et des visiteurs, motifs exposés, contestation, journal |
| **Données personnelles** | Export et suppression du compte, durées de conservation, textes légaux versionnés |

---

## 8. Phases de développement

Le projet avance par lots. L'apport de chaque version est dans [CHANGELOG.md](../CHANGELOG.md).

| Phase | Version | État |
| --- | --- | --- |
| 1 — Valider le dynamisme (MVP), puis remise à niveau | 0.1.0 | livrée |
| 2 — Langues, recherche avancée, import et export, livres | 0.1.0 | livrée |
| 3 — Domaines installables et sources externes | 0.2.0 | livrée |
| 4 — Comptes, statistiques, partage, contributions | 0.3.0 | livrée |
| 5 — Mobile : photo, scanner, lecture de texte | 0.4.0, 1.0.0 | livrée |
| 6 — Avis, modération, commentaires, recommandations | 0.6.0 | livrée |
| 7 — Exemplaires, amis, prêts, cadeaux | 0.7.0 | livrée |
| 8 — Ouverture au public | 0.9.0 | livrée |
| Version 1.0 — Remise à plat du socle | 1.0.0 | livrée |
| Version 1.1 — Graphe redessiné, import externe corrigible, retours d'usage | 1.1.0 | livrée |
| Version 1.2 — Composants génériques | 1.2.0 | en préparation |

### Ensuite

- [ ] Vérifications à la main : téléphones, Firefox et Safari, lecteurs d'écran ([decisions.md](decisions.md) § 12)
- [ ] Avant d'ouvrir une instance au public : [cadre-legal.md](cadre-legal.md) § 4
- [ ] Inscription libre, indexation par les moteurs, envoi d'e-mails : remis à plus tard, ensemble
- [ ] Échanges entre collectionneurs et autres pistes : [idées.md](idées.md)

---

## 9. Stack technique

Les versions exactes sont dans `server/go.mod`, `web/package.json` et `flake.nix`.

| Composant | Choix | Remarque |
| --- | --- | --- |
| Backend | Go 1.27, chi, pgx, golang-jwt | |
| Validation | santhosh-tekuri/jsonschema v5 | La v6 change d'API ; pas de vulnérabilité connue en v5 |
| Base de données | PostgreSQL 16, migrations tern | |
| Frontend | Vue 3, TypeScript, Pinia, vue-router, vue-i18n | |
| Interface | Element Plus (MIT), Tailwind CSS 4 | Identité « Étiquette » : Schibsted Grotesk, IBM Plex Mono |
| Graphe | HTML et SVG | Mise en page maison, aux couleurs du site |
| Graphiques | Apache ECharts | Chargé à la demande |
| Mobile | vite-plugin-pwa, cropperjs, barcode-detector et zxing-wasm, tesseract.js | Servis par l'application |
| Build | Vite, vue-tsc | |
| Déploiement | Docker Compose : postgres, migrate, server, web | Exemple à adapter ([exploitation.md](exploitation.md)) |
| Développement | Nix flake, direnv | Go, Node 26, PostgreSQL, golangci-lint |

---

## Contribuer

Une branche et une pull request par lot, avec la CI (`.github/workflows/ci.yml`) comme garde-fou. Les règles de test
sont dans [tests.md](tests.md). Retours, questions et suggestions : issues du dépôt. Licence MIT
([LICENSE](../LICENSE)).
