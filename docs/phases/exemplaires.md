# Phase 7 — Exemplaires, amis, prêts et cadeaux

**Phase close le 2026-11-08** (P7-1 à P7-4), complétée le 2026-11-10 (P7-4b et P7-4c). Ce document garde les décisions et
leurs raisons ; le détail de la livraison est dans l'historique git, l'API dans
[`api/openapi.yaml`](../../api/openapi.yaml).

**Cible** : une instance publique. Prêts et cadeaux mettent en jeu des personnes réelles : rien de ce qu'ils écrivent ne
doit fuiter vers un lecteur qui n'a pas à le voir.

## Décisions du mainteneur (2026-11-07)

| Sujet            | Décision |
| ---------------- | -------- |
| Exemplaires      | **Une ligne par lot** : des exemplaires identiques, avec une quantité. Un état ou une finition différents font un autre lot. |
| Quantité         | **Sur tous les types de collection**, sans extension : c'est une colonne du lot, pas un attribut du schéma. |
| Ajout d'un doublon | **Toujours demander** : augmenter un lot existant ou en créer un. |
| Prix             | `purchase_price` est **unitaire** ; Possession gagne `estimated_value`, unitaire et privée par défaut, utile aux échanges. |
| API              | **Rupture directe** : les routes adressent le lot, sans route de transition, le front étant le seul client. |
| Amis             | **Relation réciproque** (demande puis acceptation) et niveau de visibilité `friends`, pour les **collections, le profil et les avis**. |
| Prêts et cadeaux | **Deux tables distinctes**, car la visibilité est opposée : le prêt est le drapeau du propriétaire, la réservation lui est cachée. On partage le code, pas la table. |
| Rien en dur      | Des extensions à la racine du type de collection ouvrent les prêts (`x-lendable`) et les réservations (`x-reservable`). |
| Emprunteur       | Un **ami**, ou **un simple nom** pour toute autre personne. L'ami est notifié, sans acceptation ; le rappel de retard va **aux deux**. |
| Drapeau « prêté » | Vu du propriétaire et de l'emprunteur seulement. |
| Réservation      | **Amis seulement**, qui voient **qui a réservé** pour se coordonner. Jamais montrée au propriétaire. |
| Notifications    | Dans l'application seulement, faute de SMTP. |
| Limite acceptée  | Un second compte du propriétaire peut voir les réservations de sa propre liste : impossible à empêcher. |
| Reporté          | **Échanges** : « 3 de ces 5 à échanger » est un état de lot. Voir [`idées.md`](../idées.md). |

## P7-1 — Exemplaires multiples

Un lot est une ligne de collection : ses attributs (état, prix, photos) valent pour chacun de ses exemplaires. Un même item
peut former plusieurs lots d'une collection. C'est le socle des prêts, des cadeaux et, plus tard, des échanges.

- **Scission** : détacher des exemplaires vers un nouveau lot (une carte abîmée sort d'un lot de 5). Le nouveau lot garde la
  date d'ajout, pour ne pas fausser les statistiques par mois, et copie les attributs. Les photos restent aussi sur le lot
  d'origine.
- **Fusion** : seulement entre lots du même item. Les photos se réunissent (demande du 2026-11-08) ; les autres attributs du
  lot fusionné sont **perdus**.
- **Comptes** : une collection affiche ses items différents et ses exemplaires. Sommes, moyennes et répartitions sont
  pondérées par la quantité. La complétude ne compte jamais les exemplaires ; un tome et son collector, au même rang,
  tiennent une seule place ([version 1.0](version-1.md), lot 8b).
- **Import** : un lot est rapproché par son identifiant ou, pour un fichier plus ancien, par item. Deux lignes du même item
  font deux lots, pas une erreur.

### P7-1b — Types d'item acceptés et tri par défaut

Décisions du 2026-11-08. Le type de collection fixe la limite, choisie par l'admin ; la collection la **resserre**, au choix de
son propriétaire. « Mes mangas » est une Possession ordinaire limitée aux tomes, sans type dédié ni admin.

- Une collection **spécialisée** n'accepte qu'un type d'item : elle se trie par les attributs de ce type (numéro, date de
  parution). Une collection **générique** garde les tris communs. La nature dépend de ce que la collection accepte, pas de
  son contenu du moment : ses options ne changent pas au premier ajout.
- Seuls les nouveaux ajouts sont contrôlés : resserrer une collection garde ce qu'elle contient.
- Le tri par défaut se règle dans « Modifier » et vaut aussi pour les pages publiques et les liens de partage. S'il n'a plus
  de sens, la liste revient sans erreur à la date d'ajout.
- Un titre multilingue ne figure pas parmi les tris.

**Écartés** :

- **Trier par libellé** (`x-label`) : le libellé dépend de la langue et du type. Il faudrait stocker un libellé par item et par
  langue, et tout recalculer à chaque changement d'un `x-label`, pour des types faits pour évoluer.
- **Des types de collection spécialisés dans les paquets** (« Possession de tomes ») : il en faudrait un par domaine et par
  usage.

## P7-2 — Amis

Le niveau `friends` se place entre `private` et `members`. Un avis `friends` est signé pour les amis ; pour les autres, il
compte comme une note seule. Un lien de partage reste indépendant : il ouvre la collection à qui le détient.

**Deux façons d'inviter** (décision du 2026-11-08) :

- **par nom**, un membre dont je vois le profil. Tout autre nom répond comme un nom inconnu. La première version acceptait
  tout nom exact, et sa réponse laissait deviner les noms d'utilisateur ;
- **par lien d'ami**, pour un profil privé : un lien secret à usage unique, valable 7 jours, que je transmets moi-même. Le
  jeton n'est jamais dans le chemin de l'adresse, que les journaux gardent (audit S-010).

