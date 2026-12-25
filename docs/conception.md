# Collectionnard

## Le document

Ce document est la **base documentaire de référence** du projet Collectionnard.
Il compile la vision, les décisions de conception et le modèle de données.
Il sera maintenu à jour au fil des échanges et itérations.

> **Voir aussi** :
>
> - [README.md](../README.md) — Démarrage rapide, stack, structure du projet, index de la documentation
> - [docs/domaines/](domaines/) — Modèles de données : livres, musique, vidéo, jeux vidéo ; [sources-externes.md](sources-externes.md) — bases ouvertes
> - [docs/phases/](phases/) — Notes de conception des lots : évolutions du socle, social (Phase 4), mobile (Phase 5), interactions (Phase 6) ; [idées.md](idées.md) — pistes futures
> - [api/openapi.yaml](../api/openapi.yaml) — Spécification complète de l'API REST
> - [db/migrations/001_init.sql](../db/migrations/001_init.sql) — Schéma de base de données commenté (migrations tern)

---

## 1. Vue d'ensemble

### Description

Collectionnard est une application de gestion de collections générique. Elle a pour but de rassembler et faciliter la gestion de collections de tous types (livres, cartes à collectionner, figurines, vinyles, DVD, séries TV, etc.).

Le **concept clé** est le dynamisme : le système doit permettre de créer des types de collections, d'items et de relations de manière entièrement dynamique, sans modification de code.

### Architecture

- **API-first** : backend exposant une API REST, les interfaces (web, mobile, CLI) s'y connectent
- **Multi-utilisateur** dès le MVP avec authentification
- **Self-hosted** (pour usage personnel et entre amis) V0
- **Stack** : Go (API REST), PostgreSQL (JSONB), SPA Vue 3 installable (PWA), Docker Compose — détail en § 9

### Objectifs Principaux

