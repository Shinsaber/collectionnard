# Phase 8 — Ouverture au public : état des lieux, obligations et lots

Phase close le 2026-12-22 : lots 0 à 7 fusionnés le 2026-12-20, audit final le 2026-12-21, ses constats corrigés le
2026-12-22. Le détail de la livraison (code, écrans, tests) est dans l'historique git. Ce document dit pourquoi l'instance
publique fonctionne ainsi : le cadre légal, les décisions du mainteneur, puis les règles propres à chaque lot.

> **Ce n'est pas un avis juridique.** Les textes ont été relus le 2026-11-19 à partir des pages de la CNIL et
> d'articles d'avocats (§ 5), et le décret n° 2021-1362 le 2026-11-23. La numérotation de la LCEN issue de la loi SREN et
> la version consolidée des décrets de 2021 restent à vérifier sur Légifrance. Un doute qui engage la responsabilité
> pénale de l'éditeur (mentions légales, conservation des données d'identification) mérite l'avis d'un juriste.

**Hypothèses** : l'instance est éditée par une personne physique, à titre non professionnel : service gratuit, sans
publicité, affiliation ni vente. Elle vise la France et l'Union européenne, en français et en anglais. Collectionnard
est un logiciel libre (MIT) que d'autres peuvent installer : ce qui est propre à une instance (éditeur, hébergeur,
contact, textes) se règle dans l'instance, jamais en dur dans le code.

## 1. État des lieux

Ce que l'application détient et fait aujourd'hui, au regard des obligations du § 2.

- **Cookies** : un seul, le jeton de rafraîchissement de la session (décision 12), exempté de consentement.
- **Stockage dans le navigateur** : témoin de session sans secret, langue, thème, préférences d'affichage, codes du
  scanner, copie hors ligne demandée par le membre, fichiers de l'application. Tout est exempté (§ 2.1) et déclaré dans
  [`web/src/lib/storage.ts`](../../web/src/lib/storage.ts), que la politique de confidentialité affiche.
- **Tiers appelés par le navigateur** : aucun. La CSP n'autorise que l'application, polices comprises ; les images des
  sources externes sont copiées sur le serveur. L'adresse IP d'un visiteur ne part chez personne.
- **Tiers appelés par le serveur** : les connecteurs (Wikidata, BnF, MusicBrainz, TVmaze) reçoivent des termes de
  recherche et des identifiants, aucune donnée d'un membre.
- **Inscription** : sur invitation seulement. Aucun e-mail n'est envoyé (pas de SMTP).
- **Adresse e-mail** : demandée à l'inscription, modifiable par le membre, jamais montrée aux autres. Sa finalité est le
  contact par l'éditeur.
- **Compte** : le membre exporte ses données et supprime son compte seul (lot 2).
- **Conservation** : chaque sorte de donnée a sa durée (§ 3), appliquée par une tâche quotidienne (lot 3).
- **Signalement et modération** : toute personne peut signaler, tout auteur masqué lit les motifs et peut contester (lot 4).
- **Pages légales** : quatre textes édités par l'admin, liés depuis le pied de toutes les pages (lot 1).
- **Indexation** : `noindex, nofollow` sur toutes les pages (décision 10).
- **Images** : couvertures envoyées par les membres (œuvres protégées) et photos de l'état d'un exemplaire (données
  personnelles), servies à des adresses publiques non devinables (S-006, [conception § 5](../conception.md)).

## 2. Obligations applicables

### 2.1 Cookies et autres traceurs (article 82 de la loi Informatique et Libertés)

- Le consentement préalable vaut pour **toute** lecture ou écriture dans le terminal — cookies, `localStorage`,
  IndexedDB, Cache Storage —, sauf pour ce qui est strictement nécessaire au service demandé : authentification,
  conservation d'un choix de l'utilisateur (langue, thème), fonction demandée expressément (copie hors ligne).
