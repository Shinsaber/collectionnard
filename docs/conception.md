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
| Watching | watched_at, progress (la note est un avis, `Review`) |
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
  `sessions_valid_after` et refuse les jetons émis avant — agit dès la requête suivante, au lieu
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

Chaque entrée dit ce qui est livré ; le document de la phase porte les décisions, le modèle et les règles. Le détail des
livraisons est dans l'historique git.

### Phase 1 : MVP — Valider le dynamisme

- [x] Schéma de BDD avec attributs dynamiques (PostgreSQL, JSONB, index GIN)
- [x] Tests des requêtes BDD, devenus des tests d'intégration Go sur PostgreSQL
- [x] API REST (CRUD sur tous les objets), spécification OpenAPI 3.1 dans `api/openapi.yaml`
- [x] Authentification utilisateur (JWT)
- [x] Jeu de données de test : une série TV dont les épisodes s'atteignent par la saison et par le DVD
- [x] Interface web de visualisation (SPA Vue 3)
- [x] Upload d'images (galerie, catégories avec ratios)
- [x] Visualisation de graphe (Cytoscape.js, profondeur au choix)
- [x] Gestion des collections utilisateur (items ajoutés et retirés, attributs contextuels)
- [x] Gestion des relations (arbre groupé par type, dans les deux sens)
- [x] Formulaires dynamiques générés depuis JSON Schema (`DynamicForm`)
- [x] Éditeur de JSON Schema visuel (`SchemaBuilder`)
- [x] Recherche et filtres (type, texte libre, tags, tri)
- [x] Statistiques (compteurs par type)
- [x] Tags libres sur les items
- [x] Déploiement Docker Compose (postgres, migrate, server, web)

### Phase 1.5 : Remise à niveau (audit du 2026-10-11)

Les documents de cet audit ne sont plus dans le dépôt.

- [x] Lot 0 — sécurité : jetons courts et refresh tokens à rotation, secrets obligatoires, limites de corps et de débit
- [x] Lot 1 — outillage : flake Nix, formatage et lint des deux côtés, CI GitHub Actions
- [x] Lot 2 — migrations tern, `/healthz`, conteneurs non-root, nginx durci, logs structurés
- [x] Lot 3 — dépendances Go à jour, aucune vulnérabilité connue
- [x] Lot 4 — dépendances du front à jour
- [x] Lot 5 — API : graphe borné, schémas validés à l'écriture, paramètres invalides refusés en 400, délai maximal des
      requêtes SQL
- [x] Lot 6 — tests des handlers, d'intégration et du front
- [x] Lot 7 — cohérence : la spec OpenAPI correspond au code, contrôlée en CI
- [x] Lot 8 — extension `x-label`, données en anglais, langue d'affichage fr / en, requêtes groupées
- [x] Lot 9 — grands composants découpés (moins de 400 lignes), erreurs notifiées, accessibilité, cache des méta-types
- [x] Lot 10 — montées majeures du front ; PrimeVue **remplacé par Element Plus** (MIT). PrimeVue 5 et primeicons 8 sont
      passés sous la « PrimeUI License », incompatible avec un projet open source : primeicons reste en 7.0 (MIT)
- [x] Lot 11 — Tailwind 4

### Phase 2 : Enrichissement

- [x] Couverture multilingue : interface, noms de types, valeurs d'enum et erreurs traduits, langue du navigateur
      détectée (§ 3 « Langues »)
- [x] Recherche avancée (lot 14) : plein texte sans accents, filtres et tri par attribut pilotés par le schéma, critères
      dans l'URL
- [x] Import/Export (lot 12) : catalogue en JSON, réimporté tout ou rien, sans jamais rien supprimer, avec simulation ;
      collection en JSON ou CSV, dont le fichier JSON réimporté remplace le contenu ; items d'un type en CSV
- [x] Domaine BD / Manga (lot 13) : types, exemples tirés de Wikidata et de la BnF
      ([`domaines/livres.md`](domaines/livres.md))
- [x] Refonte graphique et responsive (lots R0 à R8) : identité « Étiquette », menu latéral sur bureau, barre d'onglets et
      feuilles du bas sur mobile, thème sombre

### Évolutions du socle (entre les phases 2 et 3)

Livrées le 2026-10-16. Détail : [`phases/evolutions-socle.md`](phases/evolutions-socle.md).

