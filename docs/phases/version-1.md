# Version 1.0 — Remise à plat du socle : conception

Ouverte le 2026-12-22. Ce document porte les décisions, le vocabulaire commun, le modèle visé et les lots. Les modèles
d'aujourd'hui restent décrits dans [`docs/domaines/`](../domaines/) ; chacun est réécrit par le lot qui le change.

**Cible** : figer un socle qu'on ne cassera plus. Tout ce qui casse (types, clés, relations, migrations) se fait avant la
1.0 ; ensuite, un changement de type passe par une nouvelle version de son paquet, sans perte.

## Décisions du mainteneur (2026-12-22)

| Sujet | Décision |
| --- | --- |
| Données existantes | L'instance est exploratoire : **leur perte est acceptée**. Pas de conversion, la 1.0 part d'une base vide. |
| Livres | **Toujours un tome** (`Volume`), même pour un roman en un seul volume. L'édition n'est plus jamais le livre lui-même. |
| Manga et BD | Restent **deux types séparés** (une collection peut se limiter à l'un), aux champs alignés. |
| Univers | Passe dans un **paquet commun**, ouvert à tous les domaines. |
| Rang | Le tri se lit **toujours sur le lien**, dans tous les domaines : le socle reste générique. Le tome garde en plus son `number`, qui est imprimé dessus et s'affiche. |
| Saga | Suit l'univers dans le paquet commun. |
| Ordres d'épisodes | Un item `EpisodeOrder` qui possède **ses propres saisons** ; le numéro d'un épisode est porté par le lien seulement. |
| Relations | **Épurées** : une seule relation vers les personnes (`credited`), une seule vers les sociétés (`published_by`). |
| Vocabulaire | **Commun** à tous les paquets, tenu par un test de garde. |
| Saison | Rattachée **directement à la série**, plus à la diffusion. |
| Champs manquants | Complétés domaine par domaine. |
| Regroupement par parent | Retenu tel que proposé (lot 6). |
| Ajout groupé | Retenu tel que proposé (lot 5). |
| Fusion de doublons | Dans la 1.0. |
| Import CSV | **Après la 1.0**, selon les besoins des membres ([`docs/idées.md`](../idées.md)). |
| Ergonomie | Constats restants corrigés (U-007, U-060 à U-063), puis nouvelle passe d'ergonomie sur l'ensemble. |

## Vocabulaire commun

Une notion porte le même nom et la même forme dans tous les paquets.

| Notion | Clé | Forme | Remplace |
| --- | --- | --- | --- |
| Titre d'une œuvre ou d'un objet | `title` | `i18n-text` partout | `title` en texte simple (Series, Episode, éditions vidéo, musique et jeux) |
| Nom propre (personne morale, chaîne, plateforme) | `name` | texte | — |
| Texte de présentation | `description` | `i18n-text` | `synopsis` |
| Code-barres d'un objet | `barcode` | liste de textes, `x-identifier` (lot 8b) | `ean` ; `isbn` reste à part, c'est l'identifiant propre au livre |
| Date de sortie d'un objet | `release_date` et `release_year` | date ; entier | `publication_date` ; l'année seule est ce que donne la BnF |
| Début et fin d'une œuvre qui dure | `start_year`, `end_year` | entiers | — |
| Année d'une œuvre unique | `release_year` | entier | `first_publication_year`, `first_release_year` |
| Langue, pays | `language(s)`, `original_language`, `country` / `countries` | codes ISO 639 et ISO 3166-1, même motif partout ; une langue porte `x-widget: language` (lot 8c) | liste fermée de huit langues (Edition), motifs absents |
| Genres | `genres` | liste d'enum propre au domaine | absents de Manga, Comic, Series, Album |
| État commercial d'un disque | `release_status` | `official`, `promotion`, `bootleg`, `pseudo_release` | `status` de Release, qui n'est pas un état de parution |
| État de parution | `status` | `ongoing`, `completed`, `on_hold`, `cancelled` ; une édition ajoute `out_of_print` | absent de Series |

**Relations.** Le nom d'un `RelationType` est unique dans l'instance : le vocabulaire commun ne donne donc pas quatre
relations de même nom.

- **Fusionnées** dans le paquet commun, parce que la cible est la même (`Publisher`) : `edited_by`, `published_by` et
  `produced_by` deviennent `published_by` {`roles`} (publisher, distributor, developer, manufacturer). `released_by`
  (musique) reste à part : sa cible est `Label` et le lien porte la référence catalogue.
- **Fusionnées** : `created_by` et `credited` deviennent `credited` {`roles`, `character`, `order`}. Rôles ajoutés pour la
  BD : `inker`, `letterer`, `cover_artist`.
- **Gardées par domaine** : « œuvre → objet » (`published_as`, `issued_as`, `game_released_as`, `released_as`). Une relation
  accepte toute source vers toute cible : les réunir permettrait de publier un film en édition de livre.

## Extensions du socle nécessaires

Livrées par le lot 1 (2026-12-22).

| Besoin | Réponse |
| --- | --- |
| Libellé d'un tome sans titre ou sans numéro (« 12. » aujourd'hui) | `x-label` accepte une **liste** de gabarits ; le premier dont toutes les clés sont remplies s'applique : `["{number}. {title}", "{title}", "#{number}"]`. Go et TS alignés par `label-cases.json`. |
| Relation commune dont une cible arrive plus tard | **Déjà en place** : installer un paquet refait passer les autres (`RefreshInstalledDomains`), qui complètent leurs relations. |
| Retirer un champ après la 1.0 | Une mise à jour garde le champ d'un type modifié localement, et laisse toujours ses valeurs dans les instances (C-018). Le paquet déclare ses retraits : `removals: [{type, property, since}]`, appliqués une seule fois. |

