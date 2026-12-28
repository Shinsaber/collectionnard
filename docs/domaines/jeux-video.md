# Jeux vidéo — Modèle de données

Paquet **`games`** ([`games.json`](../../server/internal/domains/packages/games.json)), au-dessus de
[`common`](commun.md). Connecteur `games` : Wikidata pour le jeu, ses plateformes et ses sociétés, BnF pour les éditions
françaises du dépôt légal. Données de démonstration : [`db/seed_games.sql`](../../db/seed_games.sql) (Mario Kart 8
Deluxe).

## Graphe

```mermaid
flowchart LR
    saga["Saga"]
    game["Jeu"]
    other["Autre jeu : extension, remaster, remake"]
    release["Édition de jeu"]
    platform["Plateforme"]
    company["Société"]
    person["Personne ou artiste"]

    saga -->|"contains_work"| game
    game -->|"extended_by, reworked_as"| other
    game -->|"credited"| person
    game -->|"game_released_as"| release
    game -->|"on_platform"| platform
    release -->|"on_platform"| platform
    game -->|"published_by"| company
    release -->|"published_by"| company
    platform -->|"published_by, manufacturer"| company
```

Une collection « mes jeux Switch » se lit dans le graphe, sans champ « console » recopié :

```mermaid
flowchart LR
    mk8["Mario Kart 8"]
    deluxe["Mario Kart 8 Deluxe"]
    cart["Mario Kart 8 Deluxe, cartouche"]
    switch["Nintendo Switch"]
    nintendo["Nintendo"]
    mk8 -->|"reworked_as"| deluxe
    deluxe -->|"game_released_as"| cart
    cart -->|"on_platform"| switch
    switch -->|"published_by, manufacturer"| nintendo
```

## Décisions de conception

- **Un jeu est une œuvre**, toutes plateformes et éditions confondues.
- **Une édition de jeu est l'objet possédé** : une cartouche, un disque, un code de téléchargement.
- **Extensions, remasters et remakes sont des jeux comme les autres**, reliés à l'original. Leur nature est un champ du
  jeu (`kind`), pour le filtrer ; la relation ne la répète pas.
- **Une compilation** est une édition atteinte par plusieurs jeux, `order` donnant leur rang.
- **Une plateforme est un item rattaché à la société qui la fabrique.** Le même Nintendo édite le jeu et fabrique la
  console.
- **Un seul support par édition** (`format`), à la différence de la vidéo et de la musique.
- **Éditions françaises seulement** à l'import : c'est ce que la BnF décrit. libretro-database est une piste pour les
  autres.
- Aucune jaquette n'est reprise d'une source.

## ItemTypes

En gras, les attributs requis. Les attributs présents partout sont décrits dans [commun.md](commun.md).

| Type | UUID | Attributs |
| --- | --- | --- |
| `Game` | `b…0040` | **`title`**, `original_title`, `kind` (`original`, `expansion`, `enhanced`, `remaster`, `remake`, `port`, `compilation`), `release_year`, `genres`, `game_modes` (`single_player`, `multiplayer`, `cooperative`, `split_screen`, `pvp`), `pegi` (3, 7, 12, 16, 18), `description`, `images` (jaquette) |
| `GameRelease` | `b…0041` | **`title`**, `format` (`cartridge`, `optical_disc`, `card`, `download_code`, `digital`, `other`), `region` (`pal`, `ntsc_u`, `ntsc_j`, `region_free`, `other`), `edition`, `release_year`, `release_date`, `pegi`, `barcode`, `languages`, `notes`, `back_cover`, `images` (recto, verso, support) |
| `Platform` | `b…0042` | **`name`**, `kind` (`home_console`, `handheld`, `hybrid`, `computer`, `mobile`, `arcade`, `other`), `release_year`, `discontinued_year`, `images` (photo) |

Le jeu porte les identifiants `wikidata` et `bnf_ark` ; l'édition, `bnf_ark` ; la plateforme, `wikidata`.

## RelationTypes

