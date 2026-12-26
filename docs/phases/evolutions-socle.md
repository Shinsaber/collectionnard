# Évolutions du socle — lots E1 à E5

Phase close le 2026-10-16. Le détail de la livraison (code, écrans, tests) est dans l'historique git ; le résumé des lots est
dans [`docs/conception.md`](../conception.md) § 8 « Évolutions du socle ».

## E1 — Identifiants insensibles à la casse

`Admin` et `ADMIN` désignent le même compte : la connexion et l'unicité ignorent la casse. Le nom reste affiché tel que
son titulaire l'a saisi.

## E2 — Ordre d'affichage des types d'item

Chaque ItemType porte un `display_order` (100 par défaut, le plus petit en premier), puis le nom départage. Une œuvre
(série, manga) passe ainsi avant ses parties (épisode, tome) dans les listes, les sélecteurs et la répartition par type
de l'accueil. L'API trie : le front ne retrie pas.

## E3 — Type de collection limité à des types d'item

- Un CollectionType peut limiter les types d'item de ses collections ; une liste vide permet tout.
- **Seuls les nouveaux ajouts sont contrôlés**, imports compris. Un item déjà présent et devenu non permis est conservé :
  changer un type ne retire jamais rien de la collection d'un membre.
- Les dialogues d'ajout ne proposent que ce que le serveur accepterait.

## E4 — Images

- **E4a, doublons** : un fichier porte le nom du SHA-256 de son contenu. Un envoi identique rend la même adresse sans
  réécrire le fichier.
- **E4b, purge** : les fichiers qu'aucun attribut ne référence sont effacés, à la demande d'un admin (simulation, puis
  confirmation) ou par la tâche périodique. Un délai de grâce de 24 heures protège une image envoyée dont le formulaire
  n'est pas encore enregistré.
- **E4c, contrôles à l'envoi**, par catégorie de `x-image-categories` : écart de ratio permis (`tolerance`, en %), taille
  minimale (`min_width`, `min_height`), et `strict`. Une catégorie `strict` retient l'image hors format et propose le
  recadrage ([lot M1](mobile.md)) ; sinon, le contrôle avertit seulement. Il a lieu dans le navigateur.

## E5 — Mobile hors ligne, en lecture seule

Besoin : en magasin, sans réseau, vérifier si l'on possède déjà un item (titre, numéro, ISBN). L'instance est servie en
HTTPS, que le service worker exige.

- **E5a, application installable** : le service worker garde les fichiers de l'application, **jamais une réponse de
  l'API**. Une nouvelle version est proposée, pas imposée.
- **E5b, copie locale** : les collections du membre, leurs items et les schémas utiles à l'affichage sont copiés dans
  IndexedDB, puis rafraîchis à l'ouverture et au retour du réseau. L'application demande un stockage persistant, car
  Safari efface sinon les données d'un site peu visité après quelques semaines. La copie est effacée à la déconnexion :
  elle appartient au membre, pas à l'appareil.
- **E5c, mode hors ligne** : les collections et leur recherche sont servies par la copie, sa date est affichée, et les
  actions d'écriture sont masquées.
- **E5d, couvertures à l'espace borné** : seules les vignettes (240 px, 10 à 20 Ko au lieu de 100 à 300 Ko) des items
  des collections du membre sont gardées. Le plafond est réglable (50 Mo par défaut, environ 3 000 couvertures) ;
  au-delà, les moins récemment consultées partent. Le membre peut aussi se passer de couvertures ou vider la copie.

**Remis à plus tard** : les écritures hors ligne (file d'attente et synchronisation) et le catalogue complet hors ligne.