- **Collectionnard n'a donc pas besoin de bandeau de consentement**, à trois conditions : aucune mesure d'audience,
  aucune ressource d'un tiers (polices, vidéos, boutons de partage, CAPTCHA hébergé ailleurs), aucun usage des stockages
  exemptés à une autre fin. Le refresh token en cookie `HttpOnly` (décision 12) est un cookie d'authentification,
  exempté lui aussi.
- La loi n'impose pas d'informer des traceurs exemptés, mais la CNIL le recommande et admet que ce soit dans la
  politique relative aux traceurs (questions-réponses du 29 avril 2026, Q18). Le RGPD, lui, impose d'informer de tout
  traitement de données personnelles : la politique de confidentialité liste les stockages.
- Si un traceur soumis au consentement arrivait un jour (mesure d'audience non anonyme, contenu d'un tiers), il
  faudrait un bandeau où « Tout refuser » est au même niveau que « Tout accepter », où poursuivre la navigation vaut
  refus, et où retirer son accord est aussi simple que le donner. Les gardes du lot 0 rendent ce changement visible.
- Une mesure d'audience exemptée reste possible (anonyme, pour le seul éditeur, sans recoupement ni transmission) :
  hors de cette phase.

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
  pas pour un traitement régulier ; la CNIL en propose un modèle simplifié (lot 7b).
- **Violation de données** (art. 33 et 34) : notification à la CNIL sous 72 heures en cas de risque, registre des
  violations, information des membres si le risque est élevé ; procédure écrite (lot 7b).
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
  (art. 19), ni les rapports de transparence (art. 15). Restent, pour tout hébergeur :
  - art. 11 et 12 : un point de contact électronique pour les autorités et pour les utilisateurs, langues indiquées ;
  - art. 14 : des conditions d'utilisation qui décrivent, en termes clairs, les restrictions et la modération (règles,
    procédure, outils, recours) ;
  - art. 16 : un mécanisme de notification ouvert à **toute personne**, connectée ou non : emplacement exact du
    contenu, explication, nom et e-mail du notifiant (sauf pour les abus sexuels sur mineurs), déclaration de bonne
    foi ; accusé de réception, puis décision communiquée au notifiant ;
  - art. 17 : un exposé des motifs à l'auteur de tout contenu restreint ou compte suspendu : faits, fondement (règle
    des conditions d'utilisation ou illégalité), voies de recours ;
  - art. 18 : signaler aux autorités tout soupçon d'infraction qui menace la vie ou la sécurité de personnes.
- Le DSA vise les services « normalement fournis contre rémunération » : un service gratuit et non commercial pourrait
  en sortir. Ces obligations coûtent peu au regard de la modération existante (I-1) : on les applique.
- **Conservation des données d'identification** (LCEN, art. 6 ; décrets n° 2021-1362 et 2021-1363 du 20 octobre
  2021) : un hébergeur conserve de quoi identifier l'auteur d'un contenu. Le décret n° 2021-1362, relu le 2026-11-23 sur
  sa publication au Journal officiel du 21 octobre 2021 (version consolidée à vérifier sur Légifrance), ne demande que
  ce que l'hébergeur collecte (art. 8) :
  - **identité civile**, dont les adresses e-mail (art. 2, 3°) : **cinq ans** après la fin du contrat ;
  - identifiant, pseudonymes, données qui vérifient le mot de passe dans leur dernière version (art. 3) : **un an**
    après la clôture du compte ;
  - pour chaque opération de création d'un contenu, l'identifiant de la connexion à son origine et les protocoles
    employés (art. 5, 2°) : **un an** ; le port source n'est exigé que des fournisseurs d'accès (art. 5, 1°, c) ;
  - en cas d'injonction du Premier ministre (le décret n° 2021-1363 en est une, d'un an, renouvelée depuis par d'autres
    décrets, à vérifier), l'identifiant du contenu, la nature de l'opération, sa date et l'identifiant de son auteur
    (art. 6) : **un an** ;
  - une « création » comprend la création initiale, les modifications et les suppressions (art. 7).

  Cette conservation l'emporte sur l'effacement (RGPD art. 17.3.b) : données isolées, lecture réservée, purge à
  l'échéance (décisions 6 et 13 à 16).

