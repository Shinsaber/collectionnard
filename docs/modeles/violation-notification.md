# Notification d'une violation de données — modèles

Deux textes pour une violation qui présente un risque ([`exploitation.md`](../exploitation.md) § 9) : ce que demande
la notification à la CNIL (art. 33), à préparer pour la saisir dans son téléservice, et le message aux membres quand
le risque est élevé (art. 34). Les fiches du [registre des violations](registre-violations.md) en donnent la matière.

## 1. Notification à la CNIL (sous 72 heures)

Elle se fait en ligne, sur le téléservice de notification de la CNIL (`notifications.cnil.fr`). Une notification peut
être faite en plusieurs temps : l'initiale dans les 72 heures avec ce que l'on sait, puis des compléments ; une
notification tardive dit pourquoi. Ce qu'il faut avoir sous la main :

| Rubrique | À préparer |
| --- | --- |
| Responsable du traitement | [nom, adresse, adresse électronique et téléphone de l'éditeur] ; pas de délégué à la protection des données |
| Service | [adresse de l'instance], service gratuit de gestion de collections, hébergé par OVH en France |
| Dates | Début de la violation [si connu] ; connaissance [date, heure] ; fin [si elle a cessé] |
| Circonstances | [comment on l'a su ; ce qui s'est passé] |
| Nature | [confidentialité / intégrité / disponibilité] ; [accidentelle / malveillante] |
| Origine | [attaque externe, erreur de configuration, défaut du logiciel, perte d'un support…] |
| Données | [catégories cochées dans la fiche] ; aucune donnée sensible au sens de l'art. 9 n'est collectée |
| Personnes | [catégories : membres, visiteurs ayant signalé un contenu…] ; nombre [approché] ; enregistrements [approché] |
| Conséquences probables | [voir la fiche] |
| Mesures prises ou envisagées | [confinement, correction, information des personnes, prévention] |
| Information des personnes | [faite le … / prévue le … / non, parce que …] |
| Transfrontière | Non : personnes et données en France et dans l'UE [à adapter si des membres résident ailleurs] |

## 2. Message aux membres (risque élevé)

L'instance n'envoie pas d'e-mail : le message part de l'adresse de contact, aux adresses des comptes concernés, en
copie cachée, et se résume sur l'accueil si l'instance répond. Clair, sans jargon, sans minimiser.

### Français

> **Objet : Incident de sécurité sur [nom de l'instance] : ce qui s'est passé et ce que vous pouvez faire**
>
> Bonjour,
>
> Le [date], nous avons découvert [ce qui s'est passé, en une phrase : par exemple « qu'une copie de la base de
> données de [nom de l'instance] avait été obtenue par un tiers »]. [Si elle est connue : la cause, en une phrase.]
>
> **Ce qui vous concerne** : [données touchées pour ce membre : votre nom d'utilisateur, votre adresse électronique,
> l'empreinte de votre mot de passe (le mot de passe lui-même n'est jamais conservé en clair), vos collections…].
> [Ce qui n'est pas touché, si c'est utile.]
>
> **Ce que vous risquez** : [par exemple : des messages frauduleux à votre adresse ; si vous utilisiez le même mot de
> passe sur un autre site, quelqu'un pourrait essayer de s'y connecter].
>
> **Ce que nous avons fait** : [mesures : faille corrigée, sessions fermées, secrets changés, autorités prévenues ;
> notification à la CNIL le [date]].
>
> **Ce que nous vous conseillons** : [changer votre mot de passe sur [nom de l'instance] dès votre prochaine
> connexion, et partout où vous utilisiez le même ; vous méfier des messages qui se réclament de [nom de l'instance]
> et vous demandent votre mot de passe : nous ne le demandons jamais].
>
> Pour toute question, ou pour exercer vos droits sur vos données, répondez à ce message. Vous pouvez aussi saisir la
> CNIL (www.cnil.fr/fr/plaintes).
>
> [Signature : l'équipe de [nom de l'instance]]

### English

> **Subject: Security incident on [instance name]: what happened and what you can do**
>
> Hello,
>
> On [date], we found [what happened, in one sentence: for instance "that a copy of the [instance name] database had
> been obtained by a third party"]. [If known: the cause, in one sentence.]
>
> **What concerns you**: [data affected for this member: your username, your email address, the hash of your
> password (the password itself is never stored in clear), your collections…]. [What is not affected, if useful.]
>
> **What you risk**: [for instance: fraudulent messages to your address; if you used the same password on another
> site, someone could try to sign in there].
>
> **What we did**: [measures: flaw fixed, sessions closed, secrets changed, authorities told; notification to the
> French data protection authority (CNIL) on [date]].
>
> **What we advise**: [change your password on [instance name] at your next sign-in, and wherever you used the same
> one; be wary of messages claiming to come from [instance name] that ask for your password: we never do].
>
> For any question, or to exercise your rights over your data, reply to this message. You can also lodge a complaint
> with the CNIL (www.cnil.fr/fr/plaintes, in French).
>
> [Signature: the [instance name] team]
