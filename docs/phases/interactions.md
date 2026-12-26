# Phase 6 — Interactions entre utilisateurs

**Phase close le 2026-11-07** (I-0 à I-4). Ce document garde les décisions et leurs raisons ; le détail de la livraison est
dans l'historique git, l'API dans [`api/openapi.yaml`](../../api/openapi.yaml). Les pistes écartées vivent dans
[`idées.md`](../idées.md).

**Cible** : une instance publique. Tout doit tenir face à des inconnus (abus, spam, harcèlement), même si l'inscription
reste sur invitation.

## Décisions du mainteneur (du 2026-11-02 au 2026-11-07)

| Sujet              | Décision |
| ------------------ | -------- |
| Avis               | **Entité dédiée**, un avis par membre et par item. Il porte sur l'œuvre, pas sur un exemplaire : on peut noter sans posséder. |
| Note de collection | **Supprimée** : `rating` disparaît du type _Visionnage_, sans reprise des valeurs (instance alors en bêta). |
| Critères           | **Génériques**, définis par type d'item, échelle **fixe sur 10**. L'auteur donne une note globale, ou une note par critère dont la moyenne fait la note. Affichage en étoiles colorées. |
| Activation         | **Par type d'item**, et fermée sur les personnes, pour éviter les attaques contre des gens. |
| Contenu            | Note obligatoire ; texte facultatif, drapeau « spoiler », langue, visibilité. |
| Visibilité         | **Un seul réglage**. Défaut : `public` si le profil est public, sinon `anonymous`. Toute note non masquée compte dans la moyenne, affichée **à partir de 5 notes**. |
| Modération         | **Humaine**, par les admins et un rôle `moderator`, avec un **journal de toutes les actions**. |
| Réactions          | Une **intention ou une émotion**, **jamais un signalement**. |
| Commentaires       | Sur un avis, et sur un article partagé sur une fiche. Pas de fil de discussion libre sur une fiche. |
| Recommandation     | Envoyer une fiche à un membre avec un mot. |

## I-0 — Avis et critères

### Un quatrième méta-type

Les critères ne sont pas codés en dur : un `ReviewType` les décrit par un JSON Schema, comme les autres méta-types.

- Un type d'item désigne son type d'avis (`review_type_id`) ; sans lui, les avis sont fermés. Plusieurs types d'item partagent
  un même type d'avis (BD et manga). Un type d'avis sans critère n'offre que la note globale.
- Chaque critère est un entier de 0 à 10, et rien d'autre : l'échelle commune rend les moyennes comparables.
- Les avis sont ouverts sur les œuvres et leurs parties, fermés sur les personnes, les éditeurs, les artistes, les éditions
  et les plateformes. Un type fermé localement par un admin le reste à la mise à jour du paquet.

### Noter

- Tout avis porte une note, avec ou sans texte. En note globale, c'est la note saisie ; par critère, le serveur calcule la
  moyenne.
- **Par critère, on ne note que ce qu'on veut**, un critère au moins (décision du 2026-12-23, qui remplace l'obligation de
  tout noter) : le tome d'un roman n'a pas de dessin à juger. Un critère vide n'entre dans aucune moyenne ; 0 est une note.
- Repasser en note globale efface les critères ; le formulaire prévient.
- Si le schéma change, un avis garde ses valeurs et sa note jusqu'à sa prochaine modification.
- **Moyenne d'un item** : tous les avis non masqués, à poids égal, quelle que soit leur visibilité. Le chiffre est donc le
  même pour tous les lecteurs. Les avis d'un compte désactivé ne comptent pas.
  Sous 5 notes, le serveur ne donne que leur nombre ; la même règle vaut pour chaque critère.
- Pas de remontée dans le graphe : la moyenne des épisodes n'est pas la note de la saison.

### Texte

- **Markdown restreint**, sans HTML brut ni image, puis assaini ; les liens portent `nofollow ugc noopener`.
- Le drapeau « spoiler » couvre l'avis entier. La langue est choisie à l'écriture et sert de filtre.

### Visibilité et anonymat

Le besoin : pouvoir anonymiser un avis, ou n'en garder que la note.

