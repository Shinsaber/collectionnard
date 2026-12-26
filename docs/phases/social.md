# Phase 4 — Social : comptes, statistiques, partage, contributions

**Phase close le 2026-10-18** (P4-0 à P4-3), hors échanges, reportés. Ce document garde les décisions et leurs raisons ;
le détail de la livraison est dans l'historique git, l'API dans [`api/openapi.yaml`](../../api/openapi.yaml).

## Décisions du mainteneur (2026-10-17)

| Sujet         | Décision |
| ------------- | -------- |
| Visibilité    | **Au choix**, par collection et pour le profil : privé, membres (connectés), public (visiteurs). Privé par défaut. Le niveau « amis » s'y ajoute en Phase 7 ([`exemplaires.md`](exemplaires.md), P7-2). |
| Inscription   | **Sur invitation** : lien à usage unique, sans e-mail à envoyer. Un admin invite ; les membres aussi si l'admin l'autorise. |
| Contributions | **Les deux voies** : propositions modérées pour tous, et rôle **contributeur** de confiance qui publie directement. Historique dans les deux cas. |
| Échanges      | **Reportés** (voir la fin du document). |
| Graphiques    | ECharts (Apache 2.0). |

## P4-0 — Comptes, invitations, profils

- **Aucun e-mail** : l'instance n'a pas de SMTP. Une invitation et une réinitialisation de mot de passe sont des liens,
  que leur auteur transmet lui-même. Le lien est montré une seule fois et la base n'en garde que l'empreinte.
- Une invitation porte le rôle du futur compte et vaut de 1 à 90 jours (7 par défaut). Seul un admin donne un autre rôle
  que membre. Les membres n'invitent que si l'instance le permet (`MEMBER_INVITES`, faux par défaut). Une invitation
  utilisée ne se retire plus : elle dit qui a invité qui.
- Un lien de réinitialisation, créé par un admin, vaut 24 h ; un nouveau lien annule les précédents. L'utiliser ferme
  toutes les sessions. Un compte désactivé n'en reçoit pas.
- Un admin ne peut ni se rétrograder ni se désactiver, et l'instance garde toujours un admin actif.
- Désactiver un compte ou changer son mot de passe coupe ses sessions dès la requête suivante (décision du 2026-12-22,
  audit S-022 ; auparavant, le jeton d'accès vivait encore jusqu'à 15 minutes).

La suppression et l'export du compte viennent de la Phase 8 ([`ouverture-publique.md`](ouverture-publique.md)).

## P4-1 — Statistiques personnelles

Tout se déduit des schémas ; aucune clé d'attribut n'est écrite dans le code.

- Un attribut **numérique** du type de collection donne somme, moyenne, minimum et maximum ; un **enum** ou un booléen,
  une répartition, avec un compte « non renseigné » ; une **date**, un nombre par mois.
- La **complétude** (« 30 tomes sur 42 ») vient du graphe : l'extension `x-completeness` marque les relations de
  composition. Elle ne compte que les enfants directs, sans cumul sur plusieurs niveaux. Les ensembles incomplets les plus
  avancés viennent en premier ; la liste s'arrête à 200.
- Dans une collection de visionnage, la même mesure donne la progression (« Saison 1 : 5 épisodes sur 7 »).

## P4-2 — Visibilité et partage

- **Un lien de partage secret** ouvre une collection en lecture seule à qui le détient, quelle que soit sa visibilité. Il se
  révoque. Une liste de souhaits partagée n'est rien d'autre qu'une collection publique ou partagée par lien.
- **Champs sensibles** (décision du 2026-10-18). Le type de collection donne le défaut par `x-private` (prix payé, valeur
  estimée, budget). Le propriétaire peut le remplacer, collection par collection : `hidden_fields` est alors la liste
  **complète** des champs cachés, ce qui permet aussi de montrer un champ privé par défaut.
- **Le serveur filtre, jamais l'interface.** Un champ caché disparaît de la réponse, libellé compris, et n'entre dans aucune
  statistique : un total ou une moyenne du prix payé le révélerait.
- **Aucune exception pour les admins** : un admin qui lit la collection d'un autre est un lecteur comme un autre. Le
  propriétaire lui-même voit sa page publique telle que les autres la voient.
- **Ce qui n'est pas visible répond 404, jamais 403**, compte désactivé compris : la réponse ne révèle pas l'existence.
- La liste des collections d'un profil exige que le profil soit visible. Une collection publique reste pourtant ouverte par
  son adresse, même si le profil est privé.
- **Les images échappent à ces règles** : elles sont servies sans connexion, protégées par leur seul nom, non devinable.
- L'export et la copie hors ligne restent réservés au propriétaire. Les pages publiques demandent à ne pas être indexées
  (`noindex`).

