# Livres : BD, manga, romans — Modèle de données

Paquet **`books`** ([`books.json`](../../server/internal/domains/packages/books.json)), au-dessus de
[`common`](commun.md). Connecteurs `bd-manga` et `novels` : Wikidata pour l'œuvre, BnF pour les éditions et les tomes.
Données de démonstration : [`db/seed_bd_manga.sql`](../../db/seed_bd_manga.sql) (Dragon Ball, Astérix, L'Étranger, Les
Misérables).

## Graphe

```mermaid
flowchart LR
    universe["Univers"]
    saga["Saga"]
    work["Manga, BD ou roman"]
    adapted["Autre œuvre : film, série, jeu…"]
    edition["Édition"]
    volume["Tome"]
    person["Personne"]
    company["Société"]
    pubcol["Collection d'éditeur"]

    universe -->|"contains_saga"| saga
    universe -->|"contains_work"| work
    saga -->|"contains_work"| work
    work -->|"adapted_as"| adapted
    work -->|"credited"| person
    work -->|"published_as"| edition
    edition -->|"credited, traducteur…"| person
    edition -->|"published_by"| company
    edition -->|"contains_volume"| volume
    volume -->|"credited, couverture"| person
    pubcol -->|"contains_publication"| volume
    pubcol -->|"published_by"| company
```

### Exemple : Dragon Ball

```mermaid
flowchart LR
    u["Dragon Ball, univers"]
    s1["Saga de l'Enfance"]
    s2["Dragon Ball Super, saga"]
    m1["Dragon Ball, manga"]
    m2["Dragon Ball Super, manga"]
    anime["Dragon Ball, série"]
    ed["Édition française de 1993"]
    t1["1. Sangoku"]
    t2["2. Kamehameha"]
    glenat["Glénat"]
    toriyama["Akira Toriyama"]
    toyotaro["Toyotarō"]

    u -->|"order 1"| s1
    u -->|"order 2"| s2
    s1 -->|"contains_work"| m1
    s2 -->|"contains_work"| m2
    m1 -->|"credited, author"| toriyama
    m2 -->|"credited, writer"| toriyama
    m2 -->|"credited, artist"| toyotaro
    m1 -->|"adapted_as, anime"| anime
    m1 -->|"published_as"| ed
    ed -->|"published_by, publisher"| glenat
    ed -->|"order 1"| t1
    ed -->|"order 2"| t2
```

La même personne relie les deux mangas. C'est le tome qu'on met en collection.

## Décisions de conception

- **On possède toujours un tome.** L'édition décrit une publication (langue, format). L'ISBN, le prix, les pages et la
  date sont ceux du livre qu'on tient, donc du tome. Un roman en un volume a une édition d'**un seul tome**. L'ajout
  groupé, le scanner et le regroupement n'ont ainsi qu'un type à connaître.
