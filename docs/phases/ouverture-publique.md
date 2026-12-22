# Phase 8 — Ouverture au public : état des lieux, obligations et lots

Ouverte le 2026-11-19 sur la branche `ouverture-publique`, après la fusion des correctifs d'ergonomie dans `main`
(PR #25). Ce document dit ce qu'il manque à une instance ouverte à tous : le cadre légal d'abord, puis le durcissement
et l'exploitation, puis le découpage en lots. Les décisions du mainteneur sont prises (2026-11-20, § 3 ; le lien
vers le code source est remis à plus tard) ; les lots les appliquent.

> **Ce n'est pas un avis juridique.** Les textes ont été relus le 2026-11-19 à partir des pages de la CNIL et
> d'articles d'avocats (§ 5). La numérotation de la LCEN issue de la loi SREN et le contenu exact des décrets de 2021
> sont à vérifier sur Légifrance avant d'écrire les pages légales. Un doute qui engage la responsabilité pénale de
> l'éditeur (mentions légales, conservation des données d'identification) mérite l'avis d'un juriste.

**Hypothèses** : l'instance est éditée par une personne physique, à titre non professionnel : service gratuit, sans
publicité, affiliation ni vente. Elle vise la France et l'Union européenne, en français et en anglais. Collectionnard
est un logiciel libre (MIT) que d'autres peuvent installer : ce qui est propre à une instance (éditeur, hébergeur,
contact, textes) se règle dans l'instance, jamais en dur dans le code.

## 1. État des lieux (code relu le 2026-11-19)

