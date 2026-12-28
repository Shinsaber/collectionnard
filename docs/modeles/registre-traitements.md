# Registre des activités de traitement — modèle

Registre de l'article 30 du RGPD, sur le plan du modèle simplifié de la CNIL (une fiche par activité), prérempli pour
une instance de Collectionnard ([`exploitation.md`](../exploitation.md) § 10).
**Copier ce fichier hors du dépôt avant de le remplir** : il nomme l'éditeur. Les passages entre crochets sont à
compléter ; le reste se relit et se corrige si l'instance diffère (réglages, version, prestataires). À tenir à jour à
chaque changement de ce que l'instance collecte ; à montrer à la CNIL si elle le demande.

Sources de ce préremplissage : `server/internal/store/testdata/personal_data.txt` (carte des données personnelles,
garde G16), `web/src/lib/storage.ts` (stockages du navigateur), durées de conservation
([`cadre-legal.md`](../cadre-legal.md) § 3 ; décisions 7, 13 et 14 de [`decisions.md`](../decisions.md) § 11).

## Responsable du traitement

| | |
| --- | --- |
| Nom et prénom | [nom et prénom de l'éditeur, personne physique] |
| Adresse | [adresse postale] |
| Adresse électronique de contact | [adresse publiée dans les mentions légales] |
| Téléphone | [téléphone] |
| Délégué à la protection des données | Aucun : non obligatoire (ni autorité publique, ni suivi régulier et systématique à grande échelle, ni données sensibles à grande échelle, art. 37) |
| Représentant dans l'UE | Sans objet (éditeur établi dans l'UE) |
| Service | [nom et adresse de l'instance] — Collectionnard [version], logiciel libre (MIT) |
| Date de création du registre | [date] |
| Dernière mise à jour | [date] |

**Analyse d'impact (art. 35)** : non requise a priori — ni donnée sensible, ni profilage, ni décision automatisée, ni
surveillance systématique ; aucun critère de la liste de la CNIL des traitements qui en demandent une. [À confirmer à
la relecture de la liste, et à revoir si l'instance change d'échelle ou de finalité.]

**Sous-traitants (art. 28)** :

| Sous-traitant | Rôle | Lieu des données | Contrat |
| --- | --- | --- | --- |
| OVH SAS ([adresse reprise du site d'OVH]) | Hébergement du serveur | France (UE) | Contrat de traitement de données annexé aux conditions d'OVH, [version et date, copie gardée] |
| [prestataire du stockage des sauvegardes, ou OVH dans une autre région] | Stockage des sauvegardes, chiffrées avant l'envoi (restic) : le prestataire ne peut pas les lire | [pays de l'UE] | [contrat de traitement, version et date] |

Aucun autre tiers : le navigateur n'appelle aucune origine tierce (garde G14) ; les recherches dans les sources
ouvertes (Wikidata, BnF, MusicBrainz, TVmaze) partent du serveur et ne transmettent ni identité ni adresse IP.

## Liste des activités

| N° | Activité | Base légale | Fiche |
| --- | --- | --- | --- |
| 1 | Comptes des membres | Contrat | § 1 |
| 2 | Collections et vie entre membres | Contrat | § 2 |
| 3 | Publications des membres (avis, commentaires, articles) | Contrat | § 3 |
| 4 | Catalogue partagé et contributions | Intérêt légitime | § 4 |
| 5 | Modération et signalements | Intérêt légitime ; obligations de l'hébergeur | § 5 |
| 6 | Conservation des données d'identification | Obligation légale | § 6 |
| 7 | Sécurité du service | Intérêt légitime | § 7 |
| 8 | Sauvegardes | Intérêt légitime | § 8 |
| 9 | Demandes des personnes et des autorités | Obligation légale | § 9 |

Mesures de sécurité communes à toutes les fiches (« Mesures » ci-dessous les complète) :

- **Accès** : rôles (`user`, `contributor`, `moderator`, `admin`) contrôlés par le serveur à chaque requête ; base et
  journaux lisibles par l'exploitant seul (pas de port publié, accès SSH par clé) ; [nombre] administrateurs.
- **Authentification** : mots de passe en empreintes bcrypt, huit caractères au moins ; jeton d'accès de 15 minutes
  gardé en mémoire ; session dans un cookie `HttpOnly`, `Secure`, `SameSite=Strict`, limité à `/api/v1/auth`,
  périmée après 30 jours sans renouvellement ; limites de débit des connexions.
- **Transport** : HTTPS seul, HSTS ; en-têtes de sécurité (CSP sans origine tierce, `Referrer-Policy: no-referrer`).
- **Logiciel** : conteneurs sans privilèges, images épinglées par empreinte, images et actions de CI suivies par
  Dependabot ; vulnérabilités recherchées par la CI (`govulncheck` sur le code et sur le binaire de l'image,
  `npm audit`, Trivy sur les images) ; audits de sécurité du code ([`decisions.md`](../decisions.md) § 13),
  [date du dernier].
- **Traçabilité** : journal de modération en ajout seul (déclencheur), historique du catalogue, traces
  d'identification (fiche 6).
- **Continuité** : sauvegardes chiffrées hors du serveur, restauration essayée chaque mois (fiche 8).

## 1. Comptes des membres

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Créer et gérer le compte d'un membre : inscription sur invitation, connexion et sessions, rôle, acceptation des conditions d'utilisation, désactivation par la modération, suppression |
| Base légale | Exécution du contrat (conditions d'utilisation) |
| Personnes concernées | Membres (15 ans au moins, déclaré à l'inscription) ; personnes invitées |
| Données | Identification : nom d'utilisateur, adresse électronique, empreinte du mot de passe, rôle, dates de création et de modification ; version et date des conditions acceptées ; état et motif d'une désactivation ; invitations (qui a invité qui, quand) ; liens de réinitialisation du mot de passe (empreinte du jeton) ; sessions (empreinte du jeton, expiration) ; date du dernier nouveau mot de passe, qui périme les jetons d'accès antérieurs |
| Source | Le membre ; l'administrateur pour un compte qu'il crée |
| Destinataires | Administrateurs ; le membre lui-même (export de son compte) |
| Transferts hors UE | Aucun |
| Durées | Tant que le compte existe ; compte désactivé : jusqu'à sa suppression par un admin ou à une demande d'effacement ; invitations : 3 mois après expiration, 1 an après usage ; liens de réinitialisation : 30 jours après usage ou expiration ; sessions : 30 jours sans renouvellement ; compte supprimé : fiche 6, et son nom d'utilisateur réservé 1 an pour qu'aucun autre membre ne le reprenne (intérêt légitime ; table `reserved_usernames`, nom seul), libéré plus tôt par un admin à la demande de l'ancien titulaire |
| Mesures | Communes ; jetons d'invitation et de réinitialisation montrés une fois, seule leur empreinte est gardée ; suppression immédiate du compte par le membre, mot de passe demandé |

## 2. Collections et vie entre membres

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Fournir le service : collections et leurs exemplaires (état, prix, notes, photos de l'état), listes de souhaits et cadeaux réservés, prêts, amis et liens d'ami, blocages, recommandations, notifications, profil (nom affiché, présentation, avatar), visibilité et liens de partage, copie hors ligne demandée, export |
| Base légale | Exécution du contrat |
| Personnes concernées | Membres ; personnes nommées par un membre comme emprunteur (nom libre d'un prêt) |
| Données | Contenu des collections et attributs propres au membre ; photos envoyées ; prêts (emprunteur ou son nom, dates, note) ; réservations de cadeaux (offrant, note) ; amitiés et demandes ; blocages ; recommandations ; notifications ; profil ; réglages de visibilité ; dans le navigateur : session, langue, thème, préférences d'affichage, copie hors ligne (`web/src/lib/storage.ts`, exemptés de consentement) |
| Source | Le membre |
| Destinataires | Le membre ; les autres membres, amis ou visiteurs selon ses réglages de visibilité ; administrateurs (exploitation) |
| Transferts hors UE | Aucun |
| Durées | Tant que le compte existe, sauf : notifications lues 6 mois, non lues 1 an (500 au plus par membre) ; liens d'ami effacés dès leur usage ou leur révocation, au plus tard 30 jours après leur expiration sinon ; liens de partage révoqués 30 jours ; à la suppression du compte, tout part avec lui (un prêt chez un autre membre garde le nom figé de l'emprunteur) |
| Mesures | Communes ; filtre de confidentialité côté serveur pour toute lecture par un autre que le propriétaire ; une réservation de cadeau n'est jamais montrée au propriétaire de la liste avant sa remise ; images servies sous des adresses non devinables ; plafonds d'envoi d'images (60 par heure, 300 Mio par heure, 1 Gio en tout par membre) |

## 3. Publications des membres

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Publier des avis notés, des commentaires, des articles et des réactions sur les fiches du catalogue |
| Base légale | Exécution du contrat |
| Personnes concernées | Membres auteurs ; membres qui réagissent |
| Données | Texte, note, critères, langue, visibilité (privé, amis, membres, anonyme, public), dates ; réactions ; état de modération |
| Source | Le membre |
| Destinataires | Selon la visibilité choisie : amis, membres ou tout visiteur ; un avis anonyme ne montre son auteur à aucun lecteur ; modérateurs et administrateurs pour un contenu signalé, auteur d'un avis anonyme compris (fiche 5) |
| Transferts hors UE | Aucun |
| Durées | Tant que le compte existe ; à la suppression, effacées ou anonymisées au choix du membre (anonymisées, plus rien ne les relie entre elles) |
| Mesures | Communes ; Markdown restreint, nettoyé en liste blanche ; limites de débit par heure et par compte |

## 4. Catalogue partagé et contributions

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Tenir le catalogue partagé (fiches, relations, images de couverture) et son historique ; recevoir et décider les propositions des membres |
| Base légale | Intérêt légitime : qualité et traçabilité du catalogue, attribution des contributions (licence CC BY-SA 4.0) |
| Personnes concernées | Contributeurs, administrateurs, membres qui proposent |
| Données | Auteur et date de chaque version d'une fiche ou d'une relation ; propositions, leurs messages et décisions |
| Source | Le membre |
| Destinataires | Membres (auteur d'une version selon la visibilité actuelle de son profil ; les admins le voient toujours) ; contributeurs et admins pour les propositions |
| Transferts hors UE | Aucun |
| Durées | Tant que la fiche existe ; à la suppression du compte, l'historique reste sans auteur ; propositions : avec le compte |
| Mesures | Communes ; historique écrit par des déclencheurs de la base |

## 5. Modération et signalements

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Recevoir les signalements des membres et de toute personne (DSA, art. 16), décider et motiver (art. 17), recevoir les contestations, désactiver un compte, garder le journal des décisions |
| Base légale | Intérêt légitime (faire respecter les règles) ; obligations de l'hébergeur (LCEN, art. 6 ; DSA, art. 16 et 17) |
| Personnes concernées | Membres signalés ou signaleurs ; visiteurs qui signalent ; modérateurs |
| Données | Signalement (cible, motif, explication) ; pour un visiteur : nom et adresse électronique (facultatifs pour un abus sexuel sur mineur), déclaration de bonne foi, empreinte du jeton de suivi ; décisions, fondement et motifs ; copie du contenu en cause ; contestations ; profil mis à l'écart pendant un masquage |
| Source | Le signaleur ; la modération |
| Destinataires | Modérateurs et administrateurs ; l'auteur du contenu (décision motivée, sans le nom du modérateur ni du signaleur) ; le signaleur (suite donnée) ; autorités sur réquisition |
| Transferts hors UE | Aucun |
| Durées | Signalements clos : 1 an ; journal de modération (copies comprises) et contestations décidées : 2 ans ; signalement ouvert : jusqu'à sa décision. Un profil signalé ou masqué reste rattaché à son compte (nom affiché, présentation, avatar) les mêmes durées, même après la suppression du compte : preuve de la décision (intérêt légitime ; décision du 2026-12-22) |
| Mesures | Communes ; journal en ajout seul ; anti-robot sans tiers (preuve de travail) pour le formulaire public ; limites de débit |

## 6. Conservation des données d'identification

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Permettre l'identification de l'auteur d'un contenu à la demande de l'autorité judiciaire (LCEN, art. 6 ; décret n° 2021-1362) |
| Base légale | Obligation légale (RGPD, art. 6, 1, c) ; l'emporte sur l'effacement (art. 17, 3, b) |
| Personnes concernées | Membres auteurs de contenus ; membres dont le compte est fermé |
| Données | Pour chaque création, modification ou suppression d'un contenu (compte, profil, avis, commentaire, article, proposition, image, fiche ou relation du catalogue, import) et chaque changement d'adresse électronique ou de mot de passe (par le membre ou par un lien de réinitialisation) : compte et nom du moment, contenu, nature de l'opération, adresse IP, date et heure, adresse remplacée pour un changement d'adresse ; d'un compte fermé : identifiant, nom d'utilisateur, adresse électronique, dates de création et de fermeture, conditions acceptées (version et date), auteur de la fermeture |
| Source | Le membre ; le serveur (adresse IP) |
| Destinataires | Exploitant seul (lecture en base, aucune route ne les expose) ; autorité judiciaire sur réquisition (fiche 9) ; le membre pour ses propres traces (export) |
| Transferts hors UE | Aucun |
| Durées | Traces : 1 an ; nom d'utilisateur d'un compte fermé : 1 an (décret, art. 3) ; son adresse électronique et ses autres données : 5 ans (identité civile, art. 2) |
| Mesures | Communes ; tables à part, sans clé étrangère, purgées chaque jour à échéance ; port source non relevé (non exigé d'un hébergeur, minimisation) |

## 7. Sécurité du service

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Protéger le service : journaux techniques, limites de débit, détection des abus, diagnostic des erreurs |
| Base légale | Intérêt légitime (sécurité du service et des données) |
| Personnes concernées | Membres et visiteurs |
| Données | Journaux d'accès (adresse IP, date, méthode, chemin sans paramètres, statut, taille, durée, navigateur déclaré : `User-Agent`) ; compteurs des limites de débit, en mémoire ; journal d'une suppression de compte (identifiant du compte, choix d'effacer, par un admin ou non) et de la libération d'un nom réservé (nom, identifiant de l'admin) |
| Source | Le serveur |
| Destinataires | Exploitant seul |
| Transferts hors UE | Aucun |
| Durées | 6 mois (un fichier par jour, purgé chaque jour ; recommandation de la CNIL : de six mois à un an) ; compteurs : d'une minute à un jour |
| Mesures | Communes ; ni paramètres de requête ni `Referer` au journal (jetons) ; journaux hors des sauvegardes |

## 8. Sauvegardes

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Restaurer le service et les données après une panne, une erreur ou une attaque |
| Base légale | Intérêt légitime (continuité du service) |
| Personnes concernées | Toutes celles des fiches 1 à 6 |
| Données | Copie de la base et des images envoyées |
| Source | Le serveur |
| Destinataires | Exploitant seul ; le prestataire du stockage ne reçoit que des données chiffrées |
| Transferts hors UE | Aucun ([pays du stockage]) |
| Durées | 30 jours glissants : un compte supprimé y figure encore pendant ce délai (dit dans la politique de confidentialité) |
| Mesures | Chiffrement avant l'envoi (restic, AES-256), mot de passe gardé hors du serveur ; relecture partielle chaque semaine, restauration essayée chaque mois ; suppressions de compte refaites après une restauration (`docs/exploitation.md` § 4) |

## 9. Demandes des personnes et des autorités

| | |
| --- | --- |
| Création de la fiche / mise à jour | [date] / [date] |
| Finalité | Répondre aux demandes d'exercice des droits (RGPD, art. 15 à 22), aux réquisitions et injonctions, aux violations de données (registre) |
| Base légale | Obligation légale |
| Personnes concernées | Membres et personnes qui écrivent au contact ; personnes visées par une réquisition |
| Données | Correspondance (adresse, objet, échanges, réponse, dates) ; registre des réquisitions ; registre des violations |
| Source | La personne ; l'autorité |
| Destinataires | Exploitant ; autorité requérante ; CNIL (violation, contrôle) |
| Transferts hors UE | Aucun |
| Durées | Demandes de droits : [5 ans après la réponse, délai de prescription de l'action, à confirmer] ; réquisitions : [durée à fixer] ; registre des violations : [durée à fixer] |
| Mesures | Communes ; boîte de contact [prestataire de messagerie, lieu des données] — **un sous-traitant de plus à déclarer ci-dessus** |
