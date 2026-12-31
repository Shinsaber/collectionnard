# Sources de données externes

Licences et conditions d'utilisation relues en ligne le 2026-12-26 ; les constats des connecteurs gardent leur date. Une
page qui refuse la lecture automatique est signalée. Elles évoluent : **les revérifier avant tout import massif ou
toute intégration**. Ce document n'est pas un avis juridique.

**Règle du projet** (décision du 2026-10-16) : sources **ouvertes uniquement**. Une clé d'API gratuite est acceptable,
pas des conditions propriétaires ou non commerciales. Voir [décisions, § 3](decisions.md#3-domaines-et-imports).

## Vue d'ensemble

| Domaine (paquet) | Connecteur | Sources | Ce que chacune apporte |
| --- | --- | --- | --- |
| BD, manga, comics (`books`) | `bd-manga` | Wikidata (CC0) | L'œuvre, son univers, ses auteurs |
| | | BnF (Licence Ouverte) | Les éditions françaises, leurs tomes, éditeurs et collections d'éditeur ; à défaut, l'œuvre et ses auteurs |
| Romans (`books`) | `novels` | Wikidata (CC0) | Le roman, son cycle, son univers, ses auteurs |
| | | BnF (Licence Ouverte) | Les éditions, leurs tomes, éditeurs, collections, traducteurs, illustrateurs, préfaciers ; à défaut, le roman et ses auteurs |
| Musique (`music`) | `music` | MusicBrainz (CC0 pour les données de base) | L'album, ses parutions, pistes, artistes et labels |
| Films (`video`) | `films` | Wikidata (CC0) | Le film et son générique |
| | | BnF (Licence Ouverte) | Les éditions vidéo, leurs éditeurs et collections ; à défaut, le film et son générique |
| Séries (`tv`) | `series` | Wikidata (CC0) | La série, ses diffuseurs, saisons, épisodes, créateurs et interprètes |
| | | TVmaze (CC BY-SA) | Les épisodes que Wikidata n'a pas, l'état de parution |
| | | BnF (Licence Ouverte) | Les coffrets, reliés aux épisodes des saisons qu'ils contiennent |
| Jeux vidéo (`games`) | `games` | Wikidata (CC0) | Le jeu, sa saga, son équipe, son jeu d'origine, ses sociétés, ses plateformes et leurs constructeurs |
| | | BnF (Licence Ouverte) | Les éditions françaises, leurs sociétés et leur plateforme |

Aucune image n'est reprise, ni aucun texte de Wikipédia. La correspondance des champs est décrite par domaine :
[livres](domaines/livres.md), [séries](domaines/series.md), [vidéo](domaines/video.md),
[musique](domaines/musique.md), [jeux vidéo](domaines/jeux-video.md) ; les types partagés sont dans
[commun](domaines/commun.md).

## Parcours commun d'un import

Tous les connecteurs suivent le même chemin, sur la page « Sources externes » et dans l'API (`/external/{connector}/…`,
tag `External` de [`api/openapi.yaml`](../api/openapi.yaml)).

```mermaid
flowchart TD
  A["Recherche d'une œuvre, d'éditions, ou des deux"] --> B["Aperçu : lecture des sources"]
  B --> C["Rapprochement avec le catalogue"]
  C --> D["Sélection et corrections"]
  D -->|"Autre œuvre ou autre univers (livres)"| B
  D --> E{"Rôle du compte"}
  E -->|"Admin ou contributeur"| F["Simulation : rapport, aucune écriture"]
  F -->|"Erreurs, ou retour"| D
  F -->|"Aucune erreur"| G["Import en une transaction"]
  E -->|"Autre membre"| H["Proposition : quota, puis simulation par le serveur"]
  H --> I["Relecture par un contributeur ou un admin"]
```

1. **Recherche** (`works`, `editions`). Une œuvre se cherche par titre (un album, aussi par artiste). Une édition se
   cherche par titre, par ISBN (livres) ou par code-barres (les autres), clé de contrôle vérifiée. L'œuvre choisie fait
   lister ses éditions ; pour `bd-manga`, son titre lance la recherche d'éditions.
2. **Aperçu** (`preview`). Le serveur lit l'œuvre et les éditions choisies, puis propose des items et des relations.
   Sans œuvre choisie, il cherche celle de l'édition.
3. **Rapprochement**. Chaque item proposé est nouveau, à compléter ou à jour.
4. **Sélection et corrections**. Tout se coche et se décoche, et chaque item coché se corrige avec le formulaire de son
   type. La correction remplace tous les attributs proposés ; le rang d'un tome ou d'une saison suit son numéro corrigé.
   Pour les livres, l'œuvre de chaque édition et l'univers se changent aussi : l'aperçu est alors refait.
5. **Simulation**, puis **import** (`import`, avec ou sans `dry_run`). La sélection passe par l'import du catalogue, en
   tout ou rien. Une simulation refusée dit, pour chaque erreur, l'item ou la relation en cause et la valeur refusée, et
   les montre dans le graphe des relations : un élément se corrige ou se retire sur place, puis la simulation se refait.
   Une simulation réussie montre dans le même graphe ce qui sera importé, et ce que le catalogue a déjà.
6. **Proposition** (`propose`) pour un membre : la même sélection est soumise à la modération.

### Droits et prérequis

- Rechercher et voir un aperçu : tout compte connecté.
- Importer : admins et contributeurs. Le menu « Sources externes » leur est réservé ; un membre y vient depuis la page
  « Propositions » ou le scanner.
