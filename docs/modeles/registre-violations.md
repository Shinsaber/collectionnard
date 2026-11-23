# Registre des violations de données — modèle

Registre de l'article 33, § 5, du RGPD : **toute** violation de données personnelles y est consignée, qu'elle ait été
notifiée à la CNIL ou non, avec ses faits, ses effets et les mesures prises. La procédure est au § 9 de
[`exploitation.md`](../exploitation.md). **Tenir le registre hors du dépôt** : il décrit des incidents et peut nommer
des personnes.

Une violation, c'est une atteinte à la **confidentialité** (données vues ou copiées par qui ne devait pas),
à l'**intégrité** (données modifiées à tort) ou à la **disponibilité** (données perdues, même un temps) de données
personnelles, accidentelle ou non.

## Tableau des violations

| N° | Connue le (date, heure) | Nature | Personnes (nombre approché) | Risque | CNIL notifiée le | Membres informés le | Close le |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [AAAA-01] | [2027-01-15 21:40] | [confidentialité / intégrité / disponibilité] | [12] | [aucun / risque / élevé] | [date, ou « non » et pourquoi] | [date, ou « non » et pourquoi] | [date] |

## Fiche d'une violation

Une fiche par ligne du tableau, ouverte dès que l'on sait, complétée au fil de l'incident.

### [AAAA-NN] — [titre court]

**Chronologie**

| Quand | Quoi |
| --- | --- |
| [date, heure] | Début de la violation, s'il est connu |
| [date, heure] | **Connaissance** : début du délai de 72 heures (comment on l'a su : alerte, membre, chercheur, autorité…) |
| [date, heure] | Mesures de confinement prises |
| [date, heure] | Notification à la CNIL (numéro de la notification), ou décision de ne pas notifier |
| [date, heure] | Information des membres |
| [date, heure] | Clôture |

**Faits** : [ce qui s'est passé, cause si elle est connue, systèmes touchés (base, images, sauvegardes, journaux,
secrets), durée de l'exposition].

**Données concernées** (cocher) :

- [ ] Identification des comptes : noms d'utilisateur, adresses électroniques
- [ ] Empreintes des mots de passe (bcrypt)
- [ ] Secret de signature des jetons (`JWT_SECRET`) ou sessions
- [ ] Adresses IP (traces d'identification, journaux)
- [ ] Collections et exemplaires, dont privés ; photos de l'état d'un exemplaire
- [ ] Prêts, cadeaux, amis, blocages, recommandations, notifications
- [ ] Avis, commentaires, articles (dont non publiés ou anonymes : le lien à leur auteur)
- [ ] Signalements, dont ceux de visiteurs (nom, adresse électronique) ; journal de modération
- [ ] Comptes fermés (nom, adresse électronique, empreinte du mot de passe)
- [ ] Autres : [à préciser]

**Personnes concernées** : [membres, visiteurs signaleurs, personnes nommées dans un prêt…], nombre [exact ou approché,
et comment il a été compté].

**Conséquences probables pour les personnes** : [hameçonnage à l'adresse exposée, réutilisation du mot de passe
ailleurs, révélation de ce qu'une personne collectionne ou de ses relations, perte de ses données…].

**Évaluation du risque** : [aucun / risque / risque élevé], parce que [volume, sensibilité, facilité d'identifier les
personnes, gravité des conséquences, données chiffrées ou non].

**Mesures prises** :

- pour contenir : [secrets changés, sessions fermées, accès coupé, correctif déployé…] ;
- pour les personnes : [information, conseils, réinitialisations…] ;
- pour que cela ne revienne pas : [test de non-régression, audit, changement de procédure].

**Notification à la CNIL** : [faite le …, numéro …, compléments du …] ou [non : la violation ne présente pas de risque
pour les droits et libertés des personnes, parce que …].

**Information des membres** : [faite le …, par …, texte en annexe] ou [non : le risque n'est pas élevé / les données
étaient chiffrées et la clé intacte / les mesures prises écartent le risque, parce que …].
