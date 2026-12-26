# Idées et pistes futures

Des pistes notées en chemin, **pas décidées**. Une piste retenue quitte ce document : la décision va dans
[decisions.md](decisions.md), et la fonction dans la documentation de son sujet. Ce qu'une décision ou une vérification
attend est dans [decisions.md](decisions.md) § 12.

## Entre membres

| Piste | Idée | Remarques |
| --- | --- | --- |
| **Échanges** | Exemplaires « à échanger », correspondances avec les listes d'envies des autres, messagerie entre membres | Les bases existent : profils, visibilité, lots, amis. « 3 de ces 5 à échanger » est un état de lot |
| **Comparer deux collections** | « Ce qu'on a en commun », « ce qu'il a et que je n'ai pas » | Rien à modérer : un calcul sur ce qui est déjà visible du lecteur |
| **Suivre un membre** | Fil d'activité : ajouts, avis, articles des membres suivis | Réutilise les notifications. Attention au bruit : à regrouper et à régler par sorte d'événement |
| **Collections à plusieurs propriétaires** | Une collection de foyer, gérée à plusieurs | Changement de modèle profond : une collection a un seul `user_id`. Demande des rôles par collection |
| **Rappel des cadeaux remis** | Rappeler au propriétaire un cadeau remis qu'il n'a ni confirmé ni refusé | Écarté le 2026-11-10 : la remise reste visible sur son lot. S'ajouterait à `RunReminders` |
| **Mise en sourdine** | Ne plus voir un membre sans le bloquer | |

## Avis et modération

| Piste | Idée | Remarques |
| --- | --- | --- |
| **Détection des mots injurieux** | Signaler d'office un avis ou un commentaire aux termes injurieux | Listes de mots par langue ; jamais de masquage sans relecture |
| **Spoiler en ligne** | Masquer un passage (`\|\|texte\|\|`) plutôt que l'avis entier | Extension du rendu Markdown |
| **Note par plateforme** | Sur la fiche d'un jeu, une moyenne par console, tirée des avis qui précisent leur édition | Ne porte que sur les avis signés qui précisent l'édition |
| **Notes remontées dans le graphe** | Moyenne d'une saison déduite de ses épisodes | Écartée : la moyenne des parties n'est pas la note du tout |
| **Aperçu des articles** | Titre et image Open Graph récupérés depuis le lien | Requête vers une adresse fournie par un membre : refuser les adresses privées, borner taille et délai |
| **Regrouper les signalements d'une même page** | Réunir les signalements de visiteurs qui visent la même adresse, et décider une fois pour tous | À faire si la file se remplit de doublons (audit S-024). Regrouper à l'affichage, jamais fusionner les lignes : chaque notifiant garde son accusé, son lien de suivi et sa décision |
| **Masquer un contenu pour soi** | « Masquer cet avis », sans bloquer personne | À reprendre si le signalement ne suffit pas |
| **Page publique d'un item** | Ouvrir la fiche d'un item et ses avis aux visiteurs | L'API sert déjà les avis aux visiteurs |

## Collections et imports

| Piste | Idée | Remarques |
| --- | --- | --- |
| **Import CSV d'une collection** | Reprendre une liste tenue dans un tableur ou une autre application | Écarté de la 1.0. À concevoir quand les membres diront d'où ils viennent : rapprochement par ISBN, choix des colonnes, lignes non trouvées |
| **Type de collection « Lecture »** | Tome en cours, progression | Possession, envies et visionnage suffisent aujourd'hui |
| **Domaine des cartes à collectionner** | Scryfall pour Magic, TCGdex pour Pokémon | Licences à vérifier. Leur texte imprimé serait un champ `x-third-party` |
| **Autres sources** | Open Library, Grand Comics Database, libretro-database | État et licences dans [sources-externes.md](sources-externes.md) |

## Mobile

| Piste | Idée | Remarques |
| --- | --- | --- |
| **Recadrer une image déjà en galerie** | Reprendre le recadrage après coup | Simple à ajouter |
| **Lire un titre** | Préremplir la recherche depuis une couverture sans code-barres | L'essai du 2026-12-21 ne le rend pas prometteur : les polices de titre sont mal lues |
| **QR code des liens** | Passer un lien de partage ou d'ami d'un écran à l'autre | Une bibliothèque de plus ; la feuille de partage du téléphone suffit souvent |
| **Scan d'étagère** | Plusieurs codes dans une même image | `BarcodeDetector` sait déjà les rendre |

## Ergonomie et outillage

| Piste | Idée | Remarques |
| --- | --- | --- |
| **Dimension « ergonomie » de `/audit`** | Une checklist pour le skill, tirée de l'audit du 2026-11-14 et des pièges d'Element Plus | Attend la fin de l'essai des skills d'ergonomie |
| **Sorties d'une recherche d'ajout sans résultat** | « Chercher dans tous les types » et « Créer cet item », puis retour à l'ajout avec l'item créé | Un membre sans droit d'écriture proposerait l'item, comme sur la page « Scanner » |
| **Enregistrement en deux étapes** | Formulaire, liste des modifications, validation | Éviterait qu'une valeur hors bornes soit ramenée à sa borne sans avertir |