| Nom | UUID | Source → Cible | Attributs du lien |
| --- | --- | --- | --- |
| `game_released_as` | `c…0040` | Jeu → Édition de jeu | `order` (rang dans une compilation) |
| `on_platform` | `c…0041` | Jeu, Édition de jeu → Plateforme | — |
| `extended_by` | `c…0042` | Jeu → Jeu (extension) | — |
| `reworked_as` | `c…0043` | Jeu → Jeu (remaster, remake, portage…) | — |
| `published_by` (`common`) | `c…0031` | Jeu, Édition de jeu, Plateforme → Société | **`roles`** : `developer`, `publisher`, `distributor`, `manufacturer` |
| `credited` (`common`) | `c…0030` | Jeu → Personne ou Artiste | **`roles`** : `director`, `writer`, `composer`… |

## Sources

Licences et accès : [sources-externes.md](../sources-externes.md).

| Élément | Wikidata (CC0) | BnF (Licence Ouverte) |
| --- | --- | --- |
| Jeu | `P31` jeu vidéo (`Q7889`), libellés, `P577` date, `P136` genres, `P404` modes, `P908` PEGI | — |
| Sociétés du jeu | `P178` développeur, `P123` éditeur | 712 `$4` : 635 développement, 650 édition, 310 distribution ; à défaut 210 ou 214 `$c` |
| Équipe, saga | `P57` réalisation, `P58` scénario, `P86` musique ; `P179` vers une série de jeux (`Q7058673`) | — |
| Extensions, reprises | `P8646` extension de, `P144` basé sur (seulement vers un jeu) ; nature lue en `P31` | — |
| Plateformes | `P400` ; pour chacune, `P176` fabricants (trois au plus), `P571` (à défaut `P577`) et `P2669` dates, `P31` classe | 215 : « 1 cartouche (Nintendo Switch) » ; à défaut 500 `$q` |
| Édition | — | 073 EAN, 200 titre, 205 mention, 215 support et matériel (`$e`), 101 langues, 300 notes « Contient… » |

Classes lues en `P31` : extension `Q209163`, contenu téléchargeable `Q1066707`, remaster `Q65963104`, remake `Q4393107`,
compilation `Q16070115`. Une notice est retenue si sa zone 230 commence par « Jeu », si sa zone 608 dit « jeu vidéo »,
ou, sans type, si son support est celui d'un jeu. Restent à saisir : `region`, `release_date` et le PEGI d'une édition,
et la nature `original` d'un jeu.

## Import (connecteur `games`)

Page « Sources externes », sorte de collection « Jeux vidéo » (`/external/games/*`). Le parcours commun est décrit dans
[sources-externes.md](../sources-externes.md) ; voici ce qui est propre aux jeux.

1. **Recherche** d'un jeu sur Wikidata. Ses **éditions françaises** viennent de la BnF, des plus récentes aux plus
   anciennes : seulement les notices dont le titre contient le sien, 150 au plus. Une édition se trouve aussi par
   code-barres ; la BnF a parfois perdu le zéro initial d'un UPC, les deux formes sont donc cherchées.
2. **Aperçu** : le jeu, sa saga, son équipe (dix personnes au plus), son jeu d'origine, ses sociétés, ses plateformes
   rattachées à leur constructeur, et ses éditions. La plateforme d'une édition est lue dans la notice ; à défaut, c'est
   celle du jeu s'il n'en a qu'une. Une plateforme inconnue de Wikidata est créée au nom lu dans la notice.
3. **Une même société** n'est proposée qu'une fois : le « Nintendo co. » de la BnF rejoint le « Nintendo » de Wikidata,
   le nom étant comparé sans suffixe juridique. « Nintendo France » reste une société à part.
4. **Édition choisie seule** : son jeu est retrouvé sur Wikidata si son libellé est le titre de la notice.
5. **Rapprochement** : QID ou ARK ; sociétés et plateformes aussi par nom, sans casse ni accents.

**Limites.** Les voix ne sont pas reprises : elles sont souvent des dizaines. Wikidata ne dit pas toujours qu'un jeu est
un remaster (*The Last of Us Remastered* n'y est que « jeu vidéo ») : le lien à l'original est repris, la nature reste à
saisir.
