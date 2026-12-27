# Séries — Modèle de données

Paquet **`tv`** ([`tv.json`](../../server/internal/domains/packages/tv.json)), au-dessus de [`video`](video.md), qui
apporte les éditions vidéo, et de [`common`](commun.md). Connecteur `series` : Wikidata, TVmaze à défaut, BnF pour les
coffrets. Données de démonstration : [`db/seed.sql`](../../db/seed.sql) (Breaking Bad).

## Graphe

```mermaid
flowchart LR
    series["Série"]
    broadcaster["Diffuseur"]
    season["Saison"]
    order["Ordre d'épisodes"]
    season2["Saison propre à cet ordre"]
    episode["Épisode"]
    release["Édition vidéo"]
    person["Personne"]

    series -->|"broadcast_on"| broadcaster
    series -->|"credited"| person
    series -->|"contains_season"| season
    season -->|"contains_episode"| episode
    series -->|"ordered_as"| order
    order -->|"contains_season"| season2
    season2 -->|"arranges_episode"| episode
    order -->|"arranges_episode"| episode
    series -->|"released_as"| release
    release -->|"includes_episode"| episode
```

Un épisode n'existe qu'une fois. On l'atteint par sa saison, par un coffret et par un autre ordre : c'est l'exemple type
du graphe à plusieurs chemins.

```mermaid
flowchart LR
    bb["Breaking Bad"]
    s1["Saison 1"]
    dvd["Coffret Intégrale"]
    e1["Chute libre"]
    e2["Cat's in the Bag..."]
    bb -->|"contains_season, order 1"| s1
    bb -->|"released_as"| dvd
    s1 -->|"contains_episode, number 1"| e1
    s1 -->|"contains_episode, number 2"| e2
    dvd -->|"includes_episode, disc 1, track 1"| e1
    dvd -->|"includes_episode, disc 1, track 2"| e2
```

## Décisions de conception

- **La saison est rattachée à la série**, pas à sa diffusion. Le diffuseur est un item partagé : AMC est le même pour
  toutes ses séries, et les années de diffusion sont sur le lien.
- **Le numéro d'un épisode est sur le lien seulement.** Il dépend de la saison qui le contient. Sur l'item, « 5. Titre »
  s'afficherait au rang 2 d'une saison DVD. Le libellé d'un épisode est donc son titre.
- **L'ordre de référence est la première diffusion**, directement sous la série. La saison 0 réunit les épisodes
  spéciaux, et ceux dont aucune source ne dit la saison.
- **Un autre ordre est un item** (`EpisodeOrder`) qui possède ses propres saisons, avec leur nom et leur image. Il mène
  aux mêmes épisodes.
- **Deux relations vers l'épisode.** Seule `contains_episode` compte dans la complétude : un épisode possédé ne compte
  pas une seconde fois dans un autre ordre.
- Un coffret dit déjà son ordre par le disque et la piste. Un ordre `dvd` ne sert que si la numérotation imprimée
  diffère.
- Un ordre se saisit à la main : aucun connecteur ne le remplit.

### Numéroter un épisode

`contains_episode` et `arranges_episode` portent `number`, `part` et `number_end`.

| Cas | Représentation |
| --- | --- |
| Ordre différent | L'épisode 5 de la saison 1 diffusée porte `{number: 2}` dans la saison 1 du DVD |
| Deux épisodes réunis en un | Les deux liens ont le même `number`, avec `part: 1` et `part: 2` |
| Épisode double, compté pour deux | Un seul lien, `{number: 1, number_end: 2}` |
| Numérotation absolue | `{number: 27}`, de l'ordre directement vers l'épisode, sans saison |

## ItemTypes

En gras, les attributs requis. Les attributs présents partout sont décrits dans [commun.md](commun.md).

| Type | UUID | Attributs |
| --- | --- | --- |
| `Series` | `b…0001` | **`title`**, `original_title`, `description`, `start_year`, `end_year`, `status`, `countries`, `original_language`, `genres`, `season_count`, `episode_count`, `images` (affiche, bannière, capture) |
| `Broadcaster` | `b…0002` | **`name`**, `kind` (`tv`, `cable`, `streaming`, `web`), `country`, `images` (logo) |
| `Season` | `b…0003` | **`number`**, `title`, `release_year`, `description`, `episode_count`, `images` (affiche) |
| `Episode` | `b…0004` | **`title`**, `original_title`, `description`, `air_date`, `duration` (minutes) |
| `EpisodeOrder` | `b…0006` | **`title`**, `kind` (`dvd`, `streaming`, `absolute`, `production`, `story_arc`, `regional`, `other`), `description` |

Le libellé d'une saison est son titre, sinon « #1 ». Hors la série, ces types sont masqués par défaut dans la liste du
catalogue.

## RelationTypes