## P4-3 — Contributions au catalogue

Décisions du mainteneur (2026-10-18) : modération par les **admins et les contributeurs** ; corrections au format de
l'import, **avec version de départ** pour détecter les conflits ; **notifications dans l'application** dès la V1 ;
brouillons, suggestions de champ et fil de discussion retenus ; attribution selon la visibilité **actuelle** du profil ;
quota de propositions qui grandit avec les propositions acceptées.

### Rôles

- Un **contributeur** écrit directement dans le catalogue et modère les propositions. Il peut supprimer une relation (corriger
  un lien), **jamais un item** : un item présent dans les collections des autres ne disparaît pas sur un coup de tête. Il
  le signale, un admin supprime. Il n'accède ni aux méta-types ni à l'administration.
- Un **membre** propose, discute ses propositions et signale une fiche.
- **Personne ne modère ses propres propositions**, admin compris.

### P4-3a — Historique

- Toute écriture d'un item ou d'une relation laisse un instantané complet, dans la même transaction, avec son auteur et son
  origine (écriture directe, proposition, import, source externe, retour à une version…). Des déclencheurs PostgreSQL s'en
  chargent, quel que soit le chemin de l'écriture. Tout est conservé, le volume étant faible.
- Un admin ou un contributeur revient à une version antérieure. Ce retour est lui-même historisé, et vérifié contre le
  schéma actuel du type.
- **L'attribution se calcule à la lecture**, jamais à l'écriture : l'historique garde le compte, pas un nom. Un profil rendu
  privé ou un compte désactivé devient « un membre » dans tout l'historique, rétroactivement. Les admins voient toujours
  l'auteur, pour modérer.

### P4-3b — Propositions

- **États** : brouillon (invisible des modérateurs), en attente, modifications demandées, acceptée ou refusée. Un refus exige
  un commentaire. L'auteur retire sa proposition tant qu'elle n'est pas décidée.
- **Trois sortes** : une modification du catalogue ; une suggestion de champ, en texte libre, qui n'écrit jamais dans un
  méta-type ; un signalement de fiche (« fausse », « à supprimer »).
- Une proposition **ne fait que créer ou modifier**, car le format de l'import ne supprime pas. Retirer un lien passe par un
  signalement. Elle ne porte que des items et des relations : le serveur refuse tout le reste (audit S-009).
- **Conflits** : le serveur garde l'état des fiches à la soumission. Une fiche changée depuis est un conflit, que le
  modérateur tranche champ par champ (départ, actuel, proposé). Il peut aussi corriger la proposition avant d'accepter.
- L'acceptation et l'écriture se font dans une seule transaction. L'écriture est créditée à l'**auteur** de la proposition,
  pas au relecteur.
- **Doublons** : l'extension `x-identifier` marque les identifiants (ISBN, EAN, QID…). Un identifiant déjà connu avertit avant
  l'envoi, sans bloquer.
- **Quota** contre l'engorgement de la file : `PROPOSAL_QUOTA` propositions en attente (5 par défaut), plus une par
  proposition acceptée, 50 au plus, et 20 créations par 24 h. Admins et contributeurs n'en ont pas.
- **Images** : la purge garde celles d'une proposition non décidée ; un refus ou un retrait les libère.
- Les sources externes sont ouvertes aux membres en mode proposition ; l'import direct reste aux contributeurs et aux admins.

### P4-3c — Notifications

- Une notification annonce une décision sur ma proposition ou un message dans sa discussion, jamais à son émetteur. Un échec
  d'envoi ne fait pas échouer l'action qui l'a causée.
- La file « À relire » est une pastille calculée, pas une notification par proposition.

## Reporté

- **Résumé quotidien par e-mail** des notifications non lues, réglable par compte : demande un SMTP.
- **Contributeur par domaine** et **promotion suggérée** après un certain nombre de propositions acceptées : ensemble, si
  l'instance grandit.
- **Gamification** : liste des champs incomplets à remplir, reconnaissance des contributions.
- Acceptation partielle, acceptation automatique des changements sans risque, votes, expiration des propositions, fil
  « Activité du catalogue », champs verrouillés, annulation en masse des écritures d'un auteur.

La fusion de doublons, reportée ici, est livrée dans la [version 1.0](version-1.md) (lot 7).

## Reporté : échanges

Exemplaires « à échanger », correspondances automatiques avec les listes de souhaits visibles des autres membres, messagerie
simple entre membres. Les bases existent : profils (P4-0), visibilité (P4-2), lots et amis (Phase 7). Piste tenue dans
[`idées.md`](../idées.md).