Règles :

- Inviter un membre qui m'a déjà invité vaut acceptation.
- **Refus muet** : la demande d'un membre que le destinataire a bloqué reste « en attente » chez le demandeur et n'est jamais
  montrée au destinataire. Le demandeur ne sait pas qu'il est bloqué.
- Bloquer rompt l'amitié. Une demande reçue se bloque depuis elle-même, même d'un profil privé : le demandeur s'y est nommé.
- L'annuaire reste limité aux profils `members` et `public` ; un profil `friends` n'y figure pas.

## P7-3 — Prêts

- Seul le propriétaire du lot crée, modifie et clôt un prêt. L'historique est la liste des prêts rendus.
- **Le nom de l'emprunteur est toujours figé** sur le prêt, même pour un ami : si le compte disparaît, le prêteur sait encore
  à qui il a prêté (confirmé par la Phase 8, décision 5). Tant que le compte est actif, la liste montre son nom actuel.
- Nommer un membre qui n'est pas un ami répond comme un nom inconnu. Rompre l'amitié ne touche pas les prêts en cours.
- **Un lot ne descend jamais sous ses exemplaires prêtés**, scission et import compris. Une fusion déplace les prêts.
- Supprimer un lot supprime ses prêts. Les actions groupées, elles, refusent de retirer un lot prêté.
- L'emprunteur voit l'item, le prêteur et les dates, **ni la note ni le nom de la collection**. Les autres lecteurs de la
  collection ne voient rien.
- Le rappel de retard part une fois par échéance ; changer l'échéance le réarme. Un emprunteur qui a bloqué le prêteur ne le
  reçoit pas.

## P7-4 — Cadeaux réservés

**Le piège est la visibilité.** Avant la remise, une réservation n'est **jamais** renvoyée au propriétaire : ni par l'API, ni
par l'export, les statistiques ou la copie hors ligne. Elle n'apparaît pas non plus en lecture anonyme ni par un lien de
partage, car le propriétaire peut ouvrir sa liste déconnecté ou par son propre lien.

- Plusieurs amis peuvent se partager un lot. Ensemble, ils ne réservent pas plus que sa quantité.
- **Le propriétaire garde la main sur sa quantité** : la borner trahirait des réservations qu'il ne doit pas voir.
  L'affichage des amis peut donc montrer « 3 sur 2 ».
- La note d'un offrant n'est que pour lui.
- **Le lot qui quitte la liste** n'efface pas la réservation : l'offrant est prévenu une fois, puis la remet ou l'annule. Une
  fusion de lots déplace les réservations, comme les prêts.
- **Rompre l'amitié** retire la vue des réservations sans supprimer la sienne : l'offrant la retrouve dans « À offrir ». Bloqué
  par le propriétaire, il ne peut plus que l'annuler (audit S-011).
- **Durée limitée** (décision du 2026-11-08) : 60 jours par défaut, un an au plus, rappel 7 jours avant. Échue, la réservation
  libère les exemplaires et sort de la vue des amis ; son auteur peut la prolonger s'ils sont encore libres.

### P7-4b — Remise d'un cadeau

Décisions du 2026-11-10. L'ancien « C'est offert » bloquait des exemplaires sans échéance tout en restant invisible du
propriétaire : une fausse manœuvre bloquait sa liste sans qu'il puisse le voir. Il mêlait deux moments. Avant la remise, le
secret doit tenir et la date limite suffit ; après, il n'y a plus rien à cacher, et seul le propriétaire sait s'il a reçu.

- **« Je l'ai remis »** lève la surprise, après confirmation. Le propriétaire est notifié et voit « 1 offert par Camille ». La
  réservation ne redevient plus secrète ; l'offrant peut seulement la retirer tant qu'elle n'est pas confirmée.
- **« Bien reçu »** : les exemplaires quittent la liste. Le propriétaire les place dans une autre de ses collections qui
  accepte l'item, ou les retire simplement s'il les a déjà ajoutés.
- **« Pas reçu »** supprime la réservation. L'offrant est prévenu dans les deux cas.
- **Lot déjà retiré** : la remise vaut réception, faute de lot à confirmer. De même, retirer de sa liste un lot remis vaut
  réception ; l'offrant n'en est alors pas notifié.
- **Pas de rappel** au propriétaire qui ne répond pas : la remise reste visible sur son lot ([`idées.md`](../idées.md)).

### P7-4c — Cadeaux reçus

Décisions du 2026-11-10.

- L'onglet « Reçus » réunit les remises à confirmer de toutes mes listes, puis l'historique. Il ne montre jamais une
  réservation encore secrète, ni la note de l'offrant.
- **Un cadeau reçu ne se supprime plus, d'aucun côté** : les deux membres partagent la même ligne, et la retirer chez l'un
  l'effacerait chez l'autre. Seule la suppression d'un compte l'efface (Phase 8, décision 5).
- **Écarté** : suivre l'exemplaire dans sa nouvelle collection (« Offert par… » sur le lot).

## Points encore ouverts

- Le défaut de visibilité d'un nouvel avis ignore un profil `friends` : il est anonyme, comme pour tout profil non public.
- Pas de QR code pour un lien d'ami : il faudrait une bibliothèque de plus, la feuille de partage du téléphone suffit.
- Les prêts ne voyagent pas avec l'export et l'import d'une collection, car ils nomment des personnes. À trancher.
- L'emprunteur ne voit pas le drapeau « prêté » sur la page publique de la collection, seulement dans « Empruntés ».
- Pas de rappel « bientôt à rendre » avant l'échéance d'un prêt.
- « Bien reçu » crée toujours un nouveau lot, même si l'item est déjà dans la collection choisie : la règle « toujours
  demander » n'y est pas appliquée. La fusion de lots le rattrape.