| Nom | UUID | Source → Cible | Attributs du lien |
| --- | --- | --- | --- |
| `broadcast_on` | `c…0001` | Série → Diffuseur | `start_year`, `end_year` |
| `contains_season` | `c…0002` | Série, Ordre d'épisodes → Saison | `order` (rang) ; complétude |
| `contains_episode` | `c…0003` | Saison → Épisode | `number`, `part` (rang), `number_end` ; complétude |
| `ordered_as` | `c…0006` | Série → Ordre d'épisodes | — |
| `arranges_episode` | `c…0007` | Ordre d'épisodes, Saison → Épisode | `number`, `part` (rang), `number_end` |
| `includes_episode` | `c…0005` | Édition vidéo → Épisode | `disc`, `track` (rang) ; complétude |
| `released_as` (`video`) | `c…0004` | Série, Film → Édition vidéo | `order` (rang) |
| `credited` (`common`) | `c…0030` | Série → Personne ou Artiste | **`roles`** (`creator`, `actor`…), `character`, `order` |

## Sources

Licences et accès : [sources-externes.md](../sources-externes.md).

| Élément | Wikidata (CC0) | TVmaze (CC BY-SA), à défaut | BnF (Licence Ouverte) |
| --- | --- | --- | --- |
| Série | `P31` série télévisée (six classes), `P580` début (à défaut `P577`), `P582` fin, qui rend la série « terminée », `P2437` saisons, `P1113` épisodes, `P495` pays, `P364` langue, `P345` IMDb, `P8600` TVmaze, `P136` genres | `lookup/shows?imdb=` : état de parution, si TVmaze est interrogé | — |
| Diffuseurs | `P449` diffuseur d'origine, de la série et de ses saisons ; années en `P580` / `P582` ; pays `P17` | — | — |
| Saisons | `P527` de la série (rang `P1545`) de classe saison (télévisée, d'anime, de web-série), 60 au plus ; année, `P1113` épisodes | `shows/{id}/seasons` | — |
| Épisodes | `P527` de la saison (rang `P1545`), ou de la série elle-même ; libellés fr et en, `P577` date, `P2047` durée | `shows/{id}/episodes`, titres anglais | — |
| Générique | `P170` création, `P161` interprétation | — | — |
| Coffrets | — | — | Notices vidéo, par titre ou EAN ; saisons lues en 200 `$h`, `$i` et `$e` |

## Import (connecteur `series`)

Page « Sources externes », sorte de collection « Séries » (`/external/series/*`). Le parcours commun à tous les
connecteurs est décrit dans [sources-externes.md](../sources-externes.md) ; voici ce qui est propre aux séries.

1. **Recherche** d'une série sur Wikidata. Ses **coffrets** sont listés depuis la BnF (« Breaking bad — Intégrale de la
   saison 1 »), ou trouvés par titre ou code-barres.
2. **Aperçu** : la série, ses diffuseurs, ses saisons et leurs épisodes, les créateurs et dix premiers interprètes, le
   coffret et son éditeur. Le coffret est lié à chaque épisode de ses saisons : « Saison finale » désigne la dernière,
   « L'intégrale de la série » toutes, sauf la saison 0. Le disque et le rang de chaque épisode restent à saisir.
3. **Épisodes sans saison** : Wikidata donne souvent à la série elle-même ses épisodes, surtout pour une mini-série. Ils
   vont en saison 1 si la série n'a pas de vraie saison, en saison 0 sinon ; mais dans leur saison, quand TVmaze la
   connaît. Un film ou une série dérivée, « partie » de la série eux aussi, sont écartés.
4. **Épisodes manquants** : TVmaze est interrogé si la série a un identifiant IMDb, sauf quand Wikidata a tous les
   épisodes qu'il annonce (`P1113`) pour chacune de ses saisons. Il n'ajoute que les numéros absents, et les saisons que
   Wikidata ne connaît pas ; ses épisodes spéciaux sont écartés. Si les deux sources numérotent une saison autrement,
   ces ajouts sont décochés, marqués « numéro à vérifier ». Si TVmaze ne répond pas, l'aperçu se fait avec Wikidata seul
   et dit que des épisodes peuvent manquer : le refaire plus tard les ajoute.

```mermaid
flowchart TD
    part["Partie d'une série sur Wikidata"] --> kind{"Sa classe ?"}
    kind -->|"saison"| season["Saison, avec ses épisodes"]
    kind -->|"épisode"| known{"TVmaze connaît<br/>sa saison ?"}
    kind -->|"film, série, autre"| out["Écartée"]
    known -->|"oui"| its["Dans cette saison"]
    known -->|"non"| real{"La série a de<br/>vraies saisons ?"}
    real -->|"non"| one["Saison 1"]
    real -->|"oui"| zero["Saison 0"]
```

5. **Coffret choisi seul** : la série est retrouvée sur Wikidata si son libellé français ou anglais est le titre du
   coffret.
6. **Rapprochement** : la série par QID ou ARK ; une saison par l'identifiant de sa source (QID ou TVmaze), sinon par son
   numéro dans la série ; un épisode par cet identifiant, sinon par son numéro dans la saison **et** sa date (à un jour
   près) ou son titre. Un épisode dont le numéro est pris par un autre est décoché, marqué « numéro à vérifier ».
   Un coffret se rapproche par ARK ; un diffuseur par son QID, sinon par son nom. L'identifiant IMDb ne sert pas à
   rapprocher.
