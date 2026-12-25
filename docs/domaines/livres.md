# Collections livres (BD, manga, romans) — Modèle de données

Paquet de domaine **`books`** ([`books.json`](../../server/internal/domains/packages/books.json)), au-dessus du paquet
commun **`common`** ([`common.json`](../../server/internal/domains/packages/common.json)). Modèle remis à plat pour la
version 1.0 ([`docs/phases/version-1.md`](../phases/version-1.md), lot 2, 2026-12-23). Données de démonstration :
[`db/seed_bd_manga.sql`](../../db/seed_bd_manga.sql).

## Décisions de conception

- **On possède toujours un Tome.** Une Édition décrit une publication (langue, format) ; l'ISBN, le
  prix, les pages et la date sont ceux du livre qu'on tient, donc du Tome. Un roman en un volume a une édition d'**un seul
  tome**. Ajout groupé, scanner et regroupement n'ont ainsi qu'un type à connaître.
- **Manga et BD restent deux types**, aux champs alignés : seuls `demographic` et les valeurs de `sub_type` diffèrent.
- **Univers et Saga sont communs** à tous les domaines, et facultatifs : une franchise réunit livres, films, séries et jeux.
- **Une relation par notion** : `credited` vers les personnes, `published_by` vers les sociétés. `roles` est un tableau :
  une personne cumule plusieurs rôles sur une même relation (unicité `(type, source, cible)` d'`item_relations`).
- **Le rang est sur le lien.** `Volume.number` s'affiche (« 12. Titre »), `contains_volume.order` trie. Corriger l'un ne
  corrige pas l'autre : l'aide du champ le dit.
- **Une réimpression n'est pas un autre tome** : son ISBN s'ajoute à celui du tome. Un **collector** a sa propre fiche, au même
  rang de la même édition : les deux occupent une seule place, que l'un ou l'autre remplit. Une autre publication (perfect,
  poche, intégrale) est une autre Édition.
- **Une édition par langue** : une traduction publiée à part est une autre Édition de la même œuvre ; un livre bilingue est
  une seule Édition à plusieurs langues. La langue est dans le libellé de l'édition (« Dune · Anglais »).
- **Une collection d'éditeur est une fiche** (`PublisherCollection` : Folio, la Pléiade, Label 619), qui contient des tomes ; le
  numéro est sur le lien, facultatif, et un tome peut être dans plusieurs collections. Une gamme comme « Shonen » n'en est
  pas une : c'est la catégorie du manga (`demographic`).
- **Une autre histoire est une autre œuvre** : une série dérivée (*Freaks' Squeele : Rouge*) est une BD à part, pas une édition de
  la série principale ; un Univers les réunit. L'import propose l'œuvre de chaque édition et l'univers, à corriger au besoin.
- **Un tome porte un numéro ou un titre** (`anyOf` à la racine de son schéma) : une intégrale n'a pas de numéro, un tome de
  manga n'a souvent pas de titre. Libellés dans l'ordre : `{number}. {title}`, `{title}`, `#{number}`,
  chacun suivi de la variante quand il y en a une (« 1. Romance Dawn · Collector »).
- **CollectionType « Lecture »** (tome en cours, progression) : piste, non planifiée ; Possession, Wishlist et Visionnage
  suffisent aujourd'hui.

---

## Graphe

```
Univers ── contains_saga {order} ──▶ Saga
Univers / Saga ── contains_work {order} ──▶ Manga / BD / Roman (et Film, Série, Jeu)

Manga / BD / Roman
├── credited {roles} ──▶ Personne
├── adapted_as {adaptation_type} ──▶ Manga / BD / Roman / Film / Série / Jeu
└── published_as ──▶ Édition
                     ├── published_by {roles} ──▶ Société
                     ├── credited {roles: translator…} ──▶ Personne
                     └── contains_volume {order} ──▶ Tome ── credited {roles: cover_artist} ──▶ Personne

Collection d'éditeur ── contains_publication {order} ──▶ Tome (et Édition vidéo)
└── published_by {roles} ──▶ Société
```

---

## ItemTypes

Tous portent aussi `images` (galerie), `links`, `external_ids` et `sources`. Le paquet fait foi pour les contraintes.

### Paquet `common`

| Type | Attributs (requis en gras) |
| --- | --- |
| `Universe` (Univers) | **`title`**, `description` |
| `Saga` | **`title`**, `description` ; avis « Avis de saga » (histoire, cohérence). Son rang dépend de l'univers : il est sur `contains_saga` |
| `Person` (Personne) | **`last_name`**, `first_name`, `native_name`, `nationality` (ISO 3166-1), `birth_date`, `biography` ; jamais d'avis |
| `Publisher` (Société) | **`name`**, `country` (ISO 3166-1), `website`, `description` : éditeur, studio, constructeur |
| `PublisherCollection` (Collection d'éditeur) | **`name`**, `website`, `description` ; masquée par défaut dans le catalogue, sans avis |

### Œuvres : `Manga`, `Comic` (BD), `Novel` (Roman)

| Attribut | Types | Description |
| --- | --- | --- |
| **`title`** | tous | Titre par langue |
| `original_title`, `original_language` | tous | Titre en VO ; code ISO 639 |
| `description` | tous | Écrite à la main, ou description Wikidata (CC0) |
| `genres` | tous | Liste propre à la BD et au manga, une autre aux romans |
| `sub_type` | Manga | `manga`, `manhwa`, `manhua`, `webtoon` |
| `sub_type` | BD | `franco_belge`, `comic`, `graphic_novel`, `strip` |
| `demographic` | Manga | `shonen`, `shojo`, `seinen`, `josei`, `kodomo` |
| `status` | Manga, BD | `ongoing`, `completed`, `on_hold`, `cancelled` |
| `start_year`, `end_year` | Manga, BD | Une œuvre qui dure |
| `original_volume_count` | Manga, BD | Nombre de tomes en VO |
| `form` | Roman | `novel`, `novella`, `short_stories`, `essay`, `play`, `poetry` |
| `release_year` | Roman | Année de première publication |

### Édition (`Edition`)

**`title`**, **`languages`** (une ou plusieurs, ISO 639), `format` (`tankobon`, `large_format`, `pocket`, `hardcover`, `paperback`,
`perfect`, `deluxe`, `collector`, `omnibus`, `album`), `status` (les états d'une
œuvre, plus `out_of_print`), `volume_count`, `start_year`, `end_year`.

### Tome (`Volume`)

| Attribut | Type | Description |
| --- | --- | --- |
| `number` | nombre | Numéro imprimé, décimal permis (10,5) ; **numéro ou titre requis** |
| `title` | i18n-text | Titre du tome ; pour un roman, celui du roman |
| `subtitle` | texte | Sous-titre |
| `variant` | enum | `collector`, `limited_edition`, `alternate_cover`, `other` ; vide pour la version courante |
| `variant_details` | texte | Ce qui distingue la version : « couverture de Boichi », « exclusivité Fnac » |
| `isbn` | liste de textes, `x-identifier` | ISBN-13, chiffres seuls ; un par réimpression, le premier est le principal |
| `release_date`, `release_year` | date ; entier | La BnF ne donne que l'année |
| `page_count`, `retail_price` | entier ; nombre | Prix catalogue en euros |
| `back_cover` | i18n-text, `x-third-party` | Quatrième de couverture : texte de l'éditeur, hors de la licence du catalogue (lot M6) |

---

## RelationTypes

| Nom | Paquet | Source → Cible | Attributs du lien |
| --- | --- | --- | --- |
| `contains_saga` | `common` | Univers → Saga | `order` |
| `contains_work` | `common` | Univers, Saga → Manga, BD, Roman, Film, Série, Jeu | `order` ; `x-completeness` |
| `credited` | `common` | Manga, BD, Roman, Édition, Tome, Film, Série → Personne | **`roles`**, `character`, `order` |
| `published_by` | `common` | Édition, Édition vidéo, Collection d'éditeur, Jeu, Édition de jeu, Plateforme → Société | **`roles`** : `publisher`, `distributor`, `developer`, `manufacturer` |
| `adapted_as` | `common` | Une œuvre → une autre (les six types) | `adaptation_type` : `anime`, `live_action`, `ova` |
| `published_as` | `books` | Manga, BD, Roman → Édition | — |
| `contains_publication` | `common` | Collection d'éditeur → Tome, Édition vidéo | `order` (numéro imprimé, facultatif) ; `x-completeness` |
| `contains_volume` | `books` | Édition → Tome | `order` (décimal) ; `x-completeness` |

Rôles de `credited` employés par les livres : `author`, `writer`, `artist`, `inker`, `colorist`, `letterer`,
`cover_artist`, `illustrator`, `translator`, `preface`. Une relation dont tous les types d'un bout manquent (paquet non
installé) est laissée de côté, puis complétée à l'installation du paquet qui les apporte.

---

## Sources de référence : Wikidata et BnF

Décision (2026-10-11) : le domaine s'appuie sur deux bases ouvertes, à licence compatible avec la reprise des
données dans le catalogue. Le détail des licences, des accès et des sources écartées ou gardées pour plus
tard (GCD, Open Library, AniList…) est dans [`docs/sources-externes.md`](../sources-externes.md).

| Niveau du graphe                                   | Source       | Licence                                         |
| -------------------------------------------------- | ------------ | ----------------------------------------------- |
| Univers, Manga, BD, Personne, Maison d'édition     | **Wikidata** | CC0 (aucune obligation)                         |
| Édition, Tome (+ autorités Personne / Éditeur)     | **BnF**      | Licence Ouverte : citer la source et la date    |

Le schéma reste **le nôtre** : on ne calque pas le modèle d'une source. Chaque item garde simplement de quoi
retrouver sa fiche d'origine : c'est la clé de rapprochement du connecteur (Phase 3, ci-dessous).

### Attributs communs (tous les ItemTypes du domaine)

| Attribut       | Type   | Description                                                                                       |
| -------------- | ------ | ------------------------------------------------------------------------------------------------- |
| `external_ids` | object | `{ "wikidata": "Q…", "bnf_ark": "ark:/12148/…" }` — chaque clé optionnelle, `additionalProperties: false` |
| `sources`      | array  | Provenance : `[{ "source": "bnf", "retrieved_at": "2026-10-11" }]` (`source` : enum `wikidata`, `bnf`, `manual`) — obligatoire pour la BnF (attribution) |

- Motifs de validation : `wikidata` → `^Q[1-9][0-9]*$` ; `bnf_ark` → `^ark:/12148/[a-z0-9]+$`.
- Les identifiants d'autres bases (MangaUpdates `P11149`, MyAnimeList `P4087`, AniList `P8731`, Comic Vine
  `P5905`) ne sont **pas** stockés : ils se retrouvent à la demande via le QID Wikidata.
- `isbn` est un attribut propre du Tome (identifiant métier `x-identifier` ; lu au scanner depuis la Phase 5, lot M2).
- Ni les textes Wikipédia (CC BY-SA) ni les images (licences propres, couvertures protégées) ne sont repris :
  `description` / `biography` sont écrites à la main ou reprises des **descriptions** Wikidata (CC0) ; les
  images restent des uploads.

### Correspondance des champs

**Manga / BD ← Wikidata** (classes : `Q21198342` série de manga, `Q14406742` série de bande dessinée,
`Q725377` roman graphique)

| Attribut / relation             | Wikidata                                                                    |
| ------------------------------- | --------------------------------------------------------------------------- |
| `title` (i18n)                  | libellés fr / en (ou `P1476` titre)                                         |
| `original_title`                | `P1559` nom dans la langue d'origine, ou libellé ja                         |
| `start_year` / `end_year`       | `P571` création ou `P577` date de publication / `P582` date de fin           |
| `original_volume_count`         | `P2635` nombre de parties                                                   |
| `demographic`, `genres`         | `P136` genre, ce que notre liste connaît (table `comicGenres`)              |
| `original_language`             | `P407` langue de l'œuvre ; à défaut, celle du genre (manga, manhwa, manhua) |
| pays                            | `P495` pays d'origine                                                       |
| `credited {roles}`              | `P50` auteur → `author`, `P58` scénariste → `writer`, `P110` illustrateur → `artist` |
| `contains_work` (Univers)       | `P8345` franchise médiatique (`Q196600`)                                    |
| `adapted_as`                    | `P4969` œuvre dérivée / `P144` basé sur                                     |
| éditeur d'origine               | `P123` éditeur                                                              |
| `external_ids.bnf_ark`          | `P268` identifiant BnF (quand Wikidata le connaît)                          |

**Personne ← Wikidata** (`Q5`), complétée par l'autorité BnF : `last_name` `P734`, `first_name` `P735`,
`native_name` `P1559`, `nationality` `P27`, `birth_date` `P569`, `external_ids.bnf_ark` `P268`.

**Maison d'édition ← Wikidata** (`Q2085381`) : `name` (libellé), `country` `P17`/`P495`, `website` `P856`,
`external_ids.bnf_ark` `P268`.

**Édition / Tome ← BnF** (API SRU, voir `docs/sources-externes.md`) : un Tome = une notice bibliographique
(`bib.persistentid` → `bnf_ark`, recherche par `bib.fuzzyIsbn`) ; une Édition = la collection éditoriale ou
l'ensemble multivolume qui regroupe ces notices (`bib.col2bib`, `bib.ens2bib`). Champs du Tome : `isbn`,
`title` / `subtitle`, `number` (numéro dans la série), `release_year`, `page_count`, `retail_price`,
collection d'éditeur et numéro (zone 410 → relation `contains_publication`), éditeur (→ relation `published_by` de l'Édition, rôle `publisher`). Zones vérifiées sur des notices réelles pour le connecteur
(2026-10-11, après le changement de modèle de catalogage de juin 2026) : voir « Import depuis les sources ».