### 2.5 Propriété intellectuelle et licences

- **Contenus des membres** : ils en restent titulaires et concèdent à l'éditeur une licence pour les héberger et les
  afficher (conditions d'utilisation). L'envoyeur d'une image garantit en avoir le droit ; une couverture (œuvre
  protégée) est retirée sur notification de l'ayant droit.
- **Catalogue partagé** : base de données de l'éditeur (droit du producteur), contributions sous la licence de la
  décision 11. Licences des sources ([`sources-externes.md`](../sources-externes.md)) : Wikidata et données de base de
  MusicBrainz en CC0 ; BnF en Licence Ouverte (mention de la source et de la date) ; TVmaze en CC BY-SA (attribution,
  partage à l'identique d'une base dérivée).
- **Logiciels** : le code est sous MIT ; les bibliothèques embarquées (MIT, Apache-2.0) et les polices (OFL 1.1)
  demandent que leurs notices accompagnent le front servi : page « Sources et licences », dont la liste est produite à
  la construction (lot 1b).
- **Nom** : vérifier qu'aucune marque antérieure ne couvre « Collectionnard » pour les logiciels et services en ligne
  (bases de l'INPI et de l'EUIPO) avant de le mettre en avant (lot 7b).

### 2.6 Hors champ, sauf changement

- Accessibilité : ni le RGAA (secteur public, grandes entreprises) ni l'acte européen sur l'accessibilité (commerce,
  microentreprises exemptées). Une déclaration d'accessibilité facultative peut reprendre les audits d'ergonomie.
- Droit de la consommation et commerce électronique : aucun paiement.
- Article 17 de la directive sur le droit d'auteur (accords de licence, filtrage) : grandes plateformes de partage.

## 3. Décisions du mainteneur

### Prises le 2026-11-20

1. **Identité de l'éditeur : anonymat de l'éditeur non professionnel.** Les mentions légales donnent l'hébergeur seul. Un
   compte client OVH à son identité réelle vaut en principe transmission des éléments d'identification (à confirmer :
   [modèle de demande](../modeles/hebergeur.md)). Reste à vérifier comment la politique de confidentialité nomme le
   responsable de traitement (§ 2.3). Lien vers le code source : remis à plus tard (ci-dessous).
2. **Hébergement : OVH**, établi dans l'UE, données en France : aucun transfert hors de l'UE. Les coordonnées d'OVH sont
   reprises de son site au moment d'écrire les mentions. Les sauvegardes vont dans une autre région ou chez un second
   prestataire de l'UE.
3. **Inscription : sur invitation pour la V1.** `MEMBER_INVITES`, faux par défaut, reste un réglage de l'instance.
   L'inscription libre, son anti-robot et ses quotas viennent plus tard (« Plus tard » ci-dessous).
4. **Âge minimum : 15 ans**, déclaré à l'inscription (case non cochée d'avance), sans vérification d'âge.
5. **Suppression du compte : immédiate**, après saisie du mot de passe et rappel de l'export. **Le membre choisit**, par
   une case, d'effacer ou d'anonymiser ses avis, commentaires et articles ; ses réactions suivent le même choix
   (anonymisées, elles restent comptées). Le catalogue garde le contenu sans auteur ; un prêt garde le nom de l'emprunteur
   figé ; un cadeau réservé par le compte disparaît. Un contenu anonymisé se lit « Un membre », et non « Membre
   supprimé » comme prévu d'abord (retenu le 2026-11-21).
6. **Données d'identification (LCEN) : table dédiée** des créations de contenu (compte, IP, date, opération, contenu) et
   identifiants des comptes fermés, gardés un an (durées et opérations revues par les décisions 13, 14 et 16), lecture
   réservée aux admins : aucune route ne les expose, l'exploitant les lit en base.
7. **Durées de conservation : tableau ci-dessous**, validé avec trois ajustements : compte désactivé, journaux, journal de
   modération. Les lignes que le mainteneur n'a pas commentées sont reprises telles que proposées le 2026-11-19.