- Proposer : tout compte connecté, dans les limites communes aux propositions (20 créations en 24 heures, nombre de
  propositions en attente réglé par `PROPOSAL_QUOTA`).
- Le paquet de domaine doit être installé. Le connecteur trouve ses types par leur identifiant de paquet, puis par leur
  nom technique ; s'il en manque un, il répond 409 `connector_unavailable` et nomme les absents.

### Règles de rapprochement

- **Par identifiant d'abord** : QID Wikidata, ARK BnF, MBID MusicBrainz, identifiant TVmaze, et ISBN pour un tome. Le
  premier qui correspond l'emporte.
- **Par nom, sans casse ni accents**, seulement pour les sociétés, les labels, les diffuseurs et les plateformes. Une
  œuvre ou un univers tirés d'un titre, faute d'identifiant, se cherchent par ce titre et dans leur seul type.
- **Jamais par nom** pour une personne ou un artiste. Une personne se cherche aussi parmi les artistes, et inversement,
  par identifiant.
- **Jamais par code-barres** : plusieurs éditions peuvent porter le même.
- Un item du catalogue **garde ses valeurs et ses tags**. Seuls ses champs vides, les langues manquantes d'un texte et
  les identifiants manquants sont remplis ; un ISBN ou un code-barres de plus s'ajoute à sa liste.
- Une relation existante est réutilisée, et seuls ses champs vides sont remplis : ses rôles ne changent pas.
- Une relation est écrite si l'un de ses bouts est coché et l'autre coché ou déjà au catalogue.
- Une clé ou une valeur d'énumération absente du schéma du type est laissée de côté.

### Provenance et liens

Le champ `sources` de chaque item importé garde la source et la date de récupération, ce que demande la BnF.
Une source déjà notée garde sa première date.

Chaque item reçoit aussi, dans son champ « Liens » (`x-widget: links`), les adresses des fiches qui ont servi :
Wikidata, articles Wikipédia français et anglais, BnF, MusicBrainz, TVmaze et IMDb. Elles sont déduites de ses
identifiants et de sa fiche source ; les adresses des articles arrivent avec l'entité Wikidata, sans requête de plus. Un
item déjà au catalogue garde ses liens et reçoit ceux qui lui manquent, comparés par adresse. Seul le lien vers
Wikipédia est repris, jamais le texte (CC BY-SA).

### Accès aux sources

Le code est dans `server/internal/external/` : client HTTP commun, un client par source, connecteurs dans `connectors/`.
Le serveur interroge les sources lui-même, jamais le navigateur.

- **User-Agent** : `EXTERNAL_USER_AGENT`, par défaut
  `Collectionnard/1.0 (+https://github.com/Shinsaber/collectionnard)`. Wikimedia et MusicBrainz demandent un nom et un
  contact : une instance y met les siens.
- **Délais** : 20 s par appel à une source, 2 min pour toute une requête (recherche, aperçu ou import).
- **Par compte** : 300 demandes par heure (429 `rate_limited`, admins exemptés), dont deux à la fois ; la suivante attend
  son tour. Une demande abandonnée ne retarde pas les autres (S-033).
- **Réponses** : 20 Mio au plus, gardées 15 min en mémoire. L'aperçu puis l'import d'une même sélection n'interrogent
  donc les sources qu'une fois. Le cache tient dans 64 Mio et 256 réponses, les plus anciennes sortent d'abord ; une
  réponse de plus de 4 Mio n'y entre pas (S-035).
- **Source injoignable** : 502 `external_unavailable`, sans résultat partiel. Exceptions : le détail d'un artiste
  MusicBrainz, facultatif, et TVmaze, qui ne fait que compléter Wikidata. Une série qu'elle ne connaît pas ne change
  rien ; en panne, elle est nommée dans `unavailable_sources` et l'aperçu avertit que des épisodes manquent. Un import
  qui a retenu un de ses épisodes reçoit, lui, le 502.

| Source | Adresse | Écart entre deux requêtes | Nouvel essai |
| --- | --- | --- | --- |
| Wikidata | `www.wikidata.org/w/api.php` | 0,35 s, une requête à la fois | Un, après un 429 ou un 503, 5 s plus tard |
| BnF | `catalogue.bnf.fr/api/SRU` | 0,2 s | Aucun |
| MusicBrainz | `musicbrainz.org/ws/2` | 1,1 s | Un, après un 429 ou un 503 |
| TVmaze | `api.tvmaze.com` | 0,7 s | Un, après un 429 ou un 503, 3 s plus tard |

Le délai demandé par la source (`Retry-After`) remplace ces attentes ; au-delà de 30 s, l'appel échoue aussitôt. Pendant
l'attente, personne n'interroge cette source.

