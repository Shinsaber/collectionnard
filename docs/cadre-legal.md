# Cadre légal d'une instance publique

Ce que la loi demande à qui ouvre une instance au public, ce que l'application fait pour y répondre, les durées de
conservation et ce qui reste à vérifier avant d'ouvrir. Les choix du mainteneur sont dans [decisions.md](decisions.md)
§ 11 ; « décision N » y renvoie. L'exploitation au quotidien est dans [exploitation.md](exploitation.md).

> **Ce n'est pas un avis juridique.** Les textes ont été relus le 2026-11-19 à partir des pages de la CNIL et
> d'articles d'avocats (§ 5), et le décret n° 2021-1362 le 2026-11-23. Un doute qui engage la responsabilité pénale de
> l'éditeur (mentions légales, conservation des données d'identification) mérite l'avis d'un juriste.

**Hypothèses** : l'instance est éditée par une personne physique, à titre non professionnel : service gratuit, sans
publicité, affiliation ni vente. Elle vise la France et l'Union européenne, en français et en anglais. Une autre
instance, à un autre titre, doit refaire cette analyse.

## 1. État des lieux

Ce que l'application détient et fait aujourd'hui, au regard des obligations du § 2.

- **Cookies** : un seul, le jeton de rafraîchissement de la session (décision 12), exempté de consentement.
- **Stockage dans le navigateur** : témoin de session sans secret, langue, thème, préférences d'affichage, codes du
  scanner, copie hors ligne des collections (réglage du compte, coupé par défaut), fichiers de l'application. Tout est
  exempté (§ 2.1) et déclaré dans
  [`web/src/lib/storage.ts`](../web/src/lib/storage.ts), que la politique de confidentialité affiche.
- **Tiers appelés par le navigateur** : aucun. La CSP n'autorise que l'application, polices comprises ; les imports ne
  reprennent aucune image d'une source. L'adresse IP d'un visiteur ne part chez personne.
- **Tiers appelés par le serveur** : les connecteurs (Wikidata, BnF, MusicBrainz, TVmaze) reçoivent des termes de
  recherche et des identifiants, aucune donnée d'un membre.
- **Inscription** : sur invitation seulement. Aucun e-mail n'est envoyé (pas de SMTP).
- **Adresse e-mail** : demandée à l'inscription, modifiable par le membre, jamais montrée aux autres. Sa finalité est le
  contact par l'éditeur.
- **Compte** : le membre exporte ses données et supprime son compte seul.
- **Conservation** : chaque sorte de donnée a sa durée (§ 3), appliquée par une tâche quotidienne.
- **Signalement et modération** : toute personne peut signaler, tout auteur masqué lit les motifs et peut contester.
- **Pages légales** : quatre textes édités par l'admin, liés depuis le pied de toutes les pages.
- **Indexation** : `noindex, nofollow` sur toutes les pages (décision 10).
- **Images** : couvertures envoyées par les membres (œuvres protégées) et photos de l'état d'un exemplaire (données
  personnelles), servies à des adresses publiques non devinables (S-006, [conception § 5](conception.md)).

## 2. Obligations applicables

### 2.1 Cookies et autres traceurs (article 82 de la loi Informatique et Libertés)

