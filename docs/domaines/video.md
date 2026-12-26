# Films et éditions vidéo — Modèle de données

Paquet **`video`** ([`video.json`](../../server/internal/domains/packages/video.json)), au-dessus de
[`common`](commun.md). Les éditions vidéo servent aussi aux coffrets de [séries](series.md). Connecteur `films` :
Wikidata pour le film, BnF pour les éditions françaises du dépôt légal. Données de démonstration :
[`db/seed_video.sql`](../../db/seed_video.sql) (Amélie et son Blu-ray).

## Graphe

```mermaid
flowchart LR
    universe["Univers ou saga"]
    film["Film"]
    series["Série"]
    release["Édition vidéo"]
    pubcol["Collection d'éditeur"]
    person["Personne"]
    company["Société"]
    episode["Épisode"]

    universe -->|"contains_work"| film
    film -->|"credited"| person
    film -->|"released_as"| release
    series -->|"released_as"| release
    release -->|"published_by"| company
    release -->|"includes_episode"| episode
    pubcol -->|"contains_publication"| release
```

## Décisions de conception

- **Un film est une œuvre**, indépendante de ses éditions.
- **Une édition vidéo est l'objet possédé** : un DVD de 2010, un Blu-ray de 2011, une VHS de 2002. Le type est partagé :
  un film et un coffret de série se rangent dans la même collection.
- **Un coffret de plusieurs films** : plusieurs films mènent à la même édition, `order` donnant leur rang.
- **Plusieurs supports par édition** (`formats`) : un combo Blu-ray et DVD est un seul objet.
- **Personnes et sociétés viennent de `common`** : la même personne relie un livre et son adaptation.
- L'éditeur n'est qu'une relation, jamais un texte libre.
- Aucune jaquette n'est reprise d'une source : les images sont des envois des membres.

## ItemTypes

En gras, les attributs requis. Les attributs présents partout sont décrits dans [commun.md](commun.md).

| Type | UUID | Attributs |
| --- | --- | --- |
| `Film` | `b…0030` | **`title`**, `original_title`, `kind` (`feature`, `animated`, `documentary`, `short`, `tv_film`), `release_year`, `duration` (minutes), `countries`, `original_language`, `genres`, `description`, `images` (affiche) |
| `VideoRelease` | `b…0005` | **`title`**, `formats` (`dvd`, `blu_ray`, `uhd_blu_ray`, `vhs`, `hd_dvd`, `laserdisc`, `other`), `disc_count`, `region`, `edition`, `packaging` (`keep_case`, `steelbook`, `digipak`, `slipcase`, `box_set`, `cardboard`, `other`), `release_date`, `release_year`, `barcode`, `duration`, `audio_languages`, `subtitle_languages`, `aspect_ratio`, `notes` (contenu, bonus), `back_cover`, `images` (recto, verso, disque) |

Le film porte les identifiants `wikidata`, `bnf_ark` (sa notice d'œuvre) et `imdb` ; l'édition, `bnf_ark`.

## RelationTypes

| Nom | UUID | Source → Cible | Attributs du lien |
| --- | --- | --- | --- |
| `released_as` | `c…0004` | Film, Série → Édition vidéo | `order` (rang dans un coffret) |
| `credited` (`common`) | `c…0030` | Film → Personne ou Artiste | **`roles`**, `character`, `order` (rang au générique) |
| `published_by` (`common`) | `c…0031` | Édition vidéo → Société | **`roles`** : `publisher`, `distributor` |
| `contains_publication` (`common`) | `c…0018` | Collection d'éditeur → Édition vidéo | `order` (numéro, facultatif) |

Rôles employés : `director`, `writer`, `actor`, `composer`, `cinematographer`, `producer`, `film_editor`. Le monteur a
pour clé `film_editor`, pour ne pas se lire « éditeur ».

## Sources

Licences et accès : [sources-externes.md](../sources-externes.md).

| Attribut ou relation | Wikidata (CC0) | BnF (Licence Ouverte), notice vidéo |
| --- | --- | --- |
| Film : `title`, `description` | Libellés et descriptions fr et en ; `P1476` titre original | 500 `$a` titre de l'œuvre (*) |
| `kind`, `genres` | `P31`, `P136` | — |
| `release_year`, `duration` | `P577` (plus ancienne date), `P2047` (minutes) | — |
| `countries`, langue | `P495` → `P297`, `P364` → `P218` | 101 `$c` langue originale (*) |
| Notice d'œuvre | `P268` | 500 `$3` des éditions ; index `bib.work2bib` |
| `credited` | `P57` réalisation, `P58` scénario, `P86` musique, `P344` image, `P161` interprétation | 700 à 702 `$4` : 300 réalisation, 690 scénario, 230 musique, 160 production, 005 interprétation (*) |
| Édition | — | 073 EAN, 200 `$a` titre et `$e` mention (à défaut 205), 100 année, 215 support, disques, zone, durée, format d'image (`$c`) et matériel (`$e`), 101 langues (`$a` audio, `$j` sous-titres), 300 notes « Contient… », 410 collection d'éditeur, 712 `$4` 650 éditeur et 310 distributeur (à défaut 210 ou 214 `$c`) |

(*) Lu seulement quand le film est créé depuis la notice. `packaging` et `release_date` restent à saisir : aucune source
ne les donne.

## Import (connecteur `films`)

Page « Sources externes », sorte de collection « Films » (`/external/films/*`). Le parcours commun est décrit dans
[sources-externes.md](../sources-externes.md) ; voici ce qui est propre aux films.

1. **Recherche** d'un film sur Wikidata. Ses **éditions vidéo** viennent de sa notice d'œuvre BnF, des plus récentes aux
   plus anciennes (150 au plus ; sans notice d'œuvre, recherche par titre). Une édition se cherche aussi par titre ou
   par code-barres.
2. **Aperçu** : le film, son générique (réalisation, scénario, musique et image cochés ; dix premiers interprètes, les
   cinq premiers cochés), l'édition et ses sociétés.
3. **Édition choisie seule** : son film est retrouvé par la notice d'œuvre BnF. À défaut, un film est créé depuis la
   notice. Une notice sans œuvre (500 `$3`) donne l'édition sans film.
4. **Rapprochement** : QID ou ARK, une personne aussi parmi les artistes ; les sociétés par ARK, puis par nom. **Jamais
   par EAN** : TF1 Vidéo a réutilisé 3384442017220 pour deux VHS.
