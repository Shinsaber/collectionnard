# Socle commun des domaines — Modèle de données

Les types d'item, de relation, de collection et d'avis vivent dans des **paquets de domaine**, des fichiers JSON
embarqués dans le serveur ([`packages/`](../../server/internal/domains/packages/)). Ce document décrit ce qui sert à
tous : la forme d'un domaine, le vocabulaire partagé, et les paquets `common` et `collections`. À lire avant le document
d'un domaine.

| Paquet | Contenu | Document |
| --- | --- | --- |
| `common` | Univers, sagas, personnes, sociétés, collections d'éditeur | celui-ci |
| `collections` | Possession, visionnage, liste d'envies | celui-ci |
| `books` | BD, mangas, romans | [livres.md](livres.md) |
| `tv` | Séries, saisons, épisodes | [series.md](series.md) |
| `video` | Films et éditions vidéo | [video.md](video.md) |
| `music` | Albums, éditions, pistes | [musique.md](musique.md) |
| `games` | Jeux vidéo, éditions, plateformes | [jeux-video.md](jeux-video.md) |

Le JSON du paquet fait foi. Ces documents expliquent le modèle ; ils ne répètent pas chaque contrainte.

## Les paquets et leurs dépendances

Une flèche se lit « requiert » : installer un paquet installe d'abord ceux qu'il requiert.

```mermaid
flowchart BT
    common["common"]
    collections["collections"]
    books["books"] --> common
    video["video"] --> common
    music["music"] --> common
    games["games"] --> common
    tv["tv"] --> video
```