- Le consentement préalable vaut pour **toute** lecture ou écriture dans le terminal — cookies, `localStorage`,
  IndexedDB, Cache Storage —, sauf pour ce qui est strictement nécessaire au service demandé : authentification,
  conservation d'un choix de l'utilisateur (langue, thème), fonction demandée expressément (copie hors ligne, que le
  membre demande à l'inscription ou dans son compte).
- **Collectionnard n'a donc pas besoin de bandeau de consentement**, à trois conditions : aucune mesure d'audience,
  aucune ressource d'un tiers (polices, vidéos, boutons de partage, CAPTCHA hébergé ailleurs), aucun usage des stockages
  exemptés à une autre fin. Le refresh token en cookie `HttpOnly` (décision 12) est un cookie d'authentification,
  exempté lui aussi.
- La loi n'impose pas d'informer des traceurs exemptés, mais la CNIL le recommande et admet que ce soit dans la
  politique relative aux traceurs (questions-réponses du 29 avril 2026, Q18). Le RGPD, lui, impose d'informer de tout
  traitement de données personnelles : la politique de confidentialité liste les stockages.
- Si un traceur soumis au consentement arrivait un jour (mesure d'audience non anonyme, contenu d'un tiers), il
  faudrait un bandeau où « Tout refuser » est au même niveau que « Tout accepter », où poursuivre la navigation vaut
  refus, et où retirer son accord est aussi simple que le donner. Les gardes G13 à G16 ([tests.md](tests.md) § 4)
  rendent ce changement visible.
- Une mesure d'audience exemptée reste possible (anonyme, pour le seul éditeur, sans recoupement ni transmission) :
  aucune n'est prévue.

### 2.2 Mentions légales (LCEN, articles 1-1 et 1-2 depuis la loi SREN du 21 mai 2024)

- Un éditeur personne physique publie ses nom, prénoms, domicile et téléphone, le nom du directeur de la publication,
  et le nom, l'adresse et le téléphone de son hébergeur (art. 1-1, I).
- Un éditeur **non professionnel** peut ne publier que le nom et l'adresse de son hébergeur, s'il a transmis à ce
  dernier ses éléments d'identification ; ils ne sont communiqués que sur réquisition judiciaire (art. 1-1, II).
  Ce régime tombe dès qu'une contrepartie économique apparaît (publicité, affiliation, vente).
- Un mainteneur qui héberge l'instance lui-même (serveur à domicile) est son propre hébergeur : l'anonymat n'a alors
  plus d'objet.
- Absence ou inexactitude des mentions : jusqu'à un an d'emprisonnement et 75 000 € d'amende pour une personne
  physique (art. 1-2).
- Les mentions doivent être accessibles directement et en permanence : lien dans le pied de **toutes** les pages,
  pages publiques et de connexion comprises.

### 2.3 RGPD

- **Responsable de traitement** : l'éditeur de l'instance. L'exemption domestique ne couvre pas un service ouvert au
  public.
- **Bases légales** : le contrat (conditions d'utilisation) pour le compte, les collections et les fonctions sociales ;
  l'intérêt légitime pour la sécurité (journaux, limites de débit), la modération et l'historique du catalogue ;
  l'obligation légale pour la conservation des données d'identification (§ 2.4). Aucun traitement ne repose sur le
  consentement.
- **Information** (art. 13) : politique de confidentialité — responsable et moyen de le joindre, finalités et bases
  légales, destinataires (l'hébergeur seul), absence de transfert hors de l'UE (décision 2), durées de conservation,
  droits, réclamation auprès de la CNIL. L'article 13 demande « l'identité et les coordonnées du responsable du
  traitement » : avec l'anonymat de la LCEN (décision 1), **la façon d'y répondre reste à vérifier**.
- **Droits** : accès et portabilité (art. 15 et 20 : export du compte), rectification (profil, e-mail), effacement
  (art. 17 : suppression du compte), opposition et limitation (à la main, sur demande au contact). Réponse sous un mois.
- **Registre des activités de traitement** (art. 30) : l'exemption des structures de moins de 250 personnes ne vaut
  pas pour un traitement régulier ; la CNIL en propose un modèle simplifié. Un règlement européen signé le 16 décembre
  2026 (« Omnibus IV ») porte ce seuil à 1 000 personnes, sauf risque élevé, vingt jours après sa publication au Journal
  officiel, attendue au 2026-12-26. Le registre deviendra sans doute facultatif ; on le garde, comme inventaire et comme
  preuve.
- **Violation de données** (art. 33 et 34) : notification à la CNIL sous 72 heures en cas de risque, registre des
  violations, information des membres si le risque est élevé ; procédure écrite.
- Ni délégué à la protection des données (pas de suivi à grande échelle) ni analyse d'impact a priori (pas de donnée
  sensible, pas de profilage) : à confirmer en remplissant le registre.
- **Mineurs** : la France fixe à 15 ans l'âge auquel un mineur consent seul aux services en ligne (art. 45 de la loi
  Informatique et Libertés). Le compte reposant sur le contrat, c'est l'âge minimum des conditions d'utilisation qui est
  fixé (décision 4).
- **Sécurité** (art. 32) : audits de sécurité en place, dont un `/audit tout` juste avant l'ouverture.

### 2.4 Contenus des membres : LCEN et DSA

- Pour les avis, commentaires, articles, profils et images de ses membres, l'éditeur est **hébergeur** : il n'en
  répond que s'il a eu connaissance d'un contenu manifestement illicite sans le retirer promptement.
- **DSA** (règlement (UE) 2022/2065). Les obligations propres aux plateformes en ligne (section 3 : réclamations
  internes, signaleurs de confiance, mesures contre les abus) ne s'appliquent pas aux micro et petites entreprises
  (art. 19, sauf l'article 24, § 3), ni les rapports de transparence (art. 15). Restent, pour tout hébergeur :
  - art. 11 et 12 : un point de contact électronique pour les autorités et pour les utilisateurs, langues indiquées ;
  - art. 14 : des conditions d'utilisation qui décrivent, en termes clairs, les restrictions et la modération (règles,
    procédure, outils, recours) ;
  - art. 16 : un mécanisme de notification ouvert à **toute personne**, connectée ou non : emplacement exact du
    contenu, explication, nom et e-mail du notifiant (sauf pour les abus sexuels sur mineurs), déclaration de bonne
    foi ; accusé de réception, puis décision communiquée au notifiant ;
  - art. 17 : un exposé des motifs à l'auteur de tout contenu restreint ou compte suspendu : faits, fondement (règle
    des conditions d'utilisation ou illégalité), voies de recours ;
  - art. 18 : signaler aux autorités tout soupçon d'infraction qui menace la vie ou la sécurité de personnes.
- **LCEN, art. 6** (rédaction de la loi SREN de 2024 ; modifié depuis par la loi du 24 août 2026, à relire sur
  Légifrance) : informer promptement les autorités des infractions que l'article énumère (abus sexuels sur mineurs,
  terrorisme, haine, harcèlement…), dès qu'elles sont signalées à l'hébergeur (IV). La liste est plus large que celle de
  l'article 18 du DSA. Y manquer, comme manquer à cet article 18 ou à la conservation des données d'identification (V),
  est puni d'un an d'emprisonnement et de 250 000 € d'amende.
