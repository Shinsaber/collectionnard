# Journal des versions

Ce que chaque version a apporté, de la plus récente à la première. Les raisons des choix sont dans
[decisions.md](docs/decisions.md) ; le détail du code, dans l'historique git.

## 1.1.2 — en préparation

- **Images Docker** : elles démarrent aussi quand elles sont construites depuis une machine aux droits stricts
  (`umask 0077`). Leurs fichiers restent à root, et l'application ne peut pas les réécrire.
- **Menu latéral** : plus étroit et plus court. L'administration tient dans un sous-menu, ouvert d'office sur ses pages.
- **Carte du compte** : « Se déconnecter » en occupe tout le bas, bord à bord.
- **Listes déroulantes** : au-delà de huit choix, elles se filtrent en tapant, sans se soucier des accents (type d'un
  nouvel item, type de relation, genres, filtres du catalogue…).

## 1.1.1 — 2026-12-31

- **Listes d'items** : une seule présentation partout (vignette, titre, type dessous). Les prêts, les cadeaux reçus et
  les recommandations montrent maintenant le type, et leurs titres se touchent plus facilement sur téléphone. Un titre
  long passe à la ligne au lieu d'être coupé.
- **Liens** : ils se touchent plus facilement sur téléphone et tablette dans tout le site (modération, historique,
  partage, statistiques, sources et licences…).
- **Pastilles** : une seule présentation. « En retard », « Reçu » ou « 3 exemplaires » se lisent en 12 px au lieu de 11.
- **Listes vides** : le message a partout la même taille et la même place.

## 1.1.0 — 2026-12-31