- [x] **E1 — Identifiants insensibles à la casse**
- [x] **E2 — Ordre d'affichage des types d'item** (`display_order`), suivi par les listes et l'accueil
- [x] **E3 — Type de collection limité à des types d'item** : seuls les nouveaux ajouts sont contrôlés
- [x] **E4 — Images** : doublons évités par l'empreinte du contenu, purge des orphelines, contrôles à l'envoi
- [x] **E5 — Mobile hors ligne (lecture seule)** : application installable, copie locale des collections et vignettes

### Phase 3 : Récupération automatique externe

Décisions du 2026-10-16 : sources **ouvertes uniquement** (une clé d'API est acceptable si elle est gratuite). Sources,
licences et constats de chaque connecteur : [`sources-externes.md`](sources-externes.md) ; modèles :
[`domaines/`](domaines/).

- [x] Livre/BD/manga : connecteur `bd-manga` (Wikidata, BnF) — recherche, aperçu à cocher et à corriger, simulation, import
      tout ou rien ; un item déjà au catalogue n'est complété que dans ses champs vides
- [x] **P3-0 — Domaines installables** : chaque domaine est un paquet de types embarqué dans le serveur, installé par la page
      « Domaines » ou en ligne de commande. Sa mise à jour fusionne : les modifications locales sont gardées, les conflits
      signalés. Un type renommé reste reconnu, par son identifiant de paquet
- [x] **P3-1 — Modèle Romans**
- [x] **P3-2 — Connecteurs génériques** : une interface et des routes communes, le choix du domaine dans « Sources externes »
- [x] **P3-3 — Connecteur Romans** (`novels`, Wikidata et BnF)
- [x] **P3-4 — Musique (CD / vinyles)** : modèle et connecteur `music` (MusicBrainz)
- [x] **P3-5 — Films (DVD / Blu-ray)**
  - [x] **P3-5a — Paquet commun « people »** : une même personne relie livres et films ; un paquet installe d'abord ceux
        qu'il requiert. Remplacé par `common` dans la version 1.0
  - [x] **P3-5b — Modèle et paquet vidéo** : une édition vidéo partagée entre films et séries
  - [x] **P3-5c — Connecteur Films** (`films`, Wikidata et BnF)
- [x] **P3-6 — Séries (DVD / Blu-ray)**
  - [x] **P3-6a — Étude et modèle**
  - [x] **P3-6b — Connecteur Séries** (`series`, Wikidata, TVmaze à défaut, BnF pour les coffrets)
- [x] **P3-7 — Jeux vidéo** (demande des utilisateurs, V1 centrée sur les éditions françaises)
  - [x] **P3-7a — Étude et modèle** : une plateforme est rattachée à son constructeur
  - [x] **P3-7b — Connecteur Jeux vidéo** (`games`, Wikidata et BnF) ; libretro-database reste une piste pour les éditions
        étrangères
- [x] **Liens des sources** : chaque import ajoute à l'item les liens vers ses fiches sources (`x-widget: links`)

### Phase 4 : Social

Raffinée le 2026-10-17. Conception et décisions : [`phases/social.md`](phases/social.md).

- [x] **P4-0 — Comptes, invitations, profils** : inscription sur invitation, gestion des comptes par un admin
- [x] **P4-1 — Statistiques personnelles** : par collection, avec la complétude lue dans le graphe (`x-completeness`)
- [x] **P4-2 — Visibilité et partage** : privé, membres ou public, liens de partage révocables, champs sensibles retirés par
      le serveur (`x-private`)
- [x] **P4-3 — Contributions** : historique et retour à une version, rôle contributeur, propositions modérées,
      notifications. Plus tard : résumé par e-mail, contributeur par domaine, gamification
- [ ] Système d'échange : reporté (exemplaires « à échanger », correspondances avec les listes de souhaits, messagerie), à
      raffiner ([`idées.md`](idées.md))

### Phase 5 : Mobile — appareil photo et scanner

Raffinée le 2026-10-25. Cas d'usage et décisions : [`phases/mobile.md`](phases/mobile.md).

- [x] **M1 — Photo de couverture et recadrage** au ratio de la catégorie
- [x] **M2 — Scanner de codes-barres**, partout où un code se cherche ou se saisit
- [x] **M3 — Page « Scanner »** (`/scan`) : « est-ce que je l'ai déjà ? », et mode continu pour inventorier une pile
- [x] **M4 — Redressement de la perspective** d'une couverture photographiée de biais
- [x] **M5 — Photos de l'état d'un exemplaire**
- [x] **Retours de la v0.4.0** (essais sur téléphone) : caméra dans l'application, visionneuse maison, menus des relations et
      des collections
- [x] **M6 — Lecture de texte (OCR)** (2026-12-21) : le texte imprimé d'une photo est lu dans le navigateur, relu, puis inséré
      dans un champ. Reste la mesure sur téléphone
- [ ] Plus tard : recadrage d'une image déjà en galerie, titre lu pour préremplir la recherche, QR code des liens de
      partage, scan d'étagère

### Phase 6 : Interactions entre utilisateurs

Close le 2026-11-07. Conception et décisions : [`phases/interactions.md`](phases/interactions.md) ; pistes reportées :
[`idées.md`](idées.md).

- [x] **I-0 — Avis et critères** : un avis par membre et par item, critères notés sur 10 définis par un `ReviewType`
- [x] **I-1 — Signalements, modération et réactions** : modération humaine, par les admins et le rôle `moderator`
- [x] **I-2 — Commentaires** sur les avis
- [x] **I-3 — Articles sur la fiche d'un item**, validés par la modération
- [x] **I-4 — Recommandations** à un membre, et blocage d'un membre

### Phase 7 : Exemplaires, amis, prêts et cadeaux

Close le 2026-11-08, complétée le 2026-11-10. Conception et décisions : [`phases/exemplaires.md`](phases/exemplaires.md).
Les échanges sont reportés (Phase 4).

- [x] **P7-1 — Exemplaires multiples** : une ligne de collection par lot d'exemplaires identiques, avec sa quantité
- [x] **P7-1b — Types d'item acceptés et tri par défaut** d'une collection
- [x] **P7-2 — Amis** : relation réciproque et visibilité `friends`
- [x] **P7-3 — Prêts** à un ami ou à un simple nom, avec rappel de retard (`x-lendable`)
- [x] **P7-4 — Cadeaux réservés** dans la liste de souhaits d'un ami, jamais montrés à son propriétaire (`x-reservable`)
- [x] **P7-4b — Remise d'un cadeau**, confirmée par le propriétaire
- [x] **P7-4c — Cadeaux reçus** : gardés des deux côtés

### Correctifs de l'audit du 2026-11-11

Premier audit des phases 6 et 7. Décisions, règles et constats de chaque lot :
[`phases/correctifs-audit-2026-11.md`](phases/correctifs-audit-2026-11.md) ; politique de tests : [`tests.md`](tests.md).

- [x] **Lot 0 — Filet** (2026-11-11) : couverture mesurée en CI et tests de garde
- [x] **Lot A — Anonymat et blocage** (2026-11-11) : on ne bloque plus depuis un contenu qui ne nomme pas son auteur
- [x] **Lot B — Durcissement rapide** (2026-11-11) : propositions en liste blanche, jetons hors des journaux
- [x] **Lot C — Modération et fiabilité** (2026-11-11) : signalements clos avec leur cible, états gardés en SQL
- [x] **Lot D — Contrat** (2026-11-11) : codes d'erreur nommés par la spec, Node 26 partout
- [x] **Lot E — Tests** (2026-11-13) : toutes les routes et les vues testées
- [x] **Lot F — Généricité** (2026-11-13) : extension `x-sort`, éditeur de schéma sans perte
- [x] **Lot G — Documentation et dette** (2026-11-13) : vues découpées, budget du bundle

### Correctifs de l'audit d'ergonomie du 2026-11-14

Premier audit d'ergonomie et d'accessibilité du front. Décisions, règles et constats de chaque lot :
[`phases/correctifs-ux-2026-11.md`](phases/correctifs-ux-2026-11.md).

- [x] **Lot 0 — Filet** (2026-11-15) : axe-core dans les tests de montage, mise en page contrôlée dans un navigateur
- [x] **Lot 1 — Parcours bloqués et pertes de données** (2026-11-15)
- [x] **Lot 2 — Tactile, mise en page et contrastes** (2026-11-16) : 44 px au toucher, bordure des champs à 3:1
- [x] **Lot 3 — Ajout d'un item à une collection en étapes** (2026-11-16)
- [x] **Lot 4 — Focus, annonces et erreurs de chargement** (2026-11-17)
- [x] **Lot 5 — Formulaires et images** (2026-11-17)
- [x] **Lot 6 — Confirmations et état dans l'URL** (2026-11-17)
- [x] **Lot 7 — Sémantique et finitions** (2026-11-17)
- [ ] Vérifications à la main : zone de sécurité de l'iPhone, date au clavier dans Firefox et Safari, lecteurs d'écran
      réels

### Phase 8 : Ouverture au public

Ouverte le 2026-11-19, fusionnée le 2026-12-20. État des lieux, obligations légales et décisions :
[`phases/ouverture-publique.md`](phases/ouverture-publique.md) ; exploitation : [`exploitation.md`](exploitation.md).

- [x] **Lot 0 — Filet de la vie privée** (2026-11-20) : stockages, cookies, tiers et données personnelles déclarés et gardés
- [x] **Lot 1a — Textes légaux** (2026-11-20) : édités et versionnés par un admin, conditions acceptées par les membres
- [x] **Lot 1b — Sources et licences** (2026-11-20) : licence du catalogue et notices des logiciels
- [x] **Lot 2 — Droits sur ses données** (2026-11-21) : export, rectification et suppression du compte
- [x] **Lot 3 — Conservation** (2026-11-21) : traces d'identification, durées appliquées par une tâche, journaux purgés
- [x] **Lot 4a — Signalement par toute personne** (2026-11-21), sans compte et sans tiers
- [x] **Lot 4b — Décisions de modération** (2026-11-21) : motifs exposés et contestation
- [x] **Lot 4c — Profil signalable** (2026-11-21), masqué de façon réversible
- [x] **Lot 5a — Durcissement** (2026-11-21) : limites de débit, plafonds, journal de modération en ajout seul
- [x] **Lot 5b — Refresh token** (2026-11-21) en cookie `HttpOnly`, jeton d'accès en mémoire
- [x] **Lot 6 — Accueil et parcours** (2026-11-21) : page des visiteurs, parcours de bout en bout dans un navigateur
- [x] **Lot 7a — Données d'identification et notices** (2026-11-23)
- [x] **Lot 7b — Exploitation et documents internes** (2026-11-23) : sauvegarde et restauration, modèles de documents
- [x] **Audit final** (2026-12-21, [rapport](audits/2026-12-21.md)) : ses 34 constats sont corrigés par les lots A à F le
      2026-12-22
- [ ] Plus tard : inscription libre, indexation par les moteurs, envoi d'e-mails, lien vers le code source

### Version 1.0 : Remise à plat du socle

Ouverte le 2026-12-22. Décisions, vocabulaire commun et modèle : [`phases/version-1.md`](phases/version-1.md). Rupture
assumée : la 1.0 part d'une base vide.

- [x] **Lot 0 — Conception** (2026-12-22)
- [x] **Lot 1 — Socle** (2026-12-22) : libellés à plusieurs gabarits, rang suivant proposé, retrait d'un champ par un paquet
- [x] **Lot 2 — Commun et livres** (2026-12-23) : paquet `common` à la place de `people`, toujours un tome
- [x] **Lot 2b — Catalogue allégé** (2026-12-23) : types masqués par défaut (`x-unlisted`), critères d'avis facultatifs
- [x] **Lot 3 — Séries et vidéo** (2026-12-23) : saisons sous la série, autres ordres d'épisodes
- [x] **Lot 4 — Musique et jeux** (2026-12-23) : plusieurs supports par édition, extensions et remasters reliés à l'original
- [x] **Lot 5 — Ajout groupé** (2026-12-23) : plusieurs items ou plusieurs lots à la fois
- [x] **Lot 6 — Regroupement par parent** (2026-12-23) : progression de chaque groupe et ses manquants
- [x] **Lot 7 — Fusion de doublons** (2026-12-23), par un admin et après aperçu
- [x] **Lot 8 — Ergonomie** (2026-12-24) : « retour » ferme la fenêtre ouverte, aide des champs, sources externes au clavier
- [x] **Lot 8b — Réimpressions et versions** (2026-12-25) : listes d'ISBN, un collector et son tome pour une seule place
- [x] **Lot 8c — Langues** (2026-12-25) : plusieurs langues par édition, choisies par leur nom
- [x] **Lot 8d — Univers et séries dérivées** (2026-12-25) : l'œuvre de chaque édition se choisit à l'import
- [x] **Lot 8e — Collections d'éditeur** (2026-12-25) : Folio, Label 619… ont leur fiche
- [x] **Lot 9 — Nettoyage** (2026-12-26) : migrations réunies en une seule, documents de phases condensés, journal
      `docs/versions.md`, base d'avant la 1.0 refusée
- [ ] **Lot 10 — Audit et sortie** : `/audit tout`, correctifs, v1.0.0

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

**Dernière mise à jour** : 2026-12-26
