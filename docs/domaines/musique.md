# Collections musique (CD, vinyles…) — Modèle de données

Phase 3, lot P3-4 (2026-10-17), remis à plat au lot 4 de la version 1.0 (2026-12-23). Paquet de domaine `music` (`server/internal/domains/packages/music.json`),
requis : `common`, connecteur `music` (source **MusicBrainz**).

## Décisions de conception

- **Album** = « groupe de parutions » MusicBrainz (*release group*) : l'œuvre (OK Computer), indépendante du support.
- **Édition musicale** (`Release`) = une parution précise, l'objet qu'on possède : CD européen de 2016, vinyle de 1997…
  (format, pays, date, label, référence catalogue, code-barres). C'est elle qu'on met en collection.
- **Piste** (`Track`) = un *enregistrement* MusicBrainz (*recording*), en item : la même piste présente sur l'album et
  sur une compilation est **le même item**, atteint par deux chemins (graphe libre, comme un épisode sur une saison et
  sur un DVD). Liée à l'édition par `contains_track` {`disc`, `track`, `printed_number`}.
- **Artiste** (`Artist`) : personne ou groupe, à part du type `Person` (nom obligatoire, inadapté à un groupe). Mais
  `performed_by` et `credited` acceptent les deux : une personne déjà créditée à un film n'est pas créée une seconde fois.
- **Supports** : une édition peut en réunir plusieurs (`formats` : CD et DVD d'un coffret).
- **Label** (`Label`) : maison de disques, liée à l'édition avec la référence catalogue.
- Pas d'images reprises : la licence des pochettes du Cover Art Archive n'est pas établie (« use at your own risk ») ;
  les images restent des envois.

```
Album (release group)
├── performed_by {credited_as} ──▶ Artiste ou Personne
├── credited {roles} ──▶ Personne ou Artiste   (compositeur, parolier, producteur…)
├── soundtrack_of ──▶ Film / Série / Jeu       (bande originale)
└── issued_as ──▶ Édition musicale (release)
                  ├── released_by {catalog_number} ──▶ Label
                  ├── performed_by ──▶ Artiste        (si le crédit diffère de l'album)
                  └── contains_track {disc, track, printed_number} ──▶ Piste (recording)
                                                           └── performed_by ──▶ Artiste (si différent)
```

## ItemTypes

| Type      | UUID      | Attributs                                                                                                     |
| --------- | --------- | ------------------------------------------------------------------------------------------------------------- |
| `Artist`  | `b…0020`  | `name`*, `sort_name`, `kind` (person, group, orchestra, choir, character, other), `country`, `begin_year`, `end_year`, `disambiguation`, `images` |
| `Album`   | `b…0021`  | `title`* (texte par langue), `primary_type` (album, single, ep, broadcast, other), `secondary_types` (compilation, soundtrack, live, remix, dj_mix, mixtape, demo…), `genres` (saisis à la main), `release_year` (première parution), `description`, `images` |
| `Release` | `b…0022`  | `title`* (texte par langue), `formats` (un ou plusieurs : cd, vinyl, cassette, digital, sacd, dvd, blu_ray, other), `media_count`, `disc_size` (7, 10, 12 pouces), `disc_speed` (33, 45, 78 tours), `disc_color`, `release_date`, `release_year`, `country`, `barcode` (liste : un par réédition), `catalog_number`, `release_status` (official, promotion, bootleg, pseudo_release), `packaging` (jewel_case, slim_case, digipak, cardboard, gatefold, book, keep_case, box_set, other), `notes`, `images` (recto, verso, disque) |
| `Track`   | `b…0023`  | `title`* (texte par langue), `length` (secondes), `isrc` |
| `Label`   | `b…0024`  | `name`*, `country`, `disambiguation` |

Tous portent `external_ids` (`musicbrainz` : MBID ; `wikidata` pour Artiste et Album) et `sources`
(`[{ source: musicbrainz|manual, retrieved_at }]`).

## RelationTypes

| Nom               | Source → Cible                    | Attributs                                   |
| ----------------- | --------------------------------- | ------------------------------------------- |
| `performed_by`    | Album / Édition / Piste → Artiste ou Personne | `credited_as` (nom crédité, s'il diffère)   |
| `issued_as`       | Album → Édition musicale          | —                                           |
| `contains_track`  | Édition musicale → Piste          | `disc`, `track` (rang : `x-sort`), `printed_number` (« A1 », s'il diffère) |
| `released_by`     | Édition musicale → Label          | `catalog_number`, si elle diffère de celle de l'édition |
| `credited` (`common`) | Album / Piste → Personne ou Artiste | `roles` (composer, lyricist, producer…) |
| `soundtrack_of` (`common`) | Album → Film / Série / Jeu    | —                                           |

## Source : MusicBrainz

Vérifié le 2026-10-17 (voir [`docs/sources-externes.md`](../sources-externes.md)) : les **données de base** (artistes, groupes de parutions,
parutions, enregistrements, labels, relations) sont sous **CC0** ; les **tags, associations de genres, notes et
annotations** des utilisateurs sont sous CC BY-NC-SA 3.0 (non commercial) : **non repris** (pas de genre importé). API
sans clé, User-Agent avec contact obligatoire, 1 requête par seconde.

| Attribut / relation               | MusicBrainz                                                                 |
| --------------------------------- | --------------------------------------------------------------------------- |
| Album `title`, types, année        | release group : `title`, `primary-type`, `secondary-types`, `first-release-date` |
| Édition                            | release : `title`, `date`, `country`, `status`, `barcode`, `packaging`, `media[].format`, `label-info` |
| Pistes                             | `media[].tracks[]` : `position`, `recording.id`, `recording.title`, `length` (ms) |
| Artiste                            | artist : `name`, `sort-name`, `type`, `country`, `life-span`, `disambiguation` |
| Crédits                            | `artist-credit[]` (`name` crédité, `artist.id`, `joinphrase`)               |
| `external_ids.wikidata`            | relation URL `wikidata` de l'artiste ou du groupe de parutions             |

## Import (connecteur `music`)

Page admin « Sources externes », sorte de collection « Musique » (`/external/music/*`) :

1. **Album** cherché par titre et artiste (« discovery daft punk ») ; une fois choisi, ses **éditions** sont listées, des
   plus anciennes aux rééditions (supports, pays, label, référence, code-barres). Une édition se cherche aussi par titre ou
   par **code-barres** (EAN / UPC, clé de contrôle vérifiée).
2. **Aperçu** : album (types, première année, Wikidata), artistes de l'album (dates, pays, Wikidata), édition (format,
   nombre de supports, date, pays, code-barres, référence, statut, conditionnement), labels (`released_by` avec la
   référence si elle diffère), pistes (`contains_track` : disque, piste, numéro imprimé ; durée en secondes, premier ISRC). Les artistes d'une
   édition ou d'une piste ne sont liés que s'ils diffèrent de ceux de l'album (« feat. », compilations). Sans album choisi,
   l'album vient de l'édition.
3. **Rapprochement** : par MBID (QID Wikidata en second pour l'album), labels aussi par nom ; un artiste aussi parmi les
   personnes (MBID, QID) ; une piste déjà importée par
   une autre édition est la même (enregistrement MusicBrainz). Seuls les champs vides sont complétés.

Exemple : `db/seed_music.sql` (Discovery de Daft Punk, double vinyle Virgin 2001, 14 pistes).