8. **Textes légaux : édités par un admin dans l'application**, en Markdown, versionnés en base, modèles livrés. Publier
   une version des conditions déclenche leur nouvelle acceptation, sauf pour une correction de forme, que l'admin
   déclare telle.
9. **Signalement par un visiteur : formulaire public**, suivi par un lien à jeton (comme les invitations), sans SMTP.
10. **Indexation par les moteurs : `noindex` gardé pour la V1** ; à rouvrir avec l'inscription libre.
11. **Licence des contributions au catalogue : CC BY-SA 4.0 dès l'ouverture** (compatible avec les données de TVmaze, de
    la BnF, de Wikidata et de MusicBrainz). Elle couvre les données du catalogue (items, attributs, relations) ; **pas les
    images** (une couverture n'appartient pas à l'envoyeur, qui ne peut pas la placer sous licence libre), ni les avis,
    commentaires, articles et profils, qui restent aux membres avec une licence d'usage à l'éditeur. Les textes d'éditeurs
    en sont exclus aussi depuis le 2026-12-21 ([lot M6](mobile.md)). Irrévocable pour ce qui est publié. L'attribution
    renvoie aux contributeurs de l'instance (historique de l'item).
12. **Refresh token : le plus sûr.** Le jeton d'accès reste en mémoire (plus aucun jeton en `localStorage`). Le refresh
    token est dans un cookie `__Secure-`, `HttpOnly; Secure; SameSite=Strict`, limité au chemin `/api/v1/auth`, accepté
    seulement avec un en-tête propre à l'application (protection CSRF en plus de `SameSite`). Les rotations sont
    coordonnées entre onglets (Web Locks). Cookie d'authentification : exempté de consentement, déclaré dans la politique.

### Prises le 2026-11-23 (décret n° 2021-1362 relu, § 2.4)

13. **E-mail d'un compte fermé : cinq ans** (identité civile, art. 2, 3°), avec le nom d'utilisateur qui la relie au
    compte ; le reste de la ligne suit.
14. **Mot de passe d'un compte fermé : empreinte gardée un an** (art. 3, 3°), effacée avant le reste de la ligne ; jamais
    lue par une route ni utilisable pour se connecter.
15. **Port source : non relevé.** Il est exigé des seuls fournisseurs d'accès (art. 5, 1°, c) ; minimisation. Les
    protocoles (HTTPS seul) sont décrits dans [`docs/exploitation.md`](../exploitation.md) § 3.
16. **Opérations tracées : suppressions et catalogue** en plus des créations et modifications (art. 7). S'ajoutent la
    suppression d'un avis, d'un commentaire, d'un article, d'une proposition (retrait) ou d'un compte ; la création, la
    modification et la suppression d'un item ou d'une relation par un contributeur ou un admin, imports compris. Chaque
    trace dit la nature de l'opération. **Complétée le 2026-12-22** (audit C-026) : changement d'adresse électronique,
    l'adresse remplacée gardée dans la trace, et de mot de passe, par le membre ou par un lien de réinitialisation.

### Prises les 2026-11-21 et 2026-12-22

- **Profil masqué par une mise à l'écart réversible** (2026-11-21, lot 4c).
- **Jetons des liens publics dans un en-tête** (2026-11-21, lot 5a), plutôt que de couper le journal d'erreurs de nginx.
- **Plafond cumulé de stockage dès la V1** (2026-11-21, lot 5a) : 1 Gio par compte.
- **Nom d'un compte supprimé réservé un an pour tous**, ancien titulaire compris, pour empêcher l'usurpation ; un admin peut
  le libérer (2026-12-22, audit S-023). À réévaluer à l'ouverture de l'inscription à tous.
- **Profil signalé ou masqué rattaché à son compte** le temps du journal de modération, même après la suppression du
  compte, et c'est écrit (2026-12-22, audit C-024).
- **Compte relu à chaque requête** et sessions coupées par un nouveau mot de passe (2026-12-22, audit S-022).
- **Écritures refusées par le serveur** tant qu'une nouvelle version des conditions attend ; l'export et la suppression du
  compte restent possibles (2026-12-22, audit S-026).