- **Wikimedia** : un client sans compte, au User-Agent conforme, a droit depuis 2026 à [200 requêtes par
  minute](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits), chiffre annoncé comme provisoire. La [politique des
  robots](https://wikitech.wikimedia.org/wiki/Robot_policy) demande une requête à la fois, et moins de 5 par seconde.
- **BnF** : aucune limite publiée trouvée ; l'écart de 0,2 s est une politesse.

### Limites

| Élément | Limite |
| --- | --- |
| Titre cherché | 2 à 200 caractères |
| Œuvres trouvées | 20 |
| Éditions trouvées par titre | 50 notices (150 pour `games`) |
| Éditions trouvées par code | 20 notices par ISBN, 50 par code-barres |
| Éditions d'une œuvre | 150 notices ; 100 parutions pour `music` ; 50 pour un roman ou un film sans notice d'œuvre |
| Éditions par import | 10 |
| Tomes lus par édition | 1 000 |
| Pistes par parution | 1 000 ; au-delà, l'aperçu est refusé |
| Interprètes (films, séries) | 10 proposés, les 5 premiers cochés |
| Saisons d'une série ; parties lues sur Wikidata | 60 ; 600 |
| Équipe d'un jeu ; constructeurs d'une plateforme | 10 ; 3 |
| Artistes d'un album lus en détail | 5 |

Les notices écartées ensuite (sons, vidéos, autre œuvre) comptent dans ces nombres.

## Livres : BD, manga, comics (2026-10-11) et romans (2026-10-17)

Modèle et correspondance des champs : [livres](domaines/livres.md).

### Synthèse

| Source                       | Licence / conditions                                          | Couverture                                                                  | Statut                  |
| ---------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------- |
| Wikidata                     | **CC0** (données structurées)                                 | Œuvres, séries, auteurs, éditeurs, franchises ; identifiants croisés        | ✅ Retenue              |
| BnF (catalogue général)      | **Licence Ouverte Etalab** (attribution + date de récupération) | Dépôt légal : toutes les éditions françaises (tomes, ISBN, éditeurs, auteurs) | ✅ Retenue              |
| Grand Comics Database (GCD)  | CC BY-SA 4.0 (partage à l'identique)                          | Comics, surtout US, numéro par numéro                                       | ⏸ Plus tard (comics)    |
| Open Library                 | Aucun droit revendiqué, pas de licence nommée                 | Livres par ISBN ; manga inégal                                              | ⏸ Complément éventuel   |
| AniList                      | CGU propriétaires                                             | Très bon sur le manga                                                       | ❌ Incompatible         |
| Comic Vine                   | CGU propriétaires, non commercial                             | Comics                                                                      | ❌ Écarté               |
| MangaUpdates (Baka-Updates)  | Règles d'usage de l'API, sans licence ouverte                 | Manga                                                                       | ❌ Écarté               |
| MyAnimeList                  | CGU propriétaires                                             | Manga / anime                                                               | ❌ Non étudié en détail |

### Sources retenues

#### Wikidata

- **Licence** : les données structurées (espaces principal, Property, Lexeme et EntitySchema) sont sous CC0 ; le texte
  libre des autres espaces est sous CC BY-SA 4.0.
  [Wikidata:Licensing](https://www.wikidata.org/wiki/Wikidata:Licensing)
- **Attention** : les extraits d'articles **Wikipédia** sont sous CC BY-SA, pas CC0. Ne reprendre que les
  données Wikidata (libellés, descriptions courtes, déclarations). Les images liées (`P18`, Wikimedia Commons)
  ont chacune leur propre licence, et les couvertures (œuvres protégées) n'y figurent généralement pas.
- **Accès** : API (`list=search`, `wbgetentities`, `wbgetclaims`), seule employée par les connecteurs. Existent aussi
  `Special:EntityData/Qxxx.json`, SPARQL (query.wikidata.org) et les dumps.
- **Intérêt clé** : Wikidata sert de **table de correspondance** vers les autres bases, sans qu'on stocke
  leurs données : `P268` (BnF), `P11149` (MangaUpdates), `P4087` (MyAnimeList manga), `P8731` (AniList manga),
  `P5905` (Comic Vine). Un seul QID par item suffit pour retrouver les autres identifiants à la demande.

#### BnF — catalogue général et data.bnf.fr

- **Licence** : métadonnées descriptives (bibliographiques et d'autorité) sous Licence Ouverte de l'État
  (Etalab) depuis le 1er janvier 2014 ; réutilisation gratuite en mentionnant la source et la date de
  récupération. [Mentions légales data.bnf.fr](https://data.bnf.fr/fr/licence),
  [Portail API et jeux de données](https://www.bnf.fr/fr/portail-bnf-api-et-jeux-de-donnees)
- **Accès** :
  - API SRU 1.2 : `https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=…`
    ([explain](https://catalogue.bnf.fr/api/SRU?version=1.2&operation=explain),
    [documentation](https://www.bnf.fr/fr/service-sru-catalogue-general-de-la-bnf)).
    Formats : `unimarcXchange` (celui des connecteurs), `intermarcXchange` (+ variantes `-anl`), `dublincore`.
  - data.bnf.fr : SPARQL, RDF ; [dumps](https://api.bnf.fr/fr/dumps-de-databnffr) ;
    [données complètes sur
    data.gouv.fr](https://www.data.gouv.fr/datasets/les-donnees-completes-des-catalogues-de-la-bnf). Les connecteurs ne
    s'en servent pas.
- **Autres index utiles**, que les connecteurs n'interrogent pas : `bib.author`, `bib.author2bib`, `bib.persistentid`
  (ARK) ; pour les autorités, `aut.persistentid` et `aut.status` (`any "validated sparse"` inclut les notices
  minimales).
- **Point de vigilance** : en **juin 2026**, la BnF a changé d'outil (Noemi), de format et de modèle de
  catalogage, ce qui « a des effets sur les données du Catalogue général »
  ([centre d'aide](https://www.bnf.fr/fr/centre-d-aide/recuperation-de-donnees)). L'`explain` SRU listait
  encore les index et formats ci-dessus le 2026-10-11 ; les zones UNIMARC lues par `bd-manga` ont été
  vérifiées ce jour-là sur des notices réelles.

Index interrogés par les connecteurs :

| Index | Usage |
| --- | --- |
| `bib.recordid` | Une notice, ou plusieurs, par leur numéro (tous) |
| `bib.serialtitle` | Éditions par titre (`bd-manga`) |
| `bib.title` | Éditions par titre (`novels`, `films`, `series`, `games`) |
| `bib.fuzzyIsbn` | Livre par ISBN-10, ISBN-13 ou EAN (`bd-manga`, `novels`) |
| `bib.ens2bib` | Notices d'un ensemble multivolume (`bd-manga`, `novels`) |
| `bib.col2bib` | Notices d'une collection éditoriale (`bd-manga`) |
| `bib.work2bib` | Éditions d'une notice d'œuvre (`novels`, `films`) |
| `bib.ean` | Édition par code-barres (`films`, `series`, `games`) |
| `bib.doctype` | `any "h"` : vidéos seulement, dans les recherches par titre (`films`, `series`) |

### Connecteur `bd-manga` (2026-10-11)

Constats faits en codant le connecteur (2026-10-11) :

- **Wikidata** : la recherche filtrée par classe passe par CirrusSearch (`list=search`,
  `haswbstatement:P31=Q…|P31=Q…`), bien plus pertinente que `wbsearchentities` (qui mélange anime, jeux, films).
  `wbgetentities` accepte 50 identifiants par appel mais échoue en entier si l'un d'eux est inconnu : le client les
  relit alors un par un. Le code ISO d'un pays (`P297`) se lit avec `wbgetclaims` sans télécharger l'entité (plusieurs
  Mio pour un pays). Le libellé `mul` d'un prénom japonais peut être en kana : préférer `en` / `fr`. `P268` (BnF) est
  rarement renseigné sur les séries de manga : le lien Wikidata → BnF passe par la recherche de l'édition.
- **Classes** : seule la classe directe (`P31`) d'un élément compte, pas ses classes parentes. Certaines BD (*Freaks'
  Squeele Funérailles*) ne sont que « série de livres » (`Q277759`) : elles sont gardées quand leur description
  française ou anglaise les dit manga ou BD.
- **BnF (SRU, après Noemi)** : un tome se rattache à son édition par la zone **461** (ensemble multivolume) ou **410**
  (collection éditoriale), avec le numéro de notice en `$0`. L'ARK s'en déduit : caractère de contrôle NOID calculé sur
  `cb` + numéro. Le numéro du tome est en `$v`, à défaut en 225 `$v` ou 200 `$h`.
- Le type de notice (position 6 du label) est parfois vide sur les notices d'ensemble : ne filtrer que les types non
  textuels (vidéo, son, multimédia…). Les titres portent des caractères de non-classement (U+0088 / U+0089) à retirer.
- Prix en 010 `$d` (francs pour les notices anciennes, ignorés), pagination en 215 `$a`, EAN en 073 `$a`, à défaut ISBN
  en 010 `$a`. `maximumRecords` accepte 1 000 notices (≈ 1 Mio pour 150 tomes UNIMARC) ; le client en demande 500 par
  page.

**Œuvre de chaque édition** (`bd-manga` et `novels`) : la BnF réunit les séries d'un même monde sans dire lesquelles
sont des histoires à part. L'aperçu propose, dans l'ordre :

1. l'œuvre que l'édition a déjà au catalogue ;
2. l'œuvre choisie, si la notice concorde. Pour une BD, les titres se comparent sans les mots d'édition (« perfect »,
   « deluxe », « intégrale »…). Pour un roman, la notice d'œuvre décide, puis l'auteur, puis le titre ; dans le doute,
   l'œuvre choisie est gardée ;
3. une nouvelle œuvre au titre de l'édition, avec les auteurs de la notice.

Un univers est proposé quand Wikidata le donne, ou dès que l'aperçu compte plusieurs œuvres.

### Romans (connecteur `novels`, 2026-10-17)

- **Wikidata** : un roman est `P31` œuvre littéraire (`Q7725634`) avec `P7937` forme (`Q8261` roman), ou directement
  `P31` roman ; langue `P407` (code ISO 639-1 par `P218` de la langue).
- **Cycle** : `P179`, avec l'ordre en qualificatif `P1545`. Un préquel y porte souvent le rang 0, que `contains_work`
  refuse (il compte à partir de 1) : le roman rejoint alors le cycle sans rang (2026-12-30). Le cycle ne devient une Saga que si la série est une série
  d'œuvres : suite romanesque, série de livres, cycle, trilogie, tétralogie, heptalogie, série d'œuvres. Libellés des
  genres et formes vérifiés un à un (un candidat s'est révélé « équation linéaire »).
- **Univers** : franchise `P8345`, à défaut `P1434`, l'univers de fiction où se passe le récit (*Métro 2033*,
  2026-12-25).
- **BnF** : `P268` du roman = notice d'**œuvre** BnF ; l'index **`bib.work2bib`** liste toutes ses éditions, traductions
  comprises (L'Étranger : 65 notices, Les Misérables : 312, dont 150 sont lues). Zone 500 `$3` des éditions = numéro de
  cette notice d'œuvre. Sans `P268`, les éditions sont cherchées par le titre du roman.
- Les éditions françaises viennent d'abord, puis les plus récentes ; la page masque les traductions derrière un
  interrupteur.
- **Contributeurs** en 700-702 avec code de fonction `$4`. Repris sur l'édition : **730 traducteur**, 440 illustrateur,
  **080 préfacier**. 070 (auteur) sert à reconnaître l'œuvre, ou à la créer. 340 (éditeur scientifique) n'est pas
  repris.
- **Collection d'éditeur** en 410 (`$0` notice, `$t` titre, `$v` numéro). La mention 225 `$a` / `$v` seule est souvent
  le nom de la série : elle s'affiche dans les résultats de recherche, sans être importée.
- **Reliure** en 010 `$b` (« br. », « rel. », « cart. »).
- Pièges : langue 101 parfois multiple (édition bilingue) ou indéterminée (`xxx`, `und`, `mul`) ; **compilations** sans
  titre en 200 (titre de l'œuvre en 423 `$t`) ; notices quasi vides (sans label ni zones) à écarter. Un volume
  d'« Œuvres complètes » se rattache (461) à l'ensemble des œuvres complètes : la recherche ne le regroupe en édition
  multivolume que si l'ensemble porte le titre du roman.

## Musique (recherche du 2026-10-17)

Modèle et correspondance des champs : [musique](domaines/musique.md).

| Source            | Licence / conditions                                                                 | Statut         |
| ----------------- | ------------------------------------------------------------------------------------ | -------------- |
| MusicBrainz       | Données de base **CC0** ; tags, genres associés, notes, annotations : CC BY-NC-SA 3.0 | ✅ Retenue      |
| Cover Art Archive | Aucune licence affichée (« use at your own risk », respecter les droits)               | ❌ Pas d'images |
| Discogs           | Exports mensuels CC0 ; API : données « CC0 » et « restreintes » | ⏸ Exports seulement |

- **MusicBrainz** : [licence des données](https://musicbrainz.org/doc/About/Data_License) ; données de base
  ([liste](https://musicbrainz.org/doc/MusicBrainz_Database)) : zones, artistes, événements, genres, instruments,
  labels, supports, lieux, enregistrements, groupes de parutions, parutions, séries, œuvres, relations et URL.
  Supplémentaires (CC BY-NC-SA, **non reprises**) : annotations, tags (y compris les associations de genres) et notes
  des utilisateurs, statistiques. API `musicbrainz.org/ws/2` sans clé ; User-Agent « Application/version ( contact ) »
  obligatoire ; [~1 requête par seconde](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) par adresse IP (503
  au-delà).
- **Cover Art Archive** : [page](https://musicbrainz.org/doc/Cover_Art_Archive) sans licence ; les pochettes restent des
  envois, comme les couvertures des livres.
- **Discogs** : exports mensuels sous CC0, API gratuite avec enregistrement de l'application ; les
  [conditions de l'API](https://support.discogs.com/hc/en-us/articles/360009334593) distinguent données CC0 et données
  restreintes. D'après un extrait de cette page, qui refuse la lecture automatique : ni transmission à un tiers, ni usage
  commercial, ni affichage de plus de six heures. Seuls les exports CC0 conviendraient.

### Connecteur `music` (MusicBrainz, 2026-10-17)

- **Recherche d'un album** (`release-group`) : chaque mot est dans le titre **ou** l'artiste, dix mots au plus :
  `(releasegroup:discovery OR artist:discovery) AND (releasegroup:daft OR artist:daft) …`. La forme « titre OU artiste »
  sur toute la phrase classait « Daft Punk Live in NYC » avant « Discovery ».
- **Parutions d'un album** : `release?release-group=…&inc=labels+media` (OK Computer : 39), les plus anciennes d'abord.
  Recherche `release` par `barcode:` ou `release:(…)`.
- **Lecture** : album avec `inc=artist-credits+url-rels` ; parution complète avec
  `inc=artist-credits+labels+recordings+release-groups+isrcs` ; artiste avec `inc=url-rels` (lien Wikidata, dates). Les
  valeurs d'`inc` gardent leurs `+` non encodés. Un aperçu d'un album à un seul artiste et d'une parution coûte trois
  requêtes (≈ 2,5 s).
- **Pièges** :
  - un **code-barres** est partagé par plusieurs pressages (724385522925 : huit parutions d'OK Computer) : il sert à
    chercher, jamais à rapprocher ;
  - dates partielles (« 1997 », « 1997-06 ») : `release_date` seulement pour une date complète, l'année sinon ;
  - pays pseudo-ISO **XE** (Europe) et **XW** (monde) ;
  - formats de support nombreux (« 12" Vinyl », « Enhanced CD », « Hybrid SACD », « Digital Media »…) ramenés à
    l'énumération du type ; une parution mixte (CD + DVD) garde tous ses supports ;
  - artiste spécial « Various Artists » (compilations) et label « [no label] », jamais importés ;
  - `label-info` mêle labels et distributeurs, tous repris. La première référence va sur l'édition ; celle d'un label
    n'est notée sur son lien que si elle diffère.
- **Rapprochement** : MBID partout (`external_ids.musicbrainz`), QID Wikidata en second pour l'album et les artistes ;
  labels aussi par nom, comme les éditeurs ; artistes **pas** par nom (homonymes : deux groupes « Nirvana »).

## Films (recherche du 2026-10-17)

Mêmes sources que les romans, mêmes licences (Wikidata CC0, BnF Licence Ouverte) ; **TMDB écarté** (données non
ouvertes, choix du mainteneur). Modèle et correspondance des champs : [vidéo](domaines/video.md).

- **Wikidata** : un film est `P31` film (`Q11424`), film d'animation (`Q202866`), long métrage d'animation
  (`Q29168811`), documentaire (`Q93204`), court métrage (`Q24862`) ou téléfilm (`Q506240`). Générique : `P57`
  réalisation, `P58` scénario, `P86` musique, `P344` image, `P161` interprétation. `P268` est la **notice d'œuvre BnF**
  (Amélie : `14404106q`). Libellés des genres vérifiés un à un : deux candidats étaient faux (`Q1342372` = film de
  monstre, pas fantastique `Q157394` ; `Q1146335` = film pour adolescents, pas sport `Q1339864`).
- **BnF** : les vidéogrammes du dépôt légal sont des notices de type `g` (guide `cgm`), filtrées par
  `bib.doctype any "h"`. `bib.work2bib` sur la notice d'œuvre du film liste ses éditions (Amélie : 9, DVD, Blu-ray et
  VHS ; Chihiro : 9). **`bib.ean`** trouve une édition par son code-barres (`bib.fuzzyIsbn` ne le fait pas).
- **Zones d'une notice vidéo** :
  - 073 EAN ; 200 `$a` titre et `$e` mention (« édition limitée ») ; 205 mention (« Autorisé à la location ») ;
  - 215 `$a` support (« DVD vidéo monoface simple couche zone 2 (2 h) », « BD vidéo » = Blu-ray, « cass. vidéo (VHS) »),
    nombre de disques en tête ; `$c` format d'image ; `$e` matériel d'accompagnement ;
  - 101 langues (`$a` audio, `$c` originale, `$j` sous-titres) ;
  - 225 collection et numéro (« Collection Studio Ghibli », 2), affichés dans la recherche ; seule la zone 410 est
    importée ;
  - 300 notes, dont seules celles qui commencent par « Contient » sont reprises ; 500 `$3` numéro de la notice d'œuvre ;
  - 700-702 `$4` fonction (300 réalisation, 690 scénario, 230 musique, 005 interprétation, 160 production ; les têtes
    d'affiche seulement) ;
  - 712 `$4` 650 éditeur, 310 distributeur (pas toujours présente : 210 ou 214 `$c` à défaut). 630 (producteur) n'est
    pas repris.
- Pas d'images : les jaquettes ne sont pas sous licence libre.

### Connecteur `films` (2026-10-17)

- **Requêtes** : film par `wbgetentities` (générique : une entité par personne, puis leurs noms et prénoms, et la
  nationalité de chacun par `wbgetclaims`) ; éditions par `bib.work2bib` de la notice d'œuvre `P268`, à défaut par le
  titre du film. Un aperçu film + une édition coûte une vingtaine de requêtes Wikidata : au moins 7 s avec
  l'espacement de 0,35 s (≈ 3 s mesurées le 2026-10-17, avant lui).
- **Édition seule** (scan du code-barres) : la notice d'œuvre de l'édition (500 `$3`, ex. `14404106` → `14404106q` avec
  le caractère de contrôle) est cherchée sur Wikidata par `haswbstatement:P268=14404106q`, limitée aux classes de films.
  À défaut, le film est créé depuis la notice BnF (titre 500 `$a`, langue originale 101 `$c`, générique 7XX `$4`). Une
  notice sans 500 `$3` donne l'édition sans film.
- **Générique** : rôles d'une même personne fusionnés en une relation (Jeunet : réalisation et scénario). Wikidata liste
  41 interprètes pour Amélie, sans ordre garanti, et le personnage (`P453`, rare) n'est pas lu.
- **Pièges** : `P577` porte une date par pays (année retenue : la plus ancienne) ; un même EAN pour deux VHS (location
  et vente) ; éditeur souvent absent de 712 dans les notices récentes : en 210 `$c`, le nom est entre crochets avec son
  rôle (« [TF1 vidéo [éd., distrib.]] ») ; mention d'édition en 200 `$e` (« édition collector ») plutôt qu'en 205
  (« Autorisé à la location »).

## Séries (recherche du 2026-10-17)

Modèle et correspondance des champs : [séries](domaines/series.md) ; coffrets : [vidéo](domaines/video.md).

- **Wikidata** : Breaking Bad (`Q1079`) a ses 5 saisons en `P527` (éléments « saison de série télévisée » `Q3464665`,
  ordre `P1545`, diffuseur `P449`, nombre d'épisodes `P1113`) et chaque saison ses épisodes en `P527` (éléments
  `Q21191270`, libellé français, `P577`, `P2047`, `P345`). Couverture inégale selon les séries : à compléter par TVmaze.
- **TVmaze** : [API](https://www.tvmaze.com/api) sans clé, **CC BY-SA** (citer TVmaze, lien vers la fiche ; partage à
  l'identique pour une rediffusion des données) ; au moins 20 requêtes par 10 secondes, 429 au-delà. Recherche par IMDb
  (`lookup/shows?imdb=`), saisons et épisodes (numéro, titre anglais, date, durée). Résumés et images non repris, ni les
  épisodes spéciaux.
- **BnF** : les coffrets de séries sont des notices vidéo **sans lien vers une notice d'œuvre** (`bib.work2bib` vide
  pour Breaking Bad, notice `16963580`) : recherche par titre (21 notices, dont le film « El Camino » à écarter) ou par
  EAN.

### Connecteur `series` (2026-10-17)

- **Classes cherchées** : série télévisée (`Q5398426`), mini-série (`Q1259759`), web-série (`Q526877`) et séries
  d'animation (`Q63952888`, `Q117467246`, `Q581714`).
- **Couverture Wikidata** : Breaking Bad, Kaamelott (459 épisodes), Lupin ont tous leurs épisodes ; Le Bureau des
  légendes et Dix pour cent n'en ont aucun (50 et 24 épisodes repris de TVmaze), Engrenages un seul sur 75. La durée
  `P2047` est parfois fausse (un épisode de Kaamelott de trois minutes noté 174 minutes) : reprise telle quelle.
- **Parties d'une série** (2026-12-27) : `P527` donne environ 92 % de saisons pour une série télévisée, mais plus de
  80 % d'épisodes pour une mini-série ; s'y mêlent films, personnes et séries dérivées. Seules comptent les classes de
  saison (`Q3464665`, `Q100269041` anime, `Q61704031` web-série) et d'épisode (`Q21191270`, `Q102364578` et
  `Q106845592` anime, `Q116048824` animation).
- **Recours à TVmaze** : si la série a un identifiant IMDb (`P345`), sauf quand chacune de ses saisons a sur Wikidata
  autant d'épisodes que `P1113` en annonce. Sur 5 143 saisons qui ont un total et des épisodes, 375 sont incomplètes ;
  5 102 autres ont des épisodes sans total.
- **Même épisode chez les deux sources** : au même numéro, 306 des 308 épisodes datés des deux côtés ont la même date
  (Breaking Bad, The Office, Le Trône de fer). Monogatari, découpé autrement par TVmaze, est proposé décoché.
- **Coût** : la série, ses saisons, puis épisodes, diffuseurs et personnes par lots de 50 entités. Un aperçu de Breaking
  Bad (62 épisodes) prenait ≈ 4 s le 2026-10-17, avant tout espacement ; TVmaze ajoute quatre requêtes (série par
  IMDb et sa redirection, saisons, épisodes).
- **Coffrets** : sans notice d'œuvre, ils sont cherchés par titre, puis filtrés sur le titre exact de la série (200
  `$a`, libellé français ou anglais, sans casse ni accents). Une notice de coffret peut ne pas être typée vidéo (guide
  vide, « 21 DVD vidéo ») : elle est reconnue à son support.
- **Saisons d'un coffret** : lues en 200 `$h`, `$i` et `$e` : « Intégrale de la saison 1 », « Intégrale des saisons 1, 2
  et 3 », « Saisons 1 à 4 », « Saison finale [Saison 5] », « Saison finale » (la dernière), « L'intégrale de la série »
  (toutes).
- **Coffret seul** : sa série est cherchée sur Wikidata par le titre du coffret, et retenue si un libellé français ou
  anglais est identique.
- **Diffuseur** (depuis le 2026-12-23) : l'élément Wikidata de la chaîne, partagé entre les séries, rapproché par son
  QID puis par son nom. Années de diffusion prises dans les qualificatifs `P580` / `P582` de `P449`, sinon celles de la
  série quand elle n'a qu'un diffuseur.
- **Genres et état** (2026-12-23) : `P136` de la série, table propre aux genres télévisuels (libellés vérifiés sur
  Wikidata) puis celle des films. État « terminée » dès que Wikidata donne une fin, sinon l'état de TVmaze quand il a
  été interrogé ; à défaut, l'état reste vide.

## Jeux vidéo (recherche du 2026-10-17)

Modèle et correspondance des champs : [jeux vidéo](domaines/jeux-video.md).

| Source            | Licence / conditions                                                               | Statut                 |
| ----------------- | ---------------------------------------------------------------------------------- | ---------------------- |
| Wikidata          | CC0                                                                                | ✅ Retenue (le jeu)    |
| BnF               | Licence Ouverte (dépôt légal des jeux vidéo)                                       | ✅ Retenue (éditions)  |
| libretro-database | CC BY-SA 4.0 (dépôt GitHub) ; données en partie issues de No-Intro / Redump         | ⏸ Plus tard (hors France) |
| IGDB (Twitch)     | API gratuite en usage non commercial, contrat Twitch ; aucune licence ouverte       | ❌ Écartée             |
| RAWG              | Clé gratuite, lien obligatoire, redistribution interdite, payant au-delà d'un seuil | ❌ Écartée             |
| MobyGames         | [API payante](https://www.mobygames.com/api/subscribe/), dès 9,99 $ par mois en usage non commercial (lu en extrait) | ❌ Écartée |
| TheGamesDB        | Conditions des données non trouvées                                                 | ❌ Non retenue         |

- **Wikidata** : Breath of the Wild (`Q17185964`) porte plateformes `P400`, développeurs `P178`, éditeur `P123`, genres
  `P136`, modes `P404`, série `P179`, PEGI `P908` (PEGI 3 `Q14915512`, 7 `Q14915514`, 12 `Q14915515`, 16 `Q14915516`, 18
  `Q14915517`), date `P577`, et une notice BnF `P268` qui **n'est pas** la notice d'œuvre des éditions (`bib.work2bib`
  vide). Genres et modes retenus : les plus fréquents des jeux Switch (requête SPARQL), libellés vérifiés.
- **Plateformes sur Wikidata** : leur nom est souvent en libellé multilingue (`mul`), leur fabricant en `P176`. Leur
  classe varie (Wii U : « modèle de console de salon », Switch : « modèle d'objet manufacturé ») : le type de plateforme
  reste facultatif.
- **BnF** : deux sortes de notices.
  - **Complètes** (guide `clm` / `nlm`, 230 « Jeu multimédia ») : 215 support et plateforme (« 1 cartouche (Nintendo
    Switch) », « 1 disque optique numérique (Wii U) », « 1 cartouche Super Nintendo »), 500 `$3` notice d'œuvre (`$q`
    plateforme), 712 `$4` 650 éditeur, 310 distributeur, 635 développeur, 630 producteur (non repris).
  - **Brèves** (guide sans type, 2026) : 073 EAN, 215 « 1 cartouche informatique » ou « 1 ressource dématérialisée »
    (code), sans plateforme.
- Pas de filtre `bib.doctype` propre aux jeux : recherche par titre puis tri sur le support. Un EAN peut avoir perdu son
  zéro initial (« 45496333133 », 11 chiffres) : les deux formes sont cherchées. Environ 1 100 notices « jeu vidéo »
  datées de 2023.

### Connecteur `games` (2026-10-17)

- **Classes cherchées** : jeu vidéo (`Q7889`), extension (`Q209163`), contenu téléchargeable (`Q1066707`), remaster
  (`Q65963104`), remake (`Q4393107`), compilation (`Q16070115`).
- **Éditions** : pas de lien Wikidata → notice d'œuvre BnF exploitable, donc recherche par titre (« Mario Kart 8
  Deluxe » : 4 notices dont 3 jeux). Une notice est gardée si elle décrit un jeu : guide `l` avec 230 « Jeu… » ou 608
  « jeu vidéo », ou guide sans type avec un support de jeu (cartouche, disque optique, carte de jeu, ressource
  dématérialisée…). Son titre, 200 `$i` et `$e` compris, doit contenir celui du jeu (« The legend of Zelda : Breath of
  the wild »).
- **Édition seule** : son jeu est cherché sur Wikidata par son titre, et retenu si un libellé français, anglais ou
  multilingue est identique.
- **Sociétés** : Wikidata donne le studio (`P178` : Nintendo EPD) et l'éditeur (`P123` : Nintendo) ; la BnF « Nintendo
  co. » (712 `$4` 635, développeur). Comparée sans suffixe juridique, la même société n'est proposée qu'une fois. Les
  notices brèves donnent la filiale française (« NINTENDO FRANCE »), gardée à part. La Switch a deux constructeurs
  (`P176` : Nintendo et sa division matérielle) : tous deux liés.
- **Plateformes** : dans la notice BnF, entre parenthèses (« (Nintendo Switch) », « (Wii U) ») ou après le support
  (« 1 cartouche Super Nintendo »), sinon en 500 `$q`. Elle est rapprochée d'une plateforme du jeu par la fin de son nom
  (« Switch » → « Nintendo Switch »). Une notice sans plateforme prend celle du jeu s'il n'en a qu'une.

### Extensions, remasters, sagas et équipe (2026-12-23)

- **Wikidata** : une extension est de classe `Q209163` (« extension de jeu vidéo », et non `Q7889`) et mène à son jeu
  par `P8646`. Un remaster ou un remake mène à l'original par `P144`, mais sa classe n'est souvent que « jeu vidéo ».
  `P179` mène à la série (`Q7058673`), reprise en Saga. Vérifié sur Phantom Liberty, Shadow of the Erdtree et The Last
  of Us Remastered.
- **`P434`** (identifiant MusicBrainz) d'une personne est repris, par ce connecteur comme par les autres lecteurs de
  Wikidata : il la relie à l'artiste des albums.
- **Débit** : plusieurs recherches rapprochées reçoivent un 429, d'où l'espacement et le nouvel essai du client Wikidata
  (« Accès aux sources »).

## Sources pour plus tard

### Grand Comics Database (comics.org)

- **Licence** : toutes les parties de la GCD, sauf mention contraire, sous **CC BY-SA 4.0**, schéma de base et
  format de distribution compris. Conséquence : toute donnée qui en dérive doit rester sous CC BY-SA, avec
  attribution. [comics.org](https://www.comics.org/)
- **Accès** : [API v2](https://github.com/GrandComicsDatabase/gcd-django/wiki/API) en lecture seule (30 requêtes par
  heure et par adresse sans compte, 2 000 par jour avec) ; exports CSV / JSON par page de listing (identifiants de clés
  étrangères seulement, sans relations many-to-many) ; [dump complet](https://docs.comics.org/wiki/Data_Distribution)
  avec un compte, en MySQL (lu en extrait), et en SQLite d'après [gcd-talker](https://pypi.org/project/gcd-talker/).
- **Usage envisagé** : comics US (séries, numéros, crédits détaillés), si le projet accepte le partage à
  l'identique pour ces données.

### Open Library

- **Conditions** : l'Internet Archive « ne revendique aucun nouveau droit » sur la base, mais signale de possibles
  droits existants sur certaines contributions ; pas de licence nommée, rien sur les couvertures.
  [Licensing](https://openlibrary.org/developers/licensing)
- **Accès** : [dumps mensuels JSON](https://openlibrary.org/developers/dumps) ; API par ISBN (1 req/s,
  3 req/s avec un User-Agent identifié), pas faite pour l'extraction massive.
  [API](https://openlibrary.org/developers/api)

### Écartées

- **AniList** : gratuit en dessous de 150 $ de revenus/mois, mais interdit la collecte massive, l'usage comme
  stockage et les services concurrents de type « list/tracker », ce qu'est Collectionnard.
  [Terms of use](https://docs.anilist.co/guide/terms-of-use)
- **Comic Vine** : strictement non commercial, 200 requêtes par ressource et par heure.
  [API](https://comicvine.gamespot.com/api)
- **MangaUpdates** : l'API a des [règles d'usage](https://api.mangaupdates.com/openapi.yaml) (User-Agent avec contact,
  source citée, environ 2 recherches par seconde, copie en masse interdite), mais aucune licence ouverte sur les
  données : ne pas les stocker sans autorisation écrite. Leur identifiant reste accessible via Wikidata (`P11149`).