- **Graphe d'un item** redessiné : couvertures, parents à gauche et enfants à droite, un panneau par relation, titres
  lisibles sans tourner la tête. Un long panneau (les tomes d'une édition) se déplie à la demande. Survoler un item fait
  ressortir ses relations ; son détail les liste toutes. Le graphe se parcourt au clavier, et ses boutons agrandissent,
  montrent tout ou ramènent au point de départ.
- **Liste des nœuds** : un parent éloigné n'est plus rangé à la profondeur 1.
- **Import externe** :
  - une simulation refusée dit ce qui bloque : l'item ou la relation en cause, la valeur refusée, et sa place dans le
    graphe. Un élément se corrige ou se retire sur place, et la simulation se refait ;
  - une simulation réussie montre dans le graphe ce qui sera importé, et ce que le catalogue a déjà. Une fiche s'y
    corrige aussi ;
  - « retour » du navigateur ramène à l'étape précédente, sélection gardée, au lieu de quitter la page ;
  - un roman que Wikidata range au rang 0 de son cycle (un préquel) ne bloque plus l'import : il rejoint le cycle sans
    rang.
- **Catalogue** : sur téléphone, chaque carte a un menu « ⋮ » (graphe, modifier, supprimer) selon les droits. Un admin
  supprime aussi un item depuis sa fiche, menu « Plus » ; la confirmation dit ce qui disparaît avec lui. Sur
  un écran moyen, filtres ouverts, la corbeille du tableau ne sort plus du cadre.
- **Propositions** : le relecteur voit dans le graphe où se rangent les items proposés, et les fiches du catalogue
  auxquelles ils se relient. Les liens de cette page se touchent plus facilement sur téléphone, et ses
  boutons y sont alignés ; sur un écran plus large, « Refuser » se tient à l'écart, à droite.
- **Titre et type** : dans les listes, le type d'un item se lit toujours sous son titre, sans s'en écarter au toucher ;
  le toucher ouvre aussi la fiche. Sur téléphone, les cartes d'une collection le montrent aussi.
- **Boutons** : dans tout le site, une rangée de boutons qui passe à la ligne reste alignée, et l'écart entre deux
  boutons est partout celui prévu.
- **Menu** : un engrenage à côté du pseudo montre qu'il mène aux réglages du compte. Sur téléphone, les pages de la
  feuille « Plus » tiennent dans une seule carte, comme l'administration, et son titre n'est plus rogné quand on la fait
  défiler.
- **API** : dans le rapport d'un import du catalogue, une relation refusée dit son type et les items qu'elle relie
  (`errors[].relation`).

## 1.0.0 — 2026-12-28

**Part d'une base vide** : le serveur refuse une base des versions 0.x, et leurs sauvegardes ne se restaurent pas
([exploitation](docs/exploitation.md), § 6).

- **Types remis à plat** : vocabulaire commun à tous les domaines ; paquet `common` (univers, sagas, personnes,
  éditeurs, collections d'éditeur) ; toujours un tome pour un livre, même un roman ; numéro d'un épisode sur le lien,
  autres ordres d'épisodes ; formats multiples d'une édition musicale ou vidéo ; un seul type de jeu, avec ses
  extensions et ses nouvelles versions ([domaines](docs/domaines/commun.md)).
- **Livres** : plusieurs ISBN par tome et plusieurs langues par édition ; un tome et son collector comptent pour une
  place ; à l'import, le choix de l'œuvre de chaque édition et de l'univers.
- **Collections** : ajout et actions groupés, regroupement par parent avec les manquants à compléter ou à souhaiter.
- **Catalogue** : fusion de doublons par un admin, types masqués par défaut, tri des titres dans la langue du lecteur.
- **Avis** : critères facultatifs.
- **Ergonomie** : « retour » du navigateur ferme la fenêtre ouverte, aide sous les champs, toutes les pages contrôlées
  dans un navigateur.
- **Lecture de texte** : un texte imprimé lu sur une photo, dans le navigateur, sans service tiers.
- **Sécurité** : les 34 constats de l'audit du 2026-12-21 sont corrigés. Compte relu à chaque requête, connexion
  protégée du CSRF, rôle `colec_app` du serveur, restauration à côté puis permutation, conteneurs sans capacité, nom
  d'un compte supprimé réservé un an, écritures refusées tant que de nouvelles conditions attendent, export du compte en
  flux.
- **Audit du 2026-12-28** (lots A à H) :
  - une proposition ne change plus le type d'un item ni les extrémités d'une relation, et l'écran de relecture montre les
    étiquettes et chaque relation ; des étiquettes absentes d'un import sont gardées ;
  - modérer un avis ne change plus sa date, donc une fusion garde bien le dernier avis écrit ;
  - la copie hors ligne est un réglage du compte, coupé par défaut et proposé à l'inscription ; elle ne se réécrit plus
    après une déconnexion et revient dès la reconnexion ;
  - un redémarrage du serveur ou une limite de débit ne déconnecte plus, et une déconnexion refusée se rejoue ;
  - un admin rétrogradé, désactivé ou supprimé perd ses invitations d'admin et ses liens de réinitialisation ; un nouveau
    mot de passe coupe aussi une session en cours de renouvellement ;
  - ce qu'un compte écrit ou demande est borné : taille et nombre des lots, imports, demandes aux sources externes
    ([seuils](docs/decisions.md#seuils-à-revoir-quand-linstance-grandit)). Une grosse collection s'importe bien plus vite, et
    jusqu'à 20 Mio à travers nginx ;
  - la discussion d'une proposition est tracée et se lit par pages ; un texte trop long ou un numéro de page absurde ne
    provoque plus d'erreur du serveur ;
  - une image publiée contient toujours les derniers correctifs d'Alpine, et se réanalyse chaque semaine ; l'essai de
    restauration échoue sur une archive illisible ; une image demandée pendant un redémarrage ne reste plus cassée dans
    le navigateur ; `docker-compose.yml` n'écoute que sur la machine (`WEB_PORT` pour l'ouvrir) ;
  - « Quitter » quitte vraiment une page ouverte directement, et appuyer plusieurs fois sur « retour » devant la question
    garde la page et son adresse ;
  - sur un réseau lent, une liste, une fiche ou une recherche n'affiche plus la réponse d'une demande précédente ;
  - changer de type de collection dans « Ajouter à une collection » ou « Bien reçu » vide les détails saisis, que
    l'autre type refusait ;
  - les listes et les galeries chargent des vignettes au lieu des images d'origine ;
  - les sous-relations, les amis d'un prêt, les éditions d'une source et les types de relation qui ne se chargent pas le
    disent, avec « Réessayer » ;
  - la spécification de l'API dit ce que le serveur fait : champs toujours présents, 29 sortes de notification et leur
    contenu, paramètres d'export, droits de chaque route, exemples au vocabulaire actuel. Rien ne change à l'usage ;
  - la politique de confidentialité proposée nomme tout ce qui est gardé d'un compte fermé. Une instance qui a déjà
    publié la sienne la complète à la main ;
  - les propositions, les collections, les prêts et cadeaux, les membres, les recommandations, les comptes et une
    collection partagée gardent leur onglet, leur filtre et leur page dans l'adresse : revenir d'une fiche ou recharger
    les retrouve ;
  - au-delà de 100 collections, amis, membres ou demandes, un choix ou une liste les montre tous ;
  - un booléen se lit « Oui » ou « Non » au lieu de `true` ou `false` ; les comptes à 1 s'accordent, et l'anglais n'a plus
    d'espace avant les deux-points ;
  - ce qui se saisit pendant l'enregistrement du profil est gardé, la source d'un import ne change plus pendant un
    aperçu, et quitter l'éditeur d'un type en cours de chargement ne demande plus rien ;
  - une fiche modifiée pendant qu'on accepte une proposition n'est plus écrasée : le conflit s'affiche, et les choix
    déjà faits restent. Un brouillon sur un doublon fusionné se compare à ce que son auteur avait lu ;
  - installer un paquet de types dit quel autre ne se met plus à jour, et pourquoi. Un champ retiré par un paquet quitte
    aussi les propositions en attente, et l'historique nomme l'admin qui l'a installé ;
  - deux modifications simultanées aux mêmes étiquettes, ou la suppression d'une fiche qu'on ajoute à une collection, ne
    provoquent plus d'erreur du serveur ;
  - un roman importé compte ses tomes sans les coffrets ni les variantes ; un champ qui admet `null` n'empêche plus de
    filtrer et de trier les items de son type.
- **Corrections** : une notice de film au format « 4/3 » ne fait plus échouer l'aperçu, ni une panne de TVmaze celui
  d'une série ; une société de jeux garde l'identifiant de sa notice BnF ; la session d'un compte supprimé perd son
  cookie au renouvellement ; une liste, un onglet ou un dialogue qui ne se charge pas le dit, avec « Réessayer », au
  lieu de paraître vide. L'éditeur de type ne s'ouvre plus vierge sur un type illisible, « Bien reçu » ne propose plus
  de retirer un cadeau faute de connaître les collections, et la fiche d'un item ne propose plus de donner un premier
  avis quand le sien est illisible.
- **Fiche d'un item** : l'onglet « Dans vos collections » est plus compact, les détails d'un exemplaire se suivent sur
  une ligne.
- **Mon profil** : la page est en onglets (profil, avis, sécurité, données, invitations). Quitter la page ou fermer
  l'onglet avec un profil modifié pose la question, et changer de mot de passe n'efface plus cette saisie. L'éditeur de
  types et les textes légaux préviennent aussi quand on ferme ou recharge l'onglet.
- **Textes commencés** : un avis, un article, un commentaire, un message sur une proposition, un signalement, un recours
  ou une réponse de modération ne se perd plus sans question quand on annule, change de page ou ferme l'onglet ; une
  sélection d'import non plus. Un fil de commentaires replié garde le texte commencé. Répondre « Annuler » à la question
  posée par « Se déconnecter » garde la session ouverte, et la page d'une décision de modération suit la notification
  ouverte ensuite.
- **Animations** : l'anneau des statistiques et le graphe d'un item suivent, eux aussi, le réglage « réduire les
  animations » du système.
- **Application installée plus légère** : 2,8 Mo gardés sur l'appareil au lieu de 4. Une page restée ouverte pendant une
  mise à jour propose de recharger quand il lui manque un fichier, au lieu de ne rien faire.
- **Import de séries** : une mini-série a ses épisodes au lieu d'une saison par épisode ; un épisode sans saison va en
  saison 1 si la série n'a pas de vraie saison, en saison 0 sinon ; TVmaze complète les saisons partielles ; une saison
  ou un épisode venus de l'autre source ne sont plus créés en double.
- **Import de BD** : une œuvre créée depuis la BnF ne reçoit plus l'année de l'édition.
- **Sources externes** : les limites publiées par Wikimedia en 2026 sont tenues (moins de 200 requêtes par minute, une à
  la fois), et le délai qu'une source demande après un refus est respecté. Un aperçu de film ou de série est un peu plus
  long.
- **Textes légaux** : les modèles disent le navigateur gardé dans les journaux, l'auteur d'un avis anonyme montré à la
  modération s'il est signalé, la durée réelle d'une session et le signalement d'un profil. Leurs références sont
  relues : l'injonction de conservation en vigueur est le décret n° 2026-920. Ils ne citent plus que la justice comme
  recours extérieur.
- **Compte fermé** : son mot de passe n'est plus gardé, son nom d'utilisateur ne l'est plus qu'un an ; seule l'adresse
  électronique reste cinq ans.
- **Licence du catalogue** : `CATALOG_LICENSE` n'accepte plus que `CC-BY-SA-4.0`. Le serveur refuse de démarrer avec
  `CC0-1.0` ou `CC-BY-4.0`.
- **Nettoyage** : une seule migration. Les décisions des phases et des audits sont réunies dans un
  seul document, les modèles des domaines illustrés de schémas.

## 0.9.0 — 2026-12-20

**Ouverture au public** (Phase 8) : textes légaux édités en base et acceptés, export et suppression du compte, traces
d'identification et durées de conservation, signalement par toute personne, exposé des motifs et contestation, profils
signalables, refresh token en cookie `HttpOnly`, limites des lectures publiques, accueil des visiteurs, guide
d'exploitation avec sauvegarde et restauration.

## 0.8.0 — 2026-11-19

- **Audit du 2026-11-11** : couverture et tests de garde en CI, un blocage ne lève plus l'anonymat, extension `x-sort`,
  modération plus fiable, contrat d'API vérifié.
- **Audit d'ergonomie du 2026-11-14** : 58 constats corrigés. Ajout d'un item en étapes, cibles de 44 px au toucher,
  focus et annonces, état des pages dans l'URL, contrôles Playwright et axe-core.

## 0.7.0 — 2026-11-11

**Exemplaires, amis, prêts et cadeaux** (Phase 7) : lots avec quantité, collections spécialisées, amis et visibilité
« amis », prêts et rappels, cadeaux réservés sans que le propriétaire le sache, remise confirmée.

## 0.6.0 — 2026-11-07

**Interactions** (Phase 6) : avis à critères, signalements et modération, réactions, commentaires, articles,
recommandations et blocage.

## 0.5.0 — 2026-11-02

Documentation réunie dans `docs/`, licence MIT, premier audit et durcissement, dépendances suivies par Dependabot.

## 0.4.0 — 2026-10-29, et 0.4.1 — 2026-11-01

**Mobile** (Phase 5) : photo de couverture et recadrage, redressement de la perspective, scanner de codes-barres et page
« Scanner », photos d'un exemplaire. La 0.4.1 apporte la caméra dans l'application, la loupe, la rotation et la
visionneuse.

## 0.3.0 — 2026-10-25

**Social** (Phase 4) : comptes sur invitation, profils, statistiques, visibilité et partage, historique du catalogue,
propositions et notifications. Fiche d'un item refondue pour la lisibilité.

## 0.2.0 — 2026-10-17

**Sources externes** (Phase 3, [sources](docs/sources-externes.md)) : domaines installables, connecteurs BD / Manga, romans,
musique, films, séries et jeux vidéo.

## 0.1.0 — 2026-10-16

Première version étiquetée : le MVP (Phase 1), sa remise à niveau (Phase 1.5), puis multilingue, recherche avancée,
import et export, domaine BD / Manga (Phase 2), identité graphique « Étiquette ». S'y ajoutent les évolutions du socle :
images, types acceptés par une collection, consultation hors ligne.
