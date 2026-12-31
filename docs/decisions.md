# Décisions

Ce document réunit les décisions du projet qui valent encore, avec leur raison. Il remplace les notes de phase et les
rapports d'audit, retirés du dépôt pour la version 1.0 (§ 14 dit comment les relire).

Il répond à la question « pourquoi est-ce ainsi ? ». Pour le reste :

| Question | Document |
| --- | --- |
| Comment le système est-il fait ? | [conception.md](conception.md) |
| Quels types, quels champs dans un domaine ? | [domaines/](domaines/) |
| Que demande la loi à une instance publique ? | [cadre-legal.md](cadre-legal.md) |
| Qu'a apporté chaque version ? | [CHANGELOG.md](../CHANGELOG.md) |
| Quelles pistes pour plus tard ? | [idées.md](idées.md) |

**Tenir ce document.** Une décision nouvelle s'ajoute à sa section, avec sa date si elle vient du mainteneur. Une
décision remplacée se réécrit : l'historique git garde l'ancienne. Une décision écartée se note en une ligne, avec sa
raison, pour ne pas être reproposée. Les numéros de section et de décision ne changent pas : des commentaires du code
les citent.

## Sommaire

1. [Socle et paquets](#1-socle-et-paquets)
2. [Catalogue et contributions](#2-catalogue-et-contributions)
3. [Domaines et imports](#3-domaines-et-imports)
4. [Collections et exemplaires](#4-collections-et-exemplaires)
5. [Comptes, visibilité et partage](#5-comptes-visibilité-et-partage)
6. [Avis, modération et interactions](#6-avis-modération-et-interactions)
7. [Amis, prêts et cadeaux](#7-amis-prêts-et-cadeaux)
8. [Mobile, images et hors ligne](#8-mobile-images-et-hors-ligne)
9. [Ergonomie et accessibilité](#9-ergonomie-et-accessibilité)
10. [Sécurité et vie privée](#10-sécurité-et-vie-privée)
11. [Ouverture au public](#11-ouverture-au-public)
12. [Points ouverts et reports](#12-points-ouverts-et-reports)
13. [Audits](#13-audits)
14. [Repères : codes de lots et constats](#14-repères--codes-de-lots-et-constats)

---

## 1. Socle et paquets

- **Rien n'est codé en dur.** Le socle ne connaît ni type de collection, ni nom de type, ni clé d'attribut. Tout passe
  par les schémas et leurs extensions `x-*`. La garde G3 le vérifie, migrations comprises.
- **Les types vivent dans des paquets installables**, embarqués dans le serveur. La mise à jour d'un paquet fusionne :
  les modifications locales sont gardées, les conflits signalés. Un type renommé reste reconnu par son identifiant.
- **Un changement qui vient du socle**, et non de l'instance, se pose sur le type installé **et** sur sa copie de
  référence. Sinon, la fusion du paquet suivant le prend pour une modification locale.
- **Retirer un champ se déclare** (`removals: [{type, property, since}]`). Le retrait s'applique une fois, même sur un
  type modifié localement, et efface les valeurs des instances.
- **Un vocabulaire commun** (2026-12-22) : une notion porte la même clé et la même forme dans tous les paquets. La garde
  G17 le tient ; la liste est dans [domaines/commun.md](domaines/commun.md).
- **La 1.0 part d'une base vide** (2026-12-22). L'instance d'essai était exploratoire et sa perte acceptée. Le serveur
  refuse une base d'avant la 1.0. Ensuite, un type change par une nouvelle version de son paquet, sans perte.
- **Le rang est toujours sur le lien**, jamais sur l'item : le même item peut occuper des rangs différents selon le
  chemin. `x-sort` nomme les propriétés qui le portent.
- **L'ordre des champs** vient de `x-order`, puis de l'ordre alphabétique, car un JSONB ne garde pas l'ordre d'écriture.
  Des cas partagés (`label-cases.json`) tiennent Go et TypeScript alignés.
- **L'éditeur de schéma ne perd rien** : un mot-clé qu'il ne connaît pas est conservé tel quel.
- **L'ordre d'affichage des types** (`display_order`) place une œuvre avant ses parties. L'API trie, le front ne retrie
  pas.
- **Tout code d'erreur** est traduit, listé dans la spec et nommé par la réponse de même statut (garde G2). Le front
  affiche le code : déclarer le seul statut ne suffit pas.

## 2. Catalogue et contributions

### Ce que montre la liste

- **La liste du catalogue montre les œuvres** (2026-12-23) ; on descend vers le reste depuis leur fiche. Le réglage est
  par type (`x-unlisted`), prérempli par les paquets et modifiable par un admin.
- **Seule la liste sans recherche ni filtre masque.** Une recherche, un type choisi, une étiquette ou « liés à »
  montrent tout. L'API montre tout par défaut ; c'est le front qui demande `listed=true`.
- **Un titre se trie dans la langue du lecteur** (en-tête `Accept-Language`), avec repli sur les autres langues.

### Qui écrit

- Un **contributeur** écrit directement dans le catalogue et modère les propositions. Il supprime une relation, **jamais
  un item** : un item présent dans les collections des autres ne disparaît pas sur un coup de tête. Il le signale, un
  admin supprime.
- Un **membre** propose, discute ses propositions et signale une fiche.
- **Personne ne modère ses propres propositions**, admin compris.

### Historique

- Toute écriture d'un item ou d'une relation laisse un instantané complet, dans la même transaction. Des déclencheurs
  PostgreSQL s'en chargent, quel que soit le chemin de l'écriture.
- **Un changement de type compte comme une écriture** (seul un import d'admin en fait) : l'historique dit l'ancien type et le
  nouveau. Les étiquettes ne sont pas historisées.
- Revenir à une version antérieure est une écriture comme une autre : elle est historisée, et vérifiée contre le schéma
  actuel du type.
- **L'attribution se calcule à la lecture.** L'historique garde le compte, pas un nom. Un profil rendu privé ou un
  compte désactivé devient « un membre » dans tout l'historique, rétroactivement. Les admins voient toujours l'auteur,
  pour modérer.

### Propositions

```mermaid
stateDiagram-v2
    state "Brouillon" as draft
    state "En attente" as pending
    state "Modifications demandées" as changes
    state "Acceptée" as accepted
    state "Refusée" as rejected
    state "Retirée" as withdrawn
    [*] --> draft
    draft --> pending : soumettre
    changes --> pending : soumettre à nouveau
    pending --> changes : le modérateur demande
    pending --> accepted : accepter et écrire
    pending --> rejected : refuser, avec un commentaire
    draft --> withdrawn : l'auteur retire
    pending --> withdrawn : l'auteur retire
    changes --> withdrawn : l'auteur retire
```

- **Trois sortes** : une modification du catalogue ; une suggestion de champ, en texte libre, qui n'écrit jamais dans un
  méta-type ; un signalement de fiche.
- Une proposition **ne fait que créer ou modifier**, car le format de l'import ne supprime pas. Retirer un lien passe
  par un signalement.
- **La charge se lit en liste blanche** : items et relations seulement. Un champ non classé est refusé, donc un champ
  ajouté à l'export du catalogue ne passe jamais par défaut. Le contrôle est refait à l'acceptation.
- **Une proposition ne change ni le type d'un item existant, ni le type ou les extrémités d'une relation existante**
  (S-031). Le relecteur voit tout ce qu'il accepte : champs, étiquettes, relations avec leurs deux fiches.
- **Des étiquettes absentes sont gardées**, dans une proposition comme dans un import ; une liste vide les retire.
- **Conflits** : le serveur garde l'état des fiches à la soumission. Les étiquettes changées des deux côtés se réunissent
  d'elles-mêmes. Le modérateur tranche champ par champ une fiche
  changée depuis (départ, actuel, proposé).
- L'acceptation et l'écriture se font dans une seule transaction, créditée à l'**auteur** de la proposition. La
  comparaison y est refaite : un conflit que le modérateur n'a pas vu arrête l'écriture (Q-049).
- **Une fiche fusionnée entre-temps** reste comparée au doublon que l'auteur avait lu : ce qui diffère de la fiche
  gardée se tranche comme un conflit (Q-050).
- **Un quota** protège la file : `PROPOSAL_QUOTA` propositions en attente (5 par défaut), plus une par proposition
  acceptée, 50 au plus, et 20 créations par 24 heures. Admins et contributeurs n'en ont pas.
- La file « À relire » est une pastille calculée, pas une notification par proposition.
- **La discussion d'une proposition est un contenu publié** (2026-12-28) : chaque message laisse une trace
  d'identification et compte dans la limite horaire des commentaires. Elle se lit par pages.

### Fusion de doublons

Un item gardé reçoit tout ce qui pointe vers l'autre, qui disparaît. Seul un admin fusionne, après un aperçu.

- **L'aperçu est exact** : il fait la vraie fusion, puis l'annule.
- **La fiche gardée l'emporte.** Ses champs vides, langues, photos et liens manquants sont complétés par l'autre. Un
  champ rempli différemment des deux côtés se tranche dans l'aperçu.
- **Les lots sont déplacés sans être réunis**, leur état pouvant différer.
- **Un membre qui avait un avis sur les deux garde le plus récent** (2026-12-23) et en est prévenu.
- **Les cadeaux réservés suivent, mais l'aperçu ne les compte pas** : l'admin peut être le destinataire de la surprise.
- **L'ancienne adresse mène à la fiche gardée**, même après plusieurs fusions. Un fichier exporté avant la fusion ne
  recrée pas le doublon.
- Une fusion ne s'annule pas. La fiche gardée montre dans son historique ce que disait le doublon.
- Un test (`TestMergeCoversItemReferences`) compare les colonnes qui référencent un item à celles que la fusion traite.

## 3. Domaines et imports

Les modèles sont décrits dans [domaines/](domaines/). Voici ce qui les explique.

### Modèles

- **On possède toujours un tome** (2026-12-22), même pour un roman en un volume. L'ajout groupé, le scanner et le
  regroupement n'ont ainsi qu'un type à connaître. L'édition n'est jamais le livre lui-même.
- **Manga et BD restent deux types**, pour qu'une collection puisse se limiter à l'un.
- **Univers et saga sont communs à tous les domaines** : une trilogie de films et une série de jeux sont la même notion.
- **Relations épurées** : une seule relation vers les personnes (`credited`), une seule vers les sociétés
  (`published_by`). Les relations « œuvre → objet » restent propres à chaque domaine : les réunir permettrait de publier
  un film en édition de livre, car une relation accepte toute source vers toute cible.
- **Une autre histoire est une autre œuvre ; la même histoire republiée est une autre édition.** Une série dérivée est
  donc une œuvre, réunie aux autres par un univers.
- **Une réimpression n'est pas un autre tome** : son ISBN s'ajoute à la liste. Un collector a sa fiche, au même rang de
  la même édition. Le tirage d'un exemplaire précis se note sur le lot (`printing`).
- **Une édition par langue publiée.** Un livre bilingue est une seule édition à plusieurs langues. Avoir le tome 1
  anglais ne remplit pas la place du tome français.
- **Une collection d'éditeur est une fiche**, pas un texte : elle se retrouve et se compte. Une catégorie (« Shonen »)
  n'en est pas une.
- **Un autre ordre d'épisodes possède ses propres saisons** (2026-12-22). Les épisodes ne sont jamais dupliqués, et leur
  numéro n'est que sur le lien. Écartés : la saison et le numéro sur le lien de l'ordre (une saison DVD n'aurait ni
  page, ni nom, ni image) ; les ordres dans un champ de l'épisode (l'ordre n'existerait nulle part en entier).
- **Deux relations vers l'épisode**, dont une seule compte dans la complétude. Avec une relation unique, un épisode
  possédé compterait dans sa saison diffusée et dans sa saison DVD.
- **Plusieurs supports par édition** musicale ou vidéo (`formats`). Un item « support » entre l'édition et ses pistes
  est écarté : un niveau de plus pour chaque CD, utile aux seuls coffrets mixtes.
- **Artiste et personne restent deux types**, un groupe n'ayant ni nom ni prénom. Mais `performed_by` et `credited`
  acceptent les deux, pour qu'un compositeur qui joue ses albums n'existe qu'une fois.
- **Un seul type de jeu**, sa nature en champ (`kind`). La relation vers le jeu d'origine ne la répète pas.
- **Le texte d'un éditeur a son propre champ** (`back_cover`, marqué `x-third-party`), hors de la licence du catalogue,
  comme les images. `description` reste le texte des membres.

### Sources et imports

- **Sources ouvertes seulement** (2026-10-16). Une clé d'API est acceptable si elle est gratuite. Les licences, les
  accès et les sources écartées sont dans [sources-externes.md](sources-externes.md).
- **Le schéma reste le nôtre** : on ne calque pas le modèle d'une source.
- **Rapprocher par identifiant** avant tout. Un artiste ou une personne n'est jamais rapproché par son nom.
- **Une saison se rapproche aussi par son numéro, un épisode par son numéro et sa date ou son titre** (2026-12-27) : deux
  sources décrivent la même série, et l'épisode de l'une revenait en double chez l'autre. Le numéro seul ne suffit pas
  pour un épisode : dans le doute, il est proposé décoché.
- **Un épisode sans saison** va en saison 1 si la série n'a pas de vraie saison, en saison 0 sinon (2026-12-27).
- **TVmaze complète une saison partielle**, et plus seulement une saison vide (2026-12-27).
- **Une œuvre créée depuis une notice BnF n'a pas d'année** (2026-12-27) : la notice date l'édition, et aucun import ne
  corrige ensuite une année fausse.
- **Un item déjà au catalogue n'est complété que dans ses champs vides.** L'import passe en tout ou rien, après une
  simulation.
- **L'œuvre de chaque édition et l'univers sont proposés**, à vérifier dans l'aperçu. Aucune source ne dit de façon sûre
  quelles séries sont dérivées.
- **Aucune image n'est reprise** d'une source : les couvertures sont protégées ou de licence non établie.
- L'import direct est réservé aux contributeurs et aux admins ; un membre s'en sert pour proposer.

## 4. Collections et exemplaires

### Lots

Une ligne de collection est un **lot** : des exemplaires identiques, avec une quantité (2026-11-07). Un état ou une
finition différents font un autre lot. C'est le socle des prêts, des cadeaux et, plus tard, des échanges.

- **La quantité est une colonne**, valable pour tous les types de collection, et non un attribut du schéma.
- **Ajouter un doublon demande toujours** : augmenter un lot existant ou en créer un.
- **Les prix sont unitaires.** Le prix payé et la valeur estimée sont privés par défaut.
- **Scission** : le nouveau lot garde la date d'ajout, pour ne pas fausser les statistiques par mois, et copie les
  attributs.
- **Fusion de lots** : les photos se réunissent, les autres attributs du lot fusionné sont perdus.
- **Sommes, moyennes et répartitions sont pondérées par la quantité.** La complétude ne compte jamais les exemplaires.

### Ce qu'une collection accepte

- Le type de collection fixe une limite, choisie par l'admin ; la collection la **resserre**, au choix de son
  propriétaire.
- **Seuls les nouveaux ajouts sont contrôlés**, imports compris. Changer un type ne retire jamais rien de la collection
  d'un membre.
- Une collection qui n'accepte qu'un type d'item se trie par les attributs de ce type. Sa nature dépend de ce qu'elle
  accepte, pas de son contenu : ses options ne changent pas au premier ajout.
- **Écartés** : trier par libellé (il dépend de la langue et du type, il faudrait le stocker et tout recalculer) ; des
  types de collection spécialisés dans les paquets (il en faudrait un par domaine et par usage).

### Complétude, places et versions

- La complétude (« 30 tomes sur 42 ») vient du graphe : `x-completeness` marque les relations de composition. Elle ne
  compte que les enfants directs.
- **Une place, plusieurs versions** : sous un même parent, les items d'un même type au même rang complet occupent une
  seule place. Un collector ou un tome classique la remplit. Un item sans rang complet compte pour lui-même. Deux types
  différents au même rang (le roman et le film d'une saga) restent deux places.
- La complétude d'une collection d'éditeur compte ce que le catalogue en connaît, pas ce que l'éditeur a publié.

### Regrouper par parent

- On regroupe par **type de parent** (« Par : Édition »), toutes relations de composition confondues.
- Un item à plusieurs parents apparaît dans chaque groupe et compte une fois dans le total.
- Une recherche choisit les groupes montrés, jamais la complétude : « 30 sur 42 » reste vrai pendant qu'on filtre.
- Un regroupement ou un tri qui ne s'applique plus rend la liste simple, sans erreur.
- **Les manquants ne se voient que dans sa propre collection.** Une page publique ne montre que la progression.

### Actions groupées

- **Tout ou rien**, 500 éléments au plus par action.
- **Modifier** n'écrit que les champs remplis ; vider un champ se fait lot par lot.
- **Déplacer** garde les détails vers une collection du même type. Vers un autre type, ils sont remplacés par ceux qu'on
  saisit.
- **Un lot prêté ne se retire pas** par une action groupée, et ne part pas vers une collection qui ne se prête pas.
  Retiré **seul**, il part avec ses prêts. La différence est voulue (2026-12-28) : une action groupée ne doit pas avoir
  d'effet que l'on n'a pas vu, alors que le retrait d'un lot montre lequel.
- À la fin d'un import, rien n'est coché d'office dans une collection qui accepte tous les types : l'import écrit aussi
  des personnes et des éditeurs.

### Import et export d'une collection

- Un lot est rapproché par son identifiant ou, à défaut, par item. Un lot prêté absent du fichier est une erreur, pas
  une suppression.
- Les prêts ne voyagent pas avec l'export d'une collection, car ils nomment des personnes.
- **Un import à la fois par compte**, 20 000 entrées au plus ([seuils](#seuils-à-revoir-quand-linstance-grandit)).

## 5. Comptes, visibilité et partage

### Comptes

- **Inscription sur invitation, sans e-mail** : l'instance n'a pas de SMTP. Une invitation et une réinitialisation sont
  des liens que leur auteur transmet lui-même. Le lien est montré une fois ; la base n'en garde que l'empreinte.
- Seul un admin invite à un autre rôle que membre. Les membres n'invitent que si l'instance le permet
  (`MEMBER_INVITES`).
- **Les identifiants ignorent la casse** à la connexion et à l'unicité. Le nom s'affiche tel qu'il a été saisi.
- Un admin ne peut ni se rétrograder ni se désactiver, et l'instance garde toujours un admin actif.
- **Un compte inconnu, désactivé ou invisible donne la même réponse** partout où un membre en nomme un autre : personne
  n'énumère les comptes.

### Visibilité

Quatre niveaux, choisis pour chaque collection et pour le profil ; `private` est le défaut. Un lien de partage s'y
ajoute.

| Niveau | Propriétaire | Ses amis | Membres connectés | Visiteurs |
| --- | --- | --- | --- | --- |
| `private` | oui | non | non | non |
| `friends` | oui | oui | non | non |
| `members` | oui | oui | oui | non |
| `public` | oui | oui | oui | oui |
| Lien de partage | — | qui le détient | qui le détient | qui le détient |

- **Le serveur filtre, jamais l'interface.** Un champ caché disparaît de la réponse, libellé compris, et n'entre dans
  aucune statistique : un total du prix payé le révélerait.
- Le type de collection dit quels champs sont privés par défaut (`x-private`). Le propriétaire peut remplacer cette
  liste collection par collection (`hidden_fields`, liste complète).
- **Aucune exception pour les admins** : un admin qui lit la collection d'un autre est un lecteur comme un autre.
- **Ce qui n'est pas visible répond 404, jamais 403** : la réponse ne révèle pas l'existence.
- Une collection publique reste ouverte par son adresse, même si le profil est privé. La liste des collections d'un
  profil exige, elle, que le profil soit visible.
- Un lien de partage ouvre une collection en lecture seule, quelle que soit sa visibilité, et se révoque.
- **Les images échappent à ces règles** (§ 10).

### Suppression et export du compte

- **L'export donne tout ce qui nomme le membre**, mais jamais un jeton ni une empreinte, ni ce qu'un autre garde pour
  lui : la note du prêteur ou de l'offrant, une réservation sur ses propres listes avant sa remise, un blocage qui le
  vise, le modérateur qui a décidé.
- **Anonymiser, c'est confier les contributions à un compte unique** (`users.ghost`), absent des listes et sans mot de
  passe utilisable. Rendre l'auteur facultatif aurait touché une cinquantaine de requêtes. Rien ne relie ainsi entre
  elles les contributions d'une même personne.
- Un admin supprime un autre compte, jamais le sien, et efface alors ses contributions.

## 6. Avis, modération et interactions

La cible est une instance publique : tout doit tenir face à des inconnus, même si l'inscription reste sur invitation.

### Avis

- **Une entité à part** : un avis par membre et par item. Il porte sur l'œuvre, pas sur un exemplaire ; on note sans
  posséder.
- **Les critères sont un méta-type** (`ReviewType`), sur une échelle **fixe de 0 à 10** qui rend les moyennes
  comparables.
- **Les avis sont fermés sur les personnes**, pour éviter les attaques contre des gens. Ils le sont aussi sur les
  sociétés, les artistes, les éditions et les plateformes.
- La note est globale, ou la moyenne des critères notés. **Par critère, on ne note que ce qu'on veut** (2026-12-23) : le
  tome d'un roman n'a pas de dessin à juger. Un critère vide ne compte pas ; 0 est une note.
- **La moyenne compte tous les avis non masqués**, à poids égal, quelle que soit leur visibilité : le chiffre est le
  même pour tous. Elle s'affiche **à partir de 5 notes**, par critère aussi.
- Pas de remontée dans le graphe : la moyenne des épisodes n'est pas la note de la saison.
- **Texte en Markdown restreint**, sans HTML brut ni image, puis assaini.
- Un avis peut préciser **l'édition** jouée, vue ou lue. Elle ne se montre jamais sur un avis non signé : une édition
  rare désignerait son propriétaire.

| Visibilité d'un avis | Amis de l'auteur | Autres membres | Visiteurs |
| --- | --- | --- | --- |
| `private` | Note seule | Note seule | Note seule |
| `friends` | Avis signé | Note seule | Note seule |
| `members` | Avis signé | Avis signé | Note seule |
| `anonymous` | Texte sans auteur | Texte sans auteur | Texte sans auteur |
| `public` | Avis signé | Avis signé | Avis signé |

- « Note seule » : la note compte dans la moyenne, l'avis n'est pas listé. L'interface ne dit jamais « Privé », car il
  n'existe pas de note hors de la moyenne.
- Un avis non signé reste attribué en base : les modérateurs en voient l'auteur.
- **Limite acceptée** : avec 4 notes signées et 1 note seule, la moyenne permet de déduire la cinquième.

### Signalements et modération

- **Modération humaine**, par les admins et le rôle `moderator`. Aucune sanction automatique. Relire le catalogue et
  arbitrer des conflits entre personnes ne sont pas le même métier : les contributeurs n'ont pas accès à cette file.
- Masquer exige un motif et un **fondement** (règles d'utilisation ou contenu illicite), notifiés à l'auteur. L'auteur
  voit encore son contenu, avec le motif, et peut contester.
- **Celui qui a masqué ne décide pas la contestation**, sauf un admin : sur une petite instance, il est souvent seul.
- **Le journal de modération est en ajout seul**, dans la base même, avec une copie du contenu. Les modérateurs sont
  tracés aussi.
- **Un signalement ne survit pas à sa cible** : si le contenu disparaît, il est clos sans décision et ne compte pas
  contre le signaleur. Limite assumée : un auteur peut clore un signalement en supprimant son contenu.
- **Un profil signalé se masque par une mise à l'écart réversible** (2026-11-21) : le nom affiché, la présentation et
  l'avatar quittent le compte pour une copie à part. Ils ne se lisent ainsi plus nulle part, sans filtre à ajouter à
  chaque lecture. Le nom d'utilisateur ne se masque pas : un nom inacceptable mène à la désactivation.
- **Désactiver un compte demande un motif**, montré à la connexion une fois le mot de passe vérifié, jamais avant.

### Réactions, commentaires, articles

- Une réaction est une émotion, **jamais un signalement**. Seul « intéressant » sert au tri : « ça donne envie »
  favoriserait les avis positifs, « désapprouvé » ferait descendre les avis minoritaires.
- Les commentaires forment un fil à plat, sur un avis ou un article. **Un commentaire supprimé laisse sa place vide**,
  le texte effacé en base.
- Un nom ne va qu'aux lecteurs qui peuvent voir le profil ; les autres lisent « Un membre », notification comprise.
  L'auteur d'un avis anonyme y répond comme « Auteur de l'avis ».
- L'article d'un membre **attend d'être validé** ; le modifier le renvoie en attente. **Le serveur ne récupère jamais le
  lien** : une requête vers une adresse choisie par un membre viserait le réseau interne (SSRF).
- Les écritures sociales sont limitées par compte, notes seules comprises : plus une note est anonyme, plus une moyenne
  peut baisser sans que cela se voie.

### Recommandations et blocage

- Refus et blocage donnent la même réponse : l'expéditeur ne sait pas lequel l'arrête. Le mot d'une recommandation est
  privé et ne se signale pas ; le destinataire bloque l'expéditeur.
- Le blocage coupe tout contact : recommandations, commentaires, réactions, amitié, prêts, cadeaux et rappels. Les notes
  du bloqué comptent toujours dans les moyennes.
- **Anonymat d'abord** (2026-11-11, audit S-008) : un blocage vise un membre que le bloqueur sait nommer, et n'agit que
  sur ce qui **nomme** ce membre. Le bloqueur sait qui il a bloqué : s'il voyait un contenu anonyme disparaître, il en
  connaîtrait l'auteur. Un contenu qui ne nomme pas son auteur se signale, il ne se bloque pas.
- **Tout nouveau contenu et toute nouvelle notification suivent cette règle.** Une notification manquante renseigne
  autant qu'un contenu masqué.

## 7. Amis, prêts et cadeaux

### Amis

- **Relation réciproque** : une demande, puis une acceptation. Inviter un membre qui m'a déjà invité vaut acceptation.
- **Deux façons d'inviter** (2026-11-08) : par nom, un membre dont je vois le profil ; par lien d'ami à usage unique,
  valable 7 jours, pour un profil privé.
- **Refus muet** : la demande d'un membre bloqué reste « en attente » chez lui et n'est jamais montrée au destinataire.

### Prêts et cadeaux : deux tables

La visibilité est opposée : le prêt est le drapeau du propriétaire, la réservation lui est cachée. On partage le code,
pas la table. Deux extensions du type de collection les ouvrent : `x-lendable` et `x-reservable`.

### Prêts

- L'emprunteur est un ami ou **un simple nom**. Le nom est toujours figé sur le prêt : si le compte disparaît, le
  prêteur sait encore à qui il a prêté.
- **Un lot ne descend jamais sous ses exemplaires prêtés**, scission, import et réception d'un cadeau compris.
- Retirer un lot prêté efface ses prêts ; l'action groupée, elle, le refuse
  ([actions groupées](#actions-groupées)).
- L'emprunteur voit l'item, le prêteur et les dates, ni la note ni le nom de la collection. Les autres lecteurs ne
  voient rien.
- Le rappel de retard part une fois par échéance, aux deux ; changer l'échéance le réarme.

### Cadeaux réservés

**Le piège est la visibilité.** Avant la remise, une réservation n'est jamais renvoyée au propriétaire : ni par l'API,
ni par l'export, les statistiques ou la copie hors ligne. Elle n'apparaît pas non plus en lecture anonyme ni par un lien
de partage, car le propriétaire peut ouvrir sa liste déconnecté.

```mermaid
stateDiagram-v2
    state "Réservé, caché au propriétaire" as reserved
    state "Remis, visible du propriétaire" as given
    state "Reçu, gardé des deux côtés" as received
    [*] --> reserved : un ami réserve
    reserved --> reserved : prolonger
    reserved --> [*] : annuler
    reserved --> given : je l'ai remis
    given --> received : bien reçu
    given --> [*] : pas reçu, ou retiré par l'offrant
    received --> [*] : suppression d'un des comptes
```

- **Les amis voient qui a réservé**, pour se coordonner. Ensemble, ils ne réservent pas plus que la quantité du lot.
- **Le propriétaire garde la main sur sa quantité** : la borner trahirait des réservations. L'affichage des amis peut
  donc montrer « 3 sur 2 ».
- **Durée limitée** : 60 jours par défaut, un an au plus, rappel 7 jours avant. Échue, la réservation libère les
  exemplaires.
- **Un lot qui quitte la liste** n'efface pas la réservation : l'offrant est prévenu une fois. Si le cadeau était remis,
  cela vaut réception.
- **La remise se confirme en deux temps** (2026-11-10). Un simple « c'est offert » bloquait des exemplaires sans
  échéance tout en restant invisible du propriétaire. Après la remise, il n'y a plus rien à cacher, et seul le
  propriétaire sait s'il a reçu.
- **Un cadeau reçu ne se supprime plus**, d'aucun côté : les deux membres partagent la même ligne.
- **Limite acceptée** : un second compte du propriétaire peut voir les réservations de sa propre liste.

## 8. Mobile, images et hors ligne

### Application

- **Une application web installable**, pas d'application native : une seule base de code, rien à publier sur un store.
  La caméra et le service worker exigent HTTPS.
- **La caméra est dans l'application** (`getUserMedia`) : sur certains Android, `<input capture>` n'ouvre que le
  gestionnaire de fichiers. L'appareil du téléphone reste proposé en repli.
- **Rien ne vient d'un CDN** : modules WebAssembly et modèles de langue sont servis par l'application.

### Images

- **Un fichier porte l'empreinte de son contenu** (SHA-256) : un envoi identique rend la même adresse.
- **La purge des orphelines** laisse un délai de grâce de 24 heures, pour une image dont le formulaire n'est pas encore
  enregistré, et garde les images d'une proposition non décidée.
- **Les contrôles d'envoi** (ratio, taille minimale) ont lieu dans le navigateur, par catégorie. `strict` retient
  l'image et propose le recadrage ; sinon, l'application avertit seulement.
- **Les photos sont réduites à 2 000 px** avant l'envoi : une couverture n'a pas besoin de 12 Mpx.
- **Le redressement de la perspective** est écrit en JavaScript pur : OpenCV est écarté (8 Mo). La détection demande un
  fond qui contraste avec la couverture ; sinon, les coins se posent à la main.
- **Piège de cropperjs 2** : `$toCanvas()` sans taille rend le cadre à sa taille à l'écran. La taille de sortie se
  calcule sur la résolution de la photo.

### Scanner

- Les codes se lisent par `BarcodeDetector` quand le navigateur sait lire l'EAN-13, sinon par zxing-wasm.
- Les identifiants sont stockés en chiffres seuls : la recherche ordinaire trouve un code scanné, sans endpoint dédié.
  Le front ne reformate jamais un code lu.
- Le préremplissage ne contient rien de métier : il vise les propriétés `x-identifier` de premier niveau dont le motif
  accepte le code.

### Lecture de texte

Décidée le 2026-12-21 après un essai sur neuf photos.

- **La photo ne quitte pas l'appareil.** Seul le texte relu rejoint le formulaire.
- **Cadrer est indispensable** : une photo entière rend tout ce qui entoure le résumé, ou rien, sans que la confiance
  baisse.
- **La zone se lit comme un bloc** (PSM 6). La lecture automatique de la page saute des lignes entières en restant sûre
  d'elle. La confiance ne sert qu'à comparer deux lectures d'une même zone.
- **Deux lectures**, zone brute et zone corrigée ; la plus confiante est proposée, l'autre reste à portée.
- **La correction d'éclairage choisit par la médiane** de la luminosité : les reflets tirent la moyenne. Le seuillage de
  Tesseract (Sauvola, Otsu) est écarté, il casse les autres cas.
- **Le bouton est sur tous les champs `i18n-text`.** Une extension `x-ocr` réservée aux résumés est écartée.
- **Un rappel sans blocage** propose le champ `x-third-party` quand la lecture en vise un autre.

### Hors ligne

Besoin : en magasin, sans réseau, savoir si l'on possède déjà un item.

- **En lecture seule.** Le service worker garde les fichiers de l'application, **jamais une réponse de l'API**.
- **La copie se demande** (2026-12-28, audit C-029) : c'est un réglage du compte (`users.offline_copy`), coupé par
  défaut, proposé à l'inscription par une case jamais cochée d'avance, puis modifiable dans « Mon profil » et sur la page
  « Hors ligne ». Il vaut pour tous les appareils où le membre se connecte ; coupé, il efface la copie de chacun à sa
  prochaine ouverture. L'exemption de consentement repose sur cette demande ([cadre-legal.md](cadre-legal.md) § 2.1).
- La copie des collections est dans IndexedDB. **Elle appartient au membre, pas à l'appareil** : elle s'efface quand la
  session est fermée, pas quand le réseau manque, et ne se relit que pour le compte qui l'a écrite. Rien de ce qui
  était en route à cet instant ne la réécrit (audit S-038).
- Seules les vignettes des items du membre sont gardées, sous un plafond réglable (50 Mo par défaut).
- Une nouvelle version de l'application est proposée, jamais imposée.
- **Le service worker ne garde pas les gros morceaux inutiles hors ligne** (2026-12-27) : statistiques, graphe, avis et
  articles, recadrage, import externe. Chaque membre les téléchargeait à chaque version sans pouvoir s'en servir sans
  réseau. Les petites pages restent gardées : elles s'ouvrent plus vite et survivent à un déploiement. Plafond : 3 000 KiB.

## 9. Ergonomie et accessibilité

### Décisions du 2026-11-15

Citées dans le code comme « décision N de l'audit d'ergonomie ».

| N° | Sujet | Décision |
| --- | --- | --- |
| 1 | Suivi des audits | Le préfixe `U-` et la dimension « ergonomie » restent ; une checklist pour `/audit` attend ([idées.md](idées.md)) |
| 2 | Accessibilité dans Vitest | axe-core, en développement seulement. Ses règles de mise en page sont coupées : jsdom ne calcule ni contraste ni taille |
| 3 | Mise en page dans un navigateur | Playwright, à 375, 768 et 1 280 px ([tests.md](tests.md) § 1) |
| 4 | Taille des cibles | 44 px sur écran tactile, tablettes en paysage comprises ; 24 px au moins à la souris |
| 5 | Bordure des champs | Contraste de 3:1, dans les deux thèmes |
| 6 | Actions rapides qui détruisent | Confirmation avant l'action, pas d'annulation dans le message de succès |
| 7 | Recherche d'ajout sans résultat | Le message seul ; les sorties proposées sont remises à plus tard ([idées.md](idées.md)) |

### Règles pour toute nouvelle page

**Choisir et agir**

- Une ligne d'`ElTable` ne reçoit pas le focus. Une ligne cliquable porte un lien ; un choix se fait par boutons radio
  (G9).
- Une liste vide renvoyée par l'API est `[]`, jamais `null`.
- Une vue paginée montre sa pagination (G11).
- Une seule action d'administration tourne à la fois, et rien ne s'enregistre pendant l'envoi d'une image.
- Un dialogue de saisie demande confirmation avant de perdre ce qui est saisi (G18). Un lien montré une seule fois la
  demande tant qu'il n'est pas copié.
- Une saisie commencée dans une page (profil, avis, article, commentaire, signalement, décision, import) pose la même
  question avant de changer de page ou de fiche, et avant de fermer l'onglet (G19).
- **« Retour » ferme la fenêtre ouverte** au lieu de quitter la page (2026-12-23), et pose d'abord la question si une
  saisie serait perdue. Tout passe par `lib/overlayBack.ts` ; un nouveau dialogue n'a rien à faire.

**Formulaires**

- Une erreur se dit sous le champ, en toutes lettres, reliée au champ. Le focus va au premier champ en erreur.
- Un champ vide se montre vide : un curseur sans valeur affiche « — », pas son minimum.
- Une date s'enregistre à la sortie du champ ou à Entrée : au clavier, chaque frappe donne une date intermédiaire.
- Un envoi d'image en échec se reprend avec l'image déjà recadrée.

**Mise en page**

- Rien ne finit sous un élément fixe, y compris la cible qui reçoit le focus.
- Aucun texte sous 11 px (G12). Un titre long passe à la ligne au lieu d'être tronqué.
- Champs, sélecteurs et boutons d'une même rangée ont la même hauteur.
- Les couleurs atteignent 4,5:1 pour un texte et 3:1 pour un graphique ou un contour (G10).

**Focus, annonces et navigation**

- Chaque page a son titre et reçoit le focus sur son contenu, sauf quand seule la requête de l'URL change.
- Un chargement en échec affiche `LoadError` et « Réessayer ». Il ne se confond ni avec une liste vide ni avec
  « introuvable ».
- Une annonce passe par une région permanente (`useAnnounce`) : une région insérée avec son contenu n'est pas lue.
- Après une action qui retire un élément, le focus va à celui qui prend sa place.
- L'état d'une page (recherche, tri, onglet, page) vit dans l'URL (`useQueryState`). **Exception**, gardée pour le
  moment (2026-12-28) : la liste secondaire d'une carte garde sa page en mémoire ([web/CLAUDE.md](../web/CLAUDE.md)
  § 6). On y revient rarement, et l'adresse porterait une clé par carte.
- Un nom accessible commence par le texte visible et nomme son objet (« Installer : Livres »). Un sens, un retard ou un
  graphique se lisent aussi en mots.
- Les animations suivent le réglage « réduire les animations ».

**Ce qu'Element Plus ne fait pas**

- `ElPopover` ne place ni ne retient le focus : le panneau des notifications le gère lui-même.
- `ElSelect` et `ElInputNumber` gardent les attributs ARIA sur leur conteneur : `v-control-aria` les pose sur le champ.
- Les petites variantes restent sous 44 px au toucher : un bloc de `main.css` les agrandit.
- `ElImageViewer` hérite des couleurs du thème et laisse l'image sortir de l'écran : la visionneuse est maison.

**Le graphe d'un item est dessiné en HTML et SVG, sans bibliothèque** (2026-12-30) : Cytoscape plaçait les nœuds au
hasard d'une simulation et dessinait sur un canvas, hors de la charte et du clavier. Le sens des relations donne les
colonnes, le nom d'une relation n'est écrit qu'une fois par panneau, et les fiches sont celles du site, couverture
comprise. Pas de couleur par type : le type est écrit sur chaque fiche.

**PrimeVue est remplacé par Element Plus** (MIT) : PrimeVue 5 et primeicons 8 sont passés sous une licence incompatible
avec un projet open source. primeicons reste en 7.

## 10. Sécurité et vie privée

Les mécanismes en place sont décrits dans [conception.md](conception.md) § 5.

### Session et comptes

- **Le jeton d'accès reste en mémoire, le refresh token dans un cookie `HttpOnly`** (décision 12). Une instance servie
  en HTTP ne garde personne connecté, hors `localhost`.
- **Le compte est relu à chaque requête**, sans cache (2026-12-22, audit S-022). Une désactivation, un changement de
  rôle ou un nouveau mot de passe agissent dès la requête suivante.
- **Les écritures sont refusées par le serveur** tant qu'une nouvelle version des conditions attend (2026-12-22, audit
  S-026). L'export et la suppression du compte restent possibles.
- **Le nom d'un compte supprimé est réservé un an pour tous**, ancien titulaire compris, contre l'usurpation
  (2026-12-22, audit S-023). Un admin peut le libérer. À réévaluer à l'ouverture de l'inscription à tous.
- **Un admin écarté perd ce qu'il pourrait encore utiliser** (2026-12-28, audit S-039) : rétrogradé, désactivé ou
  supprimé, ses invitations en attente à un rôle supérieur à membre et ses liens de réinitialisation sont effacés.
- **Seuls 401 et 403 ferment une session** (2026-12-28, audit S-036) : une coupure, un 429 ou un 5xx la laissent ouverte,
  copie hors ligne comprise. Renouvellement et déconnexion ont une limite de débit six fois plus large que la connexion.
- Une IPv6 compte pour son /64 dans les limites de débit, et la connexion est aussi limitée par nom d'utilisateur.

### Jetons et journaux

- **Aucun jeton dans un chemin d'URL**, et `Referrer-Policy: no-referrer`. Le jeton d'un lien public voyage dans
  l'en-tête `X-Token` (2026-11-21) : le journal d'erreurs de nginx écrit la ligne de requête entière, et son format ne
  se règle pas.

### Images publiques

- **Les images sont servies sans connexion**, protégées par leur seul nom, non devinable (audit S-006). Une balise
  `<img>` n'envoie pas d'en-tête d'autorisation. Conséquence acceptée : une adresse divulguée reste valable jusqu'à la
  purge de l'image, photos d'exemplaires comprises, même si la collection repasse en privé.

### Contenus

- **Un seul `v-html`**, dans `MarkdownBody.vue` (audit S-014, garde G7).
- **Sans origine tierce, sans mesure d'audience, sans stockage non déclaré.** L'absence de bandeau de consentement
  repose sur ces faits. Quatre gardes les tiennent par des listes qui déclarent ce que le code détient : G13 (stockages
  du navigateur), G14 (origines), G15 (cookies), G16 (colonnes qui nomment un membre). Y ajouter une entrée est une
  décision du mainteneur, avec relecture de [cadre-legal.md](cadre-legal.md) § 2.1.

### Fiabilité

- Un état qui autorise une écriture se vérifie **dans la requête SQL**, pas seulement avant elle.
- Les verrous se prennent partout dans le même ordre : le lot, puis la réservation.
- Un rappel ou une règle de purge en échec ne retient pas les autres.
- À l'arrêt, le serveur attend les requêtes en vol, puis les tâches de fond.
- Un stockage du navigateur refusé ou plein n'empêche pas l'application de démarrer.
- Toute clé étrangère a un index, sauf exception listée avec sa raison.

## 11. Ouverture au public

Le cadre légal, les durées de conservation et ce qui reste à vérifier sont dans [cadre-legal.md](cadre-legal.md).
L'exploitation est dans [exploitation.md](exploitation.md).

**Hypothèse** : l'instance est éditée par une personne physique, à titre non professionnel, sans publicité ni vente. Le
logiciel est libre et d'autres peuvent l'installer : ce qui est propre à une instance se règle dans l'instance.

### Décisions numérotées

Citées dans le code comme « Phase 8, décision N ». Les douze premières sont du 2026-11-20, les suivantes du 2026-11-23 ;
les 13 et 14 ont été revues le 2026-12-27.

| N° | Sujet | Décision |
| --- | --- | --- |
| 1 | Identité de l'éditeur | Anonymat de l'éditeur non professionnel : les mentions légales donnent l'hébergeur seul |
| 2 | Hébergement | OVH, dans l'UE, données en France. Les sauvegardes vont dans une autre région ou chez un second prestataire de l'UE |
| 3 | Inscription | Sur invitation. `MEMBER_INVITES`, faux par défaut, reste un réglage de l'instance |
| 4 | Âge minimum | 15 ans, déclaré à l'inscription par une case non cochée d'avance, sans vérification |
| 5 | Suppression du compte | Immédiate, après saisie du mot de passe. Le membre choisit d'effacer ou d'anonymiser ses contributions. Un contenu anonymisé se lit « Un membre » |
| 6 | Données d'identification | Une table à part des créations de contenu, et les identifiants des comptes fermés. Aucune route ne les expose : l'exploitant les lit en base |
| 7 | Durées de conservation | Tableau de [cadre-legal.md](cadre-legal.md) § 3 |
| 8 | Textes légaux | Édités par un admin dans l'application, en Markdown, versionnés. Publier des conditions demande leur nouvelle acceptation, sauf correction de forme |
| 9 | Signalement par un visiteur | Formulaire public, suivi par un lien à jeton |
| 10 | Moteurs de recherche | `noindex` sur toutes les pages ; à rouvrir avec l'inscription libre |
| 11 | Licence du catalogue | CC BY-SA 4.0, compatible avec les sources. Elle exclut les images, les textes d'éditeurs, les avis, commentaires, articles et profils. `CATALOG_LICENSE` n'en accepte pas d'autre (2026-12-27) : CC0 et CC BY ne conviennent pas aux données de TVmaze |
| 12 | Refresh token | Cookie `__Secure-`, `HttpOnly; Secure; SameSite=Strict`, limité à `/api/v1/auth`, accepté avec un en-tête propre à l'application |
| 13 | E-mail et nom d'un compte fermé | E-mail gardé cinq ans (identité civile, décret n° 2021-1362, art. 2), nom d'utilisateur un an (identifiant, art. 3) |
| 14 | Mot de passe d'un compte fermé | Rien n'est gardé : l'empreinte part avec le compte. L'obligation de l'article 3 ne la vise pas (Conseil d'État, 30 juin 2023, n° 459724) |
| 15 | Port source | Non relevé : exigé des seuls fournisseurs d'accès (art. 5) |
| 16 | Opérations tracées | Créations, modifications et suppressions, catalogue compris. S'y ajoutent les changements d'adresse et de mot de passe (2026-12-22) |

### Autres décisions

- **Les textes n'ont pas de brouillon** : publier crée la version suivante, et les versions passées restent lisibles. Le
  compte garde la version acceptée et sa date.
- **« Sources et licences » est un quatrième texte édité**, plutôt qu'une route publique de réglages.
- **`CATALOG_LICENSE` est vide par défaut** : le logiciel n'affirme rien qu'une instance n'ait écrit dans ses
  conditions.
- **Les traces d'identification n'ont pas de clé étrangère**, pour survivre au compte. Une trace qui ne s'écrit pas est
  journalisée sans faire échouer la requête du membre.
- **Un profil signalé ou masqué reste rattaché à son compte** le temps du journal de modération, même après la
  suppression du compte (2026-12-22, audit C-024).
- **Anti-robot du signalement public** : une preuve de travail, sans tiers ni cookie. Le vrai frein est la limite de dix
  signalements par jour et par adresse, **sans plafond global** (2026-12-22, audit S-024) : un robot l'atteindrait
  exprès et fermerait le canal à tous.
- **La contestation est offerte** bien que l'article 19 du DSA en dispense une micro-entreprise. Le règlement
  extrajudiciaire des litiges (art. 21), dont il la dispense aussi, ne l'est pas : les textes ne citent que la justice
  (2026-12-27).
- **Plafond de stockage** : 1 Gio d'images par compte, admins exemptés.
- **500 notifications par membre** au plus : les plus anciennes partent à chaque nouvelle.
- **Le déploiement fourni n'est qu'un exemple** ; toutes les bonnes pratiques de sauvegarde sont documentées
  (2026-12-22, audit S-019).
- **Une suppression de compte s'écrit au journal** : une restauration ferait revenir le compte, il faut la refaire
  ensuite.

## 12. Points ouverts et reports

Les pistes à étudier sont dans [idées.md](idées.md). Ici, ce qu'une décision ou une vérification attend.

### À vérifier à la main

- Lecture de texte sur un téléphone : au-delà d'une dizaine de secondes, une seule lecture d'office, la seconde à la
  demande.
- Geste « retour » sur un vrai téléphone.
- Zone de sécurité de l'iPhone ; saisie d'une date au clavier dans Firefox et Safari.
- Lecteurs d'écran réels (NVDA, VoiceOver, TalkBack) sur la connexion, l'ajout à une collection, une fiche et un prêt,
  avant l'ouverture au public.

Ce qui reste avant d'ouvrir une instance au public est dans [cadre-legal.md](cadre-legal.md) § 4.

### À trancher

- **Collections publiques non tracées** : leur nom, leur description et les notes d'un exemplaire sont des contenus mis
  en ligne, hors de la décision 16.
- **Compte désactivé sans export** : le titulaire ne peut plus télécharger ses données et l'admin n'a pas d'export d'un
  compte. La [procédure d'ici là](modeles/demandes-rgpd.md) est écrite.
- **Prêts dans l'export d'une collection** : ils nomment des personnes, ils en sont absents.
- **Lien vers le code source depuis une instance** (reporté le 2026-11-20) : l'historique du dépôt nomme le mainteneur,
  à l'inverse de l'anonymat de la décision 1. Le modèle du texte « Sources et licences » laisse la phrase entre
  crochets.

### Limites connues

- Un champ numérique ramène à sa borne, sans avertir, une valeur enregistrée hors bornes.
- Un emprunteur ne peut pas retirer une entrée de ses emprunts, et ne voit pas le drapeau « prêté » sur la page
  publique.
- Pas de rappel « bientôt à rendre » avant l'échéance d'un prêt.
- « Bien reçu » crée toujours un nouveau lot, même si l'item est déjà dans la collection choisie.
- Un nouvel avis d'un profil `friends` est anonyme par défaut, comme pour tout profil non public.
- La page d'un item n'est pas ouverte aux visiteurs : ils lisent les avis depuis un profil.
- Un signalement clos par la suppression de son contenu ne laisse pas de trace au journal de modération.
- Aucun connecteur ne remplit un ordre d'épisodes ni une adaptation (`adapted_as`).
- Un épisode importé en saison 0, que Wikidata range plus tard dans sa saison, se retrouve dans les deux : un import
  ajoute des liens, il n'en retire pas.
- Une fiche déjà en conflit à l'écran d'une proposition, et modifiée encore avant « Accepter », est écrite sans nouvel
  avertissement. L'historique permet d'y revenir.

### Seuils à revoir quand l'instance grandit

Fixés le 2026-12-28 (lot C de l'audit) pour quelques dizaines de membres. Ils sont dans le code, pas dans la
configuration. **Un prochain audit les relit ici**, avec les refus 429 et 422 des journaux et la mémoire du serveur.

| Seuil | Valeur | Où | Signe qu'il ne convient plus |
| --- | --- | --- | --- |
| Attributs d'un lot (S-032) | 16 Kio | `model.MaxLotAttributes` | 422 `attributes_too_large` sur une saisie honnête ; page publique lourde |
| Lots écrits par compte (S-032) | 10 000 par heure | `rateLots` | 429 pendant un vrai rangement |
| Éléments d'une action groupée | 500 | `model.MaxBatch` | Actions enchaînées à la main |
| Demandes aux sources par compte (S-033) | 300 par heure, 2 à la fois | `rateExternal`, `externalAtOnce` | Aperçus longs quand plusieurs membres importent |
| Écart entre deux requêtes à la BnF (S-033) | 0,2 s | `bnf.Spacing` | Refus de la BnF, ou file d'attente |
| Entrées d'un import de collection (S-034) | 20 000 | `model.MaxImportEntries` | Une collection réelle dépasse ; import proche des 2 min |
| Imports par compte (S-034) | 30 par heure, 1 à la fois | `rateImports`, `importsAtOnce` | 429 `import_running` hors double clic |
| Connexions à PostgreSQL (S-034) | 20 | `store.maxConns`, ou `pool_max_conns` dans `DATABASE_URL` | Requêtes lentes sans charge de la base ; PostgreSQL en accepte 100 |
| Durée d'une requête SQL | 10 s | `store.statementTimeout` | 500 sur une grosse collection |
| Cache des sources (S-035) | 64 Mio, 256 réponses, 4 Mio l'une, 15 min | `external/client.go` | Import qui relit les sources juste après l'aperçu |
| Mémoire du serveur (S-035) | 1 Gio, 900 Mio pour Go | `SERVER_MEM_LIMIT`, `SERVER_GOMEMLIMIT` | Redémarrages du conteneur |
| Messages et commentaires par compte (S-040) | 120 par heure | `rateComments` | 429 dans une discussion |
| Renouvellements de session par adresse (S-036) | 60 par minute (6 fois `LOGIN_RATE_LIMIT`) | `sessionRateFactor` | 429 sur `/auth/refresh` : beaucoup de membres derrière une même adresse |
| Numéro de page (Q-043) | 1 000 000 | `maxPage` | Aucun : simple garde contre un dépassement |

Les compteurs par compte et par adresse vivent en mémoire : ils supposent **un seul serveur**, et un redémarrage les
remet à zéro. Un second serveur demanderait un compteur partagé.

### Reporté

- **Inscription libre**, à reprendre avec l'anti-robot, les quotas des nouveaux comptes, l'indexation des pages
  publiques et peut-être un SMTP.
- **SMTP** : résumé quotidien des notifications, réinitialisation sans admin, vérification de l'adresse. Ce serait un
  sous-traitant de plus à déclarer.
- **Écritures hors ligne** et catalogue complet hors ligne.
- **Contributions** : contributeur par domaine, promotion suggérée, champs incomplets à remplir, acceptation partielle,
  votes, annulation en masse des écritures d'un auteur.

## 13. Audits

Les audits se lancent à la main avec `/audit` (skill `.claude/skills/audit/`, agent en lecture seule
`.claude/agents/auditeur.md`). Un audit ne corrige rien : ses correctifs sont un lot à part, choisi par le mainteneur.

- **Pendant un audit**, le skill écrit un rapport daté et `docs/audits/suivi.md`.
- **À la clôture**, quand chaque constat est corrigé, accepté ou obsolète, les décisions rejoignent ce document, les
  tableaux ci-dessous sont mis à jour, et `docs/audits/` est supprimé.

Identifiants : `S-` sécurité, `Q-` qualité et tests, `C-` conformité aux conventions, `U-` ergonomie et accessibilité.
La numérotation ne repart jamais à zéro.

| Famille | Dernier numéro | Ouverts | Acceptés |
| --- | --- | --- | --- |
| `S-` | S-045 | 0 | 0 |
| `Q-` | Q-063 | 0 | 0 |
| `C-` | C-042 | 0 | C-018 |
| `U-` | U-076 | 0 | 0 |

**C-018** (accepté le 2026-11-14) : une migration des versions 0.x nommait un type de paquet. Sans objet depuis que les
migrations sont réunies en une seule.

| Date | Commit audité | Périmètre | Nouveaux constats |
| --- | --- | --- | --- |
| 2026-11-01 | `4b5c496` | tout | 25 |
| 2026-11-11 | `6e3db72` | tout | 36 |
| 2026-11-14 | `50ab704` | ergonomie | 63 |
| 2026-12-21 | `6f57c5d` | tout | 34 |
| 2026-12-28 | `6ac89d7` | tout | 55 |

### Décisions du 2026-11-11

Citées dans le code comme « décision N » de l'audit ou des correctifs.

| N° | Sujet | Décision |
| --- | --- | --- |
| 1 | Blocage depuis un contenu anonyme | Impossible : « Signaler » suffit (§ 6) |
| 2 | Clé de tri des relations | Extension `x-sort`, plutôt qu'une clé `order` connue du socle |
| 3 | Version de Node | Node 26 partout : flake, CI, image. Une version majeure se monte à la main, aux trois endroits |
| 4 | Couverture de tests | Planchers qui ne baissent pas ([tests.md](tests.md) § 2) |
| 5 | Ce qu'un blocage masque | Seulement les contenus dont l'auteur est nommé au lecteur |
| 6 | Composants sans test propre | Admis s'ils n'ont ni état propre, ni appel d'API, ni valeur construite, et si le test d'un parent les rend vraiment (garde G5) |

### Méthode

- Le test vient d'abord : il échoue sur l'ancien code, puis le correctif le fait passer. Il porte le numéro du constat.
- Une liste d'exceptions ne fait que diminuer.
- On teste avant de déplacer du code.
- Un lot qui déplace des fixtures ou des imports reconstruit les deux images : le contexte de l'image du front est
  `web/` seul.

### Pistes d'outillage

Relevées par les audits, sans constat ouvert : `MockStore` généré depuis l'interface `Store` ; `types.ts` généré depuis
la spec, ou découpé par domaine ; un nouvel essai des dépendances épinglées à chaque audit
([web/CLAUDE.md](../web/CLAUDE.md)) ; la surcharge de Go dans `flake.nix`, à retirer dès que nixpkgs fournit la version.

### À regarder au prochain audit

Ce que celui du 2026-12-28 n'a pas couvert :

- **Lu en partie** : `store/gift.go`, `store/loan.go`, `store/appeal.go`, `store/notice.go`, `MockStore` ; côté front,
  éditeur de textes légaux, comptes, domaines, recadrage, caméra, cartes de `SchemaBuilder`.
- **Non essayé** : la charge que supportent les [seuils](#seuils-à-revoir-quand-linstance-grandit) ; la publication
  des images par la CI (S-037) ; une restauration avec les vrais restic et Docker, que les tests remplacent par des
  doublures (S-042, S-043).
- **Non vérifié** : clés i18n orphelines ; identifiants QID, ARK et MBID des seeds face aux sources ; références
  juridiques.
- **Piste** : les lectures anonymes hors `/public` (avis et articles d'un item, commentaires, images) n'ont pas de
  limite de débit dans `web/nginx.conf`.

## 14. Repères : codes de lots et constats

Les commentaires du code et des tests citent des lots et des constats. Ce tableau dit ce qu'ils désignent.

| Code | Sujet | Version | Décisions |
| --- | --- | --- | --- |
| Lots 0 à 14, R0 à R8 | Remise à niveau, recherche, import, livres, identité graphique | 0.1.0 | § 1 à 3 |
| E1 à E5 | Évolutions du socle : casse, ordre des types, types permis, images, hors ligne | 0.1.0 | § 1, 4, 5, 8 |
| P3-0 à P3-7 | Paquets installables et connecteurs | 0.2.0 | § 1, 3 |
| P4-0 à P4-3 | Comptes, statistiques, partage, contributions | 0.3.0 | § 2, 4, 5 |
| M1 à M5 | Photo, scanner, perspective, photos d'exemplaire | 0.4.0 | § 8 |
| M6 | Lecture de texte | 1.0.0 | § 8 |
| I-0 à I-4 | Avis, modération, commentaires, articles, recommandations et blocage | 0.6.0 | § 6 |
| P7-1 à P7-4c | Lots, amis, prêts, cadeaux | 0.7.0 | § 4, 7 |
| Correctifs 0, A à G | Audit du 2026-11-11 | 0.8.0 | § 13 |
| Correctifs UX 0 à 7 | Audit d'ergonomie du 2026-11-14 | 0.8.0 | § 9 |
| Phase 8, lots 0 à 7b | Ouverture au public | 0.9.0 | § 10, 11 |
| Lots A à F du 2026-12-22 | Audit du 2026-12-21 | 1.0.0 | § 10, 11 |
| Lots A à H du 2026-12-28 | Audit du 2026-12-28 | 1.0.0 | § 2, 4, 8 à 10, 12 |
| Version 1.0, lots 0 à 10 | Remise à plat du socle | 1.0.0 | § 1 à 4, 9 |

**Relire un ancien document.** Les notes de phase et les rapports d'audit restent dans l'historique git :

- `6e6a6cb`, sur `main` : les rapports d'audit et les notes des phases 4 à 8, dans leur version longue ;
- `57f57c4`, étiquette `archive-docs-0.9` : le plan de la 1.0, les notes condensées et le suivi complet, jusqu'à U-076 ;
- `7612551`, étiquette `archive-audit-2026-12-28` : le rapport et le suivi de l'audit du 2026-12-28,
  de S-031, Q-038 et C-029 à S-045, Q-063 et C-042.

```bash
git show 57f57c4:docs/audits/suivi.md | grep S-008     # un constat : titre, emplacement, correctif
git show 7612551:docs/audits/2026-12-28.md             # le rapport du 2026-12-28
git show 6e6a6cb:docs/phases/exemplaires.md            # une note de phase
git ls-tree --name-only 57f57c4 docs/phases/ docs/audits/
```