Une relation du paquet `common` cite des types d'autres paquets (un univers contient des films). Si un paquet manque,
ses types sont laissés de côté, puis la relation est complétée quand il s'installe. Une relation dont tous les types
d'un bout manquent attend de même. Une seule relation d'un autre paquet fait pareil : `released_as`, du paquet `video`,
cite aussi `Series` de `tv`, que `video` ne requiert pas (c'est `tv` qui requiert `video`).

## La forme d'un domaine

Tous les domaines suivent le même dessin. L'**œuvre** existe une fois. L'**objet** est ce qu'on achète et qu'on met en
collection. La **partie** est contenue dans l'objet, et souvent atteinte par un second chemin.

```mermaid
flowchart LR
    oeuvre["Œuvre"]
    objet["Édition"]
    partie["Partie"]
    gens["Personnes et sociétés"]
    oeuvre -->|"publiée en"| objet
    objet -->|"contient, avec un rang"| partie
    oeuvre -->|"credited, published_by"| gens
    objet -->|"credited, published_by"| gens
```

| Domaine | Œuvre | Relation | Édition | Relation | Partie | Mis en collection |
| --- | --- | --- | --- | --- | --- | --- |
| Livres | `Manga`, `Comic`, `Novel` | `published_as` | `Edition` | `contains_volume` | `Volume` | le **tome** |
| Films | `Film` | `released_as` | `VideoRelease` | — | — | l'édition vidéo |
| Séries | `Series` | `released_as` | `VideoRelease` | `includes_episode` | `Episode` | l'édition vidéo |
| Musique | `Album` | `issued_as` | `Release` | `contains_track` | `Track` | l'édition musicale |
| Jeux vidéo | `Game` | `game_released_as` | `GameRelease` | — | — | l'édition de jeu |

Le livre fait exception : l'édition y décrit une publication entière (« Dragon Ball, édition française »), et c'est le
tome qu'on tient en main. Un roman en un volume a donc une édition et un seul tome.

La colonne « Mis en collection » est l'usage courant. Rien ne l'impose : une collection accepte tout type d'item, sauf
limite posée sur son type ou sur elle-même.

## Paquet `common`

```mermaid
flowchart LR
    universe["Univers"]
    saga["Saga"]
    work["Œuvre : manga, BD, roman, film, série, jeu"]
    album["Album"]
    person["Personne ou artiste"]
    company["Société"]
    pubcol["Collection d'éditeur"]
    object["Tome ou édition vidéo"]

    universe -->|"contains_saga"| saga
    universe -->|"contains_work"| work
    saga -->|"contains_work"| work
    work -->|"adapted_as"| work
    album -->|"soundtrack_of"| work
    work -->|"credited"| person
    pubcol -->|"contains_publication"| object
    pubcol -->|"published_by"| company
```

### ItemTypes

En gras, les attributs requis.

| Type | UUID | Attributs propres | Avis |
| --- | --- | --- | --- |
| `Universe` (Univers) | `b…0010` | **`title`**, `description` | non |
| `Saga` | `b…0011` | **`title`**, `description` | `SagaReview` |
| `Person` (Personne) | `b…0016` | **`last_name`**, `first_name`, `native_name`, `nationality`, `birth_date`, `biography` | non |
| `Publisher` (Société) | `b…0017` | **`name`**, `country`, `website`, `description` : éditeur, studio, constructeur | non |
| `PublisherCollection` (Collection d'éditeur) | `b…0019` | **`name`**, `website`, `description` : Folio, la Pléiade, Label 619 | non |

Personnes, sociétés et collections d'éditeur sont masquées par défaut dans la liste du catalogue (`x-unlisted`).

### RelationTypes

| Nom | UUID | Source → Cible | Attributs du lien |
| --- | --- | --- | --- |
| `contains_saga` | `c…0010` | Univers → Saga | `order` (rang) |
| `contains_work` | `c…0011` | Univers, Saga → Manga, BD, Roman, Film, Série, Jeu | `order` (rang) ; complétude |
| `contains_publication` | `c…0018` | Collection d'éditeur → Tome, Édition vidéo | `order` (numéro imprimé, facultatif) ; complétude |
| `credited` | `c…0030` | Manga, BD, Roman, Édition, Tome, Film, Série, Album, Piste, Jeu → Personne, Artiste | **`roles`**, `character`, `order` (rang) |
| `published_by` | `c…0031` | Édition, Édition vidéo, Collection d'éditeur, Jeu, Édition de jeu, Plateforme → Société | **`roles`** : `publisher`, `distributor`, `developer`, `manufacturer` |
| `adapted_as` | `c…0016` | Une œuvre → une autre (les six types) | `adaptation_type` : `anime`, `live_action`, `ova` |
| `soundtrack_of` | `c…0017` | Album → Film, Série, Jeu | — |

- **`roles` est un tableau** : une personne cumule plusieurs rôles sur une même relation, car deux items ne sont liés
  qu'une fois par un même type de relation.
- **Rôles de `credited`**, tous domaines réunis : `author`, `writer`, `artist`, `inker`, `colorist`, `letterer`,
  `cover_artist`, `illustrator`, `translator`, `preface`, `creator`, `director`, `actor`, `composer`, `lyricist`,
  `cinematographer`, `film_editor`, `producer`.
- **L'univers réunit des œuvres distinctes** : une série dérivée y rejoint la série principale. La saga ordonne une
  suite d'œuvres (un cycle, une trilogie).
- **Le rang est toujours sur le lien** (`x-sort`), jamais sur l'item : une saga peut être la deuxième d'un univers et la
  première d'un autre.

## Paquet `collections`

Un CollectionType décrit le lien entre un membre et un item.

| Type | UUID | Attributs du lot | Ouvre |
| --- | --- | --- | --- |
| `Ownership` (Possession) | `d…0001` | `condition`, `printing` (tirage de cet exemplaire), `purchase_price` et `estimated_value` (unitaires, privés), `acquisition_date`, `photos` | les prêts (`x-lendable`) |
| `Watching` (Visionnage) | `d…0002` | `watched_at`, `progress` (0 à 100) | — |
| `Wishlist` (Liste d'envies) | `d…0003` | `priority` (1 à 5), `max_budget` (privé) | les cadeaux réservés (`x-reservable`) |

La note et le texte d'un avis ne sont pas ici : ils vont sur `Review`, un par membre et par item.

## Types d'avis

Un ReviewType décrit les critères notés de 0 à 10. Il vit dans le paquet du domaine qu'il sert.

| Type | Paquet | Critères | Porte sur | Édition précisée |
| --- | --- | --- | --- | --- |
| `SagaReview` | `common` | `story`, `coherence` | Saga | — |
| `ComicReview` | `books` | `story`, `art` | Manga, BD, Tome | « Lu dans » |
| `NovelReview` | `books` | `story`, `style` | Roman | « Lu dans » |
| `SeriesReview` | `tv` | `story`, `acting`, `directing` | Série, Saison, Épisode | « Vu dans » |
| `FilmReview` | `video` | `story`, `acting`, `directing` | Film | « Vu dans » |
| `AlbumReview` | `music` | `composition`, `production` | Album | « Écouté sur » |
| `TrackReview` | `music` | aucun : note globale seule | Piste | — |
| `GameReview` | `games` | `story`, `gameplay`, `graphics`, `sound` | Jeu | « Joué sur » |

Un type d'item absent de ce tableau n'ouvre pas les avis. Les critères sont tous facultatifs : le tome d'un roman laisse
« Dessin » vide.

## Vocabulaire commun

Une notion porte la même clé et la même forme dans tous les paquets. La garde G17
([`vocabulary_test.go`](../../server/internal/domains/vocabulary_test.go)) le vérifie.

| Notion | Clé | Forme |
| --- | --- | --- |
| Titre d'une œuvre ou d'un objet | `title` | texte par langue (`i18n-text`) |
| Nom d'une société, d'un artiste, d'un diffuseur, d'une plateforme | `name` | texte |
| Texte de présentation | `description` | texte par langue |
| Code-barres d'un objet | `barcode` | liste de textes, `x-identifier` |
| ISBN d'un livre | `isbn` | liste de textes, `x-identifier` |
| Sortie d'un objet | `release_date`, `release_year` | date ; entier, quand la source ne donne que l'année |
| Année d'une œuvre unique | `release_year` | entier |
| Début et fin d'une œuvre qui dure | `start_year`, `end_year` | entiers |
| Langue | `original_language`, `languages`, `audio_languages`… | code ISO 639, `x-widget: language` |
| Pays | `country`, `countries`, `nationality` | code ISO 3166-1 |
| Genres | `genres` | liste d'enum propre au domaine |
| État de parution | `status` | `ongoing`, `completed`, `on_hold`, `cancelled` ; une édition ajoute `out_of_print` |
| Texte de l'éditeur, au dos de l'objet | `back_cover` | texte par langue, `x-third-party` : hors de la licence du catalogue |

`barcode` et `isbn` sont des listes, car une réimpression du même objet reçoit souvent un nouveau code. L'état
commercial d'un disque n'est pas un état de parution : il a sa propre clé, `release_status`.

### Attributs présents partout

| Attribut | Rôle |
| --- | --- |
| `external_ids` | Identifiants chez les sources (`wikidata`, `bnf_ark`, `musicbrainz`, `imdb`, `tvmaze`). C'est la clé de rapprochement des imports |
| `sources` | Provenance : `[{source, retrieved_at}]`. La BnF et TVmaze demandent d'être citées |
| `links` | Liens cliquables de la fiche ; un import y ajoute ses fiches d'origine |
| `images` | Galerie par catégorie, chacune à son ratio. Absente de l'ordre d'épisodes, de l'épisode, de la piste et du label |

`EpisodeOrder` n'a pas d'`external_ids` : aucune source n'en décrit.

## Modifier un paquet

1. Changer le JSON et incrémenter `package_version`. La mise à jour fusionne avec les types installés et garde les
   modifications locales.
2. Pour retirer un champ, le déclarer dans `removals` : `{type, property, since}`. Les propositions non décidées le
   perdent aussi.
3. Prendre un UUID dans une plage libre : `b…` item, `c…` relation, `d…` collection, `f1…` avis. Ne jamais renuméroter.
4. Lancer les tests de `server/internal/domains` : ils vérifient les libellés fr et en, l'ordre des champs, le
   vocabulaire et l'absence de nom de type dans le socle.
5. Mettre à jour le document du domaine et le seed de démonstration.

Le skill `/modele-vers-seed` part d'un document de modèle pour produire un paquet et son seed.
