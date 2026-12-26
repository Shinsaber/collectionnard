# Demandes des membres sur leurs données — modèles

Réponses types aux demandes reçues à l'adresse de contact ([`exploitation.md`](../exploitation.md) § 8), et registre
des demandes. Délai : **un mois** à compter de la réception (RGPD, art. 12, § 3), prolongeable de deux mois pour une
demande complexe ou nombreuse, à condition de le dire dans le premier mois. Gratuit, sauf demande manifestement
infondée ou excessive (art. 12, § 5). Répondre en anglais à qui écrit en anglais. **Le registre se tient hors du
dépôt.**

Ce que le membre fait lui-même, depuis « Mon profil » : corriger son profil et son adresse (rectification),
télécharger ses données (accès, portabilité), supprimer son compte en choisissant d'effacer ou d'anonymiser ses
contributions (effacement). Une demande ne devrait donc arriver que si le membre ne peut plus se connecter (compte
désactivé, mot de passe perdu), ou pour ce que l'application ne fait pas seule (opposition, limitation).

**Vérifier l'identité** sans en demander plus que nécessaire (art. 12, § 6) : la demande vient de l'adresse du
compte, ou le membre se connecte et écrit depuis l'application ; jamais de pièce d'identité par principe.

## Registre des demandes

| Reçue le | De (compte, adresse) | Droit | Identité vérifiée par | Réponse le | Suite |
| --- | --- | --- | --- | --- | --- |
| [date] | [nom d'utilisateur, adresse] | [accès / rectification / effacement / opposition / limitation / portabilité / autre] | [adresse du compte / connexion] | [date] | [faite / refusée et pourquoi / prolongée au …] |

## Accusé de réception (facultatif, utile pour une demande longue)

> Bonjour,
>
> Nous avons bien reçu le [date] votre demande concernant [vos données / la suppression de votre compte / …] sur
> [nom de l'instance]. Nous y répondrons au plus tard le [date : un mois après la réception].
>
> [Signature]

## Accès et portabilité

Compte actif : renvoyer vers l'export.

> Bonjour,
>
> Vous pouvez télécharger à tout moment l'ensemble des données de votre compte, dans un fichier JSON lisible par une
> machine : « Mon profil », carte « Mes données », bouton « Télécharger mes données ». Ce fichier contient votre
> compte, vos collections et exemplaires, vos prêts, cadeaux, avis, commentaires, articles, propositions,
> signalements, recommandations, amis, notifications et les traces d'identification de vos publications.
>
> Les finalités, destinataires et durées de conservation de vos données sont décrits dans la politique de
> confidentialité : [adresse de /legal/privacy].
>
> [Signature]

Compte désactivé (le membre ne peut plus se connecter) : l'application n'a pas d'export par un administrateur.
**Manque connu**, à combler si une telle demande arrive (un export du compte par l'admin, `GET /users/{id}/export`) ;
d'ici là, répondre par une copie des données de la carte (`server/internal/store/testdata/personal_data.txt`) lues en
base, et l'écrire au registre.

## Rectification

> Bonjour,
>
> Vous pouvez corriger vous-même votre nom affiché, votre présentation et votre avatar (« Mon profil »), ainsi que
> votre adresse électronique (carte « Mes données », « Changer d'adresse », votre mot de passe étant demandé).
> [Ou : nous avons corrigé [la donnée] le [date], comme vous le demandiez.]
>
> [Signature]

Le nom d'utilisateur ne se change pas dans l'application, ni par le membre ni par un admin.

## Effacement

Compte actif : renvoyer vers la suppression, qui est immédiate. Compte désactivé : l'admin le supprime (Administration
→ Utilisateurs), ce qui efface ses avis, commentaires et articles.

> Bonjour,
>
> [Compte actif :] Vous pouvez supprimer votre compte vous-même, immédiatement : « Mon profil », carte « Mes données »,
> « Supprimer mon compte ». Vous choisirez alors d'effacer vos avis, commentaires et articles ou de les laisser sans
> votre nom.
>
> [Compte désactivé :] Votre compte a été supprimé le [date], avec vos avis, commentaires et articles.
>
> Comme la loi le demande à l'hébergeur (décret n° 2021-1362), votre nom d'utilisateur et votre adresse électronique
> sont gardés cinq ans, l'empreinte de votre mot de passe et les traces d'identification de vos publications un an,
> sans être utilisés à d'autres fins ; ils ne sont communiqués que sur réquisition de l'autorité judiciaire. Vos
> données disparaissent des sauvegardes au bout de trente jours. Vos contributions au catalogue partagé restent, sans
> votre nom. Votre nom d'utilisateur reste réservé un an, pour que personne ne le prenne : si vous revenez,
> demandez-nous de le libérer.
>
> [Signature]

## Opposition et limitation

L'opposition (art. 21) vaut pour ce qui repose sur l'intérêt légitime : historique du catalogue, modération, journaux,
sauvegardes (registre des traitements, fiches 4, 5, 7 et 8). On y fait droit sauf motif légitime impérieux (sécurité,
défense d'un droit) ou obligation légale (traces d'identification). La limitation (art. 18) gèle une donnée contestée
le temps de vérifier.

> Bonjour,
>
> Vous vous opposez à [traitement]. [Nous y avons fait droit le [date] : [ce qui a été fait].] [Ou : nous ne pouvons
> pas y faire droit, parce que [motif légitime impérieux ou obligation légale, précisément] ; vous pouvez saisir la
> CNIL (www.cnil.fr/fr/plaintes).]
>
> [Signature]

## Prolongation du délai (avant la fin du premier mois)

> Bonjour,
>
> Votre demande du [date] demande plus de temps que prévu, parce que [raison]. Nous vous répondrons au plus tard le
> [date : trois mois après la réception au plus].
>
> [Signature]

## Refus (identité non vérifiée, demande manifestement infondée ou excessive)

> Bonjour,
>
> Nous ne pouvons pas donner suite à votre demande du [date], parce que [nous n'avons pas pu vérifier qu'elle vient
> du titulaire du compte : écrivez-nous depuis l'adresse du compte / elle est manifestement infondée ou excessive,
> pour la raison suivante : …]. Vous pouvez saisir la CNIL (www.cnil.fr/fr/plaintes) ou former un recours devant le
> juge.
>
> [Signature]