- **Dix signalements de visiteurs par jour et par adresse, sans plafond global** (2026-12-22, audit S-024) : un robot
  atteindrait exprès un plafond global et fermerait le canal à tous.
- **Sauvegardes : toutes les bonnes pratiques sont documentées**, le déploiement fourni n'étant qu'un exemple
  (2026-12-22, audit S-019).

### Remis à plus tard (2026-11-20)

- **Lien vers le code source** (question du mainteneur à la décision 1) : utile pour la transparence et les licences
  (le MIT ne l'impose pas). Mais l'historique git du dépôt `Shinsaber/collectionnard` porte le nom civil du mainteneur
  et deux adresses e-mail, dont une professionnelle : un lien depuis l'instance le rend identifiable, à l'inverse de ce
  que l'anonymat cherche. Réécrire l'historique n'effacerait pas les copies (forks, caches, références des pull
  requests). Le lien est une phrase du texte « Sources et licences », écrit par l'admin : le mainteneur décidera plus
  tard de l'y mettre ; le modèle la laisse entre crochets. Pour les commits à venir, une adresse `noreply` de GitHub
  évite d'en ajouter.

### Durées de conservation (décision 7)

| Données | Durée | Fondement |
| --- | --- | --- |
| Compte actif et ce qu'il contient | Tant que le compte existe | Contrat |
| Compte inactif | Pas de suppression automatique : aucun moyen de prévenir le membre (pas d'e-mail) | À revoir avec un SMTP |
| Compte désactivé par la modération | Jusqu'à sa suppression par un admin, ou par une demande d'effacement du membre (RGPD), reçue au contact puisqu'il ne peut plus se connecter | Intérêt légitime |
| Identifiants d'un compte fermé (nom, e-mail, dates) | 5 ans après la fermeture ; empreinte du mot de passe : 1 an (décisions 13 et 14) | Obligation légale (LCEN) |
| Nom réservé d'un compte supprimé | 1 an (décision du 2026-12-22) | Intérêt légitime (usurpation) |
| Traces de création, modification ou suppression (IP, date, nature) | 1 an (366 jours : un jour bissextile ne l'écourte pas) | Obligation légale (LCEN) |
| Journaux d'accès (nginx, serveur) | 6 mois, appliqués par le compose ; hors Docker, consigne du README (CNIL : de six mois à un an) | Intérêt légitime (sécurité) |
| Notifications | Lues : 6 mois ; non lues : 1 an | Contrat |
| Invitations | Expirées : 3 mois ; utilisées : 1 an (qui a invité qui, en cas d'abus) | Intérêt légitime |
| Liens de réinitialisation, liens d'ami, liens de partage révoqués | 30 jours après usage, expiration ou révocation | Contrat |
| Signalements clos, des membres et des visiteurs | 1 an | Intérêt légitime (modération) |
| Journal de modération (copies de contenu comprises) et contestations décidées | 2 ans | Intérêt légitime (modération) |
| Images orphelines | Purge périodique, après 24 heures de grâce | — |
| Sauvegardes | 30 jours glissants : un compte supprimé y survit 30 jours, ce que dit la politique | Intérêt légitime (continuité) |

### Plus tard : l'inscription libre

Hors de la V1 (décisions 3 et 10), à reprendre ensemble : inscription sans invitation, anti-robot auto-hébergé (preuve
de travail : pas de tiers, donc pas de consentement), quotas des nouveaux comptes, indexation des pages publiques, et
peut-être un SMTP (réinitialisation sans admin, vérification de l'e-mail : un sous-traitant de plus à déclarer).

## 4. Lots

Tous livrés. Chaque lot ne garde ici que ses règles et leur raison.

### Lot 0 — Filet de la vie privée

L'absence de bandeau de consentement repose sur des faits que le code peut défaire sans qu'on le voie. Quatre gardes
([`tests.md`](../tests.md) § 4) les tiennent, par des listes qui **déclarent** ce que le code détient, avec sa raison :

- **G13** : tout stockage du navigateur passe par le registre `web/src/lib/storage.ts`, avec son motif d'exemption et sa
  durée ;
- **G14** : ni la CSP ni `index.html` ne nomment une origine tierce ;
- **G15** : tout cookie posé par le serveur est déclaré avec sa finalité ;
- **G16** : la carte [`personal_data.txt`](../../server/internal/store/testdata/personal_data.txt) dit, pour chaque
  colonne qui nomme un membre, son sort à la suppression du compte et sa présence dans l'export.

Ajouter un tiers, un cookie ou un stockage soumis au consentement est une décision du mainteneur, avec revue du § 2.1.

### Lot 1 — Textes légaux et acceptation des conditions

**Lot 1a — Textes et acceptation**

- Les textes n'ont pas de brouillon : publier crée la version suivante, et les versions passées restent lisibles. Le compte
  garde la version acceptée et sa date, preuve de l'acceptation.
- Tant qu'une version reste à accepter, le membre peut lire, accepter ou partir (exporter, supprimer son compte) ; le
  serveur refuse toute autre écriture, quel que soit le client (audit S-026).
- La politique de confidentialité est suivie de la liste des stockages, tirée du registre du lot 0 : elle ne peut pas s'en
  écarter.
- Les modèles laissent entre crochets ce qui est propre à l'instance (hébergeur, contact).

**Lot 1b — Sources et licences**

- C'est un **quatrième texte édité** (décision du 2026-11-20), plutôt que des réglages lus par une route publique
  `GET /about` : cette route ne pouvant rien refuser, elle demandait deux exceptions aux gardes de l'API.
- Les notices des logiciels embarqués, produites à la construction, suivent ce texte, qu'il soit publié ou non.
- `CATALOG_LICENSE` écrit la licence dans l'export du catalogue. Il est vide par défaut : le logiciel n'affirme rien qu'une
  instance n'ait écrit dans ses conditions.

### Lot 2 — Droits sur ses données

- **L'export du compte** donne tout ce qui nomme le membre, mais jamais un jeton ni une empreinte, ni ce qu'un autre
  garde pour lui : la note du prêteur ou de l'offrant, une réservation sur ses propres listes avant sa remise (P7-4), un
  blocage qui le vise, le modérateur qui a décidé.
- **Changer d'adresse ou supprimer son compte** demande le mot de passe. Un admin supprime un autre compte, jamais le
  sien, et efface alors ses contributions ; le dernier admin actif est protégé.
- **Anonymiser, c'est confier les contributions à un compte unique**, « membre supprimé » (`users.ghost`) : sans mot de
  passe utilisable, absent des listes, ni modifiable ni supprimable. Rendre l'auteur facultatif aurait touché une
  cinquantaine de requêtes et la logique de confidentialité et de blocage. Ce compte est aussi plus anonyme : rien ne
  relie entre elles les contributions d'une même personne. Son profil est privé, d'où l'affichage « Un membre »
  (décision 5).
- Un commentaire effacé garde sa place vide dans la discussion. Les signalements restent à la modération (décision 7).

### Lot 3 — Conservation

- **Les traces d'identification n'ont pas de clé étrangère** : elles survivent au compte. Une trace qui ne s'écrit pas est
  journalisée sans faire échouer la requête du membre. Le membre reçoit les siennes dans son export (droit d'accès).
- **La purge quotidienne** a une règle par sorte de ligne et ne touche jamais une ligne encore utile (signalement ouvert,
  lien non expiré). L'échec d'une règle ne retient pas les autres.
- **Les journaux à 6 mois** s'écrivent en un fichier par jour, pour nginx comme pour le serveur : on efface un fichier
  entier, sans rien réécrire.

### Lot 4 — Signalement et décisions de modération

**Lot 4a — Signalement par toute personne** (DSA art. 16)

- Le formulaire est ouvert avec ou sans session, lié depuis le pied de toutes les pages. Il est distinct des signalements
  des membres : le notifiant n'est pas un membre, et la cible est une adresse, pas un contenu typé.
- L'accusé de réception est un lien de suivi à jeton, montré une fois, dont seule l'empreinte est gardée. Le notifiant y
  lit la décision et ses motifs, obligatoires. Une décision ne se refait pas.
- **Anti-robot sans tiers ni cookie** : une preuve de travail, à usage unique, que le navigateur résout en HTTPS
  seulement. Elle ne ralentit qu'un navigateur ; le vrai frein est la limite de dix signalements par jour et par adresse
  (audit S-024).
- Le motif « illicite » existe aussi pour les membres et passe en tête de la file de modération.

**Lot 4b — Exposé des motifs et recours** (DSA art. 17 et 20)

- Masquer un contenu demande un motif et un **fondement** : règles des conditions d'utilisation ou contenu illicite.
- L'auteur, et lui seul, lit la décision : motif, fondement, absence de traitement automatisé, copie du contenu, voies de
  recours. Ni le modérateur ni le décideur d'une contestation n'y sont nommés.
- **La contestation** (art. 20) est offerte bien que l'art. 19 en dispense une micro-entreprise. Le modérateur qui a masqué
  ne la décide pas, sauf un admin : sur une petite instance, il est souvent seul à modérer. Rétablir le contenu clôt la
  contestation.
- **Désactiver un compte demande un motif**, montré à la connexion une fois le mot de passe vérifié, jamais avant.

**Lot 4c — Profil signalable** (décision du 2026-11-21 : mise à l'écart réversible)

- Un profil se signale par son nom d'utilisateur, l'identifiant d'un compte n'étant jamais public, et seulement s'il montre
  plus que ce nom.
- **Masquer, c'est mettre à l'écart** : le nom affiché, la présentation et l'avatar quittent le compte pour une copie à
  part. Ils ne se lisent ainsi plus nulle part, sans filtre à ajouter à chaque lecture. Le titulaire voit et corrige sa
  copie, conteste, et le modérateur relit la version corrigée avant de la remettre en ligne.
- Le nom d'utilisateur ne se masque pas : un nom inacceptable mène à la désactivation.

### Lot 5 — Durcissement

**Lot 5a — Limites et journal**

- **Lectures publiques limitées par adresse IP** dans nginx (10 requêtes par seconde, rafale de 40). Le reste de l'API,
  derrière un jeton, est borné par compte.
- **Les jetons des liens publics voyagent dans l'en-tête `X-Token`** : le journal d'erreurs de nginx, dont le format ne se
  règle pas, écrit la ligne de requête entière quand le serveur échoue. L'autre voie, `error_log … crit`, est écartée.
  L'adresse des pages garde `?token=`, que le journal d'accès n'écrit pas (S-003).
- **500 notifications par membre** au plus : les plus anciennes partent à chaque nouvelle.
- **Le journal de modération est en ajout seul dans la base même**, sauf la mise à `NULL` d'un compte supprimé et la purge
  des deux ans.
- **Le plafond cumulé des envois** (`UPLOAD_STORAGE_QUOTA`) se vérifie avant la lecture du formulaire ; un fichier déjà
  stocké ne compte pas deux fois ; les admins en sont exemptés.
- La CI analyse le binaire extrait de l'image, et non le seul code source, avant toute publication.

**Lot 5b — Refresh token en cookie** (décision 12)

- L'appareil ne garde que l'identifiant du compte connecté, sans secret : il dit qu'un renouvellement a un sens et à qui
  appartient la copie hors ligne (S-012).
- Les renouvellements sont sérialisés entre onglets, sans quoi un onglet présenterait un cookie qu'un autre vient de
  consommer. Une coupure de réseau laisse la session ouverte ; un refus du serveur la ferme.
- **Piège** : le cookie est `Secure`. Une instance servie en HTTP ne garde personne connecté, hors `localhost`.

### Lot 6 — Accueil et parcours

- Un visiteur qui ouvre l'adresse de l'instance arrive sur une page d'accueil : ce qu'elle est, qu'on la rejoint sur
  invitation, qu'elle ne mesure ni ne transmet rien. Un lien profond mène à la connexion, avec son retour.
- Deux parcours de bout en bout sont rejoués par la CI : la vie d'un compte, de l'invitation à la suppression, et le
  signalement par un visiteur jusqu'à son suivi.

### Lot 7 — Exploitation et clôture

**Lot 7a — Données d'identification et notices**

- La relecture du décret n° 2021-1362 a donné trois écarts avec le lot 3, tranchés par les décisions 13 à 16.
- L'image du serveur porte les notices de ses modules Go ; sa construction échoue si un module n'a pas de licence.

**Lot 7b — Exploitation et documents internes**

- [`docs/exploitation.md`](../exploitation.md) porte les règles d'une instance publique (TLS, sauvegardes, surveillance,
  réquisitions, demandes des membres, violation de données). Les documents internes se remplissent sur les
  [modèles](../modeles/), hors du dépôt ou dans `prive/`, ignoré par git.
- Une suppression de compte s'écrit au journal, sans quoi une restauration ferait revenir le compte : elle se refait
  ensuite.

**Audit final** : `/audit tout` du 2026-12-21 ([rapport](../audits/2026-12-21.md)), sans constat critique ni haut ; ses 34
constats sont corrigés.

### Points ouverts

- **Collections publiques non tracées** : leur nom, leur description et les notes d'un exemplaire sont des contenus mis en
  ligne, hors de la décision 16 ; à trancher.
- **Compte désactivé sans export** : le titulaire ne peut plus télécharger ses données et l'admin n'a pas d'export d'un
  compte ; à ajouter si une telle demande arrive ([procédure d'ici là](../modeles/demandes-rgpd.md)).
- **Antériorité du nom** : une recherche web du 2026-11-23 ne trouve ni application, ni marque, ni logiciel nommés
  « Collectionnard ». Les bases de marques (INPI, EUIPO, TMview, OMPI) restent à interroger par le mainteneur
  ([classes et variantes](../modeles/anteriorite-nom.md)).
- **À vérifier avant d'ouvrir** : textes sur Légifrance (§ 5), confirmation par OVH de l'identification (décision 1),
  façon de nommer le responsable de traitement (§ 2.3).

## 5. Sources (consultées le 2026-11-19)

- CNIL, [Cookies et traceurs : que dit la loi ?](https://cnil.fr/fr/cookies-traceurs-que-dit-la-loi) et
  [questions-réponses sur les lignes directrices modificatives et la recommandation](https://cnil.fr/questions-reponses-lignes-directrices-modificatives-et-recommandation-cookies-traceurs)
  (29 avril 2026 ; Q18 pour l'information sur les traceurs exemptés).
- CNIL, [recommandation relative aux mesures de journalisation](https://cnil.fr/la-cnil-publie-une-recommandation-relative-aux-mesures-de-journalisation)
  (délibération n° 2021-122 du 14 octobre 2021 : de six mois à un an dans le cas général).
- CNIL, [recommandation 4 sur les droits numériques des mineurs](https://cnil.fr/fr/recommandation-4-rechercher-le-consentement-dun-parent-pour-les-mineurs-de-moins-de-15-ans)
  (article 45 de la loi Informatique et Libertés).
- Simonnet Avocat, [Mentions légales d'un site internet](https://www.simonnetavocat.fr/mentions-legales-dun-site-internet-obligations-sanctions-et-modele/)
  (22 avril 2026 : articles 1-1 et 1-2 de la LCEN après la loi SREN). Texte officiel à relire sur Légifrance.
- [Règlement (UE) 2022/2065 (DSA)](https://eur-lex.europa.eu/eli/reg/2022/2065/oj), articles 11 à 19.
- Décrets n° [2021-1362](https://www.dalloz-actualite.fr/document/decr-n-2021-1362-20-oct-2021-jo-21-oct) et
  [2021-1363](https://www.dalloz-actualite.fr/document/decr-n-2021-1363-20-oct-2021-jo-21-oct) du 20 octobre 2021
  (données à conserver par les hébergeurs, durée d'un an). Texte officiel à relire sur Légifrance.