| N°  | Sujet                         | Constaté                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Conséquence                                                                                                                          |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Cookies                       | **Aucun** : le serveur n'écrit aucun `Set-Cookie`, le front ne lit ni n'écrit `document.cookie`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Pas de bandeau de consentement tant que cela dure (§ 2.1)                                                                            |
| 2   | Stockage dans le navigateur   | `localStorage` : jetons de session (`api/tokens.ts`, remplacé au lot 5b par le cookie de session et [`api/session.ts`](../../web/src/api/session.ts)), langue ([`useLang`](../../web/src/composables/useLang.ts)), thème ([`useTheme`](../../web/src/composables/useTheme.ts)), préférences d'affichage (recadrage d'[`ImageGalleryField`](../../web/src/components/common/ImageGalleryField.vue), panneau d'[`ItemsView`](../../web/src/views/ItemsView.vue)), réglages de la copie hors ligne ; IndexedDB et Cache Storage : copie hors ligne demandée par le membre ([`offlineDb`](../../web/src/lib/offlineDb.ts), [`offlineCovers`](../../web/src/lib/offlineCovers.ts)), effacée à la déconnexion ; `sessionStorage` : codes du scanner ([`scanEntries`](../../web/src/lib/scanEntries.ts)) ; service worker de la PWA | Tous exemptés de consentement (authentification, choix de l'utilisateur, service demandé). La CNIL recommande d'en informer (§ 2.1) |
| 3   | Tiers appelés par le navigateur | **Aucun** : CSP `default-src 'self'` sans origine tierce ([`nginx-security-headers.conf`](../../web/nginx-security-headers.conf)), polices servies par l'application (`@fontsource`), images des sources externes copiées sur le serveur                                                                                                                                                                                                                                                                                                                                                  | L'adresse IP d'un visiteur ne part chez aucun tiers. À garder : gardes du lot 0                                                      |
| 4   | Tiers appelés par le serveur  | Connecteurs (Wikidata, BnF, MusicBrainz, TVmaze) : termes de recherche et identifiants, aucune donnée du membre                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Aucun transfert de données personnelles ; à dire dans la politique de confidentialité                                               |
| 5   | Inscription                   | Sur invitation seulement (P4-0), `MEMBER_INVITES` faux par défaut ; aucun e-mail envoyé (pas de SMTP)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Décision 3                                                                                                                           |
| 6   | Adresse e-mail                | Demandée à l'inscription, unique, jamais envoyée ni montrée aux autres membres ; le membre ne peut pas la modifier (`ProfileUpdate` n'a pas de champ `email`)                                                                                                                                                                                                                                                                                                                                                                                                                              | Finalité à écrire (contact par l'éditeur) ; droit de rectification à ouvrir (lot 2)                                                  |
| 7   | Suppression du compte         | **Absente** : un admin désactive un compte (`disabled_at`). `collections.user_id` n'a pas de règle `ON DELETE` : supprimer un compte qui a une collection échoue. Ailleurs, les règles varient : avis, commentaires, articles, réactions, propositions, cadeaux réservés en cascade ; historique du catalogue, emprunteur d'un prêt, journal de modération en `SET NULL`                                                                                                                                                                                                                      | Droit à l'effacement (RGPD art. 17) : lot 2, décision 5                                                                              |
| 8   | Export des données            | Par collection (`/collections/{id}/export`) et catalogue entier (admin) ; rien pour le reste du compte (avis, commentaires, amis, prêts, cadeaux, notifications…), manque relevé dès la [Phase 6](interactions.md)                                                                                                                                                                                                                                                                                                                                                                          | Droits d'accès et à la portabilité (art. 15 et 20) : lot 2                                                                          |
| 9   | Journaux                      | nginx (format `colec` de [`nginx.conf`](../../web/nginx.conf) : IP, méthode, chemin sans requête, statut) et serveur ([`middleware/logger.go`](../../server/internal/middleware/logger.go) : IP, chemin, statut) sur la sortie des conteneurs ; aucune rotation dans [`docker-compose.prod.yml`](../../docker-compose.prod.yml)                                                                                                                                                                                                                                                             | Durée de conservation indéfinie : lot 3                                                                                              |
| 10  | Durées de conservation        | Seuls les jetons de rafraîchissement expirés sont purgés. Notifications, invitations, liens de réinitialisation, signalements clos, journal de modération, comptes désactivés : gardés sans limite (le journal est déjà noté dans [`idées.md`](../idées.md))                                                                                                                                                                                                                                                                                                                                 | Lot 3, décision 7                                                                                                                    |
| 11  | Signalement                   | Réservé aux membres connectés (I-1), motifs `abusive`, `harassment`, `spoiler`, `spam`, `off_topic`, `other` ; un visiteur des pages publiques (`/u`, `/c`, `/share`) ne peut rien signaler ; un profil ne se signale pas ([`idées.md`](../idées.md))                                                                                                                                                                                                                                                                                                                                       | DSA art. 16 : lot 4                                                                                                                  |
| 12  | Décision de modération        | L'auteur d'un contenu masqué est notifié avec le motif écrit par le modérateur ([`handler/moderation.go`](../../server/internal/handler/moderation.go), `notifyModeration`) ; ni le fondement (règle des CGU ou contenu illicite) ni le recours ne sont donnés ; un compte désactivé ne reçoit aucune explication (401 `account_disabled`)                                                                                                                                                                                                                                                  | DSA art. 17 : lot 4                                                                                                                  |
| 13  | Pages légales                 | **Aucune** : ni mentions légales, ni conditions d'utilisation, ni politique de confidentialité, ni pied de page                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Lot 1                                                                                                                                |
| 14  | Indexation                    | `noindex, nofollow` sur toutes les pages ([`web/index.html`](../../web/index.html))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Décision 10                                                                                                                          |
| 15  | Images                        | Couvertures envoyées par les membres (œuvres protégées), photos de l'état d'un exemplaire (données personnelles) ; URL publiques non devinables (S-006, [conception § 5](../conception.md))                                                                                                                                                                                                                                                                                                                                                                                                 | Conditions d'utilisation (garantie de l'envoyeur, retrait sur notification) ; décision 11                                            |
| 16  | Licences                      | Sources de données : attribution dans l'attribut `sources` des items (source et date de récupération). Bibliothèques (MIT, Apache-2.0) et polices (OFL 1.1 : Schibsted Grotesk, IBM Plex Mono) embarquées dans le front : aucune page ne reprend leurs notices                                                                                                                                                                                                                                                                                                                             | Page « Sources et licences » : lot 1                                                                                                 |
| 17  | Durcissement remis à l'ouverture | Refresh token en cookie `HttpOnly` ([conception § 5](../conception.md)) ; `limit_req` nginx sur les lectures publiques, plafond des notifications, journal de modération en ajout seul, quotas d'envoi, jetons dans le journal d'erreurs de nginx, `govulncheck -mode=binary` ([correctifs de l'audit](correctifs-audit-2026-11.md), « Hors de cette branche ») ; limites de débit des avis, commentaires, articles, réactions et recommandations ([Phase 6](interactions.md), « Questions transverses »)                                                                                  | Lot 5, décision 12                                                                                                                   |
| 18  | Parcours                      | Aucun test de bout en bout ([`tests.md`](../tests.md) § 8 : « à reconsidérer avant l'ouverture publique »)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Lot 6                                                                                                                                |

## 2. Obligations applicables

### 2.1 Cookies et autres traceurs (article 82 de la loi Informatique et Libertés)

- Le consentement préalable vaut pour **toute** lecture ou écriture dans le terminal — cookies, `localStorage`,
  IndexedDB, Cache Storage —, sauf pour ce qui est strictement nécessaire au service demandé : authentification,
  conservation d'un choix de l'utilisateur (langue, thème), fonction demandée expressément (copie hors ligne).
- **Collectionnard n'a donc pas besoin de bandeau de consentement**, à trois conditions : aucune mesure d'audience,
  aucune ressource d'un tiers (polices, vidéos, boutons de partage, CAPTCHA hébergé ailleurs), aucun usage des stockages
  exemptés à une autre fin. Un refresh token en cookie `HttpOnly` (décision 12) serait un cookie d'authentification,
  exempté lui aussi.
- La loi n'impose pas d'informer des traceurs exemptés, mais la CNIL le recommande et admet que ce soit dans la
  politique relative aux traceurs (questions-réponses du 29 avril 2026, Q18). Le RGPD, lui, impose d'informer de tout
  traitement de données personnelles : la politique de confidentialité liste les stockages (lot 1).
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
- **Bases légales** proposées : le contrat (conditions d'utilisation) pour le compte, les collections et les fonctions
  sociales ; l'intérêt légitime pour la sécurité (journaux, limites de débit), la modération et l'historique du
  catalogue ; l'obligation légale pour la conservation des données d'identification (§ 2.4). Aucun traitement ne
  repose sur le consentement.
- **Information** (art. 13) : politique de confidentialité — responsable et moyen de le joindre, finalités et bases
  légales, destinataires (l'hébergeur seul), absence de transfert hors de l'UE (si l'hébergement y est, décision 2),
  durées de conservation, droits, réclamation auprès de la CNIL. L'article 13 demande « l'identité et les coordonnées
  du responsable du traitement » : avec l'anonymat de la LCEN (décision 1), il faut vérifier comment y répondre.
- **Droits** : accès et portabilité (export du compte), rectification (profil, e-mail), effacement (suppression du
  compte), opposition et limitation (à la main, sur demande au contact). Réponse sous un mois.
- **Registre des activités de traitement** (art. 30) : l'exemption des structures de moins de 250 personnes ne vaut
  pas pour un traitement régulier ; la CNIL en propose un modèle simplifié (lot 7).
- **Violation de données** (art. 33 et 34) : notification à la CNIL sous 72 heures en cas de risque, registre des
  violations, information des membres si le risque est élevé ; procédure écrite (lot 7).
- Ni délégué à la protection des données (pas de suivi à grande échelle) ni analyse d'impact a priori (pas de donnée
  sensible, pas de profilage) : à confirmer en remplissant le registre.
- **Mineurs** : la France fixe à 15 ans l'âge auquel un mineur consent seul aux services en ligne (art. 45 de la loi
  Informatique et Libertés). Le compte reposant sur le contrat, c'est l'âge minimum des conditions d'utilisation qu'il
  faut fixer (décision 4).
- **Sécurité** (art. 32) : audits de sécurité en place ; un `/audit tout` juste avant l'ouverture (lot 7).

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
  2021) : un hébergeur conserve de quoi identifier l'auteur d'un contenu. Le décret n° 2021-1362, relu au lot 7 sur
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
- **Catalogue partagé** : base de données de l'éditeur (droit du producteur) ; licence des contributions à fixer
  (décision 11). Licences des sources ([`sources-externes.md`](../sources-externes.md)) : Wikidata et données de base de
  MusicBrainz en CC0 ; BnF en Licence Ouverte (mention de la source et de la date) ; TVmaze en CC BY-SA (attribution,
  partage à l'identique d'une base dérivée).
- **Logiciels** : le code est sous MIT ; les bibliothèques embarquées (MIT, Apache-2.0) et les polices (OFL 1.1)
  demandent que leurs notices accompagnent le front servi : page « Sources et licences » produite à la construction
  (lot 1).
- **Nom** : vérifier qu'aucune marque antérieure ne couvre « Collectionnard » pour les logiciels et services en ligne
  (bases de l'INPI et de l'EUIPO) avant de le mettre en avant (lot 7).

### 2.6 Hors champ, sauf changement

- Accessibilité : ni le RGAA (secteur public, grandes entreprises) ni l'acte européen sur l'accessibilité (commerce,
  microentreprises exemptées). Une déclaration d'accessibilité facultative peut reprendre les audits d'ergonomie.
- Droit de la consommation et commerce électronique : aucun paiement.
- Article 17 de la directive sur le droit d'auteur (accords de licence, filtrage) : grandes plateformes de partage.

## 3. Décisions du mainteneur

### Prises le 2026-11-20

| N°  | Sujet                                  | Décision                                                                                                                                                                                                                                                                                                                                                                  | Lots    |
| --- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 1   | Identité de l'éditeur                  | **Anonymat de l'éditeur non professionnel** : les mentions légales donnent l'hébergeur seul ; un compte client OVH à son identité réelle vaut en principe transmission des éléments d'identification (à confirmer). Reste à vérifier comment la politique de confidentialité nomme le responsable de traitement (§ 2.3). Lien vers le code source : remis à plus tard (ci-dessous) | 1       |
| 2   | Hébergement                            | **OVH** (hébergeur établi dans l'UE, données en France) : aucun transfert hors de l'UE. Coordonnées d'OVH reprises de son site au moment d'écrire les mentions. Sauvegardes : lieu précisé au lot 7 (une autre région ou un second prestataire de l'UE)                                                                                                                      | 1, 7    |
| 3   | Inscription                            | **Sur invitation pour la V1** (actuel ; `MEMBER_INVITES` reste un réglage de l'instance). L'inscription libre, son anti-robot et ses quotas viennent plus tard (§ « Plus tard »)                                                                                                                                                                                          | 6       |
| 4   | Âge minimum                            | **15 ans**, déclaré à l'inscription (case non cochée d'avance), sans vérification d'âge                                                                                                                                                                                                                                                                                   | 1       |
| 5   | Suppression du compte                  | **Immédiate**, après saisie du mot de passe et rappel de l'export. **Le membre choisit**, par une case, d'effacer ou d'anonymiser (« Membre supprimé ») ses avis, commentaires et articles ; ses réactions suivent le même choix (anonymisées, elles restent comptées). Le catalogue garde le contenu sans auteur ; un prêt garde le nom de l'emprunteur figé ; un cadeau réservé par le compte disparaît. Piste reprise d'[`idées.md`](../idées.md) | 2       |
| 6   | Données d'identification (LCEN)        | **Table dédiée** des créations de contenu (compte, IP, date, opération, contenu) et identifiants des comptes fermés, gardés un an (revu par les décisions 13 et 14), lecture réservée aux admins                                                                                                                                                                                                         | 2, 3    |
| 7   | Durées de conservation                 | **Tableau ci-dessous**, validé avec trois ajustements : compte désactivé, journaux, journal de modération. Les lignes que le mainteneur n'a pas commentées sont reprises telles que proposées le 2026-11-19                                                                                                                                                              | 3       |
| 8   | Textes légaux                          | **Édités par un admin dans l'application**, en Markdown, versionnés en base, modèles livrés ; publier une version des conditions déclenche leur nouvelle acceptation                                                                                                                                                                                                       | 1       |
| 9   | Signalement par un visiteur            | **Formulaire public**, suivi par un lien à jeton (comme les invitations), sans SMTP                                                                                                                                                                                                                                                                                      | 4       |
| 10  | Indexation par les moteurs             | **`noindex` gardé pour la V1** ; à rouvrir avec l'inscription libre                                                                                                                                                                                                                                                                                                       | —       |
| 11  | Licence des contributions au catalogue | **CC BY-SA 4.0 dès l'ouverture** (compatible avec les données de TVmaze, de la BnF, de Wikidata et de MusicBrainz). Elle couvre les données du catalogue (items, attributs, relations) ; **pas les images** (une couverture n'appartient pas à l'envoyeur, qui ne peut pas la placer sous licence libre) ni les avis, commentaires, articles et profils, qui restent aux membres avec une licence d'usage à l'éditeur. Irrévocable pour ce qui est publié. L'attribution renvoie aux contributeurs de l'instance (historique de l'item) | 1, 2    |
| 12  | Refresh token                          | **Le plus sûr** : jeton d'accès en mémoire seulement (plus rien en `localStorage`), refresh token dans un cookie `__Secure-` `HttpOnly; Secure; SameSite=Strict`, limité au chemin `/api/v1/auth`, accepté seulement avec un en-tête propre à l'application (protection CSRF en plus de `SameSite`) ; rotations coordonnées entre onglets (Web Locks). Cookie d'authentification : exempté de consentement, déclaré dans la politique | 5       |

### Prises le 2026-11-23 (lot 7, décret n° 2021-1362 relu, § 2.4)

| N°  | Sujet                                  | Décision                                                                                                                                                                                                                                                                                                                                                                  | Lots    |
| --- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 13  | E-mail d'un compte fermé               | **Cinq ans** (identité civile, art. 2, 3°), avec le nom d'utilisateur qui la relie au compte ; le reste de la ligne de `closed_accounts` suit                                                                                                                                                                                                                              | 7       |
| 14  | Mot de passe d'un compte fermé         | **Empreinte gardée un an** (art. 3, 3°), effacée avant le reste de la ligne ; jamais lue par une route ni utilisable pour se connecter                                                                                                                                                                                                                                    | 7       |
| 15  | Port source                            | **Non relevé** : exigé des seuls fournisseurs d'accès (art. 5, 1°, c) ; minimisation. Les protocoles (HTTPS seul) sont décrits dans `docs/exploitation.md`                                                                                                                                                                                                              | 7       |
| 16  | Opérations tracées                     | **Suppressions et catalogue** en plus des créations et modifications (art. 7) : suppression d'un avis, d'un commentaire, d'un article, d'une proposition (retrait) ou d'un compte ; création, modification et suppression d'un item ou d'une relation par un contributeur ou un admin, imports compris ; chaque trace dit la nature de l'opération. **Complétée le 2026-12-22** (audit C-026, migration 042) : changement d'adresse électronique, l'adresse remplacée gardée dans la trace, et de mot de passe, par le membre ou par un lien de réinitialisation | 7       |

### Remis à plus tard (2026-11-20)

- **Lien vers le code source** (question du mainteneur à la décision 1) : utile pour la transparence et les licences
  (le MIT ne l'impose pas). Mais l'historique git du dépôt `Shinsaber/collectionnard` porte le nom civil du mainteneur
  et deux adresses e-mail, dont une professionnelle : un lien depuis l'instance le rend identifiable, à l'inverse de ce
  que l'anonymat cherche. Réécrire l'historique n'effacerait pas les copies (forks, caches, références des pull
  requests). Depuis le lot 1b, le lien est une phrase du texte « Sources et licences », écrit par l'admin : le
  mainteneur décidera plus tard de l'y mettre ; le modèle la laisse entre crochets. Pour les commits à venir, une adresse `noreply` de GitHub évite d'en ajouter.

**Durées de conservation** (décision 7) :

| Données                                                           | Durée                                                                                       | Fondement                     |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------- |
| Compte actif et ce qu'il contient                                 | Tant que le compte existe                                                                   | Contrat                       |
| Compte inactif                                                    | Pas de suppression automatique : aucun moyen de prévenir le membre (pas d'e-mail)           | À revoir avec un SMTP         |
| Compte désactivé par la modération                                | Jusqu'à sa suppression par un admin, ou par une demande d'effacement du membre (RGPD), reçue au contact puisqu'il ne peut plus se connecter | Intérêt légitime |
| Identifiants d'un compte fermé (nom, e-mail, dates)               | 5 ans après la fermeture ; empreinte du mot de passe : 1 an (décisions 13 et 14)            | Obligation légale (LCEN)      |
| Traces de création, modification ou suppression (IP, date, nature) | 1 an (366 jours : un jour bissextile ne l'écourte pas)                                     | Obligation légale (LCEN)      |
| Journaux d'accès (nginx, serveur)                                 | 6 mois, appliqués par le compose ; hors Docker, consigne du README (CNIL : de six mois à un an) | Intérêt légitime (sécurité) |
| Notifications                                                     | Lues : 6 mois ; non lues : 1 an                                                             | Contrat                       |
| Invitations                                                       | Expirées : 3 mois ; utilisées : 1 an (qui a invité qui, en cas d'abus)                      | Intérêt légitime              |
| Liens de réinitialisation, liens d'ami, liens de partage révoqués | 30 jours après usage, expiration ou révocation                                              | Contrat                       |
| Signalements clos                                                 | 1 an                                                                                        | Intérêt légitime (modération) |
| Journal de modération (copies de contenu comprises)               | 2 ans (piste reprise d'[`idées.md`](../idées.md))                                           | Intérêt légitime (modération) |
| Images orphelines                                                 | Purge actuelle (`RunUploadPurge`)                                                           | —                             |
| Sauvegardes                                                       | 30 jours glissants : un compte supprimé y survit 30 jours, à dire dans la politique         | Intérêt légitime (continuité) |

### Plus tard : l'inscription libre

Hors de la V1 (décisions 3 et 10), à reprendre ensemble : inscription sans invitation, anti-robot auto-hébergé (preuve
de travail : pas de tiers, donc pas de consentement), quotas des nouveaux comptes, indexation des pages publiques, et
peut-être un SMTP (réinitialisation sans admin, vérification de l'e-mail : un sous-traitant de plus à déclarer).

## 4. Lots

| Lot | Contenu                                                                                  | Décisions      | Effort        |
| --- | ---------------------------------------------------------------------------------------- | -------------- | ------------- |
| 0   | Filet de la vie privée : registre des stockages, gardes, carte des données personnelles  | aucune         | petit         |
| 1   | Textes légaux, pied de page, acceptation des conditions, sources et licences             | 1, 2, 4, 8, 11 | moyen à grand |
| 2   | Droits sur ses données : export, rectification de l'e-mail, suppression du compte        | 5, 6           | grand         |
| 3   | Conservation : traces d'identification, purges, journaux à 6 mois                        | 6, 7           | moyen         |
| 4   | Signalement par tous, exposé des motifs, recours, signalement d'un profil                | 9              | moyen         |
| 5   | Durcissement remis à l'ouverture, refresh token en cookie                                | 12             | moyen         |
| 6   | Accueil des visiteurs et parcours de bout en bout                                        | 3              | moyen         |
| 7   | Exploitation et documents internes, audit final                                          | 2              | petit à moyen |

Le lot 0 ne dépend d'aucune décision et peut partir tout de suite. Les lots 1 et 2 peuvent avancer en parallèle ;
le 3 suit le 2 (même carte des données), le 6 rejoue les parcours des lots 1 à 4, le 7 clôt la phase. Un commit par
lot, chacun avec ses tests ([`tests.md`](../tests.md) § 5).

### Lot 0 — Filet de la vie privée (livré le 2026-11-20)

- **Registre des stockages du navigateur** ([`web/src/lib/storage.ts`](../../web/src/lib/storage.ts)) : onze entrées
  (jetons, langue, thème, trois préférences d'affichage, réglages et copie hors ligne, cache des couvertures, codes du
  scanner, coquille de l'application précachée par le service worker), chacune avec sa clé, son stockage, son motif
  d'exemption (`authentication`, `preference`, `requested`) et sa durée (`logout`, `tab`, `persistent`, `update`).
  `localStorage` et `sessionStorage` ne se lisent plus que par `readStored` / `writeStored` / `removeStored`, qui
  absorbent un stockage indisponible ; les modules hors ligne prennent leurs noms de base et de cache dans le
  registre. Les clés n'ont pas changé : aucune session ni préférence perdue à la mise à jour. La politique de
  confidentialité listera le registre (lot 1).
- **G13** (`web/src/conventions.test.ts`) : seuls le registre, `lib/offlineDb.ts` et `lib/offlineCovers.ts` touchent à
  un stockage, chacun à ses API ; ni `document.cookie` ni `cookieStore` ; aucun nom de base ou de cache en chaîne ;
  chaque entrée du registre sert encore, une seule par clé.
- **G14** (`TestCSPNamesNoThirdParty`) : la CSP de `nginx-security-headers.conf`, seule du front, n'autorise que
  `'self'`, `'none'`, `'unsafe-inline'`, `'wasm-unsafe-eval'`, `data:` et `blob:` ; `index.html` ne charge rien
  d'ailleurs. Y ajouter un tiers est une décision du mainteneur, avec revue du § 2.1.
- **G15** (`TestCookiesAreDeclared`) : tout cookie posé par le serveur est un `http.Cookie` au nom littéral, déclaré
  dans `handler/testdata/cookies.txt` avec sa finalité (aucun aujourd'hui) ; un en-tête `Set-Cookie` écrit à la main
  est refusé.
- **G16** (`TestPersonalDataIsMapped`, intégration) : les 34 clés étrangères vers `users`, avec leur règle `ON DELETE`
  lue dans le schéma, et les 13 colonnes de `users` sont déclarées dans
  [`store/testdata/personal_data.txt`](../../server/internal/store/testdata/personal_data.txt), avec leur sort à la
  suppression du compte (décisions 5 à 7) et leur présence dans l'export. Deux points pour le lot 2 :
  `collections.user_id` est en `NO ACTION` (la suppression d'un compte qui a une collection échoue aujourd'hui), et
  `reports.reporter_id` en cascade effacerait les signalements que la décision 7 garde un an.
- `guard.CheckDeclared` : les listes de G15 et G16 déclarent ce que le code détient, au lieu d'écarts qui fondent
  ([`tests.md`](../tests.md) § 4, « Listes de déclarations »).
- Chaque garde a été vu en échec sur un écart introduit pour l'occasion (accès direct à `localStorage`, nom de cache en
  dur, origine tierce dans la CSP, cookie et `Set-Cookie`, ligne retirée de la carte).

### Lot 1 — Textes légaux et acceptation des conditions

Livré en deux commits : 1a (les textes, leur acceptation) puis 1b (sources et licences).

#### 1a — Textes et acceptation (livré le 2026-11-20)

- **Modèle** (migration 031) : `legal_documents`, une ligne par version et par sorte (`legal_notice`, `terms`,
  `privacy`), numérotée à partir de 1 pour chacune, corps en Markdown par langue (JSONB), `requires_acceptance`, date
  et auteur de publication (`SET NULL`, déclaré dans la carte du lot 0) ; `users.terms_version` et
  `users.terms_accepted_at`, preuve de l'acceptation.
- **API** : `GET /legal/{kind}` (public, sans jeton ; `?version=` pour une version passée) ; `POST /legal/{kind}`
  (admin) publie la version suivante, sans brouillon ; `POST /me/terms` enregistre l'acceptation ; `POST
  /auth/register` exige `terms_version` dès qu'une version est publiée (400 `terms_required`, 409 `terms_outdated` pour
  une version inconnue ou antérieure à celle qu'il faut accepter) ; `GET /auth/me` et les réponses de connexion portent
  `pending_terms_version`. Une version qui ne demande pas d'acceptation (correction de forme) ne redemande rien.
- **Rendu** : mode « document » de `lib/markdown.ts`, pour un texte écrit par un admin : titres (le moins profond
  devient un h2 sous le h1 de la page, qu'on écrive `#` ou `##` : axe l'a relevé sur le premier essai) et liens vers une
  page de l'application gardés dans l'onglet ; même liste blanche que les avis pour le reste.
- **Front** : pages publiques `/legal/notice`, `/legal/terms`, `/legal/privacy` (la politique est suivie de la liste
  des stockages, tirée du registre du lot 0) ; pied de page `LegalFooter` dans les trois coquilles (application, pages
  publiques, connexion et inscription) ; case « J'ai l'âge requis et j'accepte les conditions d'utilisation » à
  l'inscription, non cochée d'avance ; écran `/accept-terms`, où le routeur mène tant qu'une version reste à accepter
  (les textes légaux restent lisibles ; refuser, c'est se déconnecter) ; page admin « Textes légaux » (un onglet par
  texte, une langue à la fois, aperçu, « Partir du modèle », alerte sur les passages entre crochets, confirmation avant
  de publier et avant de quitter sans publier).
- **Modèles livrés** (`web/src/legal/templates/<langue>/<sorte>.md`), en français et en anglais : ils décrivent le
  service tel qu'il sera à l'ouverture, lots 2 à 4 compris (export, suppression avec choix, traces d'identification,
  signalement par tous) ; restent à compléter l'hébergeur (OVH) et le contact.
- **Défaut trouvé par les contrôles du navigateur** : sur téléphone, le bouton flottant « Ajouter un item » cachait le
  pied de page d'une collection ; une page qui a un bouton flottant réserve désormais sa place sous le contenu
  (`main.css`).

#### 1b — Sources et licences (livré le 2026-11-20)

Décision du mainteneur du même jour : « Sources et licences » est un **quatrième texte édité**, comme les trois
autres, plutôt que des réglages de l'instance lus par une route publique (`GET /about` ne pouvait rien refuser : il
aurait fallu deux exceptions aux gardes, la règle redocly « une réponse 4XX » et G1).

- **Texte `sources`** (migration 032, sorte ajoutée à la contrainte de `legal_documents`) : modèle fr / en livré —
  licence CC BY-SA 4.0 des contributions au catalogue (images, avis, commentaires, articles et profils exclus),
  sources de données ouvertes et leurs licences (Wikidata et MusicBrainz en CC0, BnF en Licence Ouverte, TVmaze en
  CC BY-SA 4.0), et une phrase entre crochets pour un lien vers le code, à compléter ou à retirer (« Remis à plus
  tard », § 3). Page publique `/legal/sources`, quatrième lien du pied de page, quatrième onglet de l'édition.
- **Notices des logiciels embarqués** : `web/scripts/licenses.mjs`, lancé par `npm run build`, suit les dépendances de
  production et les leurs (159 paquets : MIT, Apache-2.0, BSD, ISC, OFL-1.1 des polices…) et écrit
  `third-party-licenses.json` (liste) et `third-party-licenses.txt` (textes complets) dans `public/`, non suivis par
  git. La page « Sources et licences » les liste à la suite du texte de l'instance, publié ou non ; de même, la liste
  des stockages suit toujours la politique de confidentialité.
- **Fiche d'un item** : lien « Licence et sources de ces données » sous ses informations.
- **Export du catalogue** : champ `license`, pris dans le réglage `CATALOG_LICENSE` (identifiant SPDX, vide par défaut :
  le logiciel n'affirme rien qu'une instance n'aurait pas écrit dans ses conditions) ; écarté d'une proposition,
  ignoré à l'import. L'instance publique le pose à `CC-BY-SA-4.0`.
- Reste au lot 7 : les notices des modules Go dans l'image du serveur.

### Lot 2 — Droits sur ses données (livré le 2026-11-21)

- **Export du compte** (`GET /me/export`, format `collectionnard.account`, pièce jointe) : le compte sous `users` (sans
  mot de passe), puis une liste par table qui le nomme — collections, lots, prêts et emprunts, liens de partage,
  avis, réactions, commentaires, articles, propositions et leurs messages, signalements, recommandations, cadeaux
  offerts et reçus, notifications, blocages faits, amitiés, liens d'ami, invitations, historique du catalogue. Jamais un
  jeton ni une empreinte, jamais ce qu'un autre garde pour lui : la note du prêteur dans un emprunt, celle de l'offrant
  dans un cadeau reçu, une réservation sur ses propres listes avant sa remise (P7-4), un blocage qui le vise.
- **Rectification de l'e-mail** (`PUT /me/email`, mot de passe demandé ; 409 `account_exists`).
- **Suppression du compte** (`DELETE /me`, mot de passe et `erase_contributions` ; `DELETE /users/{id}` pour un admin,
  qui efface les contributions, jamais son propre compte : 409 `self_lockout`) ; dernier admin actif protégé (409
  `last_admin`). Migration 033 : `collections.user_id` en cascade ; identifiants gardés un an dans `closed_accounts`
  (décision 6, purge au lot 3) ; index des douze clés étrangères vers `users` que la liste des exceptions réservait à
  la suppression de compte (elle les perd toutes).
- **Anonymiser sans rendre l'auteur facultatif** : les contributions anonymisées passent au compte « membre supprimé »
  (`users.ghost`, un seul, créé à la première suppression : sans e-mail réel ni mot de passe utilisable, nom hors du
  format d'inscription, profil privé, absent des listes d'admin, sans notification, ni modifiable ni supprimable).
  Rendre l'auteur facultatif aurait touché une cinquantaine de requêtes et la logique de confidentialité et de
  blocage ; ce compte unique est aussi anonyme, puisque rien ne relie entre elles les contributions d'une même
  personne. L'unicité (membre, item) des avis ne vaut plus pour un avis anonymisé ; une réaction ou un signalement
  ouvert identiques à ceux que le compte porte déjà s'y fondent.
- **Ce que devient chaque contribution** : anonymisés, avis (toujours comptés dans les moyennes), commentaires,
  articles et réactions restent ; effacés, avis, articles et réactions partent, un commentaire garde sa place vide
  dans sa discussion. Les signalements restent à la modération (décision 7) ; le prêt reçu reste chez le prêteur,
  sous le nom figé ; un cadeau réservé par le compte part.
- **Écart avec la décision 5** : un contenu anonymisé se lit « Un membre », comme tout contenu dont l'auteur n'est pas
  nommé, et non « Membre supprimé » : le compte qui le porte a un profil privé, que la logique existante ne nomme
  jamais. Retenu par le mainteneur le 2026-11-21 : « Un membre » reste.
- **Front** : carte « Mes données » de « Mon profil » (télécharger ses données ; changer d'adresse ; supprimer son
  compte : rappel de l'export, case « Effacer aussi mes avis, commentaires et articles » décochée, mot de passe,
  confirmation `danger`, retour à la connexion) ; bouton « Supprimer » sur la page admin « Utilisateurs », sauf sur
  son propre compte.
- **Tests** : après une suppression, dans les deux choix, aucune clé étrangère vers `users` ne nomme plus le compte
  (lues dans le schéma), l'identifiant est dans `closed_accounts`, le compte « membre supprimé » ne se liste, ne se
  connecte ni ne se supprime ; l'export, sur une copie du seed, ne laisse sortir ni empreinte, ni note d'un autre, ni
  réservation sur ses listes ; un test unitaire vérifie que l'export a une section pour chaque table que la carte
  déclare exportée, et l'inverse (`store/account_sections_test.go`).

### Lot 3 — Conservation (livré le 2026-11-21)

- **Traces d'identification** (décision 6, migration 034) : `content_traces` reçoit, à chaque compte créé, profil
  enregistré, avis, commentaire, article ou proposition publiés ou modifiés et image envoyée, le compte, son nom du
  moment, l'opération, le contenu visé, l'adresse IP et la date (`h.trace`, après le succès du store ; une trace qui
  ne s'écrit pas est journalisée sans faire échouer la requête). Sans clé étrangère : elle survit au compte un an,
  comme `closed_accounts`. Aucune route ne l'expose : l'exploitant la lit en base, sur réquisition ; l'export du
  compte la donne au membre (droit d'accès). Le port source, que le décret n° 2021-1362 cite parmi les données
  techniques, n'est pas relevé (le serveur ne le voit pas derrière nginx) : vérifié au lot 7, le décret ne l'exige que des
  fournisseurs d'accès (décision 15).
- **Tâche `RunRetention`** (une fois par jour, `main.go`) : `store.PurgeExpired` applique les durées de la décision 7
  (`retentionRules`, une règle par sorte de ligne, durées dans `model.Retain*`), sans jamais toucher une ligne encore
  utile (signalement ouvert, lien non expiré) ; puis efface les journaux de `LOG_DIR` plus vieux que
  `LOG_RETENTION_DAYS`. Un échec de l'une ne retient pas l'autre.
- **Journaux à 6 mois** : `LOG_DIR` fait écrire au serveur un fichier par jour (`internal/logfile`, UTC) ; nginx écrit
  le sien par `NGINX_ACCESS_LOG` (gabarit `web/nginx-access-log.inc.template`, jour tiré de `$time_iso8601`). En
  production, les deux dans le volume `logs`, dont les images ouvrent le dossier à l'écriture de l'un et de l'autre ;
  `logging` borne par taille ce que Docker garde encore (démarrage, erreurs). Hors Docker, consigne du README.
  Configuration de nginx essayée dans les deux modes (`nginx -t`, puis une requête qui écrit le fichier du jour).
- **Tests** : une règle de purge par sorte de ligne (la ligne trop ancienne part, la récente et celle encore utile
  restent, une seconde passe ne trouve rien) ; trace enregistrée avec le nom du moment, sans adresse quand elle n'en
  est pas une, rien pour un compte inconnu ; la tâche tourne à l'heure du moment et efface les vieux journaux malgré une
  base en panne ; écriture quotidienne et purge des fichiers ; G16 étendu à `content_traces`, la carte et l'export
  suivant.

### Lot 4 — Signalement et décisions de modération

Découpé en trois commits : 4a (signalement par toute personne, motif « illicite »), 4b (exposé des motifs,
recours, motif d'une désactivation) et 4c (profil signalable), livrés le 2026-11-21.

**Lot 4a (livré le 2026-11-21)**

- **Formulaire public « Signaler un contenu illicite »** (`/report`, `ReportView`, décision 9 ; DSA art. 16) : ouvert
  avec ou sans session, lié depuis le pied de page des trois coquilles, qui lui passe l'adresse de la page d'où l'on
  vient. Adresse du contenu (`http(s)` seulement), nature parmi huit catégories (`model.NoticeCategories`),
  explication (10 à 5 000 caractères), nom et e-mail, facultatifs pour les abus sexuels sur mineurs (art. 16.2.c),
  déclaration de bonne foi, lien vers PHAROS. Table `notices` (migration 035), distincte de `reports` : le notifiant
  n'est pas un membre, la cible est une adresse et non un contenu typé. Accusé de réception : un lien de suivi à jeton
  aléatoire, montré une fois, dont seul le hash est gardé (même principe que les invitations) ; `/report/status?token=…`
  (`ReportStatusView`) lit l'état, la date et les motifs de la décision (art. 16.5). Jeton dans la requête, jamais dans
  le chemin.
- **Anti-robot auto-hébergé** (`internal/pow`, `web/src/lib/pow.ts`) : `GET /notices/challenge` sert un défi signé
  par HMAC (clé dérivée de `JWT_SECRET`), un SHA-256 du sel suivi d'un nombre inférieur à 50 000, à résoudre en dix
  minutes ; chaque défi ne sert qu'une fois (400 `challenge_failed`). Aucun tiers, aucun cookie. Le navigateur le résout
  par WebCrypto, que les navigateurs ne donnent qu'en HTTPS : le formulaire le dit en clair sinon. Les trois routes
  publiques sont en plus derrière le limiteur des routes d'authentification (`LOGIN_RATE_LIMIT` par minute et par
  adresse IP). Il resservira à l'inscription libre (lot 5).
- **Décision** : onglet « Visiteurs » de la modération (`PublicNotices`), en attente d'abord et du plus ancien au plus
  récent ; « contenu retiré ou masqué » ou « sans suite », motifs obligatoires (2 000 caractères), lus par le
  notifiant ; une décision ne se refait pas (409 `notice_state`). Le contenu lui-même se masque avec les outils des
  autres onglets. Les signalements de visiteurs en attente comptent dans la pastille de la cloche (`open_notices`).
- **Motif `illegal`** pour les membres aussi, en tête de la file de modération (`bool_or(reason = 'illegal')`).
- **Conservation** : un signalement de visiteur décidé est effacé un an après sa décision (`RetainClosedReport`, la
  règle des signalements des membres) ; le modérateur qui a décidé passe à `NULL` à la suppression de son compte
  (G16). La politique de confidentialité nomme les données du notifiant ; les mentions légales renvoient au formulaire
  au lieu de l'adresse de contact.
- **Tests** : création (visiteur sans jeton, notifiant anonyme pour les abus sur mineurs, chaque refus de validation,
  défi resservi ou faux), débit limité, suivi par jeton (inconnu : 404), décision (droits, état, motifs, conflit) ;
  intégration : jeton haché, ordre de la file, purge ; `pow` (défi signé, expiré, modifié, resservi) ; front : la
  preuve de travail dans l'environnement node (WebCrypto), formulaire, suivi, onglet de la modération, pied de page ;
  scène Playwright « signalement » (son lien vers PHAROS manquait de hauteur au toucher). Avec elle, la scène
  « collection » sur tablette démarre pendant « recadrage » et attend ses données plus de 5 s : le `h1` des scènes est
  désormais attendu 15 s (passe seule, vérifié aussi sur le commit du lot 3, qui passait en entier).

**Lot 4b (livré le 2026-11-21)**

- **Fondement d'un masquage** (DSA art. 17.3) : le modérateur choisit « règles des conditions d'utilisation » ou
  « contenu illicite » au-dessus du motif (`askHide` de `useReasonPrompt`, « illicite » proposé d'abord quand un
  signalement le dit) ; obligatoire pour masquer (422 sinon), gardé au journal (`moderation_log.ground`, migration 036),
  affiché dans le journal de la modération.
- **Exposé des motifs** : la notification d'un masquage mène à la page « Décision de modération »
  (`/decision/:kind/:id`, `ModerationDecisionView`, `GET /me/moderation/{kind}/{id}`) : sorte de contenu et date, motif,
  fondement, décision humaine sans traitement automatisé, copie du contenu au moment de la décision, état actuel, et
  voies de recours (contestation, règlement extrajudiciaire, justice). Seul l'auteur la lit ; ni le modérateur ni le
  décideur d'une contestation n'y sont nommés.
- **Recours « Contester »** (art. 20, appliqué bien que l'art. 19 en dispense une micro-entreprise) : l'auteur conteste
  un masquage encore en vigueur depuis cette page (`POST /me/moderation/{kind}/{id}/appeal`, table
  `moderation_appeals`, une contestation ouverte par contenu, 20 par heure). Onglet « Contestations » de la modération
  (`AppealsPanel`) : la contestation avec le masquage contesté ; maintenir ou rétablir, motifs obligatoires, notifiés à
  l'auteur (`appeal_upheld`, `appeal_overturned`). Le modérateur qui a masqué ne décide pas (403 `own_decision`), sauf un
  admin : sur une petite instance, il est souvent seul à modérer. Rétablir le contenu, par la contestation ou
  directement, clôt la contestation ouverte. Comptée dans la pastille de la cloche (`open_appeals`).
- **Motif d'une désactivation** : obligatoire pour désactiver un compte (`users.disabled_reason`, 422 sinon, demandé par
  la page des comptes à la place de la confirmation), montré à la connexion dans `details.reason` du 401
  `account_disabled`, une fois le mot de passe vérifié, jamais avant ; effacé à la réactivation.
- **Textes** : les conditions d'utilisation décrivent l'exposé des motifs, la contestation, le motif d'une
  désactivation, la transmission aux autorités d'un contenu menaçant la vie ou la sécurité (art. 18) et PHAROS ; le
  contact des art. 11 et 12 était déjà dans les mentions légales (lot 1a).
- **Conservation** : une contestation décidée est purgée deux ans après sa décision, comme le journal ; elle part avec
  le compte de son auteur et figure dans son export (G16).
- **Tests** : fondement exigé et transmis à la notification ; exposé lu par le seul auteur, contestation (unique, sur
  un contenu encore masqué, message de 10 à 2 000 caractères), décision (droits, sa propre contestation, son propre
  masquage sauf un admin, issue, motifs, conflits) ; intégration : décision, liste avec le masquage et son modérateur,
  rétablissement dans la même transaction avec son entrée au journal, contestation close par un rétablissement direct,
  contenu supprimé entre-temps, motif d'une désactivation ; front : boîte du fondement, page de la décision, onglet des
  contestations, liens de la cloche, motif à la connexion, désactivation motivée ; scène Playwright « décision ».

**Lot 4c (livré le 2026-11-21 ; décision du mainteneur du même jour : mise à l'écart réversible)**

- **Signaler un profil** (repris d'[`idées.md`](../idées.md)) : bouton « Signaler » du profil public, pour un membre
  connecté, quand le profil montre plus que son nom ; le profil se désigne par son nom d'utilisateur (`username` de
  `POST /reports`), l'identifiant d'un compte n'étant jamais public. Ni son propre profil (403 `own_content`), ni un
  profil privé, désactivé, vide ou déjà masqué (404). Le profil signalé figure dans la file avec ce que ses lecteurs en
  voient (`ModerationItem.profile`).
- **Masquer, c'est mettre à l'écart** (migration 037, table `hidden_profiles`) : le nom affiché, la présentation et
  l'avatar quittent `users` pour une copie à part ; vidés là, ils ne se lisent plus nulle part pour les autres, sans
  filtre à ajouter aux 19 lectures du store. Le titulaire voit et modifie toujours sa copie (`/auth/me`,
  `PUT /me/profile` et les réponses de connexion la lui montrent, avec `profile_hidden`), ses modifications allant à
  la copie : il corrige, conteste, et le modérateur relit la version corrigée avant de la remettre en ligne. Rétablir
  (`/moderation/profiles/{id}/restore`, ou une contestation acceptée) remet la copie en place. Le nom d'utilisateur ne
  se masque pas : un nom inacceptable mène à la désactivation. L'avatar mis à l'écart est gardé par la purge des
  images ; la copie part avec le compte et figure dans son export, sans le modérateur.
- **Décision et recours** : notification `profile_hidden` vers la page de la décision (`/decision/profile/{id}`),
  contestation comme pour un avis ; « Mon profil » dit que le profil est masqué, avec le motif et le chemin vers la
  décision. Un signalement de profil se ferme avec le compte (déclencheur, comme migration 029).
- **Au passage** : la section des contestations de l'export perd `decided_by`, comme la page de la décision ne nomme
  pas le décideur ; deux `\x27` littéraux de la spec (résumés de `dismissCommentReports`, `dismissArticleReports`)
  corrigés.
- **Tests** : signalement par nom (inconnu, le sien, privé, désactivé, vide), trois routes de modération, copie montrée
  au seul titulaire ; intégration : file, mise à l'écart, double masquage, purge des images, modification pendant le
  masquage, export, décision, contestation acceptée qui rend la version corrigée, rétablissement, signalement fermé
  avec le compte ; front : carte de la file, dialogue, bouton du profil public, avis de « Mon profil ».

### Lot 5 — Durcissement

Découpé en deux commits : 5a (durcissement remis à l'ouverture) et 5b (refresh token en cookie), livrés le
2026-11-21. Décisions du mainteneur du même jour : jetons des liens publics dans un en-tête plutôt que `error_log …
crit` ; plafond cumulé de stockage dès la V1, 1 Gio par compte.

**Lot 5a (livré le 2026-11-21)**

- **Lectures publiques limitées par adresse IP** (nginx, zone `public_reads`) : pages publiques d'un profil ou d'une
  collection, liens de partage, textes légaux, signalement par un visiteur ; 10 requêtes par seconde, en rafale jusqu'à
  40, 429 au-delà. Le reste de l'API, derrière un jeton, était déjà borné par compte (`handler/rate.go`, quotas d'envoi).
  Essayé dans l'image : la rafale passe, la suite reçoit 429, `/api/v1/items` jamais.
- **Jetons hors de toute adresse** : le jeton d'un lien public (invitation, partage et ses deux sous-routes, lien d'ami,
  suivi d'un signalement) passe dans l'en-tête `X-Token` (`handler.TokenHeader`, `linkToken` de `client.ts`) et non
  plus en `?token=`, que le journal d'erreurs de nginx écrit en entier quand le serveur échoue. Les adresses des pages
  (`/share?token=…`) ne changent pas : le journal d'accès n'écrit pas leur requête (S-003). Rupture du contrat de ces
  six routes.
- **Plafond des notifications** : un membre en garde 500 au plus (`model.MaxNotifications`), les plus anciennes partent
  à chaque nouvelle ; la purge des six mois et d'un an (lot 3) s'applique toujours.
- **Journal de modération en ajout seul au niveau SQL** (migration 038) : un déclencheur refuse toute modification,
  suppression et `TRUNCATE`, sauf la mise à `NULL` d'un compte supprimé (clé étrangère) et la purge de `RunRetention`,
  qui l'annonce par le réglage de transaction `colec.retention` (chaque règle de purge tourne dans sa transaction).
- **Envois** : les deux quotas (horaire, et le nouveau plafond cumulé `UPLOAD_STORAGE_QUOTA`, 1 Gio, 413
  `storage_quota`) se vérifient avant la lecture du formulaire ; table `uploads` (compte, fichier, taille), où un fichier
  déjà stocké ne compte pas une seconde fois et dont la purge des images efface les lignes avec les fichiers ; partie
  avec le compte, exportée (G16). `mem_limit` de chaque service en production (`POSTGRES_MEM_LIMIT`,
  `SERVER_MEM_LIMIT` à 1g, `WEB_MEM_LIMIT` à 256m).
- **Image du serveur** : version de Go explicite (`golang:1.27.4-alpine@sha256:…`) et job CI `image-vuln`, qui extrait
  le binaire de l'image et le passe à `govulncheck -mode=binary` avant toute publication.
- **Tests** : gardes `TestNoSecretInPathNorLogs` (aucun jeton en paramètre de requête dans la spec) et
  `TestNginxLimitsPublicReads` (les chemins publics limités, les autres non) ; plafond cumulé (avant le formulaire, fichier
  retiré au-delà, fichier réutilisé gratuit, admins exemptés), purge qui oublie ; intégration : journal en ajout seul
  (modification, suppression, `TRUNCATE` refusées ; compte supprimé et purge admis), plafond des notifications, comptes
  des envois, export ; client : six appels en en-tête, jamais dans l'adresse.

**Lot 5b (livré le 2026-11-21 ; décision 12) — Refresh token en cookie**

- **Serveur** (`handler/session_cookie.go`) : la connexion, l'inscription, le changement de mot de passe et chaque
  refresh posent le cookie `__Secure-colec_refresh` (`HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`, durée
  `REFRESH_TOKEN_TTL`) et ne renvoient plus que le jeton d'accès. `/auth/refresh` et `/auth/logout` lisent le cookie et
  exigent l'en-tête `X-Colec-Client`, qu'un formulaire d'un autre site ne peut pas poser (403 sinon, 401 sans cookie) ;
  la déconnexion et un refresh refusé (jeton mort, compte supprimé ou désactivé) effacent le cookie. Le cookie est
  déclaré au garde G15, avec sa raison d'être exempté de consentement (authentification). Rupture du contrat
  d'`/auth/*` : `refresh_token` et `RefreshRequest` disparaissent.
- **Front** : `api/tokens.ts` disparaît. `api/session.ts` garde le jeton d'accès en mémoire et, sur l'appareil, le seul
  compte de la session (entrée `session` du registre, sans secret), qui dit qu'un renouvellement a un sens et à qui
  appartient la copie hors ligne (S-012). Au premier appel d'une page, `client.ts` obtient un jeton par le cookie
  avant l'appel ; sur un 401, il renouvelle et rejoue, comme avant. Les renouvellements sont sérialisés entre onglets
  (`navigator.locks`, verrou `colec-session-refresh`) : un onglet ne présente jamais un cookie qu'un autre vient de
  consommer. Une coupure de réseau laisse la session ouverte (mode hors ligne) ; un refus du serveur la ferme. Les
  jetons qu'écrivaient les versions précédentes (`token`, `refresh_token`) sont effacés au lancement.
- **Textes et documentation** : la politique de confidentialité nomme le cookie ; le registre des stockages, ses
  nouvelles entrées ; le README rappelle qu'une instance servie en HTTP ne garde personne connecté (`Secure`), hors
  `localhost` en développement.
- **Tests** : cookie posé (attributs, aucune réponse ne nomme le refresh token, empreinte seule en base), rotation,
  sessions fermées (cookie effacé), en-tête et cookie exigés, déconnexion ; front : module de session (anciens jetons
  effacés, rien d'autre que le compte sur l'appareil), renouvellement avant le premier appel partagé par les appels
  concurrents, verrou Web Locks, session refusée fermée et coupure gardée, déconnexion par le cookie ; Playwright se
  connecte à chaque contrôle (`connecter`), le cookie ne servant qu'une fois.

### Lot 6 — Accueil et parcours (livré le 2026-11-21)

- **Accueil des visiteurs** (`/welcome`, `views/public/WelcomeView.vue`, coquille publique) : ce qu'est l'instance et
  ce qu'on y fait, qu'on la rejoint sur invitation d'un membre ou de l'administrateur (décision 3), qu'elle ne mesure ni
  ne transmet rien (lien vers la politique de confidentialité) ; le pied de page porte les textes légaux et le
  signalement. Un visiteur qui ouvre l'adresse de l'instance (`/`) y arrive ; un lien profond mène toujours à la
  connexion, avec son retour. Le `noindex` de la décision 10 est déjà dans `index.html`. Scène Playwright « accueil ».
- **Parcours de bout en bout** (`web/e2e/parcours.spec.ts`, projet `parcours`, au bureau, dans `npm run e2e` et donc la
  CI) : un membre invité s'inscrit en acceptant les conditions publiées par la préparation, crée une collection, y range
  un item en étapes, donne son avis, télécharge l'export de ses données puis supprime son compte, qui ne se connecte
  plus ; un visiteur signale un contenu illicite depuis le pied d'une page publique, la preuve de travail résolue par le
  navigateur, et suit son signalement par son lien. La préparation publie les conditions après ses propres
  inscriptions et les fait accepter aux comptes existants, pour que les contrôles de mise en page n'arrivent pas sur
  l'écran d'acceptation. `docs/tests.md` § 8 ne range plus les parcours parmi ce qui n'est pas retenu.

### Lot 7 — Exploitation et clôture

Découpé en deux commits (7a : le code ; 7b : les documents), puis l'audit final.

**Lot 7a — Données d'identification et notices (livré le 2026-11-23)**

- **Décret n° 2021-1362 relu** (§ 2.4) : trois écarts avec le lot 3, tranchés par les décisions 13 à 16.
- **Migration 039** : `closed_accounts.password_hash` (copie de l'empreinte à la suppression du compte), effacée par la
  règle `closed_accounts_password` au bout d'un an ; la ligne part au bout de cinq (`model.RetainCivilIdentity`,
  1 827 jours). `content_traces.action` : `create`, `update` ou `delete` (vide pour une trace antérieure). Un an compte
  désormais 366 jours : avec 365, une trace faite avant un 29 février partait un jour trop tôt (test de non-régression
  de la purge).
- **Traces** : `h.trace(r, compte, contenu, nature, référence)`. S'ajoutent les suppressions (avis — `DeleteReview`
  rend l'identifiant supprimé —, commentaire, article, retrait d'une proposition, compte : supprimé par lui-même, le
  membre signe la trace, son nom lu dans `closed_accounts`), les écritures du catalogue (items, relations, retour à une
  version) et les imports (fichier, source externe, proposition acceptée : `traceImport`, une trace par nature
  d'écriture, aucune pour une simulation). La nature d'un avis enregistré se lit à ses dates (égales à la création).
  Test : une table de vingt écritures, chacune avec la trace attendue (vu en échec en retirant une trace).
- **Notices des modules Go** : `internal/tools/notices` réunit les fichiers de licence des 24 modules compilés dans le
  binaire (`go list -deps`) et de la bibliothèque standard, et échoue si l'un n'en a pas ; la construction de l'image
  l'écrit dans `/usr/share/licenses/colec-server/THIRD_PARTY_NOTICES.txt`, avec le `LICENSE` du projet. Garde
  `TestEveryModuleOfTheServerHasALicence`.
- **Modèles de la politique de confidentialité** (fr / en) : nouvelles durées, traces des modifications et des
  suppressions.
- **Hors de la décision 16** : les collections publiques (nom, description, notes d'un exemplaire) sont des contenus
  mis en ligne que rien ne trace ; à trancher.

**Lot 7b — Exploitation et documents internes (livré le 2026-11-23)**

- [`docs/exploitation.md`](../exploitation.md) : liste à cocher avant d'ouvrir ; TLS et HSTS au reverse-proxy
  (configuration Caddy, équivalent nginx, `WEB_PORT=127.0.0.1:3000`, `REAL_IP_FROM`) et description des protocoles
  (décret, art. 5, 2°, b) ; sauvegardes ; surveillance (sonde externe, « homme mort » des sauvegardes, relève
  quotidienne des signalements) ; mises à jour (pas de retour arrière des migrations : restaurer) ; réquisitions et
  injonctions (requêtes SQL des traces et des comptes fermés, DSA art. 9, 10 et 18, retraits en une heure ou 24 heures
  à vérifier) ; demandes des membres ; violation de données (72 heures, confinement, tableau des cas propres à
  l'instance).
- **Sauvegardes** (`deploy/`) : `sauvegarde.sh` envoie la base (`pg_dump`) et les images (vignettes exclues) dans un
  dépôt restic chiffré hors du serveur — stockage objet d'une autre région d'OVH ou d'un second prestataire de l'UE,
  choisi par l'exploitant (décision 2) —, chaque partie par `--stdin-from-command` (une commande qui échoue ne laisse
  pas d'instantané), 30 jours glissants, relecture d'un dixième du dépôt le dimanche, appel facultatif d'une sonde
  « homme mort » ; minuteur systemd ; `restauration.sh --essai` (base à part, nombres comparés à l'instance, à lancer
  chaque mois) et `--remplacer` (confirmation tapée). Essayés le 2026-11-23 sur une pile Docker jetable : sauvegarde,
  essai, puis restauration complète après des collections effacées et des images changées. Une suppression de compte
  s'écrit désormais au journal (`account deleted`, avec le choix d'effacer) : après une restauration, elle se refait.
- **Modèles** ([`docs/modeles/`](../modeles/), demandés par le mainteneur pour tous les documents internes) : registre
  des traitements sur le plan du modèle simplifié de la CNIL, prérempli (neuf activités, sous-traitants, mesures,
  durées) ; registre et fiche des violations ; notification à la CNIL et message aux membres (fr / en) ; réponses aux
  demandes RGPD et leur registre ; registre des réquisitions, réponses, signalement d'un danger ; confirmation à OVH
  des éléments d'identification ; recherche d'antériorité. Copies remplies dans `prive/`, ignoré par git, ou hors du
  dépôt.
- **Antériorité du nom** : une recherche web le 2026-11-23 ne trouve ni application, ni marque, ni logiciel nommés
  « Collectionnard » ; les bases de marques (INPI, EUIPO, TMview, OMPI) restent à interroger par le mainteneur, avec
  les classes et les variantes listées.
- **Manque relevé** : un compte désactivé ne peut pas télécharger ses données et l'admin n'a pas d'export d'un compte
  (`docs/modeles/demandes-rgpd.md`) ; à ajouter si une telle demande arrive.

**Audit final** : `/audit tout` juste avant l'ouverture ; les constats hauts sont corrigés avant d'ouvrir.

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