## Paquet commun `common`

Remplace `people`. Contient `Person`, `Publisher`, `Universe`, `Saga`, et les relations `contains_saga`, `contains_work`,
`credited`, `published_by`, `adapted_as` ; depuis le lot 8e, `PublisherCollection` et `contains_publication`.

- `contains_work` : Univers ou Saga → Manga, Comic, Novel, **Film, Series, Game**. Aujourd'hui les livres seulement.
- `adapted_as` : mêmes œuvres en source et en cible (un roman adapté en film, un jeu en série). Le type de la cible dit
  déjà « film » ou « série » : `adaptation_type` ne garde que `anime`, `live_action`, `ova`.
- `Saga` suit l'univers : une trilogie de films ou une série de jeux est la même notion.
- `Saga.order` disparaît : le rang d'une saga dépend de l'univers, il reste sur le lien.

## Livres — modèle cible

```
Univers ── contains_work ──▶ Manga / BD / Roman ◀── contains_work {order} ── Saga
Manga / BD / Roman
├── credited {roles} ──▶ Personne
├── adapted_as ──▶ Film / Série / Jeu / Manga…
└── published_as ──▶ Édition
                     ├── published_by {roles} ──▶ Éditeur
                     ├── credited {roles: translator…} ──▶ Personne
                     └── contains_volume ──▶ Tome        (toujours, un seul pour un roman)
```

| Type | Changement |
| --- | --- |
| `Manga`, `Comic` | Mêmes champs, sauf `demographic` (Manga) et les valeurs de `sub_type`. Ajout de `genres` et `original_language`. `volumes_vo` devient `original_volume_count`. |
| `Novel` | `first_publication_year` devient `release_year`. |
| `Edition` | **Perd** `isbn`, `publication_date`, `page_count`, `retail_price` et `collection_number`, qui vont au tome. Garde `title`, `language` (liste `languages` depuis le lot 8c), `format`, `collection` (une relation depuis le lot 8e), `status`, `volume_count`, `start_year`, `end_year`. |
| `Volume` | `number` et `title` facultatifs, **l'un des deux au moins** (`anyOf`). `number` devient décimal (tome 10,5). Gagne `collection_number` (sur le lien depuis le lot 8e), `release_year` et `variant` (couverture alternative ; un choix et sa précision depuis le lot 8b). |
| `contains_volume` | Garde `order` (`x-sort`), qui devient décimal comme `number` ; `x-completeness` inchangé. |

**Livré par le lot 2** (2026-12-23), avec ces choix faits en codant :

- `produced_by` (jeux) rejoint `published_by` dès ce lot : la cible est la même, et le rôle y est toujours requis.
- Une seule clé pour l'écriture d'un scénario, `writer` : `screenwriter` (films) disparaît. Le monteur d'un film devient
  `film_editor`, pour ne pas se lire « éditeur ».
- `credited` accepte aussi un Tome : le dessinateur d'une couverture alternative.
- Formats d'édition en anglais comme le reste : `pocket`, `large_format`. L'état d'une édition accepte `cancelled`.
- `Saga` a son type d'avis (« Avis de saga » : histoire, cohérence), les critères d'une BD ou d'un roman n'allant pas à une
  trilogie de films.
- Le formulaire dit « Renseignez au moins un de ces champs : Numéro, Titre » ; l'éditeur de schéma garde cette règle et y
  suit les champs retirés. Une langue vidée d'un texte est retirée de la valeur. Un nombre s'affiche tel qu'il est écrit.
- Aucun `removals` déclaré par les lots 2 à 4 : la 1.0 part d'une base vide, il n'y a rien à retirer.

**Critères d'avis facultatifs** (décision du mainteneur, 2026-12-23) : un avis détaillé ne note que les critères voulus, la
moyenne ne compte qu'eux. Le Tome garde ainsi l'avis de BD : celui d'un roman laisse « Dessin » vide.

