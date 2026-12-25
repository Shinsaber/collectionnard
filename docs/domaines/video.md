# Collections vidéo (films en DVD, Blu-ray…) — Modèle de données

Phase 3, lot P3-5 (2026-10-17). Paquet de domaine `video` (`server/internal/domains/packages/video.json`), requis par
`tv` ; personnes et éditeurs : paquet commun `common`. Sources : **Wikidata** (le film) et **BnF** (les éditions vidéo
françaises du dépôt légal), comme les romans.

## Décisions de conception

- **Film** = l'œuvre (Le Fabuleux Destin d'Amélie Poulain), indépendante de ses éditions.
- **Édition vidéo** (`VideoRelease`) = l'objet qu'on possède : DVD TF1 Vidéo de 2010, Blu-ray de 2011, VHS de 2002…
  (support, disques, zone, code-barres, langues, sous-titres, contenu). Type `b…0005` partagé : un coffret de
  série et un film sont tous deux des éditions vidéo, rangées dans la même collection (choix du mainteneur).
- **Personnes** (réalisateurs, scénaristes, acteurs, compositeurs…) et **éditeurs vidéo** : types `Person` et `Publisher`
  du paquet commun `common` (choix du mainteneur) — la même personne relie livres et films.
- Un coffret contenant plusieurs films : plusieurs films `released_as` la même édition (`order` = rang dans le coffret).
- Pas d'images reprises (jaquettes non libres) : les images restent des envois.

```
Film ──released_as {order} ──▶ Édition vidéo ──published_by {roles} ──▶ Éditeur (common)
  └── credited {roles, character, order} ──▶ Personne (common)
Série (tv) ──released_as ──▶ Édition vidéo ──includes_episode {disc, track} ──▶ Épisode (tv)
```

## ItemTypes

| Type           | UUID     | Attributs |
| -------------- | -------- | --------- |
| `Film`         | `b…0030` | `title`* (texte par langue), `original_title`, `kind` (feature, animated, documentary, short, tv_film), `release_year`, `duration` (min), `countries` (ISO 3166-1), `original_language`, `genres` (29 genres, libellés Wikidata vérifiés), `description` (texte par langue), `images` (affiche 2/3) |
| `VideoRelease` | `b…0005` | `title`* (texte par langue), `formats` (un ou plusieurs : dvd, blu_ray, uhd_blu_ray, vhs, hd_dvd, laserdisc, other), `disc_count`, `region`, `edition`, `packaging` (keep_case, steelbook, digipak, slipcase, box_set, cardboard, other), `release_date`, `release_year`, `barcode` (liste : un par réédition), `duration` (min), `audio_languages`, `subtitle_languages`, `aspect_ratio`, `notes` (contenu, bonus), `back_cover` (texte au dos, `x-third-party` : hors de la licence du catalogue, lu en photo, M6), `images` (recto, verso, disque) |