| Valeur      | Membres            | Visiteurs         |
| ----------- | ------------------ | ----------------- |
| `private`   | Note seule         | Note seule        |
| `friends`   | Avis signé pour les amis de l'auteur, note seule pour les autres (P7-2) | Note seule |
| `members`   | Avis signé         | Note seule        |
| `anonymous` | Texte sans auteur  | Texte sans auteur |
| `public`    | Avis signé         | Avis signé        |

- « Note seule » : la note compte dans la moyenne et dans un compteur, l'avis n'est pas listé. Il n'existe **pas de note hors
  de la moyenne** ; l'interface dit donc « Note seule », jamais « Privé ».
- Le serveur filtre : une réponse ne contient ni nom, ni texte, ni critère que le lecteur n'a pas à voir. L'identifiant de
  l'auteur n'est jamais envoyé.
- Un avis non signé reste **attribué en base** : les modérateurs en voient l'auteur.
- **Limite acceptée** : avec 4 notes signées et 1 note seule, la moyenne permet encore de déduire la cinquième.

### Édition utilisée (décision du 2026-11-07)

Un avis peut préciser l'édition jouée, vue, lue ou écoutée. Ouvrir les avis sur les éditions elles-mêmes éparpillerait les
notes d'une œuvre. Le type d'avis déclare les relations qui mènent à l'édition et le libellé du choix (« Joué sur »).
L'édition **ne se montre jamais sur un avis non signé** pour le lecteur : une édition rare pourrait désigner son
propriétaire. Une saison, un épisode ou un tome, sans lien direct vers une édition, n'offrent pas ce choix.

## I-1 — Signalements, modération et réactions

### Signalements

- On signale un avis, un commentaire ou un article **qui nous est montré**, jamais le sien. La Phase 8 y ajoute les profils et
  le formulaire ouvert aux visiteurs ([`ouverture-publique.md`](ouverture-publique.md), lot 4).
- Un membre n'a qu'un signalement ouvert par contenu.
- Le modérateur masque, rétablit ou classe sans suite. Masquer exige un motif, notifié à l'auteur. Un contenu masqué sort des
  listes et des moyennes ; son auteur le voit encore, avec le motif.
- **Un signalement ne survit pas à sa cible** (audit Q-013) : si le contenu disparaît, il est clos sans décision et ne
  compte pas contre le signaleur. Limite assumée : un auteur peut ainsi clore un signalement en supprimant son contenu.

### Qui modère

Un rôle à part, `moderator` : relire le catalogue et arbitrer des conflits entre personnes ne sont pas le même métier. Les
contributeurs gardent les propositions et les signalements de fiches, sans accès à cette file. Le rôle est unique par
compte : un modérateur passe par les propositions pour modifier le catalogue. Personne ne modère son propre contenu.

### Journal de modération

- Toute action est tracée, en **ajout seul**, avec une copie du contenu : l'entrée reste lisible si l'auteur supprime son
  texte. Les modérateurs sont tracés aussi. Le journal se garde deux ans (Phase 8, décision 7).
- Les modérateurs voient, à côté de chaque signalement, combien de fois l'auteur a été masqué et combien de signalements du
  signaleur ont été classés sans suite. C'est ce qui repère un auteur récidiviste comme un signaleur abusif.
- **Aucune sanction automatique** : le récapitulatif éclaire une décision humaine.

### Réactions

« Intéressant », « ça donne envie », « drôle », « désapprouvé » : une de chaque sorte par personne, jamais sur son propre avis.
Leur nombre n'envoie jamais un avis en modération. **Seul « intéressant » sert au tri** : « ça donne envie » favoriserait les
avis positifs, et « désapprouvé » ferait descendre les avis minoritaires. La liste est fixe, car c'est un vocabulaire
d'interface et non une donnée de domaine.

### Limites de débit

Les écritures sociales sont limitées par compte, sur une heure ou un jour ; les admins sont exemptés. Les notes seules y sont
soumises aussi : plus une note est anonyme, plus une moyenne peut baisser sans que cela se voie.

## I-2 — Commentaires