Les aides de champ (« le rang dans l'édition est sur le lien ») sont montrées par le formulaire depuis le lot 8 (`x-help`).

**Conséquences**

- C'est toujours un tome qu'on met en collection : un seul type pour l'ajout groupé, le scanner et le regroupement.
- Un roman demande un niveau de plus. Le connecteur `novels` crée l'édition **et** son tome, avec le titre du roman.
- Dans une collection regroupée, une édition d'un seul tome s'affiche sans en-tête de groupe : une étagère de romans
  reste une liste simple.
- `Volume.number` s'affiche, `contains_volume.order` trie. Les connecteurs remplissent déjà le second depuis le premier ;
  à la main, le dialogue de relation proposera le rang suivant. Corriger l'un ne corrige pas l'autre : à dire dans l'aide du
  champ.

## Séries — modèle cible et ordres d'épisodes

```
Série
├── broadcast_on {start_year, end_year} ──▶ Diffuseur (AMC, Netflix : réutilisé d'une série à l'autre)
├── contains_season {order} ──▶ Saison ── contains_episode {number, …} ──▶ Épisode      ordre de référence
├── ordered_as ──▶ Ordre d'épisodes (« Ordre DVD »)
│                  ├── contains_season {order} ──▶ Saison propre à cet ordre
│                  │                               └── arranges_episode {number, …} ──▶ les mêmes épisodes
│                  └── arranges_episode {number} ──▶ les mêmes épisodes    (ordre absolu, sans saison)
└── released_as ──▶ Édition vidéo ── includes_episode {disc, track} ──▶ Épisode
```

**Ce que font les autres** (lu le 2026-12-22). TheTVDB rattache un épisode à plusieurs saisons, chacune portant un type
d'ordre (official, dvd, absolute, alternate, regional…). TMDB garde une numérotation principale et range les autres dans des « groupes
d'épisodes » (diffusion, absolu, DVD, numérique, arc, production, TV). Ni l'un ni l'autre ne documente, dans les pages
lues, le cas des épisodes réunis par deux. La partie de la spécification TheTVDB sur les épisodes et saisons n'a été lue
que par un résumé : à relire avant de coder un connecteur.

**Décision : un ordre alternatif possède ses propres saisons** (piste du mainteneur, 2026-12-22).

- L'ordre de référence, la première diffusion, reste directement sous la série : la plupart des séries n'en ont pas
  d'autre. La saison 0 est permise, ce sont les épisodes spéciaux.
- Un ordre alternatif est un item `EpisodeOrder` (`title`, `kind` : `dvd`, `streaming`, `absolute`, `production`,
  `story_arc`, `regional`, `other`). Ses saisons sont des `Season` ordinaires, avec leur nom, leur année et leur image.
- **Les épisodes ne sont jamais dupliqués** : les saisons de tous les ordres mènent aux mêmes items.
- Le numéro d'un épisode dépend de la saison qui le contient : il est **sur le lien seulement**, et `Episode.number`
  disparaît. Sinon, « 5. Titre » s'afficherait au rang 2 de la saison DVD. Le libellé d'un épisode est son titre.
- `contains_episode` et `arranges_episode` portent les mêmes attributs : `number`, `part`, `number_end`, avec
  `x-sort: ["number", "part"]`.

| Cas | Représentation |
| --- | --- |
| Ordre différent | L'épisode 5 de la saison 1 diffusée porte `{number: 2}` dans la saison 1 du DVD |
| Deux épisodes réunis en un | Les deux liens ont le même `number`, avec `part: 1` et `part: 2` |
| Un épisode double coupé en deux | Un seul lien, `{number: 1, number_end: 2}` |
| Numérotation absolue | `{number: 27}`, de l'ordre directement vers l'épisode |

- **Pourquoi deux relations vers l'épisode.** Seule `contains_episode` porte `x-completeness`. Avec une relation unique,
  un épisode possédé compterait dans sa saison diffusée **et** dans sa saison DVD, et apparaîtrait deux fois dans une
  collection regroupée par saison. En contrepartie, le regroupement suit l'ordre de référence.
- Un coffret dit déjà son ordre par `includes_episode` {`disc`, `track`} : un ordre `dvd` ne sert que si la numérotation
  imprimée diffère.

**Première version écartée : saison et numéro sur le lien de l'ordre**, sans item saison. Moins d'items, mais une saison DVD
n'aurait eu ni page, ni nom, ni image.

**Alternative écartée : les ordres dans un champ de l'épisode** (`orders: [{kind, season, number}]`). Plus simple à
saisir épisode par épisode, mais l'ordre DVD n'existerait nulle part en entier : ni page, ni tri, ni regroupement, et une
correction demanderait de rouvrir chaque épisode.

| Type | Autres changements |
| --- | --- |
| `Series` | Gagne `genres` et `status`. |
| `Broadcast` | Devient `Broadcaster` : `name`, `kind` (tv, cable, streaming, web), `country`. Les années passent sur le lien. |
| `Season` | Garde `number` (0 permis), gagne `images`, `description`. `name` devient `title`, `year` devient `release_year`. `x-label` : `["{title}", "#{number}"]`. |
| `contains_season` | Sources : `Series` et `EpisodeOrder`. Gagne `order`, `x-sort: ["order"]` et `x-completeness`. |
| `contains_episode` | `order` devient `number` ; gagne `part` et `number_end`. |
| `Episode` | Perd `number`, porté par le lien. |

**Livré par le lot 3** (2026-12-23), avec ces choix faits en codant :

- Le nom d'une saison est un `title` par langue, comme tout titre, et son année `release_year` : le vocabulaire commun
  l'emporte sur le `name` prévu ici.
- Un diffuseur porte aussi son logo, ses liens et son QID : c'est lui qui le rapproche d'une série à l'autre. Les années
  viennent de Wikidata quand la déclaration les donne, sinon de la série si elle n'a qu'un diffuseur.
- `VideoRelease` : `runtime` devient `duration`, comme partout ; `packaging` (boîtier, steelbook, digipack…) et
  `release_date` ajoutés.
- L'aperçu d'un import montre le rang porté par le lien (« #5 »), seul endroit où se lit le numéro d'un épisode.
- **Tri d'un titre par langue** : un champ `i18n-text` ne se triait pas, et les titres l'étant tous devenus, le tri par titre
  disparaissait. Il se fait dans la langue de l'interface (en-tête `Accept-Language`), avec repli sur les autres langues.
- Aucun connecteur ne remplit encore un `EpisodeOrder` : il se saisit à la main.

## Musique et jeux — modèle

**Livré par le lot 4** (2026-12-23), modèle validé par le mainteneur le même jour.

```
Album ── performed_by ──▶ Artiste ou Personne
├── credited {roles} ──▶ Personne ou Artiste      (compositeur, parolier, producteur…)
├── soundtrack_of ──▶ Film / Série / Jeu
└── issued_as ──▶ Édition musicale ── released_by {catalog_number} ──▶ Label
                  └── contains_track {disc, track, printed_number} ──▶ Piste

Jeu ── extended_by ──▶ Jeu (extension) ; ── reworked_as ──▶ Jeu (remaster, remake, portage…)
├── credited {roles} ──▶ Personne ou Artiste ; Saga ── contains_work ──▶ Jeu
└── game_released_as {order} ──▶ Édition de jeu ── on_platform ──▶ Plateforme
```

- **Supports multiples** : `format` devient `formats`, à choix multiples, pour l'édition musicale (coffret CD + DVD) **et**
  pour l'édition vidéo (combo Blu-ray + DVD, 4K + Blu-ray). Un item « support » entre l'édition et ses pistes, comme le
  *medium* de MusicBrainz, est écarté : un niveau de plus pour chaque CD, utile aux seuls coffrets mixtes. Ce que porte
  chaque disque se dit dans les notes. L'édition de jeu garde un seul support.
- **Artiste et Personne restent deux types** (un groupe n'a ni nom ni prénom), mais `performed_by` et `credited` acceptent
  les deux (proposition du mainteneur) : un compositeur de films qui joue ses albums n'existe qu'une fois. Les connecteurs
  cherchent dans les deux types, par identifiant (Wikidata, MusicBrainz) et jamais par nom, avant de créer.
- **Un seul type de jeu**, avec sa nature en champ filtrable (`kind` : original, extension, version enrichie, remaster,
  remake, portage, compilation ; choix du mainteneur). `reworked_as` ne la répète pas. Une extension apparaît donc dans la
  liste du catalogue.
- Vinyles : `disc_size`, `disc_speed`, `disc_color` ; `printed_number` garde « A1 » quand il diffère du rang. `position` devient
  `track`, comme en vidéo ; `order` disparaît.
- La référence catalogue est sur l'édition, où elle se cherche ; le lien au label ne porte que celle qui diffère.
- `packaging` est une liste de choix. Les genres d'un album se saisissent à la main : ceux de MusicBrainz sont en CC BY-NC-SA.
- Édition de jeu : `region` et `release_date`. Une compilation est une édition atteinte par plusieurs jeux (`order`).
- Le titre venu de MusicBrainz n'a pas de langue déclarée : il est rangé en français, langue de référence, que les autres
  langues prennent par défaut.

Sources de comparaison : TMDB, MusicBrainz, schema.org et ComicInfo lus ; TVmaze et IGDB en partie ; AniList, Metron et
Discogs refusent la lecture automatique et restent à consulter à la main.

## Un catalogue d'œuvres (lot 2b)

Décision du mainteneur du 2026-12-23 : la liste du catalogue montre les œuvres, on descend vers le reste depuis leur fiche.

- **Réglage par type d'item**, `x-unlisted`, prérempli par les paquets et modifiable par un admin.
- **Seule la liste sans recherche ni filtre masque** : une recherche, un type choisi, une étiquette ou « liés à » montrent tout.
  Les derniers ajouts du tableau de bord suivent la même règle. Fiches, relations, collections et scanner ne changent pas.
- La case « Afficher aussi : Édition vidéo, Édition de jeu et 12 autres types » dit ce qui manque ; son état est dans l'URL (`all=1`).
- L'API montre tout par défaut ; le front demande `listed=true`.

| Visibles | Masqués par défaut |
| --- | --- |
| Série, Film, Manga, BD, Roman, Album, Jeu | Saison, Épisode, Piste et Ordre d'épisodes |
| Univers, Saga | Édition, Tome, Édition vidéo, Édition musicale, Édition de jeu |
| Artiste | Personne (lot 3), Société, Label, Diffuseur, Plateforme |

## Regrouper une collection par parent (lot 6)

- `GET /collections/{id}/groups` : groupes paginés (parent, possédés, total), puis les lots d'un groupe.
- Le choix « Regrouper par » vient des relations `x-completeness` dont la cible est un type présent dans la collection :
  rien n'est nommé dans le code.
- Un item à plusieurs parents apparaît dans chaque groupe et compte une fois dans le total. Les items sans parent forment
  un groupe final.
- Groupes repliables, avec couverture, progression et éléments manquants. Le choix est gardé par collection, comme
  `default_sort`. Mêmes règles de visibilité en lecture publique et par lien de partage.

Livré le 2026-12-23, avec ces choix :

- On regroupe par **type de parent** (« Par : Édition »), toutes relations de composition confondues. Le choix par défaut d'une
  collection (`group_by`) se règle avec son tri ; le lecteur peut en changer, l'adresse de la page le retient.
- Les groupes sont rangés par ordre alphabétique de leur libellé, dans la langue du lecteur ; les lots d'un groupe suivent le
  rang du lien (`x-sort`), et les lots sans parent, à la fin, le tri de la collection.
- Une recherche choisit les groupes et les lots montrés, jamais la complétude : « 30 sur 42 » reste vrai pendant qu'on filtre.
- Un regroupement qui ne s'applique plus (type supprimé, plus aucun parent) rend la liste simple, sans erreur.
- **Les manquants ne se voient que dans sa propre collection** : une page publique ou un lien de partage ne montre que la
  progression.
- Une seule carte, une ligne par parent, dépliée sur place comme les relations d'une fiche ; les lots d'un groupe sont des
  lignes aux détails en pastilles, sans tableau (retour du mainteneur du 2026-12-23). L'en-tête d'un groupe déplié reste en
  haut de l'écran pendant que ses lots défilent.
- « Compléter » ouvre l'ajout groupé sur la collection même, avec les seuls items qu'elle accepte ; « Mettre les manquants en
  liste de souhaits » propose les collections `x-reservable`.

## Ajouter plusieurs éléments (lot 5)

- `POST /collections/{id}/items/batch` : liste d'items, attributs et quantité communs, tout ou rien, taille bornée.
- Item déjà possédé : signalé et décoché. Le cocher crée un nouveau lot, comme l'ajout simple.
- Entrées : fiche d'un parent (cases, « tout », plage « 1-12, 15 »), page Scanner, fin d'un import externe. L'entrée depuis un
  groupe d'une collection (« Compléter », « Mettre les manquants en liste de souhaits ») vient avec les groupes, au lot 6.
- La même sélection sert à modifier, déplacer ou retirer plusieurs lots. Un lot prêté ne se retire pas ainsi.

Livré le 2026-12-23, avec ces choix :

- **Tout ou rien** partout, 500 éléments au plus par action. Une route par action : `…/items/batch` et
  `…/lots/batch/update`, `move` et `remove` ; `POST /items/collections` dit quels items sont déjà possédés.
- Les parties d'un item sont les cibles de ses relations `x-completeness`, leur numéro le rang `x-sort` du lien : rien n'est
  nommé dans le code.
- **Modifier** n'écrit que les champs remplis ; vider un champ se fait lot par lot.
- **Déplacer** garde les détails vers une collection du même type. Vers un autre type, ils sont remplacés par ceux qu'on
  saisit, valables pour le type d'arrivée.
- Un lot prêté refuse aussi le déplacement vers une collection qui ne se prête pas (409 `lot_lent`).
- Un lot qui quitte une liste de souhaits : ses cadeaux remis passent à « reçu », ses réservations en cours préviennent
  l'offrant, jamais le propriétaire.
- À la fin d'un import, rien n'est coché d'office dans une collection qui accepte tous les types : l'import écrit aussi
  des personnes et des éditeurs.
- La sélection survit au changement de page et de recherche, et se vide après chaque action.

## Fusionner des doublons (lot 7)

Un item gardé reçoit tout ce qui pointe vers l'autre, qui disparaît. Réservée aux admins, avec un aperçu avant validation.
Livré le 2026-12-23, avec ces choix :

- **Parcours** : menu « Plus » d'une fiche, « Fusionner un doublon… ». L'autre fiche se cherche parmi celles du même type, à
  partir du libellé de la fiche ouverte ; l'étape suivante laisse choisir celle qui reste.
- **Aperçu exact** : `POST /items/{id}/merge` avec `dry_run` fait la vraie fusion, puis l'annule. Les comptes affichés sont donc
  ceux de la validation.
- **Informations de la fiche** : celles de la fiche gardée l'emportent ; ses champs vides, langues, photos et liens manquants
  sont complétés par l'autre. Un champ rempli différemment des deux côtés se tranche dans l'aperçu.
- **Relations** : une relation que la fiche gardée a déjà est réunie (ses propriétés vides complétées) ; une relation entre
  les deux fiches est supprimée.
- **Lots** : déplacés sans être réunis, leur état pouvant différer ; leur propriétaire les fusionne s'il le veut.
- **Avis** : un membre qui avait un avis sur les deux garde le plus récent (validé par le mainteneur le 2026-12-23) ; il est
  prévenu par une notification (`review_merged`). L'avis retiré part avec ses commentaires.
- **Propositions en cours** : réécrites pour viser la fiche gardée, instantané de départ compris.
- **Cadeaux réservés** : ils suivent, mais l'aperçu ne les compte pas, l'admin pouvant être le destinataire de la surprise.
- **Ancienne adresse** (`item_merges`) : elle mène à la fiche gardée, même après plusieurs fusions. Un fichier
  exporté avant la fusion ne recrée pas le doublon : ses relations et ses lots vont à la fiche gardée. L'export du catalogue
  ne contient pas ces redirections.
- **Historique** : la fiche gardée montre la fusion et ce que disait le doublon. Une fusion ne s'annule pas.

Un test de garde (`TestMergeCoversItemReferences`) compare les colonnes qui référencent un item à celles que la fusion traite.

## Ergonomie (lot 8)

Livré le 2026-12-24, avec ces choix :

- **« Retour » du navigateur** (demande du mainteneur, 2026-12-23) : une fenêtre ouverte (dialogue, confirmation, tiroir,
  visionneuse) se ferme au lieu de quitter la page ; si une saisie serait perdue, la question est posée d'abord. « Retour »
  sur la question garde la saisie. Tout passe par `lib/overlayBack.ts` : un nouveau dialogue n'a rien à faire.
- **Première page d'un onglet** : « retour » y fermerait l'application. Une entrée d'historique est ajoutée quand une fenêtre
  s'ouvre ; après l'avoir fermée autrement, il faut un « retour » de plus pour sortir.
- **Confirmation à la fermeture** : 17 dialogues de saisie ne l'avaient pas. Le garde G18 l'exige désormais.
- **Aide des champs** : `x-help` (`{fr, en}`) sur une propriété, montrée sous le champ et reliée à lui. Elle remplace les
  `description` des paquets, en français seul et jamais affichées ; un type maison garde les siennes.
- **Sources externes** : œuvres en cartes radio, confirmation avant de changer de source, focus et annonces à chaque étape,
  retrait d'une édition par un vrai bouton.
- **Passe sur l'ensemble** : 22 pages de plus dans les contrôles du navigateur, et axe-core dans la page réelle, qui voit les
  contrastes rendus. Une centaine d'écarts pour une dizaine de causes, U-068 à U-076, toutes corrigées. La plus gênante : avec les
  animations réduites, le cadre du recadrage tombait à côté de l'image. Les listes des
  comptes et des invitations quittent le tableau pour des lignes qui passent à la ligne.

Reste à vérifier à la main : le geste « retour » sur un vrai téléphone.

## Réimpressions, versions et listes de valeurs (lot 8b)

Livré le 2026-12-25, après la question du mainteneur : « le code ISBN n'est plus le même, mais représente le même tome ».

| Cas | Fiche |
| --- | --- |
| **Réimpression** du même livre | La même : son ISBN s'ajoute à la liste. |
| **Collector**, édition limitée, couverture alternative | Une fiche à elle, au **même rang** dans la même édition, avec sa `variant`. |
| **Autre publication** (perfect, poche, intégrale) | Une autre Édition, avec ses tomes. |
| **Mon exemplaire** est un tirage particulier | `printing` (« Tirage ») sur le lot, type `Ownership`. |

- **Listes de valeurs** : un champ peut porter plusieurs textes ou nombres, saisis comme des étiquettes. L'éditeur de type les
  propose (« Liste de valeurs » : nature, motif, choix, nombre, doublons, identifiant). `isbn` et `barcode` en sont ; pays et
  langues, qui se saisissaient en JSON, en profitent. Un doublon est signalé dès qu'une seule valeur est commune ; une
  fusion réunit les listes libres, une liste de choix reste un désaccord à trancher.
- **Une place, plusieurs versions** : sous un même parent, les items d'un même type au même rang **complet** (toutes les clés de
  `x-sort`) occupent une seule place. Un collector ou un tome classique la remplit, avoir les deux ne compte pas deux fois.
  Vaut pour les statistiques, les groupes et les manquants ; un item sans rang complet compte pour lui-même. Deux types
  différents au même rang (le roman et le film d'une saga) restent deux places.
- **Manquants** : une place vide est nommée une fois, avec le nombre de ses versions ; l'ajout groupé coche la première et
  laisse prendre l'autre.
- **Variante** : `collector`, `limited_edition`, `alternate_cover`, `other`, et `variant_details` en texte libre. Les deux sont
  dans le libellé du tome : « 1. Romance Dawn · Collector (couverture de Boichi) ». Un libellé montre désormais le nom
  traduit d'un choix, jamais sa valeur brute.
- **Import de la BnF** : une notice au même numéro **et** au même titre est une réimpression, son ISBN rejoint le tome. Une
  notice qui se dit collector ou limitée devient une version à part, décochée ; un autre titre au même numéro (un coffret)
  reste décoché, marqué « même numéro ».

Changement cassant : `isbn` et `barcode` passent d'un texte à une liste. Une base d'essai se recrée.

## Langues d'un livre (lot 8c)

Livré le 2026-12-25, après la question du mainteneur : « comment gérer un livre publié en plusieurs langues ? ».

| Cas | Fiches |
| --- | --- |
| Le même livre **publié séparément** en français et en anglais | Une œuvre, une Édition par langue, chacune avec ses tomes et ses ISBN. Avoir le tome 1 anglais ne remplit pas la place du français. |
| **Un seul livre** qui porte les deux textes | Une Édition aux deux langues, un seul Tome. |

- **`languages`** remplace `language` sur l'Édition : une liste, une langue au moins. L'import de la BnF reprend toutes les
  langues du texte (101$a répété) ; la recherche d'éditions ne range plus un livre bilingue parmi les traductions.
- **Libellé** : « Dune · Français », « Le Petit Prince · Français, Anglais ». Celui du tome ne change pas : son édition dit la
  langue.
- **`x-widget: language`** (texte, ou liste de textes) : la langue se choisit et se lit par son nom, dans la langue du
  lecteur ; son code reste enregistré. Vaut pour tous les champs de langue des paquets (garde G17), pour les filtres du
  catalogue et dans l'éditeur de type (« Langue », « Liste de langues »). Les noms viennent du navigateur côté front et de
  `golang.org/x/text` côté serveur : quelques langues rares s'y écrivent autrement (« marathi », « marathe »).
- **Fusion** : deux éditions en désaccord sur leurs langues le signalent, elles ne deviennent pas une édition bilingue.
- La BnF n'était lue que pour dix langues ; toutes celles qui ont un code à deux lettres le sont.

Changement cassant : `language` devient `languages`. Une base d'essai se recrée.

## Univers et séries dérivées (lot 8d)

Livré le 2026-12-25, après la question du mainteneur : *Funérailles* ou *Rouge*, séries dérivées de *Freaks' Squeele*, étaient
importées comme des éditions de celle-ci. Le modèle ne change pas : **une autre histoire est une autre œuvre, la même histoire
republiée est une autre Édition**, et un Univers réunit les œuvres.

- **Œuvre de chaque édition** (connecteur `bd-manga`) : l'aperçu la propose et permet d'en changer (une œuvre de l'aperçu, une
  nouvelle, un item du catalogue). Dans l'ordre : l'œuvre que l'édition a déjà au catalogue ; l'œuvre choisie quand les titres
  concordent, mots d'édition mis à part (« perfect edition », « l'intégrale », « Une aventure d'… ») ; sinon une nouvelle œuvre
  au titre de l'édition, avec les auteurs de la notice. Une édition importée seule a donc toujours son œuvre.
- **Univers** : proposé dès que l'aperçu compte plusieurs œuvres (celui de Wikidata, sinon celui où l'une d'elles se trouve
  déjà, sinon un nouveau au titre de la première) ; il se change ou se retire.
- **Romans aussi** (retour du mainteneur du 2026-12-25) : la BnF trouve *Métro Paris 2033* (P. Bordage) sous *Métro 2033*
  (D. Gloukhovski), et l'import en faisait une édition. Le connecteur `novels` range maintenant chaque édition : notice d'œuvre
  BnF, puis auteur (par identifiant, jamais par nom : les translittérations diffèrent), puis titre ; dans le doute, l'œuvre
  choisie. L'univers vient de Wikidata (`P8345`, ou `P1434` : univers de fiction du récit) ; un cycle (Saga) ne vaut pas univers.
  *Métro Paris 2033* reste un roman en trois tomes, comme la BnF le décrit : un arc narratif rassemblé, pas une Saga de trois
  romans (décision du mainteneur du 2026-12-26).
- **Recherche** : Wikidata classe certaines BD en « série de livres » ; elles sont trouvées quand leur description parle de BD,
  de comics ou de manga. Un livre hors de toute série (*Masiko*, une intégrale) se trouve par son ISBN.
- **Limite** : la BnF ne dit pas quelles séries sont dérivées, et un même titre peut cacher un roman (« Freaks squeele »,
  O. Bruneau) : l'aperçu se relit. Une édition mal rangée se corrige par ses relations ; pas d'action dédiée (décision du
  mainteneur).
- **Rendu** : l'aperçu, contrôlé pour la première fois dans un navigateur, tient sur un téléphone (type et état sous le nom,
  cibles de 44 px) ; les étiquettes, étapes et messages verts, orange et gris atteignent 4,5:1 en thème clair.

## Collections d'éditeur (lot 8e)

Livré le 2026-12-25, sur une idée du mainteneur : `collection` et `collection_number`, deux textes libres, ne permettaient ni de
retrouver les livres d'une collection ni de les compter.

- **Une fiche, pas un texte** : `PublisherCollection` (paquet `common`, masquée par défaut dans le catalogue) contient des tomes et
  des éditions vidéo par `contains_publication`, où se trouve le numéro, facultatif ; `published_by` nomme son éditeur. Les
  deux champs disparaissent des livres et de la vidéo (garde G17).
- **Regroupement et complétude** comme pour tout parent. La complétude compte ce que le catalogue connaît de la collection,
  pas ce que l'éditeur a publié.
- **Une catégorie n'est pas une collection** (décision du mainteneur) : « Shonen manga » reste `demographic`.
- **Import BnF** (livres, films et séries) : seule compte la zone 410, qui renvoie à la notice de la collection ; la mention 225
  répète souvent le nom de la série. Un livre ou une édition vidéo entre dans sa collection avec ou sans numéro. Les tomes
  d'une série, et les mangas, n'y entrent que numérotés : relier cent tomes à un label sans numéro n'apprend rien. Un
  numéro égal à celui du tome compte la série, il est ignoré.
- **Aperçu** : la collection figure sous son édition, avec les premiers numéros de ses tomes. Son éditeur n'est relié que si la
  notice en nomme un seul.
- **Limite** : à la main, le formulaire de relation propose le numéro qui suit le plus grand connu, comme pour toute relation
  à rang ; il se corrige ou se vide.

## Lots

| Lot | Contenu |
| --- | --- |
| **0 — Conception** | Ce document ; validation du modèle des livres et des séries. |
| **1 — Socle** (livré le 2026-12-22) | `x-label` en liste, rang suivant proposé (`composables/useNextRank.ts`), déclaration de retrait, garde G17 du vocabulaire. |
| **2 — Commun et livres** (livré le 2026-12-23) | Paquets `common` et `books`, connecteurs `bd-manga` et `novels`, données de démonstration. |
| **2b — Catalogue allégé** (livré le 2026-12-23) | Types masqués par défaut (`x-unlisted`, ci-dessous). |
| **3 — Séries et vidéo** (livré le 2026-12-23) | Paquets `tv` et `video`, connecteurs `series` et `films`, tri d'un titre dans la langue du lecteur. |
| **4 — Musique et jeux** (livré le 2026-12-23) | Paquets `music` et `games`, leurs connecteurs, supports multiples (vidéo comprise). |
| **5 — Ajout groupé** (livré le 2026-12-23) | Routes, sélection multiple, entrées ci-dessus. |
| **6 — Regroupement** (livré le 2026-12-23) | Route, affichage, choix par collection, « Compléter » et « Mettre les manquants en liste de souhaits ». |
| **7 — Doublons** (livré le 2026-12-23) | Fusion de deux items, aperçu, ancienne adresse conservée. |
| **8 — Ergonomie** (livré le 2026-12-24) | « Retour » du navigateur, U-007 et U-060 à U-063, aide des champs, passe sur toutes les pages. |
| **8b — Réimpressions et versions** (livré le 2026-12-25) | Listes de valeurs, compte par place, variante du tome, tirage de l'exemplaire. |
| **8c — Langues** (livré le 2026-12-25) | Plusieurs langues par édition, dites dans son libellé et choisies par leur nom. |
| **8d — Univers et séries dérivées** (livré le 2026-12-25) | Œuvre de chaque édition choisie dans l'aperçu d'un import, univers proposé. |
| **8e — Collections d'éditeur** (livré le 2026-12-25) | Une fiche et une relation à la place de deux textes, regroupement, import BnF. |
| **9 — Nettoyage** (livré le 2026-12-26) | Migrations réunies en une seule, base 0.x refusée, documents de phases condensés, [journal des versions](../versions.md) à la place de l'historique de `CLAUDE.md`. |
| **10 — Sortie** | `/audit tout`, correctifs, v1.0.0. |

Des lots 1 à 9, une base existante peut devenir incohérente à chaque changement de type : la recréer (`pg-reset`,
`docker compose down -v`). Depuis le lot 9, le serveur refuse une base d'avant la 1.0 avec un message clair.