- **Manga et BD sont deux types**, aux champs alignés : seuls `demographic` et les valeurs de `sub_type` diffèrent.
- **Une autre histoire est une autre œuvre.** Une série dérivée (*Freaks' Squeele : Rouge*) est une BD à part, pas une
  édition de la série principale ; un univers les réunit.
- **Le rang est sur le lien.** `Volume.number` s'affiche (« 12. Titre »), `contains_volume.order` trie. Corriger l'un ne
  corrige pas l'autre : l'aide du champ le dit.
- **Un tome porte un numéro ou un titre.** Une intégrale n'a pas de numéro, un tome de manga n'a souvent pas de titre.
  Le libellé prend le premier gabarit complet : « 12. Titre », « Titre », « #12 », suivi de la variante s'il y en a une
  (« 1. Romance Dawn · Collector »).
- **Une collection d'éditeur est une fiche** (Folio, la Pléiade, Label 619). Le numéro y est facultatif, sur le lien, et
  un tome peut être dans plusieurs collections. Une gamme comme « Shonen » n'en est pas une : c'est la catégorie du
  manga.

### Réimpression, collector ou autre édition ?

```mermaid
flowchart TD
    q1{"Même histoire ?"}
    q2{"Même publication : même éditeur, format et langue ?"}
    q3{"Une version particulière ? Collector, tirage limité, autre couverture"}
    work["Une autre œuvre, réunie par un univers"]
    edition["Une autre édition, avec ses propres tomes"]
    variant["Un autre tome, au même rang, avec sa variante"]
    isbn["Le même tome : son ISBN s'ajoute à la liste"]
    q1 -->|"non"| work
    q1 -->|"oui"| q2
    q2 -->|"non"| edition
    q2 -->|"oui"| q3
    q3 -->|"oui"| variant
    q3 -->|"non, simple réimpression"| isbn
```

- Le tome et son collector occupent **une seule place** : l'un ou l'autre la remplit dans « 30 tomes sur 42 ».
- **Une édition par langue publiée.** Une traduction est une autre édition de la même œuvre. Un livre bilingue est une
  seule édition à plusieurs langues.
- Le tirage de **mon exemplaire** se note dans la collection (`printing`), pas sur le tome.

## ItemTypes

En gras, les attributs requis. Les attributs présents partout sont décrits dans [commun.md](commun.md).

### Œuvres : `Manga` (`b…0012`), `Comic` (BD, `b…0013`), `Novel` (Roman, `b…0018`)

| Attribut | Types | Description |
| --- | --- | --- |
| **`title`** | tous | Titre par langue |
| `original_title`, `original_language` | tous | Titre en version originale ; code ISO 639 |
| `description` | tous | Écrite à la main, ou description Wikidata (CC0) |
| `genres` | tous | Une liste pour la BD et le manga, une autre pour les romans |
| `sub_type` | Manga | `manga`, `manhwa`, `manhua`, `webtoon` |
| `sub_type` | BD | `franco_belge`, `comic`, `graphic_novel`, `strip` |
| `demographic` | Manga | `shonen`, `shojo`, `seinen`, `josei`, `kodomo` |
| `status` | Manga, BD | `ongoing`, `completed`, `on_hold`, `cancelled` |
| `start_year`, `end_year` | Manga, BD | Une œuvre qui dure |
| `original_volume_count` | Manga, BD | Nombre de tomes en version originale |
| `form` | Roman | `novel`, `novella`, `short_stories`, `essay`, `play`, `poetry` |
| `release_year` | Roman | Année de première publication |

### Édition : `Edition` (`b…0014`)

| Attribut | Description |
| --- | --- |
| **`title`** | Titre par langue |
| **`languages`** | Une langue ou plusieurs. Elles sont dans le libellé : « Dune · Anglais » |
| `format` | `tankobon`, `large_format`, `pocket`, `hardcover`, `paperback`, `perfect`, `deluxe`, `collector`, `omnibus`, `album` |
| `status` | Les états d'une œuvre, plus `out_of_print` |
| `volume_count`, `start_year`, `end_year` | Taille et dates de la publication |

### Tome : `Volume` (`b…0015`)

| Attribut | Type | Description |
| --- | --- | --- |
| `number` | nombre | Numéro imprimé, décimal permis (10,5) ; **numéro ou titre requis** |
| `title` | texte par langue | Titre du tome ; pour un roman, celui du roman |
| `subtitle` | texte | Sous-titre |
| `variant` | choix | `collector`, `limited_edition`, `alternate_cover`, `other` ; vide pour la version courante |
| `variant_details` | texte | Ce qui distingue la version : « couverture de Boichi » |
| `isbn` | liste, `x-identifier` | ISBN-13, chiffres seuls ; un par réimpression, le premier est le principal |
| `release_date`, `release_year` | date ; entier | La BnF ne donne que l'année |
| `page_count`, `retail_price` | entier ; nombre | Prix catalogue en euros |
| `back_cover` | texte par langue, `x-third-party` | Quatrième de couverture : texte de l'éditeur, hors de la licence du catalogue |

## RelationTypes

| Nom | UUID | Source → Cible | Attributs du lien |
| --- | --- | --- | --- |
| `published_as` | `c…0013` | Manga, BD, Roman → Édition | — |
| `contains_volume` | `c…0015` | Édition → Tome | `order` (rang, décimal permis) ; complétude |

Les autres relations du graphe viennent de [`common`](commun.md#relationtypes). Rôles de `credited` employés par les
livres : `author`, `writer`, `artist`, `inker`, `colorist`, `letterer`, `cover_artist`, `illustrator`, `translator`,
`preface`.

## Sources de référence

Deux bases ouvertes, à licence compatible avec la reprise des données dans le catalogue. Licences, accès et sources
écartées : [sources-externes.md](../sources-externes.md).

| Niveau du graphe | Source | Licence |
| --- | --- | --- |
| Univers, œuvre, personne, société | **Wikidata** | CC0, aucune obligation |
| Édition, tome, éditeur (par son nom) ; œuvre et personne, quand Wikidata ne les a pas | **BnF** | Licence Ouverte : citer la source et la date |

- Chaque item garde de quoi retrouver sa fiche d'origine (`external_ids`) et sa provenance (`sources`).
- Les identifiants d'autres bases (MangaUpdates, MyAnimeList, AniList, Comic Vine) ne sont pas stockés : ils se
  retrouvent par le QID Wikidata.
- Ni les textes de Wikipédia (CC BY-SA) ni les images ne sont repris.

### Correspondance des champs

**Manga et BD ← Wikidata**

| Attribut ou relation | Wikidata |
| --- | --- |
| `title` | Libellés fr et en |
| `original_title` | `P1476` titre, s'il n'est ni en français ni en anglais ; sinon `P1559`, puis le libellé dans la langue du pays |
| `start_year` | `P580` début, puis `P571` création, puis `P577` publication |
| `end_year`, `status` | `P582` fin ; l'œuvre est alors « terminée » |
| `original_volume_count` | `P2635` nombre de parties, compté en tomes (`Q1238720`) |
| `sub_type` | `P31` classe, à défaut `P495` pays |
| `demographic` | `P2360` public visé |
| `genres` | `P136` genre, pour ce que notre liste connaît |
| `original_language` | `P407` langue de l'œuvre ; à défaut, celle du pays (`P495`), puis celle de `sub_type` |
| `credited` | `P50` auteur → `author`, `P58` scénariste → `writer`, `P110` illustrateur → `artist` |
| `contains_work` depuis un univers | `P8345` franchise, la première |
| `external_ids.bnf_ark` | `P268` identifiant BnF |

**Personne ← Wikidata** : `last_name` `P734`, `first_name` `P735`, `native_name` `P1559`, `nationality` `P27`,
`birth_date` `P569` (date complète seulement), `biography` description, `external_ids` : `P268` BnF et `P434`
MusicBrainz.

**Roman ← Wikidata** : classes œuvre littéraire et roman ; `P50` auteur, `P577` date (à défaut `P571`), `P407` langue,
`P136` genre, `P7937` forme, `P179` partie de la série (→ Saga, rang `P1545`), `P8345` puis `P1434` (→ Univers).

**Édition et tome ← BnF** : un tome est une notice bibliographique ; une édition est l'ensemble multivolume ou la
collection éditoriale qui regroupe ces notices. Zones lues : ISBN et reliure (010), titre et numéro (200), année (100),
langues (101), mention d'édition (205), éditeur (210 / 214), pages, prix, collection d'éditeur (410), contributeurs (700
à 702, `$4`). Traducteur (730), illustrateur (440) et préfacier (080) ne sont repris que pour les romans.

## Import

Page « Sources externes », sortes de collection « BD / manga » (`/external/bd-manga/*`) et « Romans »
(`/external/novels/*`). Le parcours commun est décrit dans [sources-externes.md](../sources-externes.md) ; voici ce qui
est propre aux livres.

### BD et manga (connecteur `bd-manga`)

- **Recherche** : l'œuvre par titre sur Wikidata ; les éditions par titre à la BnF, ou par l'ISBN d'un tome.
- **Aperçu** : l'œuvre, son univers et ses auteurs ; pour chaque édition, ses éditeurs et ses tomes.
- **L'œuvre de chaque édition** est proposée et se change. Dans l'ordre : celle que l'édition a déjà au catalogue ;
  l'œuvre choisie, quand les titres concordent ; sinon une nouvelle œuvre au titre de l'édition. Les mots d'édition
  (« perfect », « intégrale »…) ne comptent pas dans la comparaison.
- **L'année de début d'une œuvre créée depuis la BnF reste vide**, comme pour un roman : la notice date l'édition.
  Glénat 1993 pour *Dragon Ball*, paru en 1984. L'édition, elle, garde son année.
- **L'univers** est proposé quand Wikidata en donne un, ou dès que l'aperçu compte plusieurs œuvres. Il se change ou se
  retire.
- **Rapprochement** : QID, ARK, ISBN pour un tome, nom pour un éditeur, titre pour une œuvre tirée d'une notice BnF. Une
  personne se cherche aussi parmi les artistes, par identifiant.

Ce que les données réelles ont appris :

- **Deux notices au même numéro.** Même titre : une réimpression, son ISBN rejoint le tome le plus ancien. Mention
  « collector », « limitée » ou « couverture alternative » : une version à part, décochée. Autre titre (un coffret) :
  décoché, marqué « même numéro ».
- **Les albums anciens d'une collection éditoriale** (« Une aventure d'Astérix le Gaulois ») n'ont souvent pas de numéro :
  ils sont proposés décochés, à compléter dans l'aperçu.
- **Une notice sans tome mais avec un ISBN** (album hors série) donne l'édition et son seul tome.
- **Collection d'éditeur** : proposée quand la notice renvoie à la sienne (zone 410). La mention 225, souvent le nom de
  la série, ne compte pas. Un livre seul y entre avec ou sans numéro. Les tomes d'une série n'y entrent que s'ils y ont
  un numéro à eux : relier cent tomes à un label sans numéro n'apprend rien.
- **Prix** : seuls les prix en euros sont repris.
- **Non repris** : sagas, adaptations, traducteurs, format et statut des éditions, images.
- **La BnF ne dit pas quelles séries sont dérivées**, et un même titre peut cacher un roman : l'aperçu se relit.

### Romans (connecteur `novels`)

- **Recherche** : le roman sur Wikidata, puis **ses éditions** par sa notice d'œuvre BnF (150 notices au plus ; sans
  notice d'œuvre, recherche par titre). Les françaises viennent d'abord,
  les traductions derrière un interrupteur. Recherche aussi par titre ou ISBN.
- **Aperçu** : le roman, son cycle (saga), son univers et ses auteurs ; pour chaque édition, ses tomes, éditeurs,
  traducteurs, illustrateurs et préfaciers.
- **Une notice sans tomes** donne l'édition et son seul tome, qui porte le titre, l'ISBN, les pages, le prix et l'année.
  Les deux gardent le même ARK.
- **L'œuvre de chaque édition** se lit dans la notice d'œuvre, puis l'auteur (par identifiant, car les translittérations
  diffèrent), puis le titre. Un livre d'un autre auteur est une autre œuvre : *Métro Paris 2033*, dans l'univers de
  *Métro 2033*.
- **L'année d'un roman créé depuis la BnF reste vide** : la notice date l'édition, pas la première publication. Folio
  2013 pour *L'Étranger*, paru en 1942.
- **Un arc narratif rassemblé reste un roman** : *Métro Paris 2033* est un roman en trois tomes, comme la BnF le décrit,
  et non une saga de trois romans.