`external_ids` : `wikidata`, `bnf_ark` (notice d'œuvre BnF), `imdb` pour le film ; `bnf_ark` pour l'édition. `sources` :
`[{ source: wikidata|bnf|manual, retrieved_at }]`.

## RelationTypes

| Nom            | UUID     | Source → Cible               | Attributs |
| -------------- | -------- | ---------------------------- | --------- |
| `released_as`  | `c…0004` | Film / Série → Édition vidéo | `order` (rang dans un coffret) |
| `credited`     | `c…0030` | Film → Personne              | `roles`* (director, writer, actor, composer, cinematographer, producer, film_editor), `character`, `order` |
| `published_by` | `c…0031` | Édition vidéo → Éditeur      | `roles` (publisher, distributor) — seule place de l'éditeur, le texte libre a disparu |
| `contains_publication` | `c…0018` | Collection d'éditeur (common) → Édition vidéo | `order` (numéro, facultatif) |

## Sources

Vérifié le 2026-10-17 (voir [`docs/sources-externes.md`](../sources-externes.md)).

| Attribut / relation         | Wikidata (CC0)                                               | BnF (Licence Ouverte), notice vidéo                    |
| --------------------------- | ------------------------------------------------------------ | ------------------------------------------------------ |
| Film `title`, `description` | libellés et descriptions fr / en ; `P1476` titre original    | 500 `$a` (titre de l'œuvre)                             |
| `kind`, `genres`            | `P31` (film, film d'animation, documentaire…), `P136`        | —                                                      |
| `release_year`, `duration`  | `P577` (plus ancienne date), `P2047` (minutes)               | —                                                      |
| `countries`, langue         | `P495` → `P297`, `P364` → `P218`                             | —                                                      |
| Notice d'œuvre BnF          | `P268` (ex. `14404106q`)                                     | 500 `$3` des éditions ; index `bib.work2bib`           |
| `credited`                  | `P57` réalisation, `P58` scénario, `P86` musique, `P344` image, `P161` interprétation (ordre de l'élément) | 702 `$4` : 300 réalisation, 690 scénario, 230 musique, 005 interprétation |
| Édition                     | —                                                            | 073 EAN, 200 `$a` titre et `$e` mention (« édition limitée »), 205 mention, 215 support (« DVD vidéo », « BD vidéo » = Blu-ray, « cass. vidéo (VHS) ») / disques / zone / durée, 101 langues (`$a` audio, `$c` originale, `$j` sous-titres), 410 collection d'éditeur et numéro, 300 contenu, 712 `$4` 650 éditeur, 310 distributeur (à défaut 210 `$c`) |

## Import (connecteur `films`)

Page admin « Sources externes », sorte de collection « Films » (`/external/films/*`) :

1. **Film** cherché sur Wikidata parmi les classes de films ; une fois choisi, ses **éditions vidéo** sont listées depuis
   sa notice d'œuvre BnF (`P268` → `bib.work2bib`, notices vidéo seulement), des plus récentes aux plus anciennes
   (support, disques, zone, EAN, éditeur). Une édition se cherche aussi par titre ou par **code-barres** (`bib.ean`).
2. **Aperçu** : film (titres, type, année, durée, pays, langue, genres, IMDb), générique (réalisation, scénario, musique,
   image : cochés ; dix premiers interprètes, les cinq premiers cochés, ordre au générique), édition (support, disques,
   zone, durée, format d'image, EAN, mention d'édition, collection, langues audio et sous-titres, contenu et matériel
   d'accompagnement), éditeurs (`published_by` : éditeur, distributeur).
3. **Édition choisie seule** (code-barres) : son film est retrouvé par la notice d'œuvre BnF (recherche Wikidata
   `haswbstatement:P268=…`) ; à défaut, un film est créé depuis la notice (titre de l'œuvre, langue originale, générique
   des zones 7XX).
4. **Rapprochement** : QID Wikidata ou ARK BnF (le film par sa notice d'œuvre), éditeurs par ARK puis par nom (sans casse
   ni accents) ; jamais par EAN (TF1 Vidéo a réutilisé 3384442017220 pour deux VHS). Seuls les champs vides sont complétés.

Exemple : `db/seed_video.sql` (Amélie, son générique et le Blu-ray « édition collector » TF1 vidéo 2010).

## Séries en vidéo (P3-6)

Remises à plat au lot 3 de la version 1.0 (2026-12-23, [`docs/phases/version-1.md`](../phases/version-1.md)). Les coffrets
d'une série sont des éditions vidéo du paquet `video`, liées aux épisodes qu'ils contiennent : un épisode est atteint par
sa saison **et** par son coffret.

```
Série
├── broadcast_on {start_year, end_year} ──▶ Diffuseur (AMC : le même pour toutes ses séries)
├── contains_season {order} ──▶ Saison ──contains_episode {number, part, number_end} ──▶ Épisode     ordre de référence
├── ordered_as ──▶ Ordre d'épisodes ──contains_season {order} ──▶ Saison ──arranges_episode {number…} ──▶ les mêmes épisodes
│                                   └─arranges_episode {number…} ──▶ les mêmes épisodes (ordre absolu)
├── credited {roles: creator, actor…} ──▶ Personne (common)
└── released_as ──▶ Édition vidéo (« Intégrale de la saison 1 ») ──includes_episode {disc, track} ──▶ les mêmes épisodes
```

| Type           | UUID     | Attributs |
| -------------- | -------- | --------- |
| `Series`       | `b…0001` | `title`*, `description` (textes par langue), `original_title`, `start_year`, `end_year`, `status` (ongoing, completed, on_hold, cancelled), `countries`, `original_language`, `genres`, `season_count`, `episode_count`, `images` |
| `Broadcaster`  | `b…0002` | `name`*, `kind` (tv, cable, streaming, web), `country`, `images` (logo) |
| `Season`       | `b…0003` | `number`* (0 : épisodes spéciaux), `title` (texte par langue), `release_year`, `description`, `episode_count`, `images` |
| `Episode`      | `b…0004` | `title`* (texte par langue), `original_title`, `description`, `air_date`, `duration` (min) ; **pas de numéro** : il est sur le lien |
| `EpisodeOrder` | `b…0006` | `title`* (texte par langue), `kind` (dvd, streaming, absolute, production, story_arc, regional, other), `description` |

Le numéro d'un épisode dépend de la saison qui le contient : `contains_episode` et `arranges_episode` portent `number`,
`part` (épisodes réunis : même numéro, parties 1 et 2) et `number_end` (épisode double). Seule `contains_episode` compte dans
la complétude (`x-completeness`) : un épisode possédé ne compte pas une seconde fois dans un autre ordre. Tous ces types,
sauf la série, sont masqués par défaut dans la liste du catalogue (`x-unlisted`). Un ordre alternatif se saisit à la main :
aucun connecteur ne le remplit.

| Élément            | Wikidata (CC0)                                                        | TVmaze (CC BY-SA), à défaut      | BnF (Licence Ouverte)                    |
| ------------------ | --------------------------------------------------------------------- | -------------------------------- | ---------------------------------------- |
| Série              | `P31` série télévisée, `P580` / `P582`, `P2437` saisons, `P1113` épisodes, `P495`, `P364`, `P345`, genres `P136` | `lookup/shows?imdb=` (état de parution) | — |
| Diffuseurs         | `P449` diffuseur d'origine (de la série et de ses saisons), années en `P580` / `P582`, pays `P17` | — | —                                        |
| Saisons            | `P527` de la série (ordre `P1545`)                                    | `shows/{id}/seasons`             | —                                        |
| Épisodes           | `P527` de la saison (ordre `P1545`), libellés fr / en, `P577`, `P2047` | `shows/{id}/episodes` (titres anglais) | —                                  |
| Générique          | `P170` création, `P161` interprétation                                | —                                | —                                        |
| Coffrets           | —                                                                     | —                                | notices vidéo par titre ou EAN ; saisons lues en 200 `$h` (« Intégrale de la saison 1 », « Intégrale des saisons 1, 2 et 3 », « L'intégrale de la série ») |

### Import (connecteur `series`)

Page admin « Sources externes », sorte de collection « Séries » (`/external/series/*`) :

1. **Série** cherchée sur Wikidata (série télévisée, mini-série, web-série, séries d'animation) ; ses **coffrets** sont
   listés depuis la BnF (notices vidéo titrées comme la série : « Breaking bad — Intégrale de la saison 1 »), ou trouvés par
   titre ou **code-barres**.
2. **Aperçu** : série (titre français, titre original, années, pays, langue, nombres de saisons et d'épisodes, IMDb,
   TVmaze), diffuseurs (AMC, 2008-2013 sur le lien ; câble, streaming ou télévision selon sa classe), saisons et épisodes
   (titre français, titre original, numéro sur le lien, date de première diffusion, durée) ; créateurs et dix premiers interprètes ;
   coffret (support, disques, zone, EAN, langues, contenu), éditeur, et `includes_episode` vers chaque épisode des saisons
   du coffret (« Saison finale » = dernière saison ; « L'intégrale de la série » = toutes).
3. **Épisodes manquants** : une saison sans épisodes sur Wikidata est complétée par TVmaze (titres anglais, source
   `tvmaze`, CC BY-SA) ; une saison inconnue de Wikidata est créée depuis TVmaze.
4. **Coffret choisi seul** (code-barres) : la série est retrouvée sur Wikidata par le titre du coffret (libellé identique).
5. **Rapprochement** : QID, IMDb ou identifiant TVmaze ; un diffuseur par son QID, sinon son nom : deux séries
   d'AMC mènent au même. Le Breaking Bad de `db/seed.sql` porte ses QID : un import le
   complète au lieu de le doubler.