### Import depuis les sources (Phase 3)

Connecteur [`server/internal/external/connectors`](../../server/internal/external/connectors) (identifiant `bd-manga`), page admin
« Sources externes » (`/admin/external-import`, choix de la sorte de collection), API `/external/bd-manga/*` (voir `api/openapi.yaml`, tag `External`). Le connecteur
trouve les types du domaine par **identifiant des paquets `books` et `common`**, à défaut par **nom technique** (`Manga`, `Comic`, `Universe`, `Edition`, `Volume`, `Person`,
`Publisher` ; `contains_work`, `credited`, `published_as`, `published_by`, `contains_volume`) et répond 409
`connector_unavailable` s'il en manque un ; les attributs proposés sont ajustés au schéma (clé ou valeur d'enum
absente du schéma : ignorée).

| Étape      | Ce qui se passe                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| Recherche  | Œuvre par titre sur Wikidata (classes série de manga, série de BD, roman graphique, comic strip, webtoon…) ; éditions BnF par titre (`bib.serialtitle`) ou par ISBN d'un tome (`bib.fuzzyIsbn` → zone 461 ou 410 du tome) |
| Aperçu     | Œuvre + univers (`P8345`) + auteurs (`P50` → `author`, `P58` → `writer`, `P110` → `artist`, une relation par personne) ; pour chaque édition : notice d'ensemble, éditeurs (210 / 214 `$c`), tomes (`bib.ens2bib` **ou** `bib.col2bib`) |
| Rapprochement | Item existant du même type par `external_ids.wikidata`, `external_ids.bnf_ark`, `isbn` (tomes) ou `name` sans casse ni accents (éditeurs) : ses valeurs sont gardées, seuls les champs vides (et les langues manquantes d'un texte i18n) sont remplis, `sources` gagne l'entrée de la source ; une relation existante est réutilisée, ses rôles ne changent pas |
| Correction | Avant la simulation, chaque nœud peut être corrigé avec le formulaire de son type (ex. numéro d'un tome) : `overrides` (clé → attributs complets) remplace la proposition, l'ordre d'un tome dans son édition suit son numéro corrigé ; un nœud corrigé est coché |
| Import     | Les nœuds cochés passent par `POST /import` (tout ou rien, `dry_run` pour la simulation) ; les tags des items existants sont conservés ; une relation est écrite si chaque extrémité est cochée ou déjà en base |

Limites constatées sur les données réelles (2026-10-11) :

- Les tomes d'une même édition peuvent porter le même numéro. Même titre : une réimpression, son ISBN rejoint le tome le plus
  ancien. Mention « collector », « limitée » ou « couverture alternative » (zones 205 `$a`, 200 `$e`) : une version à part,
  décochée. Autre titre (un coffret) : décoché, marqué « même numéro ».
- Les albums anciens rattachés à une **collection éditoriale** (zone 410, ex. « Une aventure d'Astérix le Gaulois »)
  n'ont souvent **pas de numéro** : ils sont proposés décochés, sans numéro ni rang, à compléter dans l'aperçu.
- Une notice d'édition sans tome mais avec un ISBN (album hors série) donne l'édition et son **seul tome**.
- **Collection d'éditeur** (lot 8e de la version 1.0) : proposée quand la notice renvoie à la sienne (zone 410 `$0`) ; la mention
  225, souvent le nom de la série, ne compte pas. Un livre seul y entre avec ou sans numéro ; les tomes d'une série, et un
  manga, seulement s'ils y ont un numéro à eux, différent de celui du tome.
- La BnF ne donne que l'année de publication : `release_year` est rempli, `release_date` (date complète) non. Les prix en francs
  sont ignorés, seuls les prix en euros alimentent `retail_price`.
- Non repris pour l'instant : sagas (pas d'équivalent Wikidata), adaptations (`adapted_as`), traducteurs et autres
  contributeurs BnF (zones 700-702), format et statut des éditions, images.

---

## Romans

Décision du 2026-10-16 : les romans réutilisent le domaine livre avec un type d'œuvre dédié, `Novel`. Depuis la 1.0, un roman
en un volume suit le même chemin que la BD (Roman → Édition → Tome) ; « Les Misérables » en trois volumes a trois tomes.

### Import depuis les sources (connecteur `novels`, P3-3)

Page « Sources externes », choix « Romans » (API `/external/novels/*`). Le roman se cherche sur Wikidata ; une fois
choisi, **toutes ses éditions BnF** s'affichent (notice d'œuvre BnF, `bib.work2bib`), françaises d'abord, les traductions
derrière un interrupteur ; recherche aussi par titre ou ISBN. Aperçu : roman (forme, genres, langue et titre originaux,
année), cycle (Saga, ordre), univers, auteurs ; pour chaque édition, ses tomes, éditeurs, traducteurs, illustrateurs et
préfaciers (`credited` de l'édition). Une notice sans tomes donne l'édition **et son seul tome**, qui porte le titre, l'ISBN,
les pages, le prix et l'année ; les deux gardent le même ARK. L'œuvre de chaque édition et l'univers se vérifient et se changent
dans l'aperçu, comme pour la BD : un livre d'un autre auteur est une autre œuvre (*Métro Paris 2033*, dans l'univers de
*Métro 2033*). Même rapprochement et même import que la BD. Exemples réels dans
`db/seed_bd_manga.sql` (§ 8).

### Sources

Les mêmes que pour la BD, licences vérifiées le 2026-10-11 (`docs/sources-externes.md`) :

| Niveau                                 | Source       | Correspondance                                                                 |
| -------------------------------------- | ------------ | ------------------------------------------------------------------------------ |
| Roman, Saga (cycle), Personne, Éditeur | **Wikidata** | Classes `Q7725634` œuvre littéraire, `Q8261` roman, `Q1667921` série de romans (→ Saga) ; `P50` auteur, `P577` date, `P407` langue, `P136` genre, `P179` partie de la série (→ Saga, ordre `P1545`) |
| Édition, Tome, traducteur              | **BnF**      | Notice bibliographique d'une monographie (une Édition et son seul Tome) ; ensemble multivolume (zone 461) → Édition + Tomes ; zones 700-702 `$4` (code de fonction : traducteur 730…) → `credited` de l'Édition ; 410 → Collection d'éditeur, numéro du Tome sur le lien |

Validé en codant le connecteur (P3-3, 2026-10-17) : classes Wikidata (`Q7725634` + `P7937`), index `bib.work2bib`, codes de
fonction des contributeurs et pièges rencontrés sont consignés dans [`docs/sources-externes.md`](../sources-externes.md) § « Romans ».

---

## CollectionTypes (paquet `collections`)

| CollectionType | Usage livres | Items typiques |
| --- | --- | --- |
| **Possession** | état, prix d'achat, date d'acquisition | Tome |
| **Wishlist** | priorité, budget | Tome |
| **Visionnage** | date, progression | Œuvre (lecture) |

---

## Exemple : Dragon Ball

```
"Dragon Ball" (Univers)
├── contains_saga {order:1} ──▶ "Saga de l'Enfance"
│     └── contains_work ──▶ "Dragon Ball" (Manga, shōnen, 1984-1995, 42 tomes en VO)
│           ├── credited {roles: [author]} ──▶ Akira Toriyama
│           ├── published_as ──▶ "Dragon Ball" (Édition fr, tankōbon)
│           │     ├── published_by {roles: [publisher]} ──▶ Glénat
│           │     ├── contains_volume {order:1} ──▶ Tome 1
│           │     └── contains_volume {order:2} ──▶ Tome 2 …
│           └── adapted_as {adaptation_type: anime} ──▶ "Dragon Ball" (Série)
└── contains_saga {order:2} ──▶ "Dragon Ball Super"
      └── contains_work ──▶ "Dragon Ball Super" (Manga, shōnen, 2015-)
            ├── credited {roles: [writer]} ──▶ Akira Toriyama (la même personne)
            └── credited {roles: [artist]} ──▶ Toyotarō
```
