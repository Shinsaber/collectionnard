# Musique — Modèle de données

Paquet **`music`** ([`music.json`](../../server/internal/domains/packages/music.json)), au-dessus de
[`common`](commun.md). Connecteur `music`, source MusicBrainz. Données de démonstration :
[`db/seed_music.sql`](../../db/seed_music.sql) (Discovery de Daft Punk, double vinyle de 2001, 14 pistes).

## Graphe

```mermaid
flowchart LR
    album["Album"]
    release["Édition musicale"]
    track["Piste"]
    artist["Artiste ou personne"]
    label["Label"]
    work["Film, série ou jeu"]

    album -->|"performed_by"| artist
    album -->|"credited"| artist
    album -->|"soundtrack_of"| work
    album -->|"issued_as"| release
    release -->|"released_by"| label
    release -->|"contains_track"| track
    release -.->|"performed_by, si différent"| artist
    track -.->|"performed_by, si différent"| artist
```

La même piste, présente sur un album et sur une compilation, est **le même item**, atteint par deux chemins :

```mermaid
flowchart LR
    vinyl["Discovery, double vinyle"]
    best["Une compilation"]
    song["One More Time"]
    vinyl -->|"contains_track, disc 1, track 1"| song
    best -->|"contains_track, disc 1, track 7"| song
```

## Décisions de conception

- **Un album est un « groupe de parutions »** de MusicBrainz (*release group*) : l'œuvre, sans son support.
- **Une édition musicale est une parution précise** (*release*) : un CD européen de 2016, un vinyle de 1997. C'est elle
  qu'on met en collection.
- **Une piste est un enregistrement** (*recording*), et non une position sur un disque.
- **Artiste et personne sont deux types** : un groupe n'a ni nom ni prénom. `performed_by` et `credited` acceptent les
  deux, et l'import cherche dans les deux avant de créer : un compositeur de films qui joue ses albums n'existe qu'une
  fois.
- **Plusieurs supports par édition** (`formats`), pour un coffret CD et DVD. Ce que porte chaque disque se dit dans les
  notes.
- **La référence catalogue est sur l'édition**, où elle se cherche. Le lien au label ne porte que celle qui diffère.
- **Le numéro imprimé** (« A1 ») se garde dans `printed_number` quand il diffère du rang.
- **Les genres se saisissent à la main** : ceux de MusicBrainz sont sous une licence non commerciale.
- **Un titre venu de MusicBrainz n'a pas de langue déclarée** : il est rangé en français, langue de repli des autres.
- Aucune pochette n'est reprise : la licence de celles du Cover Art Archive n'est pas établie.

## ItemTypes

En gras, les attributs requis. Les attributs présents partout sont décrits dans [commun.md](commun.md).

| Type | UUID | Attributs |
| --- | --- | --- |
| `Artist` | `b…0020` | **`name`**, `sort_name`, `kind` (`person`, `group`, `orchestra`, `choir`, `character`, `other`), `country`, `begin_year`, `end_year`, `disambiguation`, `images` (photo) |
| `Album` | `b…0021` | **`title`**, `primary_type` (`album`, `single`, `ep`, `broadcast`, `other`), `secondary_types` (`compilation`, `soundtrack`, `live`, `remix`…), `genres`, `release_year` (première parution), `description`, `images` (pochette) |
| `Release` | `b…0022` | **`title`**, `formats` (`cd`, `vinyl`, `cassette`, `digital`, `sacd`, `dvd`, `blu_ray`, `other`), `media_count`, `disc_size` (7, 10 ou 12 pouces), `disc_speed` (33, 45 ou 78 tours), `disc_color`, `release_date`, `release_year`, `country`, `barcode`, `catalog_number`, `release_status` (`official`, `promotion`, `bootleg`, `pseudo_release`), `packaging`, `notes`, `images` (recto, verso, disque) |
| `Track` | `b…0023` | **`title`**, `length` (secondes), `isrc` |
| `Label` | `b…0024` | **`name`**, `country`, `disambiguation` |

L'album et l'artiste sont visibles dans la liste du catalogue ; édition, piste et label y sont masqués par défaut.

## RelationTypes

| Nom | UUID | Source → Cible | Attributs du lien |
| --- | --- | --- | --- |
| `performed_by` | `c…0020` | Album, Édition, Piste → Artiste, Personne | `credited_as` (nom crédité, s'il diffère) |
| `issued_as` | `c…0021` | Album → Édition musicale | — |
| `contains_track` | `c…0022` | Édition musicale → Piste | `disc`, `track` (rang), `printed_number` ; complétude |
| `released_by` | `c…0023` | Édition musicale → Label | `catalog_number`, si elle diffère de celle de l'édition |
| `credited` (`common`) | `c…0030` | Album, Piste → Personne, Artiste | **`roles`** : `composer`, `lyricist`, `producer`… |
| `soundtrack_of` (`common`) | `c…0017` | Album → Film, Série, Jeu | — |

## Source : MusicBrainz

Les données de base (artistes, parutions, enregistrements, labels, relations) sont sous CC0. Les tags, les genres, les
notes et les annotations sont sous CC BY-NC-SA : **ils ne sont pas repris**. Accès et limites :
[sources-externes.md](../sources-externes.md).

| Attribut ou relation | MusicBrainz |
| --- | --- |
| Album | release group : `title`, `primary-type`, `secondary-types`, `first-release-date` |
| Édition | release : `title`, `date`, `country`, `status`, `barcode`, `packaging`, `media[].format` (tous les supports, leur nombre et la taille du disque), `label-info` (label, référence) |
| Pistes | `media[].tracks[]` : `position`, `recording.id`, `recording.title`, `length` (millisecondes), `number` imprimé, premier `isrc` |
| Artiste | artist : `name`, `sort-name`, `type`, `country`, `life-span`, `disambiguation` |
| Crédits | `artist-credit[]` : `name` crédité, `artist.id`, `joinphrase` |
| `external_ids.wikidata` | relation URL `wikidata` de l'artiste ou du groupe de parutions |

Restent à saisir : `genres` (données hors CC0), `disc_speed`, `disc_color`, les crédits (`credited`) et `soundtrack_of`.

## Import (connecteur `music`)

Page « Sources externes », sorte de collection « Musique » (`/external/music/*`). Le parcours commun est décrit dans
[sources-externes.md](../sources-externes.md) ; voici ce qui est propre à la musique.

1. **Recherche** d'un album par titre et artiste (« discovery daft punk »). Ses **éditions** sont listées, des plus
   anciennes aux rééditions. Une édition se cherche aussi par titre ou par code-barres.
2. **Aperçu** : l'album, ses artistes, l'édition, ses labels et ses pistes. Les artistes d'une édition ne sont liés que
   s'ils diffèrent de ceux de l'album, ceux d'une piste que s'ils diffèrent de ceux de l'édition (« feat. »,
   compilations). « Various Artists » et « [no label] » ne sont pas repris. Sans album choisi, il vient de l'édition.
3. **Rapprochement** : par MBID ; l'album aussi par QID, le label aussi par nom. Un artiste se cherche par MBID, puis
   QID, aussi parmi les personnes, jamais par son nom.
4. **Bornes** : 100 éditions par album, 1 000 pistes par parution ; seuls les cinq premiers artistes de l'album sont lus
   en détail.