- Un fil **à plat**, sur un avis ou un article publié. Il suit la visibilité de l'avis ; une note seule n'en a pas.
- Les commentaires sont signés, mais le nom ne va qu'aux lecteurs qui peuvent voir le profil ; les autres lisent « Un membre »,
  notification comprise. L'auteur d'un avis anonyme y répond comme « Auteur de l'avis ».
- **Un commentaire supprimé laisse sa place vide**, le texte effacé en base, car le fil est à plat. Le dernier du fil
  disparaît tout à fait. Un commentaire masqué devient une trace sans texte ni auteur.
- L'auteur de l'avis ou de l'article peut fermer son fil ; les commentaires restent lisibles.
- L'auteur du contenu et les participants sont notifiés, jamais l'émetteur.

## I-3 — Articles sur la fiche d'un item

Un article relaie une nouvelle d'une œuvre : un titre, un lien, un mot. Décisions du mainteneur (2026-11-07) : ils sont
ouverts sur **tous les types d'item**, mais celui d'un membre **attend d'être validé**.

- Admins et modérateurs publient directement et valident ceux des autres. Les contributeurs passent par la validation comme
  les membres. Modifier un article publié le **renvoie en attente**.
- Un refus exige un motif, que seul l'auteur lit.
- **Le serveur ne récupère jamais le lien** (titre, image) : une requête sortante vers une adresse choisie par un membre
  l'exposerait à viser le réseau interne (SSRF).

## I-4 — Recommandations et blocage

Décisions du mainteneur (2026-11-07) : le **blocage complet** fait partie du lot ; le mot d'une recommandation, privé, **ne se
signale pas**, le destinataire bloque l'expéditeur.

### Recommandations

- On recommande à un membre de l'annuaire ; tout autre nom répond comme un nom inconnu. Chacun peut refuser les
  recommandations dans son profil.
- Refus et blocage donnent la même réponse : l'expéditeur ne sait pas lequel l'arrête.
- L'expéditeur est nommé au destinataire, même avec un profil privé : c'est lui qui écrit.

### Blocage

- Le bloqué ne peut plus recommander d'item au bloqueur, ni commenter ou réagir à ses contenus signés. Le bloqueur ne voit
  plus ses avis signés ni ses articles, ses commentaires deviennent des traces, ses messages ne notifient plus.
- Le blocage rompt aussi l'amitié et coupe prêts et cadeaux ([`exemplaires.md`](exemplaires.md)).
- Ses notes comptent toujours dans les moyennes, identiques pour tous.

**Anonymat d'abord** (décision du 2026-11-11, audit S-008, [`correctifs-audit-2026-11.md`](correctifs-audit-2026-11.md)) : un
blocage vise un membre que le bloqueur sait nommer, et n'agit que sur ce qui **nomme** ce membre au bloqueur.

- Un contenu qui ne nomme pas son auteur (avis anonyme, « Un membre », « Auteur de l'avis ») **se signale, il ne se bloque
  pas**. Aucun blocage ne le retire, ne le marque ni ne le refuse, et sa notification part comme les autres.
- La raison : le bloqueur sait qui il a bloqué. S'il voyait un contenu anonyme disparaître, il en connaîtrait l'auteur.
  La première version permettait de bloquer depuis un avis anonyme, et il suffisait de comparer avant et après.
- Le prix : un membre ne fait plus taire lui-même un auteur anonyme. Il signale, ou ferme son propre fil.
- **Tout nouveau contenu et toute nouvelle notification suivent cette règle.**

## Questions transverses

Le cadre légal, les durées de conservation, l'export et la suppression du compte (contributions effacées ou anonymisées, au
choix du membre) sont traités par la Phase 8 ([`ouverture-publique.md`](ouverture-publique.md)).

Restent ouverts :

- **Page publique d'un item** : l'API sert les avis aux visiteurs, mais seule la page d'un profil leur en montre.
- **Mise en sourdine** : ne plus voir un membre sans le bloquer.
- **Signalement clos par la suppression du contenu** : en garder une trace au journal.
- Détection des mots injurieux, spoiler en ligne, notes remontées dans le graphe, aperçu des articles : voir
  [`idées.md`](../idées.md).