- Le DSA vise les services « normalement fournis contre rémunération » : un service gratuit et non commercial pourrait
  en sortir. Ces obligations coûtent peu au regard de la modération existante (I-1) : on les applique.
- **Conservation des données d'identification** (LCEN, art. 6, V ; décret n° 2021-1362 du 20 octobre 2021 et injonction
  annuelle) : un hébergeur conserve de quoi identifier l'auteur d'un contenu. Le décret n° 2021-1362, relu le 2026-11-23
  sur sa publication au Journal officiel du 21 octobre 2021 (version consolidée à vérifier sur Légifrance), ne demande que
  ce que l'hébergeur collecte (art. 8) :
  - **identité civile**, dont les adresses e-mail (art. 2, 3°) : **cinq ans** après la fin du contrat ;
  - identifiant, pseudonymes et données qui servent à vérifier ou modifier le mot de passe (art. 3) : **un an** après la
    clôture du compte. Ces dernières sont les moyens de récupérer le compte, **pas** le mot de passe ni une donnée
    d'authentification ([Conseil d'État, 30 juin 2023, n°
    459724](https://www.conseil-etat.fr/fr/arianeweb/CE/decision/2023-06-30/459724), point 11) : l'empreinte part avec le
    compte (décision 14) ;
  - pour chaque opération de création d'un contenu, l'identifiant de la connexion à son origine et les protocoles
    employés (art. 5, 2°) : **un an** ; le port source n'est exigé que des fournisseurs d'accès (art. 5, 1°, c) ;
  - en cas d'injonction du Premier ministre, renouvelée chaque année depuis le décret n° 2021-1363 (en vigueur : décret
    n° 2026-920 du 30 septembre 2026, pour un an à compter du 21 octobre 2026 ; à revoir chaque automne, avec la
    politique de confidentialité), l'identifiant du contenu, la nature de l'opération, sa date et l'identifiant de son
    auteur (art. 6) : **un an** ;
  - une « création » comprend la création initiale, les modifications et les suppressions (art. 7).

  Cette conservation l'emporte sur l'effacement (RGPD art. 17.3.b) : données isolées, lecture réservée, purge à
  l'échéance (décisions 6 et 13 à 16).