- **Flexibilité** : supporter différents types de collections avec leurs attributs spécifiques
- **Extensibilité** : permettre l'ajout de nouveaux types de collections sans modification du code
- **Dynamisme** : les types, attributs et relations sont tous configurables par les administrateurs
- **Graphe de relations** : les items forment un graphe libre (pas d'arborescence stricte), un même item peut être atteint par plusieurs chemins
- **Partage** : faciliter le partage et la découverte de collections entre utilisateurs (post-MVP)
- **Recherche** : offrir des capacités de recherche et de filtrage avancées
- **Visualisation** : présenter les collections et leurs graphes de manière attractive

---

## 2. Modèle conceptuel

### Principe fondamental : les attributs dynamiques

Le système repose sur **un pattern unique appliqué à 3 niveaux**. Chaque niveau a un "méta-type" qui définit un schéma d'attributs dynamiques, et des instances qui portent les valeurs.

| Méta-type          | Définit le schéma de…                                      | Instance           | Exemple de valeurs dynamiques          |
| ------------------ | ---------------------------------------------------------- | ------------------ | -------------------------------------- |
| **ItemType**       | Attributs d'un item                                        | **Item**           | titre, année, ISBN…                    |
| **RelationType**   | Attributs d'un lien inter-items + contrainte source→target | **ItemRelation**   | disque, piste, rôle…                   |
| **CollectionType** | Attributs du lien user↔item + sémantique de la collection  | **CollectionItem** | état physique, prix d'achat, date vue… |
| **ReviewType**     | Critères notés d'un avis, entiers de 0 à 10                | **Review**         | scénario, dessin, jouabilité…          |

### Schéma d'architecture

```
                    ┌──────────────────────────────┐
                    │  attributes_schema (JSONB)   │
                    │  = JSON Schema draft 2020-12 │
                    │  + extensions x-* (voir §3)  │
                    └──────────┬───────────────────┘
                               │ porté par chaque méta-type
              ┌────────────────┼────────────────┐
              ▼                ▼                ▼
        ┌──────────┐    ┌────────────────┐ ┌────────────────┐
        │ ItemType │    │ RelationType   │ │ CollectionType │
        │          │    │ source_types[] │ │                │
        │          │    │ target_types[] │ │                │
        └────┬─────┘    └──────┬─────────┘ └───────┬────────┘
             │                 │                  │
     définit le schéma  définit le schéma   définit le schéma
             │                 │                  │
             ▼                 ▼                  ▼
        ┌──────────┐    ┌──────────────┐   ┌────────────────┐
        │   Item   │    │ ItemRelation │   │ CollectionItem │
        │ (values) │◀───│   (values)   │──▶│    (values)    │
        └──────────┘    └──────────────┘   └───────┬────────┘
                                                   │
                                            ┌──────▼───────┐
                                            │  Collection  │
                                  ┌────────▶│   (name)     │
                                  │         └──────────────┘
                             ┌────┴───┐
                             │  User  │
                             └────────┘
```

### Entités du système

#### User

Utilisateur authentifié. Possède des collections.

#### Collection

Conteneur explicite. Associe un utilisateur à des items.
L'utilisateur ajoute manuellement des items à ses collections.

#### CollectionType

Définit la sémantique et les attributs dynamiques d'une collection.
Exemples : "Possession", "Visionnage", "Wishlist".
Les attributs dynamiques s'appliquent au lien `CollectionItem`.

#### Item

Nœud unique dans le graphe. Représente n'importe quel objet : une série, un épisode, un DVD, un auteur, un studio, etc.
Un item est unique dans le système — plusieurs utilisateurs peuvent le lier à leurs collections respectives.
Les données spécifiques à un utilisateur (état, prix d'achat…) sont portées par le lien `CollectionItem`, pas par l'item lui-même ;
la note et l'avis sur une œuvre vont sur `Review` (un par utilisateur et par item, phase 6).

#### ItemType

Définit le schéma d'attributs dynamiques d'un item.
Exemples : "Série", "Épisode", "Livre", "Personne", "Studio".

> **Note** : Les Personnes et Entreprises (auteurs, éditeurs, studios…) sont gérées comme des ItemTypes standards. Un auteur est un Item de type "Personne" relié à des livres par une relation "écrit_par". Cela évite des tables spécifiques et permet des liaisons transversales (un auteur lié à des livres ET des BD).

#### RelationType

Définit les liens possibles entre items, avec :

- **Contraintes source→target** : **listes** d'ItemTypes autorisés de chaque côté (`source_item_type_ids`,
  `target_item_type_ids`, tables de jonction `relation_type_sources` / `relation_type_targets`). Ex. `broadcast_on`
  ne lie que Série→Diffuseur ; `contains_work` accepte Univers ou Saga → Manga ou BD. Permet de proposer les
  types pertinents lors de la création de liens.
- **Attributs dynamiques** : données portées par le lien (ex: disque, piste, rôle…)

#### ItemRelation

Instance d'un lien entre deux items, avec les valeurs des attributs dynamiques définis par le RelationType.

#### CollectionItem

**Lot** d'une collection (P7-1) : un ou plusieurs exemplaires identiques d'un item (`quantity`), avec les valeurs des
attributs dynamiques définis par le CollectionType (état, prix unitaire…). Un même item peut former plusieurs lots d'une
collection (un état ou une finition différents).

#### Tag

Étiquettes libres associables aux items pour faciliter la recherche.

---

## 3. Attributs dynamiques

### Un JSON Schema par méta-type

Chaque méta-type (ItemType, RelationType, CollectionType, ReviewType) porte un **JSON Schema** (draft 2020-12) dans sa
colonne `attributes_schema` (JSONB). Les instances (Item, ItemRelation, CollectionItem) portent un objet
`attributes` (JSONB) validé contre ce schéma à chaque écriture, côté serveur
(`santhosh-tekuri/jsonschema`). Le schéma lui-même est vérifié à l'enregistrement du méta-type : objet JSON
de racine `"type": "object"`, compilable, sans `$ref` externe.

Les mots-clés standards couvrent les besoins du catalogue : `type` (string, integer, number, boolean, object,
array), `required`, `anyOf` à la racine (« au moins un de ces champs », branches d'un seul `required`), `enum`, `format` (`date`, `uri`…), `minimum` / `maximum`, `minLength`, `pattern`,
`items`, `description`, `default`. L'« `AttributeDefinition` » des premières versions de ce document était
une abstraction de ce schéma ; elle n'existe pas dans l'implémentation.

### Extensions `x-*` (pilotent le front)

| Extension            | Niveau    | Rôle                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `x-order`            | racine    | Ordre d'affichage des champs (tableau de clés ; les clés absentes suivent)                                                                                                                                                                                                                                                                                                                                                    |
| `x-labels`           | racine    | Libellés par langue : `{ "fr": { "title": "Titre" }, "en": { "title": "Title" } }`                                                                                                                                                                                                                                                                                                                                            |
| `x-title`            | racine    | Nom affiché du méta-type par langue : `{ "fr": "Série", "en": "Series" }` ; repli sur la colonne `name` (identifiant technique anglais)                                                                                                                                                                                                                                                                                       |
| `x-description`      | racine    | Description du méta-type par langue ; repli sur la colonne `description`                                                                                                                                                                                                                                                                                                                                                      |
| `x-enum-labels`      | propriété | Libellés des valeurs d'un `enum` par langue : `{ "fr": { "tv": "Télévision" }, "en": { "tv": "TV" } }` ; repli sur la valeur brute                                                                                                                                                                                                                                                                                            |
| `x-widget`           | propriété | Widget dédié : `i18n-text` (objet `{fr, en, …}` : une chaîne par langue, codes supplémentaires acceptés), `image-gallery` (objet de catégories), `links` (tableau de `{label?, url}`, URL http(s) en format `uri` : liens cliquables sur la fiche, libellé facultatif, nom du site à défaut), `language` (texte ou liste de textes : langue choisie et affichée par son nom, code ISO 639 enregistré)                                                                                                                                  |
| `x-image-categories` | propriété | Catégories d'images et ratios : `{ "poster": { "ratio": "2/3" } }` (avec `image-gallery`). Libellé affiché facultatif par langue, `label: { "fr": "Affiche", "en": "Poster" }` (repli sur la clé ; renseigné dans les paquets, garde G4). Contrôles facultatifs à l'envoi, dans le navigateur : `tolerance` (écart de ratio permis, %), `min_width` / `min_height` (px), `strict` (proposer le recadrage ; sinon avertissement). Le ratio contraint aussi le cadre du recadrage (photo prise sur écran tactile, ou fichier hors format), `docs/phases/mobile.md` M1          |
| `x-private`          | propriété | CollectionType : champ caché par défaut à tout autre lecteur que le propriétaire (prix payé, budget max), même dans une collection publique ; le propriétaire peut remplacer ce défaut par collection (`hidden_fields`). Retiré **par le serveur** des pages publiques, liens de partage et statistiques, administrateurs compris                                                                                             |
| `x-identifier`       | propriété | ItemType : identifiant (ISBN, EAN, QID Wikidata, ARK BnF, MBID…), au premier niveau ou dans un objet (`external_ids.wikidata`). Un autre item du même type portant la même valeur est signalé comme doublon possible avant l'enregistrement ou la proposition (`POST /items/duplicates`). Dans les formulaires, un champ `x-identifier` de premier niveau a un bouton « scanner un code-barres » (`docs/phases/mobile.md` M2) Sur un texte ou une **liste de textes** (`isbn`, `barcode` : un par réimpression) : une seule valeur commune suffit à signaler un doublon |
| `x-third-party`      | propriété | ItemType, champ de texte (`string` ou `i18n-text`) de premier niveau : la valeur appartient à un tiers (quatrième de couverture, texte au dos d'un DVD ou d'une boîte de jeu) et reste hors de la licence du catalogue, comme les images ; le marqueur voyage avec le schéma dans l'export. Mention sous le champ et sur la fiche ; la lecture de texte (M6) rappelle ce champ quand elle en vise un autre. Garde G4          |
| `x-completeness`     | racine    | RelationType seulement : `true` marque une relation de composition (la cible fait partie de la source : `contains_volume`, `contains_track`, `contains_episode`, `includes_episode`, `contains_work`). Les statistiques d'une collection comptent, pour chaque source, les cibles présentes sur le total (« 30 tomes sur 42 »). Les cibles d'un même type au même rang complet (`x-sort`) sont des **versions** d'une même place (un tome et son collector) : elles comptent une fois, et l'une d'elles la remplit |
| `x-sort`             | racine    | RelationType seulement : liste, dans l'ordre, d'une à trois propriétés numériques du schéma (`["disc", "track"]`). Les relations se trient par ces valeurs, croissantes, absentes en dernier, puis par date de création (SQL : `store/relation.go`, sans interpolation) ; le badge de rang les joint par un point (« #2.3 »). Écriture refusée (422) si une clé est absente, non numérique ou répétée (`model.CheckSortKeys`, TS `sortKeys`). Audit C-008, migration 030 |
| `x-unlisted` | racine | ItemType seulement : `true` masque ce type dans la liste du catalogue sans recherche ni filtre (saisons, tomes, éditions…) ; la recherche, le filtre par type et les fiches le montrent toujours (`GET /items?listed=true`) |
| `x-help` | propriété | Tous : aide d'un champ par langue (`{"fr": "…", "en": "…"}`), montrée sous le champ du formulaire et reliée à lui ; donnée aussi quand la valeur ne suit pas le motif. Repli sur l'autre langue. La `description` du JSON Schema n'est pas affichée |
| `x-lendable`         | racine    | CollectionType seulement : `true` ouvre les prêts des lots de ses collections (P7-3, `Ownership` du paquet `collections` v6). Le serveur refuse un prêt ailleurs (422 `not_lendable`)                                                                                                                                                                                                                                         |
| `x-reservable`       | racine    | CollectionType seulement : `true` ouvre les réservations de cadeau des amis du propriétaire (P7-4, `Wishlist` du paquet `collections` v7). Jamais renvoyées au propriétaire ; refusées ailleurs (404)                                                                                                                                                                                                                         |
| `x-label`            | racine    | Gabarit du libellé des instances : `"{title}"`, `"{number}. {title}"`, `"{last_name} {first_name}"` ; une **liste** de gabarits : le premier dont toutes les clés sont remplies (`["{number}. {title}", "{title}", "#{number}"]`) ; sans gabarit, repli sur `title`, `name`, `label` (Go `internal/label`, TS `web/src/lib/schema.ts`) ; une valeur d'enum y est rendue par son libellé (`x-enum-labels`) |

Règles d'affichage dérivées du schéma lui-même (pas d'extension) : un `integer` / `number` avec `minimum`
**et** `maximum` est rendu par un curseur ; un `enum` par une liste déroulante ; `format: date` / `uri` par
le champ adapté. Toute nouvelle extension doit être gérée par `DynamicForm.vue` **et** `SchemaBuilder.vue`,
et documentée ici et dans le README.

### Langues (i18n)

L'interface (vue-i18n) et les données suivent la même langue, choisie dans l'en-tête (mémorisée, sinon
langue du navigateur, sinon `fr`). Toute valeur multilingue (objet `i18n-text`, `x-title`, `x-labels`,
`x-enum-labels`) se lit avec le même repli : langue demandée → `fr` → autres langues connues → toute autre
clé (ordre alphabétique) — `i18nText` côté TS, `label.Stringify` côté Go. L'API renvoie des codes d'erreur
stables (`error`) traduits par le front ; son `message` est un texte technique en anglais.

Ajouter une langue (ex. `de`) : l'ajouter à `LANGS` et `LANG_NAMES` (`web/src/i18n/langs.ts`) et à `Langs`
(`server/internal/label/label.go`) ; créer `web/src/i18n/locales/de/` (même forme que `fr`, imposée par le
compilateur et vérifiée par `i18n.test.ts`) ; brancher son catalogue, chargé à la demande (entrée de `catalogs`, audit
Q-032), et sa locale Element Plus dans `web/src/i18n/index.ts` ; écrire les quatre modèles des textes légaux
(`web/src/legal/templates/de/` : `legal_notice`, `terms`, `privacy`, `sources`), que `lib/legal.test.ts` exige ; donner son modèle à la lecture de texte (M6) : paquet `@tesseract.js-data/<code>` (code
Tesseract, `deu`) en dépendance et entrée dans `OCR_MODELS` (`langs.ts`), que `lib/ocr.test.ts` exige. Les schémas
existants n'ont pas à migrer : les objets `i18n-text` acceptent déjà d'autres codes de langue, et les traductions de
types / champs / enums se complètent dans le SchemaBuilder.

---

## 4. Exemples concrets

### Série TV — Cas de référence MVP

**ItemTypes :**

| ItemType     | Attributs principaux (clés JSON)                                   | `x-label`                   |
| ------------ | ------------------------------------------------------------------ | --------------------------- |
| Series       | title, description (i18n), start_year, end_year, status, genres    | `{title}`                   |
| Broadcaster  | name, kind (tv/cable/streaming/web), country                       | `{name}`                    |
| Season       | title (i18n), number, release_year                                 | `["{title}", "#{number}"]`  |
| EpisodeOrder | title (i18n), kind (dvd/streaming/absolute…)                       | `{title}`                   |
| Episode      | title, description (i18n), duration, air_date                      | `{title}`                   |
| VideoRelease | title (i18n), formats (liste), disc_count, release_year, barcode   | `{title}`                   |

**RelationTypes :**

| RelationType     | Source → Target                       | Attributs du lien                                |
| ---------------- | ------------------------------------- | ------------------------------------------------ |
| broadcast_on     | Series → Broadcaster                  | start_year, end_year                             |
| contains_season  | Series, EpisodeOrder → Season         | order (rang : `x-sort`)                          |
| contains_episode | Season → Episode                      | number, part, number_end (rang : number, part)   |
| ordered_as       | Series → EpisodeOrder                 | —                                                |
| arranges_episode | EpisodeOrder, Season → Episode        | number, part, number_end (rang : number, part)   |
| released_as      | Series, Film → VideoRelease           | order (rang dans un coffret)                     |
| includes_episode | VideoRelease → Episode                | disc, track (rang : `x-sort`)                    |

**CollectionTypes :**

| CollectionType | Attributs du lien CollectionItem |
| -------------- | -------------------------------------------------------------------------- |
| Ownership | condition (new/very_good/good/fair/poor), printing (tirage), purchase_price et estimated_value (unitaires, privés), acquisition_date, photos |
| Watching | watched_at, progress (la note est un avis, `Review`, depuis la migration 013) |
| Wishlist | priority, max_budget |

Les critères notés d'un avis vivent sur un `ReviewType` (`ComicReview` : `story`, `art`…), décrit dans
[`docs/phases/interactions.md`](phases/interactions.md).

**Graphe de données :**

```
Breaking Bad (Series)
├──broadcast_on {2008-2013}──▶ AMC (Broadcaster, partagé avec d'autres séries)
├──contains_season {order:1}──▶ Saison 1
│                               ├──contains_episode {number:1}──▶ "Pilot"
│                               └──contains_episode {number:2}──▶ "Cat's in the Bag"
├──contains_season {order:2}──▶ Saison 2 ──...
└──released_as──▶ "Coffret DVD Intégrale" (VideoRelease)
                  ├──includes_episode {disc:1, track:1}──▶ "Pilot"             ← même item !
                  └──includes_episode {disc:1, track:2}──▶ "Cat's in the Bag"  ← même item !
```

Les épisodes sont les **mêmes nœuds**, accessibles par deux chemins. C'est la force du graphe.

**Collections utilisateur :**

```
User "shinsaber" :
├── Collection "Mes DVDs" (type: Ownership)
│     └── Coffret DVD Intégrale {condition: "new", purchase_price: 45, acquisition_date: 2020-12-25}
└── Collection "Séries vues" (type: Watching)
      └── Breaking Bad {watched_at: 2023-03-15, progress: 100}   (sa note : un avis, `Review`)
```

### Autres cas d'usage (post-MVP)

- **Livres/BD** : gestion des versions, reprints, auteurs comme Items de type "Personne"
- **Cartes à collectionner** : sets, raretés, conditions, valeur estimée
- **Vinyles** : artiste, label, pressages
- **Sagas inter-média** : une Saga comme Item reliant livres, films, séries

---

## 5. Permissions et rôles

| Rôle                | Droits                                                                                                                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Admin**           | Crée / modifie les ItemTypes, RelationTypes, CollectionTypes et installe les paquets de domaine. Écrit et supprime dans le catalogue. Gère les comptes, les invitations, l'import / export et les images. Modère les propositions. Publie les textes légaux (Phase 8). |
| **Contributeur**    | (Phase 4, P4-3) Écrit directement dans le catalogue (items, relations, images, sources externes), sans supprimer d'item ; modère les propositions des autres. Ni méta-types ni administration.                                     |
| **Modérateur**      | (Phase 6, I-1) Traite les signalements avec les admins : masque, rétablit ou classe sans suite un avis, un commentaire ou un article (I-1 à I-3), valide les articles proposés, consulte le journal et l'historique d'un membre ; n'écrit pas dans le catalogue (rôle unique par compte)                   |
| **Membre** (`user`) | Crée ses collections (visibilité au choix), y ajoute des items existants, consulte le catalogue ; propose des créations ou corrections, modérées ; signale ; invite si `MEMBER_INVITES`.                                           |
| **Visiteur**        | Sans compte : profils et collections publics (`/u/…`, `/c/…`) et liens de partage (`/share`), en lecture seule ; les champs `x-private` sont retirés par le serveur.                                                               |

### Décisions de sécurité consignées (audit du 2026-11-01)

- **Jetons côté client** (S-005 ; revu au lot 5b de la Phase 8, décision 12) : le refresh token (30 jours, à usage
  unique) vit dans le cookie `__Secure-colec_refresh` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`), qu'aucun
  script ne lit ; `/auth/refresh` et `/auth/logout` exigent en plus l'en-tête `X-Colec-Client`. L'access token (15 min)
  reste en mémoire (`web/src/api/session.ts`), perdu au rechargement : le cookie en redonne un, un onglet à la fois (Web
  Locks). Sur l'appareil ne reste que le compte de la session, sans secret. Un script injecté pourrait encore se servir
  du jeton d'accès de la page pendant qu'elle est ouverte, plus emporter la session. La CSP de nginx
  n'autorise que les scripts de l'application (`script-src 'self' 'wasm-unsafe-eval'`, aucun `unsafe-inline`) et
  les liens externes sont filtrés (`http(s)` seulement, `rel="noopener noreferrer"`). Depuis la phase 6, un gabarit
  emploie `v-html`, et un seul : `components/review/MarkdownBody.vue`, pour le texte des avis et des commentaires
  (S-014). Il n'injecte que la sortie de `lib/markdown.ts` : markdown-it sans HTML brut, puis DOMPurify en liste
  blanche de balises (`a`, `blockquote`, `br`, `code`, `em`, `li`, `ol`, `p`, `pre`, `s`, `strong`, `ul`) et
  d'attributs (`href` en `http(s)` ou `mailto`). Le risque accepté repose donc sur ces deux bibliothèques et sur la
  CSP ; un test de garde interdit tout autre `v-html` et des entrées hostiles sont rejouées à chaque exécution des
  tests. La copie hors ligne suit la session : fermée par le serveur, elle quitte l'appareil (S-012).
- **Jetons dans les liens** (S-003, S-010) : les liens de partage, d'invitation, de réinitialisation et d'ami portent
  leur jeton dans la chaîne de requête de la page (`?token=…`), jamais dans un chemin, et les appels d'API le passent
  dans l'en-tête `X-Token` ou dans le corps (Phase 8, lot 5) : le journal d'erreurs de nginx, dont le format ne se
  règle pas, écrit la ligne de requête entière quand le serveur échoue. Le journal d'accès de nginx n'écrit ni la
  chaîne de requête ni le `Referer`, et `Referrer-Policy: no-referrer` empêche les pages d'envoyer leur URL avec chaque
  appel.
- **Images servies sans authentification** (S-006) : `/api/v1/uploads/<sha256>.<ext>` est public, car une balise `<img>`
  n'envoie pas d'en-tête `Authorization`, et nginx le met en cache un an (`immutable`). La protection tient au nom
  (empreinte du contenu, non devinable). Conséquence acceptée : une URL connue (page publique un temps, lien de partage
  révoqué, journal, capture) reste valable jusqu'à la purge de l'image, caches intermédiaires compris ; cela vaut aussi
  pour les photos de l'état d'un exemplaire (lot M5), qui sont des données personnelles. Piste si nécessaire : servir les
  galeries des `collection_items` par une route authentifiée (`fetch` + `blob:`, déjà permis par la CSP) ou en
  `Cache-Control: private`.
- **Compte relu à chaque requête** (audits S-022 et S-026 du 2026-12-21, décisions du mainteneur du 2026-12-22) : le
  jeton d'accès dit qui, la base dit ce que ce compte peut faire maintenant. `Authenticate` lit à chaque requête
  connectée le rôle, la désactivation, `sessions_valid_after` et les conditions à accepter (`Store.SessionState`, une
  lecture par clé primaire, sans cache : un cache remettrait un délai). Désactiver un compte (401 `account_disabled`),
  le supprimer, changer son rôle, ou changer son mot de passe — par le membre ou par un lien, qui pose
  `sessions_valid_after` et refuse les jetons émis avant (migration 043) — agit dès la requête suivante, au lieu
  d'attendre l'échéance du jeton (`ACCESS_TOKEN_TTL`). Un membre qui n'a pas accepté la dernière version des conditions
  qui le demande n'écrit plus rien (403 `terms_pending`, admins compris, quel que soit le client) : il lit, accepte, ou
  part — export et `DELETE /me` restent permis, que l'écran `/accept-terms` propose —, comme les conditions l'annoncent.

---

## 6. Performance et optimisation

La table unique d'items avec attributs dynamiques nécessite une attention particulière :

- **Stockage JSONB** (PostgreSQL) pour les attributs dynamiques : performant en lecture, indexable
- **Index GIN** sur les colonnes JSONB `attributes` (items, relations, collection items) — exploité par la
  recherche avancée (Phase 2, opérateur `@>`)
- **Index sur les relations** (source, cible, type) pour les traversées de graphe, qui se font en parcours en
  largeur borné (`GRAPH_MAX_NODES`, profondeur max, timeout)
- `statement_timeout` sur le pool de connexions
- _Piste_ : vues matérialisées par ItemType si des requêtes fréquentes l'exigent (aucune aujourd'hui)

---

## 7. Fonctionnalités détaillées

### Gestion de Collections

- Créer et organiser plusieurs collections avec des types différents
- Ajouter/retirer des items avec les attributs contextuels (état, prix, note…)
- Un item peut appartenir à plusieurs collections du même ou de différents utilisateurs
- Import/Export de données (CSV, JSON)

### Recherche et Statistiques

- Recherche multi-critères sur les attributs dynamiques
- Filtres avancés par type, tag, relation
- Statistiques sur les collections (valeur totale, tendances, complétude…)
- Graphiques et visualisations

### Fonctionnalités sociales (Phase 4, livrée — `docs/phases/social.md`)

- Comptes sur invitation, profils (nom affiché, avatar, présentation), rôles admin / contributeur / membre
- Visibilité par collection et pour le profil (privé, amis, membres, public), liens de partage secrets, champs privés retirés par le serveur
- Listes de souhaits partageables ; statistiques personnelles et complétude (« 30 tomes sur 42 »)
- Contributions : propositions modérées, rôle contributeur, historique des fiches, notifications
- _Reporté_ : système d'échange entre collectionneurs (exemplaires « à échanger », correspondances avec les listes de souhaits, messagerie)

### Sources de données externes (Phase 3, livrée — `docs/sources-externes.md`)

- Sources **ouvertes uniquement** : Wikidata (CC0), BnF (Licence Ouverte), MusicBrainz (CC0), TVmaze (CC BY-SA) ; TMDB, IGDB, AniList… écartés (conditions non ouvertes)
- Connecteurs par domaine (page admin « Sources externes », `server/internal/external/connectors`) : BD / manga, romans, musique, films, séries, jeux vidéo ; aperçu à cocher, rapprochement du catalogue, simulation puis import
- Scan de codes-barres / ISBN (Phase 5, livrée) : recherche du catalogue, champs identifiants, sources externes, page « Scanner »
- _Pistes, non planifiées_ : cartes à collectionner (Scryfall pour Magic, TCGdex pour Pokémon, licences à vérifier), Open Library, GCD et libretro-database (CC BY-SA)

---

## 8. Phases de développement

### Phase 1 : MVP — Valider le dynamisme

- [x] Schéma de BDD avec attributs dynamiques (PostgreSQL 16, JSONB, index GIN)
- [x] Tests des requêtes BDD : `db/queries_test.sql` (manuel) puis tests d'intégration Go sur PostgreSQL
      (`go test -tags integration`, Phase 1.5)
- [x] API REST (CRUD sur tous les objets) — spécification OpenAPI 3.1 dans `api/openapi.yaml`
- [x] Authentification utilisateur (admin/user) — JWT Bearer
- [x] Jeu de données de test : Séries TV (multi-chemin Série→Diffusion→Saison→Épisode + Série→DVD→Épisode)
- [x] Interface web de visualisation (SPA Vue 3 ; PrimeVue, remplacé par Element Plus au lot 10 de la Phase 1.5)
- [x] Upload d'images (galerie, catégories avec ratios, onglets)
- [x] Visualisation de graphe (Cytoscape.js, traversée récursive avec profondeur configurable)
- [x] Gestion des collections utilisateur (CRUD, ajout/retrait d'items, attributs contextuels)
- [x] Gestion des relations (CRUD, arbre groupé par type, direction source/target)
- [x] Formulaires dynamiques générés depuis JSON Schema (DynamicForm)
- [x] Éditeur de JSON Schema visuel (SchemaBuilder) avec `x-order`, `x-labels`, `x-widget`, `x-image-categories`
- [x] Recherche et filtres (par type, texte libre `ILIKE` sur les attributs, tags, tri `created_at` / `updated_at`)
- [x] Statistiques (dashboard avec compteurs par type)
- [x] Tags libres sur les items
- [x] Déploiement Docker Compose (4 services : postgres, migrate, server, web)

### Phase 1.5 : Remise à niveau (audit du 2026-10-11)

Lots de la feuille de route de l'audit (documents retirés du dépôt une fois la remise à niveau terminée), branche `remise-a-niveau` :

- [x] Lot 0 — sécurité : JWT courts + refresh tokens à rotation, secrets obligatoires, limites de corps,
      rate limit `/auth/*`, 422 sur PUT sans `attributes`
- [x] Lot 1 — outillage : flake suivi, gofmt/vet/golangci-lint, ESLint/Prettier/Vitest, CI GitHub Actions
- [x] Lot 2 — migrations tern (`db/migrations`), `/healthz`, conteneurs non-root, nginx durci, logs `slog`
- [x] Lot 3 — Go 1.27, pgx 5.11, chi 5.3, zéro vulnérabilité `govulncheck`
- [x] Lot 4 — front : axios, vue, cytoscape, vite, `/themes` ; `npm audit --omit=dev` propre
- [x] Lot 5 — API : graphe borné (BFS, `GRAPH_MAX_NODES`, `truncated`), schémas validés à l'écriture,
      `per_page` borné, UUID/tri invalides → 400, jokers échappés, `statement_timeout`
- [x] Lot 6 — tests : 100 % des handlers, intégration PostgreSQL, Vitest (DynamicForm, SchemaBuilder, LoginView)
- [x] Lot 7 — cohérence : spec OpenAPI = code (test routes ↔ spec, `redocly lint` en CI), docs à jour
- [x] Lot 8 — extension `x-label` (Go + TS), seed TV en anglais avec `x-order`, langue d'affichage fr/en, requêtes groupées (tags, jonctions)
- [x] Lot 9 — découpage d'`ItemDetailView` / `SchemaBuilder` / `DynamicForm` / `GraphView` (< 400 lignes), `notifyError` partout, accessibilité (aria-label, alt, label/for, clavier), cache des méta-types, `baseUrl` retiré
- [x] Lot 10 — Vite 8, TypeScript 6, vue-tsc 3, Pinia 4, vue-router 5 ; PrimeVue 5 d'abord, puis **remplacé par Element Plus** (lot 10 ter) : PrimeVue 5 et primeicons 8 sont passés sous la « PrimeUI License » (clé requise, usage gratuit sous conditions), incompatible avec un projet open source — primeicons reste en 7.0 (MIT)
- [x] Lot 11 — Tailwind 4 (@tailwindcss/vite, config en CSS, outil de migration officiel, `npm audit` complet à zéro)

### Phase 2 : Enrichissement

- [x] Couverture multilingue : interface entière traduite (vue-i18n, fr/en, langues ajoutables via un registre), locale Element Plus, noms de types (`x-title` / `x-description`), valeurs d'enum (`x-enum-labels`), erreurs API traduites par code (messages serveur en anglais), langue du navigateur détectée
- [x] Recherche avancée (lot 14) : plein texte indexé (`search_tsv`, préfixes, sans accents), filtres par attribut pilotés par le schéma (`attr.<clé>[.gte|lte|contains]`, égalité via l'index GIN `@>`), tri par attribut, filtre `related_to`, critères dans l'URL du catalogue
- [x] Import/Export (lot 12) : export JSON du catalogue et réimportation idempotente (UUID conservés, mise à jour par id, jamais de suppression, tout ou rien, simulation `dry_run` avec rapport par entité) ; exports CSV des items d'un type (filtres de la recherche) ; export d'une collection (JSON ou CSV) et réimportation JSON dans son compte (la collection devient le contenu du fichier, sinon copie), BOM UTF-8, séparateur au choix, protection contre l'injection de formules
- [x] Domaine BD / Manga (lot 13) : 8 ItemTypes et 7 RelationTypes (`db/seed_bd_manga.sql`), exemples réels Dragon Ball et Astérix tirés de Wikidata (CC0) et de la BnF (Licence Ouverte) avec `external_ids` / `sources` ; rôles multiples (`roles` en tableau d'enum, sélection multiple dans les formulaires) ; seeds chargés en liste (`SEED_FILE`)
- [x] Refonte graphique et responsive (branche `refonte-graphique`, lots R0 à R8) : identité « Étiquette » (pétrole, ambre, ombres légères ; thème sombre à halos pétrole), menu latéral sur bureau et barre d'onglets sur mobile, catalogue à filtres latéraux ou en feuille, tableaux en cartes sur mobile, dialogues en feuille du bas, éditeur de schéma en page dédiée, nombres et dates mis en forme selon la langue

### Évolutions du socle (entre les phases 2 et 3)

Branche `evolutions-socle`, fusionnée le 2026-10-16 ; détail des lots dans `docs/phases/evolutions-socle.md`.

- [x] **E1 — Identifiants insensibles à la casse** : index unique sur `lower(username)` (migration 004), connexion sans casse
- [x] **E2 — Ordre d'affichage des types d'item** : `display_order` (migration 005), listes et répartition par type dans cet ordre, lignes de l'accueil menant au catalogue filtré
- [x] **E3 — Type de collection limité à des types d'item** : `item_type_ids` (migration 006, jonction `collection_type_item_types`) ; seuls les nouveaux ajouts sont contrôlés, les items déjà présents sont conservés
- [x] **E4 — Images** : fichiers nommés par SHA-256 (doublons), purge des images non référencées (page admin « Images », simulation puis suppression), contrôles à l'envoi (`tolerance`, `strict`, `min_width` / `min_height`)
- [x] **E5 — Mobile hors ligne (lecture seule)** : application installable (vite-plugin-pwa), copie locale des collections (`GET /me/offline`, IndexedDB), mode hors ligne (collections, détail, recherche), vignettes serveur `?w=240` et espace borné

### Phase 3 : Récupération automatique externe

Décisions du 2026-10-16 : sources **ouvertes uniquement** (une clé d'API est acceptable si elle est gratuite) ;
ordre des domaines : romans, puis CD / vinyles, films en DVD / Blu-ray, séries en DVD / Blu-ray. Branche
`phase3-sources`, un commit par lot.

- [x] Livre/BD/manga (wikidata, BnF) : connecteur `bd-manga` (admin, page « Sources externes ») — recherche d'une œuvre sur Wikidata et d'éditions françaises à la BnF (titre ou ISBN d'un tome), aperçu à cocher (œuvre, univers, auteurs avec rôles, éditeurs, tomes ; réimpressions décochées) et corrigeable avant la simulation (formulaire du type, ex. tome sans numéro), rapprochement du catalogue (QID, ARK, ISBN, nom d'éditeur) où seuls les champs vides sont complétés, simulation puis import par `POST /import` (tout ou rien) ; `sources` porte la date de récupération (attribution BnF)
- [x] **P3-0 — Domaines installables** : en production (`docker-compose.prod.yml`, sans seed), aucun type n'existait.
      Chaque domaine (`collections`, `tv`, `books`, puis musique, vidéo…) est un paquet de méta-types au format de
      l'import (`server/internal/domains/packages/*.json`, UUID fixes) embarqué dans le serveur, installable depuis la
      page d'administration « Domaines » ou `colec-server install-domain`. Mise à jour **par fusion à trois versions**
      (copie de référence en base, migration 007) : les modifications locales sont gardées, seuls les ajouts du paquet
      sont appliqués, les conflits sont signalés ; une relation dont un domaine lié manque est ajoutée plus tard. Les
      connecteurs trouvent leurs types par identifiant de paquet (un type renommé reste reconnu). Les seeds ne gardent
      que les données de démonstration.
- [x] **P3-1 — Modèle Romans** : paquet `books` v2 — type `Novel` (b…18), Édition = le livre quand il n'y a qu'un
      volume (ISBN, date, pages, prix, collection, n°, formats relié / broché), `created_by` ouvert aux romans et aux
      éditions (rôles `illustrator`, `preface`), `contains_work` et `published_as` ouverts aux romans (voir
      `docs/domaines/livres.md` § « Romans »). Mise à jour v1 → v2 vérifiée : 1 type créé, 4 mis à jour. L'exemple du seed
      viendra du connecteur (P3-3), avec des données réelles.
- [x] **P3-2 — Connecteurs génériques** : interface `external.Connector` (œuvres, éditions par titre ou ISBN / EAN,
      aperçu, import), registre (`GET /external/connectors`), routes `/external/{connector}/*` (les chemins
      `/external/bd-manga/*` restent valables) ; page « Sources externes » avec le choix de la sorte de collection ;
      erreur `connector_unavailable` qui renvoie à la page « Domaines ».
- [x] **P3-3 — Connecteur Romans** (`novels`, Wikidata + BnF) : roman cherché sur Wikidata, toutes ses éditions BnF
      par sa notice d'œuvre (`bib.work2bib`, traductions comprises, françaises d'abord), ou par titre / ISBN ; cycle (Saga,
      ordre), auteurs ; édition en un volume (le livre : ISBN, pages, prix, collection, reliure) ou multivolume (ensemble +
      tomes) ; traducteurs, illustrateurs et préfaciers de l'édition. Même profil de code que BD / Manga (planificateur,
      rapprochement, import partagés). Exemples réels dans le seed (L'Étranger, Les Misérables en Pocket 3 tomes).
- [x] **P3-4 — Musique (CD / vinyles)** : étude des sources (`docs/sources-externes.md` : MusicBrainz retenu, données
      de base CC0, sans genres ni tags sous licence non commerciale ; Cover Art Archive écarté, sans licence ; Discogs à
      revoir), modèle (`docs/domaines/musique.md`), paquet `music` (Album, Édition musicale, Piste, Artiste, Label), connecteur `music` :
      album cherché par titre et artiste, ses éditions listées des plus anciennes aux rééditions, ou cherchées par titre /
      code-barres ; supports, pays, label et référence, pistes (enregistrements partagés entre éditions), artistes crédités
      quand ils diffèrent ; client MusicBrainz espacé d'une seconde par requête. Exemple réel dans `db/seed_music.sql`
      (Discovery, double vinyle Virgin 2001).
- [x] **P3-5 — Films (DVD / Blu-ray)** : étude des sources (Wikidata pour l'œuvre, BnF pour les vidéogrammes
      français par EAN ; TMDB écarté sauf licence ouverte), modèle, paquet, connecteur.
  - [x] **P3-5a — Paquet commun « people »** : `Person` et `Publisher` sortis de `books` (v3) vers « people » (mêmes
        UUID, choix du mainteneur : une même personne relie livres et films) ; dépendances entre paquets (`requires`) :
        un paquet installe d'abord ceux qu'il requiert, dans la même transaction (simulation comprise, rapport
        `required`) ; sur une instance existante, la mise à jour de `books` transfère les deux types à « people » en
        gardant leurs modifications locales. Page « Domaines » : paquets requis affichés.
  - [x] **P3-5b — Modèle et paquet vidéo** : étude des sources (`docs/sources-externes.md` : Wikidata pour le film,
        BnF pour les vidéogrammes — notice d'œuvre `bib.work2bib`, EAN `bib.ean` ; TMDB écarté), modèle `docs/domaines/video.md`, paquet
        `video` : `Film` (b…30) et l'édition vidéo partagée avec les séries (`VideoRelease`, ancien `DVD` b…05 enrichi :
        support, disques, zone, EAN, langues, sous-titres, collection, contenu) ; relations `released_as` (films et séries),
        `credited` (générique, rôles et personnage), `published_by` (éditeur, distributeur) ; `tv` v2 requiert `video`
        (mise à jour testée depuis la v1).
  - [x] **P3-5c — Connecteur Films** (`films`, Wikidata + BnF) : film cherché sur Wikidata, ses éditions vidéo BnF
        par sa notice d'œuvre, ou par titre / code-barres (`bib.ean`) ; générique (rôles fusionnés par personne, dix
        interprètes dont cinq cochés), édition (support, disques, zone, durée, EAN, langues, sous-titres, collection,
        contenu), éditeurs et distributeurs ; une édition seule retrouve son film (`P268`), à défaut le crée depuis la
        notice. Exemple réel dans `db/seed_video.sql`.
- [x] **P3-6 — Séries (DVD / Blu-ray)** : étude (Wikidata, TVmaze pour saisons et épisodes, BnF pour les coffrets),
      en réutilisant le modèle TV existant (Series, Season, Episode) et l'édition vidéo partagée (`VideoRelease`), connecteur.
  - [x] **P3-6a — Étude et modèle** : sources (`docs/sources-externes.md` : Wikidata pour la série, ses saisons et
        épisodes ; TVmaze, CC BY-SA sans clé, à défaut ; BnF pour les coffrets, par titre ou EAN, saisons lues en 200 `$h`),
        modèle (`docs/domaines/video.md` § Séries) ; `tv` v3 (identifiants, sources, titres originaux, date de diffusion, nombres de
        saisons et d'épisodes ; ajouts seulement) et `video` v2 (`credited` ouvert aux séries, rôle `creator`).
  - [x] **P3-6b — Connecteur Séries** (`series`) : série, diffusion, saisons et épisodes sur Wikidata (titres français),
        TVmaze pour les saisons sans épisodes ; créateurs et interprètes ; coffrets BnF par titre ou EAN, saisons lues dans
        le titre et reliées aux épisodes (`includes_episode`, le chemin « par le DVD » du graphe) ; un coffret seul retrouve
        sa série ; la diffusion est rapprochée par sa relation à la série. Client `tvmaze` (espacé, 429 retenté).

- [x] **P3-7 — Jeux vidéo** (demande des utilisateurs, V1 centrée sur les éditions françaises) : sources libres
      (Wikidata, BnF ; libretro-database pour la suite), modèle, paquet, connecteur.
  - [x] **P3-7a — Étude et modèle** : `docs/sources-externes.md` § Jeux vidéo, modèle `docs/domaines/jeux-video.md`, paquet `games`
        (`Game`, `GameRelease`, `Platform` rattachée à son constructeur ; `game_released_as`, `on_platform`,
        `produced_by`) ; `people` v2 : `Publisher` affiché « Société » (éditeur, studio, constructeur).
  - [x] **P3-7b — Connecteur Jeux vidéo** (`games`, Wikidata + BnF) : jeu, sociétés, plateformes rattachées à leur
        constructeur ; éditions françaises par titre ou code-barres (EAN au zéro perdu retrouvé), plateforme lue dans la
        notice ; une même société n'est proposée qu'une fois ; une édition seule retrouve son jeu. Exemple :
        `db/seed_games.sql`. Hors V1 : libretro-database, générique, séries de jeux.

- [x] **Liens des sources** : champ « Liens » (`x-widget: links`) sur tous les types des paquets ; chaque import y ajoute
      les liens vers ses fiches sources (Wikidata, Wikipédia, BnF, MusicBrainz, TVmaze, IMDb), fusionnés par adresse.

### Phase 4 : Social

Raffinée le 2026-10-17 (conception : `docs/phases/social.md`), branche `phase4-social`, un commit par lot. Décisions : visibilité
au choix (privé, membres, public) par collection et pour le profil ; inscription sur invitation ; contributions par
propositions modérées **et** rôle contributeur ; échanges reportés.

- [x] **P4-0 — Comptes, invitations, profils** : invitations à usage unique (admin, membres si permis), inscription
      depuis un lien, page admin « Utilisateurs » (rôle, désactivation, lien de réinitialisation sans SMTP), profil (nom
      affiché, avatar, présentation, mot de passe).
- [x] **P4-1 — Statistiques personnelles** : par collection, sommes et moyennes des attributs numériques, répartition
      des enums, courbe des dates ; **complétude** par le graphe (« 30 tomes sur 42 ») via une extension
      `x-completeness` des relations de composition ; graphiques ECharts ; `GET /me/stats`, `/collections/{id}/stats`.
- [x] **P4-2 — Visibilité et partage** : collection et profil privés, visibles des membres ou publics ; pages publiques
      en lecture seule ; liens de partage secrets et révocables ; extension `x-private` (défaut du type) et `hidden_fields` (choix du propriétaire par collection) pour retirer, côté serveur, les attributs
      sensibles (prix payé) ; annuaire des membres ; listes de souhaits partageables.
- [x] **P4-3 — Contributions** (raffiné et livré le 2026-10-18) : P4-3a (livré) historique des items et relations (origine, retour à
      une version, attribution selon la visibilité actuelle) + rôle contributeur (écriture directe, sans suppression) ;
      P4-3b (livré) propositions au format de l'import avec version de départ et conflits, brouillons, discussion, modération par
      admins et contributeurs, doublons, quota ; P4-3c (livré) notifications dans l'application, signalements, suggestions de
      champ. Plus tard : résumé e-mail, contributeur par domaine, fusion de doublons, gamification.
- [ ] Système d'échange : reporté (exemplaires « à échanger », correspondances avec les listes de souhaits, messagerie),
      à raffiner après P4-2.

### Phase 5 : Mobile — appareil photo et scanner

Raffinée le 2026-10-25 (conception : `docs/phases/mobile.md`), branche `phase5-mobile`, un commit par lot. Décisions : l'application
installable existante (pas d'app native), cropperjs (MIT) pour le recadrage, `BarcodeDetector` natif sinon
barcode-detector / zxing-wasm (MIT, `.wasm` servi localement) pour les codes-barres ; HTTPS requis par l'appareil photo.

- [x] **M1 — Photo de couverture et recadrage** : tuile « Photo » sur écran tactile, dialogue de recadrage au ratio de
      la catégorie (rotation, zoom, « sans recadrage »), photos réduites à 2000 px ; un fichier hors format est
      recadré au lieu d'être refusé.
- [x] **M2 — Scanner de codes-barres** : lecture par la caméra (ou dans une photo), bouton scanner dans la recherche du
      catalogue, l'ajout à une collection, la consultation hors ligne, les champs `x-identifier` des formulaires et la
      recherche d'éditions des sources externes ; nginx autorise la caméra et le WebAssembly (`Permissions-Policy`, CSP).
- [x] **M3 — Page « Scanner »** (`/scan`) : « est-ce que je l'ai déjà ? » (fiche, « dans N de mes collections », ajout),
      raccourcis vers les sources externes (`?code=`) et la création avec les identifiants préremplis, mode continu
      pour inventorier une pile (résultat affiché sous la caméra).
- [x] **M4 — Redressement de la perspective** : bords d'une couverture photographiée de biais détectés d'office (fond
      contrasté), quatre coins ajustables, homographie en JavaScript pur (sans OpenCV) ; étape avant le recadrage.
- [x] **M5 — Photos de l'état d'un exemplaire** : propriété `photos` (galerie, ratio 3/4) du type « Possession »
      (paquet `collections` v3) ; vignettes dans les collections, la fiche d'un item et les pages publiques.
- [x] **Retours de la v0.4.0** (essais sur téléphone, `docs/phases/mobile.md`) : prise de vue dans l'application (caméra dans la
      page, `ImageCapture`, repli sur l'appareil du téléphone), loupe et prise élargie des coins au redressement,
      rotation à l'étape de redressement, visionneuse plein écran maison (zoom borné, balayage, rotation ; couverture,
      onglet « Images », vignettes) ; vignette et menu « ⋮ » dans les relations, menu « Plus » d'une collection (export,
      modifier, supprimer) et compteur d'items agrandi sur les cartes de « Mes collections », thème appliqué dès le démarrage et
      bascule sur les pages publiques. Fusionnés dans `main` (v0.4.1).
- [x] **M6 — Lecture de texte (OCR)** : texte imprimé lu dans une photo cadrée (Tesseract.js dans le navigateur,
      fichiers servis par l'application, deux lectures dont une à l'éclairage corrigé), relu puis inséré dans tout champ
      `i18n-text` ; champ `back_cover` du Tome et des éditions vidéo et de jeu, marqué `x-third-party` (hors de la
      licence du catalogue ; paquets `books` v10, `video` v8, `games` v7).
      Essai sur photos réelles, décisions du mainteneur et livraison le 2026-12-21, branche `lecture-de-texte`, fusionnée
      dans `main` le même jour (#28) (`docs/phases/mobile.md` M6) ; recadrage rendu à la résolution de la photo ; reste la mesure sur téléphone.
- [ ] Plus tard (voir `docs/phases/mobile.md`) : recadrage d'une image déjà en galerie, titre lu pour préremplir la
      recherche, QR code des liens de partage, scan d'étagère.

### Phase 6 : Interactions entre utilisateurs

Raffinée entre le 2026-11-02 et le 2026-11-07, branche `phase6-interactions`, un commit par lot (conception : `docs/phases/interactions.md`, pistes reportées : `docs/idées.md`).
Cible : une instance publique à terme.  
Décisions : avis dans une entité dédiée (un par utilisateur et par item), critères génériques
notés sur 10 portés par un méta-type, note de _Visionnage_ supprimée, modération humaine
par les admins et un rôle `moderator`.
Avant l'ouverture publique : cadre légal et RGPD (voir les « Questions transverses » de `docs/phases/interactions.md`).

- [x] **I-0 — Avis et critères** (livré le 2026-11-06) : méta-type `ReviewType` rattaché aux types d'item (fermé sur les personnes), note
      globale ou moyenne des critères, en étoiles, texte, spoiler, langue, visibilité ; suppression de `Visionnage.rating`.
- [x] **I-1 — Signalements, modération et réactions** (livré le 2026-11-07) : rôle `moderator`, bouton « Signaler » (avis, commentaire, article),
      file de modération, masquage, journal de modération et récapitulatif par membre, réactions (intention ou émotion).
- [x] **I-2 — Commentaires** (livré le 2026-11-07) : fil sur les avis, notifications.
- [x] **I-3 — Articles sur la fiche d'un item** (livré le 2026-11-07) : partage de nouvelles (titre, message, lien), fil de commentaires.
- [x] **I-4 — Recommandations** (livré le 2026-11-07) : envoyer une fiche à un membre avec un mot ; refus et blocage d'un membre.

### Phase 7 : Exemplaires, amis, prêts et cadeaux

Ouverte le 2026-11-07 après la fusion de la Phase 6 (conception et décisions : `docs/phases/exemplaires.md`), un commit par lot.
Décisions : une ligne de collection par lot, avec une quantité, sur tous les types ; amitié réciproque et visibilité `friends` ;
prêts et réservations dans deux tables distinctes ; emprunteur et offrant choisis parmi les amis (ou un simple nom pour un prêt).

- [x] **P7-1 — Exemplaires multiples** (livré le 2026-11-08) : lots avec quantité, scission et fusion, routes adressées par lot (rupture d'API),
      `estimated_value` sur Possession (paquet `collections` v5), statistiques, import / export, hors ligne.
- [x] **P7-1b — Types d'item acceptés et tri par défaut** (livré le 2026-11-08) : une collection resserre les types d'item de son type de collection
      (spécialisée = un seul type, tris par ses attributs) ; tri par défaut appliqué aussi aux pages publiques.
- [x] **P7-2 — Amis** (livré le 2026-11-08) : invitation d'un profil visible ou par lien d'ami à usage unique, acceptation,
      niveau de visibilité `friends` (collections, profil, avis), rupture par le blocage, onglets Amis / Annuaire de « Membres ».
- [x] **P7-3 — Prêts** (livré le 2026-11-08) : à un ami (notifié) ou à un simple nom, retour prévu, rappel de retard aux deux,
      historique des prêts rendus, drapeau privé sur le lot, page « Prêts » (prêtés / empruntés), `x-lendable` (paquet `collections` v6).
- [x] **P7-4 — Cadeaux réservés** (livré le 2026-11-08) : réservation par les amis dans une liste de souhaits, jamais visible du
      propriétaire ; offrants nommés aux autres amis, « Ma réservation », durée limitée (60 jours par défaut, un an au plus, rappel
      7 jours avant), onglet « À offrir », rappel quand le lot quitte la liste,
      `x-reservable` (paquet `collections` v7). Phase 7 close (hors échanges, reportés).
- [x] **P7-4b — Remise d'un cadeau** (livré le 2026-11-10) : « Je l'ai remis » lève la surprise, le propriétaire est notifié et
      confirme (« Bien reçu », vers une autre collection ou simplement retiré) ou refuse (« Pas reçu », réservation invalidée) ;
      historique « Reçu le … » de l'offrant.
- [x] **P7-4c — Cadeaux reçus** (livré le 2026-11-10) : onglet « Reçus » (à confirmer, puis historique), cadeaux reçus gardés
      des deux côtés.

### Correctifs de l'audit du 2026-11-11

Branche `correctifs-audit-2026-11`, ouverte le 2026-11-11 : l'audit a relu les phases 6 et 7 pour la première fois
(`docs/audits/2026-11-11.md`, 37 constats ouverts, dont un haut). Détail des lots, décisions du mainteneur et test de
non-régression de chaque constat : `docs/phases/correctifs-audit-2026-11.md`. Les règles de test adoptées le même jour
(planchers de couverture, tests de garde) sont dans `docs/tests.md`. Un commit par lot. Décisions du 2026-11-11 : on ne
bloque plus depuis un contenu qui ne nomme pas son auteur (le signalement suffit) ; extension `x-sort` ; Node 26
partout ; planchers de couverture validés.

- [x] **Lot 0 — Filet** (2026-11-11) : couverture mesurée en CI contre des planchers (Go : `covercheck` et
      `server/coverage-floors.txt` ; front : fournisseur istanbul et seuils de `vite.config.ts`), tests de garde G1 à G8
      avec leurs listes d'exceptions, `-race` et `-shuffle` sur les tests unitaires Go, `enum` du schéma `Error`, modèle
      de pull request, mises à jour mineures des dépendances.
- [x] **Lot A — Anonymat et blocage** (S-008, S-011 ; 2026-11-11) : plus de blocage depuis un contenu qui ne nomme pas
      son auteur (422 `author_not_named`, migration 028), un blocage n'agit que sur ce qui nomme le bloqué au
      bloqueur ; il coupe aussi les prêts (rappels, 120 prêts à un membre par heure), les cadeaux (modification et
      remise refusées) et les demandes d'ami (blocage depuis la demande reçue).
- [x] **Lot B — Durcissement rapide** (S-009, S-010, S-012, S-013, S-014 ; 2026-11-11) : charge d'une proposition
      en liste blanche, jeton d'un lien d'ami hors du chemin et `Referer` hors du journal d'accès
      (`Referrer-Policy: no-referrer`), copie hors ligne purgée avec la session, import et réception d'un cadeau
      respectant les prêts, un seul `v-html` (`MarkdownBody`).
- [x] **Lot C — Modération et fiabilité** (Q-013, Q-016 à Q-020, Q-023 ; 2026-11-11) : signalements clos avec leur
      cible (migration 029), état des réservations gardé en SQL et verrous dans le même ordre, arrêt du serveur qui
      attend les requêtes en vol, rappels qui ne se bloquent plus entre eux, six index et un garde sur les clés
      étrangères, prêts d'un lot et articles en attente paginés, `errors.Is` vérifié par `errorlint`.
- [x] **Lot D — Contrat** (C-009 à C-012, C-015 à C-017 ; 2026-11-11) : codes d'erreur traduits et déclarés,
      réponses nommées des propositions, garde G2 étendu (tout code répondu est nommé par la réponse de même statut,
      500 partout, 401 où le routeur refuse un jeton), variables transmises par compose et garde de `.env.example`,
      Node 26 partout avec son garde de version, images construites sur les pull requests.
- [x] **Lot E — Tests** (Q-005, Q-012, Q-024 ; 2026-11-13) : toutes les routes testées (G1 vide), 83 fichiers de
      test du front (G5 : 22 composants sans fonctionnel admis, décision 6), tests d'intégration mélangés (copie du
      seed par test), redirection vérifiable ; cinq défauts trouvés et corrigés ; planchers au-dessus des cibles
      (Go 84 %, front 83 % de lignes).
- [x] **Lot F — Généricité** (C-008, C-019 à C-022 ; 2026-11-13) : extension `x-sort` à la place de la clé `order`
      (migration 030, qui la pose aussi sur la copie de référence des paquets), éditeur de schéma sans perte sur les
      54 schémas des paquets, onze `x-description`, libellés des catégories d'images, lectures des extensions
      ramenées à `lib/schema.ts` et cas partagés Go / TypeScript ; C-018 consigné, à accepter par le mainteneur.
- [x] **Lot G — Documentation et dette** (C-013, C-014, Q-014, Q-015, Q-021, Q-022, Q-025 ; 2026-11-13) : documentation à
      jour et contrôlée à l'audit (`docs.txt`), `ModerationView` et `ItemDetailView` sous 400 lignes, file de modération
      en dix requêtes, fiche allégée de markdown-it et garde du budget du bundle, appartenance lue à part
      (`part_of`), mesures d'`outils.sh` justes.

### Correctifs de l'audit d'ergonomie du 2026-11-14

Premier audit d'ergonomie et d'accessibilité du front (`docs/audits/2026-11-14.md`, 63 constats `U-`, dont 7 hauts).
Lots, décisions et test de chaque constat : `docs/phases/correctifs-ux-2026-11.md` ; branche `correctifs-ux-2026-11`,
ouverte le 2026-11-15, un commit par lot. Décisions du 2026-11-15 : l'accessibilité des sources externes attend leur ouverture aux
membres (U-007, U-060 à U-063) ; l'ajout d'un item à une collection est revu en étapes ; axe-core dans Vitest et
Playwright (documenté) retenus ; cibles de 44 px au toucher et 24 px à la souris ; bordure des champs à 3:1, validée sur
captures ; confirmation des actions qui détruisent ; dimension « ergonomie » de `/audit` et sorties d'une recherche
d'ajout sans résultat notées dans `docs/idées.md`.

- [x] **Lot 0 — Filet** (2026-11-15) : règle des tableaux de `web/CLAUDE.md` corrigée, gardes G9 (sélection par ligne
      de tableau), G10 (contrastes des jetons) et G11 (pagination affichée) ; axe-core dans les tests de montage ;
      contrôles de mise en page dans un navigateur (Playwright, pile jetable, job CI `e2e`), documentés. U-004 corrigé
      avant le lot.
- [x] **Lot 1 — Parcours bloqués et pertes de données** (2026-11-15 : U-001, U-002, U-004 à U-006, U-017, U-020,
      U-021, U-038, U-039) : pagination de « Mes collections », place du bouton flottant, panneau des notifications en
      dialogue, demandes d'ami lisibles sur téléphone, rien ne s'enregistre pendant un envoi d'image, curseur vide,
      date enregistrée à la sortie du champ (`DateField`), une action d'administration à la fois, clé de champ vérifiée ;
      règles « coupé » et « tronqué » des contrôles du navigateur.
- [x] **Lot 2 — Tactile, mise en page et contrastes** (2026-11-16 : U-008 à U-015, U-043 à U-045, U-059, U-064) :
      44 px au toucher (bloc `pointer: coarse` et variante `pointer-coarse:`), radios qui passent à la ligne, en-tête
      public, colonne d'actions fixe, bordure des champs à 3:1 validée sur captures, déconnexion à part,
      `scroll-padding`, textes de 11 px au moins (garde G12), onglets de la fiche à la ligne ; contrôles du navigateur
      sans écart connu, dialogue « Bien reçu » et focus compris.
- [x] **Lot 3 — Ajout d'un item à une collection en étapes** (2026-11-16 : U-003) : Trouver, Exemplaires, Détails ;
      résultats en cartes radio natives (`ItemSearchPicker`), annonces, focus sur chaque étape, fermeture confirmée
      (`useCloseGuard`).
- [x] **Lot 4 — Focus, annonces et erreurs de chargement** (2026-11-17 : U-026 à U-028, U-031 à U-033, U-056) :
      titre et focus à chaque page, `LoadError` aux onze emplacements, région d'annonce commune (`useAnnounce`),
      visionneuse qui rend le focus, modération qui le garde, graphe lisible sans le dessin.
- [x] **Lot 5 — Formulaires et images** (2026-11-17 : U-016, U-018, U-019, U-022, U-024, U-025, U-042, U-049,
      U-053, U-054) : erreurs des formulaires générés reliées et marquées, focus sur la première ; envoi d'image
      repris par « Réessayer » ; fermetures confirmées ; mot de passe trop court dit en toutes lettres ; cadre du
      recadrage par boutons et focus visible sur les coins ; avatar, nom d'un type, note et commentaire ; exemple et
      position de l'erreur des champs JSON, pavé numérique des EAN et ISBN.
- [x] **Lot 6 — Confirmations et état dans l'URL** (2026-11-17 : U-023, U-029, U-030, U-040, U-041, U-051, U-052) :
      confirmations avant d'écarter une recommandation, de bloquer par nom, de révoquer un lien d'ami, de supprimer un
      champ du schéma, de changer un rôle sensible, de refuser une proposition et de clore un prêt ; état des pages
      dans l'URL (`useQueryState`) ; liste du scanner gardée pour la session de l'onglet.
- [x] **Lot 7 — Sémantique et finitions** (2026-11-17 : U-034 à U-037, U-046 à U-048, U-050, U-055, U-057, U-058) :
      noms accessibles (résumé des avis, « Plus », boutons répétés, groupes), sens des relations, retard d'un prêt en
      mots, résumé et tableau des courbes, titres de la fiche, `aria-current` des sous-pages, réinitialisation sans
      jeton, journal vide, « réduire les animations », couleur de la barre du navigateur.

### Phase 8 : Ouverture au public

Ouverte le 2026-11-19, branche `ouverture-publique`, fusionnée dans `main` le 2026-12-20 (#27) (état des lieux, obligations légales, décisions et lots :
`docs/phases/ouverture-publique.md`), un commit par lot. Décisions du 2026-11-20 : éditeur anonyme, hébergé chez OVH ;
inscription sur invitation pour la V1 ; 15 ans ; suppression immédiate du compte, le membre choisissant d'effacer ou
d'anonymiser ses contributions ; traces LCEN d'un an ; journaux à 6 mois ; textes légaux édités en base ; catalogue en
CC BY-SA 4.0 ; refresh token en cookie `HttpOnly`.

- [x] **Lot 0 — Filet de la vie privée** (2026-11-20) : registre des stockages du navigateur, gardes G13 à G16
      (stockages déclarés, CSP sans tiers, cookies déclarés, carte des données personnelles par colonne).
- [x] **Lot 1a — Textes légaux** (2026-11-20) : mentions légales, conditions d'utilisation et confidentialité éditées
      et versionnées par un admin (modèles fr / en livrés), pied de page partout, acceptation des conditions à
      l'inscription et à chaque version qui la demande.
- [x] **Lot 1b — Sources et licences** (2026-11-20) : quatrième texte édité (licence du catalogue, sources ouvertes,
      lien éventuel vers le code ; migration 032), notices des logiciels et polices produites à la construction, lien
      depuis chaque fiche, licence `CATALOG_LICENSE` dans l'export du catalogue.
- [x] **Lot 2 — Droits sur ses données** (2026-11-21) : export du compte, rectification de l'e-mail, suppression du
      compte (contributions effacées ou anonymisées sous le compte « membre supprimé », identifiants gardés un an ;
      migration 033).
- [x] **Lot 3 — Conservation** (2026-11-21) : traces d'identification d'un an (migration 034), tâche
      `RunRetention` qui applique les durées décidées, journaux du serveur et de nginx en fichiers quotidiens purgés à
      `LOG_RETENTION_DAYS` (183 jours).
- [x] **Lot 4a — Signalement par toute personne** (2026-11-21) : formulaire public `/report` et lien de suivi à jeton
      (migration 035), anti-robot par preuve de travail sans tiers, onglet « Visiteurs » de la modération, motif
      « illicite » en tête de la file.
- [x] **Lot 4b — Décisions de modération** (2026-11-21) : fondement d'un masquage, page de la décision et ses
      motifs, contestation décidée par un autre modérateur ou un admin (migration 036), motif d'une désactivation à
      la connexion.
- [x] **Lot 4c — Profil signalable** (2026-11-21) : signalé par son nom, masqué par une mise à l'écart réversible
      du nom affiché, de la présentation et de l'avatar (migration 037), que le titulaire voit et corrige.
- [x] **Lot 5a — Durcissement** (2026-11-21) : lectures publiques limitées par adresse IP, jetons des liens dans
      l'en-tête `X-Token`, plafond des notifications, journal de modération en ajout seul (migration 038), plafond
      cumulé de stockage, `mem_limit`, binaire de l'image analysé par `govulncheck`.
- [x] **Lot 5b — Refresh token** (2026-11-21) en cookie `__Secure-colec_refresh` `HttpOnly`, jeton d'accès en mémoire,
      renouvellements sérialisés entre onglets (Web Locks) ; rupture d'`/auth/*`.
- [x] **Lot 6 — Accueil et parcours** (2026-11-21) : page d'accueil des visiteurs (`/welcome`), parcours Playwright
      de bout en bout (inscription, collection, avis, export et suppression ; signalement par un visiteur).
- [x] **Lot 7a — Données d'identification et notices** (2026-11-23) : décret n° 2021-1362 relu (nom et e-mail d'un
      compte fermé cinq ans, empreinte du mot de passe un an, migration 039), suppressions et écritures du catalogue
      tracées avec leur nature, notices des modules Go dans l'image du serveur.
- [x] **Lot 7b — Exploitation et documents internes** (2026-11-23) : `docs/exploitation.md`, sauvegardes chiffrées et
      restauration essayée (`deploy/`, restic), modèles des documents internes (`docs/modeles/` : registre des
      traitements, des violations, réponses aux demandes, réquisitions), recherche d'antériorité préparée.
- [x] **Audit final** (2026-12-21, `docs/audits/2026-12-21.md`) : `/audit tout` avant l'ouverture, aucun constat
      critique ni haut ; ses 34 constats corrigés par les lots A à F (branche `correctifs-audit-2026-12`, 2026-12-22).

### Version 1.0 : Remise à plat du socle

Ouverte le 2026-12-22 (décisions, vocabulaire commun, modèle visé et contenu des lots : `docs/phases/version-1.md`). Rupture
assumée : la 1.0 part d'une base vide.

- [x] **Lot 0 — Conception** (2026-12-22)
- [x] **Lot 1 — Socle** (2026-12-22) : `x-label` en liste de gabarits, rang suivant proposé à la création d'une relation,
      retrait d'un champ déclaré par un paquet (`removals`, C-018), garde G17 du vocabulaire commun
- [x] **Lot 2 — Commun et livres** (2026-12-23) : paquet `common` (Univers, Saga, Personne, Société et leurs relations, à la
      place de `people`), livres remis à plat (toujours un Tome, `credited`, `published_by`), « un numéro ou un titre »
      (`anyOf`) géré par le formulaire
- [x] **Lot 2b — Catalogue allégé** (2026-12-23) : types masqués par défaut dans la liste (`x-unlisted`), critères d'avis
      facultatifs
- [x] **Lot 3 — Séries et vidéo** (2026-12-23) : diffuseur partagé entre les séries, saisons sous la série, numéro d'un
      épisode sur le lien, autres ordres d'épisodes (`EpisodeOrder`), éditions vidéo alignées sur le vocabulaire commun,
      tri d'un titre dans la langue du lecteur, personnes masquées par défaut dans le catalogue
- [x] **Lot 4 — Musique et jeux** (2026-12-23) : plusieurs supports par édition (musique et vidéo), vinyles, bande originale
      d'une œuvre, artiste ou personne au choix pour les interprètes et les crédits, nature d'un jeu, extensions et
      remasters reliés à l'original, sagas et équipe d'un jeu
- [x] **Lot 5 — Ajout groupé** (2026-12-23) : plusieurs items ajoutés d'un coup à une collection depuis la fiche d'un parent
      (cases ou numéros « 1-12, 15 »), la page « Scanner » et la fin d'un import ; plusieurs lots modifiés, déplacés ou
      retirés ensemble
- [x] **Lot 6 — Regroupement par parent** (2026-12-23) : une collection regroupée par édition, série, album… avec la progression de
      chaque groupe, ses manquants à ajouter ou à souhaiter ; choix gardé par collection, valable aussi en lecture publique
- [x] **Lot 7 — Fusion de doublons** (2026-12-23) : un admin fusionne deux fiches du même type après un aperçu exact ; tout ce qui
      pointait vers le doublon suit, son ancienne adresse mène à la fiche gardée
- [x] **Lot 8 — Ergonomie** (2026-12-24) : « retour » du navigateur ferme la fenêtre ouverte, après confirmation si une saisie
      serait perdue ; aide des champs (`x-help`) ; sources externes utilisables au clavier ; toutes les pages contrôlées dans
      un navigateur, axe-core compris
- [x] **Lot 8b — Réimpressions et versions** (2026-12-25) : listes de valeurs saisies par étiquettes (ISBN, codes-barres, pays,
      langues), un collector et son tome comptés pour une seule place, variante du tome dans son libellé, tirage de
      l'exemplaire
- [x] **Lot 8c — Langues** (2026-12-25) : plusieurs langues par édition (livre bilingue), dites dans son libellé ; tout champ de
      langue se choisit, se lit et se filtre par son nom (`x-widget: language`).
- [x] **Lot 8d — Univers et séries dérivées** (2026-12-25) : l'œuvre de chaque édition se choisit dans l'aperçu d'un import BD /
      Manga, un univers y est proposé.
- [x] **Lot 8e — Collections d'éditeur** (2026-12-25) : Folio, Label 619… ont leur fiche, contiennent des tomes et des éditions
      vidéo avec leur numéro, regroupent une collection et sont proposées par l'import BnF.
- [ ] **Lot 9 — Nettoyage** (migrations, documentation)
- [ ] **Lot 10 — Audit et sortie**

---

## 9. Stack technique

| Composant       | Choix                                                                                          | Version              |
| --------------- | ---------------------------------------------------------------------------------------------- | -------------------- |
| Backend         | Go (chi 5.5, pgx 5.12, JWT 5.3, jsonschema v5 — v6 différé, API incompatible, sans CVE)        | 1.27 (go.mod ≥ 1.26) |
| Base de données | PostgreSQL                                                                                     | 16                   |
| Frontend        | Vue 3 + TypeScript                                                                             | 3.5 / 6.0            |
| UI              | Element Plus (MIT) + Tailwind CSS ; identité « Étiquette » (Schibsted Grotesk, IBM Plex Mono)  | 2.14 / 4.3           |
| Graphes         | Cytoscape.js                                                                                   | 3.35                 |
| Statistiques    | Apache ECharts (Apache 2.0), modules à la carte, rendu SVG, chargé à la demande                | 6.1                  |
| Langues         | vue-i18n (fr / en, registre `web/src/i18n/langs.ts`)                                           | 11.4                 |
| Mobile          | vite-plugin-pwa (Workbox), cropperjs (recadrage), barcode-detector + zxing-wasm (codes-barres), tesseract.js (lecture de texte) | 1.3 / 2.3 / 3.1 / 7.0 |
| Build           | Vite (Rolldown), vue-tsc 3, Pinia 4, vue-router 5                                              | 8.3                  |
| Déploiement     | Docker Compose (4 services : postgres, migrate, server, web)                                   | —                    |
| Dev             | Nix flake (Go, Node, PostgreSQL, golangci-lint) + direnv                                       | flake.lock           |

---

## Contribuer

Phases 1 à 8 livrées (6 à 8 en test ; voir § 8) ; le projet évolue par lots, une branche et une pull request par lot, avec la CI
(`.github/workflows/ci.yml`) comme garde-fou. Retours, questions et suggestions : issues du dépôt. Licence MIT (`LICENSE`).

---

**Dernière mise à jour** : 2026-12-24