### 2.5 Propriété intellectuelle et licences

- **Contenus des membres** : ils en restent titulaires et concèdent à l'éditeur une licence pour les héberger et les
  afficher (conditions d'utilisation). L'envoyeur d'une image garantit en avoir le droit ; une couverture (œuvre
  protégée) est retirée sur notification de l'ayant droit.
- **Catalogue partagé** : base de données de l'éditeur (droit du producteur), contributions sous la licence de la
  décision 11. Licences des sources ([`sources-externes.md`](sources-externes.md)) : Wikidata et données de base de
  MusicBrainz en CC0 ; BnF en Licence Ouverte (mention de la source et de la date) ; TVmaze en CC BY-SA (attribution,
  partage à l'identique d'une base dérivée).
- **Logiciels** : le code est sous MIT ; les bibliothèques embarquées (MIT, Apache-2.0) et les polices (OFL 1.1)
  demandent que leurs notices accompagnent le front servi : page « Sources et licences », dont la liste est produite à
  la construction.
- **Nom** : vérifier qu'aucune marque antérieure ne couvre « Collectionnard » pour les logiciels et services en ligne
  (bases de l'INPI et de l'EUIPO) avant de le mettre en avant.

### 2.6 Hors champ, sauf changement

- Accessibilité : ni le RGAA (secteur public, grandes entreprises) ni l'acte européen sur l'accessibilité (commerce,
  microentreprises exemptées). Une déclaration d'accessibilité facultative reste possible.
- Droit de la consommation et commerce électronique : aucun paiement.
- Article 17 de la directive sur le droit d'auteur (accords de licence, filtrage) : grandes plateformes de partage.

## 3. Durées de conservation

Décision 7. Une tâche quotidienne applique ces durées à la base (`server/internal/store/retention.go`) et aux journaux
du serveur. Elle a une règle par sorte de ligne et ne touche jamais une ligne encore utile : signalement ouvert, lien
non expiré.

| Données | Durée | Fondement |
| --- | --- | --- |
| Compte actif et ce qu'il contient | Tant que le compte existe | Contrat |
| Compte inactif | Pas de suppression automatique : aucun moyen de prévenir le membre (pas d'e-mail) | À revoir avec un SMTP |
| Compte désactivé par la modération | Jusqu'à sa suppression par un admin, ou par une demande d'effacement du membre (RGPD), reçue au contact puisqu'il ne peut plus se connecter | Intérêt légitime |
| Identifiants d'un compte fermé | Adresse électronique, identifiant du compte, dates de création et de fermeture, version et date des conditions acceptées, auteur de la fermeture (membre ou admin) : 5 ans après la fermeture ; nom d'utilisateur : 1 an (décision 13) ; mot de passe : effacé avec le compte (décision 14) | Obligation légale (LCEN) |
| Nom réservé d'un compte supprimé | 1 an ([decisions.md](decisions.md) § 10) | Intérêt légitime (usurpation) |
| Traces de création, modification ou suppression (IP, date, nature) | 1 an (366 jours : un jour bissextile ne l'écourte pas) | Obligation légale (LCEN) |
| Journaux d'accès (nginx, serveur) | 6 mois, appliqués par le compose ; hors Docker, consigne du README (CNIL : de six mois à un an) | Intérêt légitime (sécurité) |
| Notifications | Lues : 6 mois ; non lues : 1 an | Contrat |
| Invitations | Expirées : 3 mois ; utilisées : 1 an (qui a invité qui, en cas d'abus) | Intérêt légitime |
| Liens de réinitialisation, liens de partage révoqués | 30 jours après usage, expiration ou révocation | Contrat |
| Liens d'ami | Effacés à l'usage ou à la révocation ; expirés : 30 jours | Contrat |
| Signalements clos, des membres et des visiteurs | 1 an | Intérêt légitime (modération) |
| Journal de modération (copies de contenu comprises) et contestations décidées | 2 ans | Intérêt légitime (modération) |
| Images orphelines | Purge périodique, après 24 heures de grâce | — |
| Sauvegardes | 30 jours glissants : un compte supprimé y survit 30 jours, ce que dit la politique | Intérêt légitime (continuité) |

## 4. Avant d'ouvrir une instance

Le réglage du serveur a sa propre liste ([exploitation.md](exploitation.md) § 2). Restent, côté droit :

- [ ] **Légifrance** : relire la LCEN dans sa numérotation issue de la loi SREN, et la version consolidée des décrets de
  2021 (§ 5).
- [ ] **Hébergeur** : obtenir la confirmation que le compte client vaut transmission des éléments d'identification
      ([modèle de demande](modeles/hebergeur.md), décision 1).
- [ ] **Responsable de traitement** : décider comment la politique de confidentialité le nomme (§ 2.3).
- [ ] **Antériorité du nom** : interroger les bases de marques (INPI, EUIPO, TMview, OMPI). Une recherche web du
  2026-11-23 ne trouve ni application, ni marque, ni logiciel nommés « Collectionnard » ([classes et
  variantes](modeles/anteriorite-nom.md)).
- [ ] **Registre des traitements** : le remplir ([modèle](modeles/registre-traitements.md)), et confirmer à cette
  occasion que ni délégué à la protection des données ni analyse d'impact ne sont nécessaires.
- [ ] **Textes légaux** : publier les quatre textes, crochets remplis.
- [ ] **Audit** : un `/audit tout` juste avant l'ouverture.
- [ ] **Lecteurs d'écran** : un passage réel sur les parcours principaux ([decisions.md](decisions.md) § 12).

## 5. Sources (consultées le 2026-11-19, relues le 2026-12-26)

Légifrance, EUR-Lex et Dalloz refusent la lecture automatique : leurs textes n'ont été relus qu'à travers d'autres
sources, et restent à ouvrir à la main.

- CNIL, [Cookies et traceurs : que dit la loi ?](https://cnil.fr/fr/cookies-traceurs-que-dit-la-loi) et
  [questions-réponses sur les lignes directrices modificatives et la
  recommandation](https://cnil.fr/questions-reponses-lignes-directrices-modificatives-et-recommandation-cookies-traceurs)
  (29 avril 2026 ; Q18 pour l'information sur les traceurs exemptés).
- CNIL, [recommandation relative aux mesures de
  journalisation](https://cnil.fr/la-cnil-publie-une-recommandation-relative-aux-mesures-de-journalisation)
  (délibération n° 2021-122 du 14 octobre 2021 : de six mois à un an dans le cas général).
- CNIL, [recommandation 4 sur les droits numériques des
  mineurs](https://cnil.fr/fr/recommandation-4-rechercher-le-consentement-dun-parent-pour-les-mineurs-de-moins-de-15-ans)
  (article 45 de la loi Informatique et Libertés).
- Simonnet Avocat, [Mentions légales d'un site
  internet](https://www.simonnetavocat.fr/mentions-legales-dun-site-internet-obligations-sanctions-et-modele/) (22 avril
  2026 : articles 1-1 et 1-2 de la LCEN après la loi SREN). Texte officiel à relire sur Légifrance.
- [Règlement (UE) 2022/2065 (DSA)](https://eur-lex.europa.eu/eli/reg/2022/2065/oj), articles 11 à 19.
- Décrets n° [2021-1362](https://www.dalloz-actualite.fr/document/decr-n-2021-1362-20-oct-2021-jo-21-oct) et
  [2021-1363](https://www.dalloz-actualite.fr/document/decr-n-2021-1363-20-oct-2021-jo-21-oct) du 20 octobre 2021
  (données à conserver par les hébergeurs, durée d'un an). Texte officiel à relire sur Légifrance. Injonction en
  vigueur : [décret n° 2026-920](https://www.weblex.fr/weblex-actualite/donnees-numeriques-nouvelle-reconduction-d-une-obligation-de-conservation).
- [Loi SREN](https://www.assemblee-nationale.fr/dyn/16/textes/l16t0286_texte-adopte-provisoire), article 48 : articles
  1er-1, 1er-2 et 6 de la LCEN.
- Règlement « Omnibus IV » : [procédure
  2025/0130(COD)](https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0130(COD)).
